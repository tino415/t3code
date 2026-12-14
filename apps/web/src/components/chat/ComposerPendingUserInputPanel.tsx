import {
  type RuntimeRequestId,
  type ScopedThreadRef,
  type UserInputQuestion,
} from "@t3tools/contracts";
import { markdownProseDirection, textDirection } from "~/textDirection";
import {
  memo,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  use,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Maximize2Icon, Minimize2Icon } from "lucide-react";
import { BackgroundThreadContext } from "./backgroundThread";
import { useStableCallback } from "~/hooks/useStableCallback";
import { type PendingUserInput } from "../../session-logic";
import type { PendingUserInputDraftAnswer } from "@t3tools/client-runtime/state/pending-user-input";
import { derivePendingUserInputProgress } from "../../pendingUserInput";
import { Button } from "../ui/button";
import { CheckboxMark } from "../ui/checkbox";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { Kbd } from "../ui/kbd";
import { cn } from "~/lib/utils";
import { isInSideChatPane } from "~/lib/sideChatPane";
import { observeResize } from "~/lib/observeResize";
import { ComposerBanner } from "./ComposerBanner";
import ChatMarkdown from "../ChatMarkdown";
import { MessageReadAloudButton } from "./MessageReadAloudButton";
import { stopSpeakingMessage } from "./readAloud";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";

interface PendingUserInputPanelProps {
  pendingUserInputs: PendingUserInput[];
  cwd: string | undefined;
  threadRef: ScopedThreadRef;
  disabled?: boolean;
  respondingRequestIds: RuntimeRequestId[];
  answers: Record<string, PendingUserInputDraftAnswer>;
  questionIndex: number;
  onToggleOption: (questionId: string, optionValue: string) => void;
  onAdvance: () => void;
  onDismiss: (requestId: RuntimeRequestId) => void;
}

export const ComposerPendingUserInputPanel = memo(function ComposerPendingUserInputPanel({
  pendingUserInputs,
  cwd,
  threadRef,
  disabled = false,
  respondingRequestIds,
  answers,
  questionIndex,
  onToggleOption,
  onAdvance,
  onDismiss,
}: PendingUserInputPanelProps) {
  if (pendingUserInputs.length === 0) return null;
  const activePrompt = pendingUserInputs[0];
  if (!activePrompt) return null;

  return (
    <ComposerPendingUserInputCard
      key={activePrompt.requestId}
      prompt={activePrompt}
      cwd={cwd}
      threadRef={threadRef}
      disabled={disabled}
      isResponding={respondingRequestIds.includes(activePrompt.requestId)}
      answers={answers}
      questionIndex={questionIndex}
      onToggleOption={onToggleOption}
      onAdvance={onAdvance}
      onDismiss={onDismiss}
    />
  );
});

const ComposerPendingUserInputCard = memo(function ComposerPendingUserInputCard({
  prompt,
  cwd,
  threadRef,
  disabled,
  isResponding,
  answers,
  questionIndex,
  onToggleOption,
  onAdvance,
  onDismiss,
}: {
  prompt: PendingUserInput;
  cwd: string | undefined;
  threadRef: ScopedThreadRef;
  disabled: boolean;
  isResponding: boolean;
  answers: Record<string, PendingUserInputDraftAnswer>;
  questionIndex: number;
  onToggleOption: (questionId: string, optionValue: string) => void;
  onAdvance: () => void;
  onDismiss: (requestId: RuntimeRequestId) => void;
}) {
  // Message-mode requests remain answerable after their provider turn ends.
  const canRespond = prompt.responseCapability !== "not_resumable";
  const responseDisabled = disabled || isResponding || !canRespond;
  const autoAdvanceTimerRef = useRef<number | null>(null);
  const advance = useStableCallback(onAdvance);
  const [optimisticSingleSelect, setOptimisticSingleSelect] = useState<{
    questionId: string;
    optionValue: string;
  } | null>(null);
  const [collapsedQuestionId, setCollapsedQuestionId] = useState<string | null>(null);
  // Keep question identity stable for its shortcut listener.
  const progress = derivePendingUserInputProgress(prompt.questions, answers, questionIndex);
  const activeQuestion = progress.activeQuestion;
  const customAnswerActive = progress.customAnswer.trim().length > 0;
  // Read before later hooks to preserve the question's compiler cache.
  const draftSelectedOptions = activeQuestion?.options.map(
    (option) =>
      !customAnswerActive && progress.selectedOptionValues.includes(option.value ?? option.label),
  );
  const isCollapsed = collapsedQuestionId !== null && collapsedQuestionId === activeQuestion?.id;
  const [expandRequested, setExpandRequested] = useState(false);
  const isExpanded = expandRequested && !isCollapsed;
  const panelRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  useFillChatArea({ panelRef, scrollRef, enabled: isExpanded });

  const expand = () => {
    setExpandRequested(true);
    setCollapsedQuestionId(null);
  };
  const toggleExpanded = () => {
    if (isExpanded) setExpandRequested(false);
    else expand();
  };
  const headerSwipe = useVerticalSwipe((direction) => {
    if (direction === "up") expand();
    else if (isExpanded) setExpandRequested(false);
    else if (activeQuestion) setCollapsedQuestionId(activeQuestion.id);
  });

  if (
    optimisticSingleSelect &&
    activeQuestion &&
    !activeQuestion.multiSelect &&
    (optimisticSingleSelect.questionId !== activeQuestion.id ||
      (!customAnswerActive &&
        progress.selectedOptionValues.includes(optimisticSingleSelect.optionValue)))
  ) {
    setOptimisticSingleSelect(null);
  }

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- clears the auto-advance timer when the question changes, input is disabled, or the panel unmounts
  useEffect(() => {
    const clearAutoAdvance = () => {
      if (autoAdvanceTimerRef.current !== null) {
        window.clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
    };
    if (disabled || activeQuestion?.id === undefined) clearAutoAdvance();
    return clearAutoAdvance;
  }, [activeQuestion?.id, disabled]);

  const handleOptionSelection = (questionId: string, optionValue: string) => {
    if (disabled || isResponding) return;
    if (activeQuestion?.multiSelect) {
      onToggleOption(questionId, optionValue);
      return;
    }
    setOptimisticSingleSelect({ questionId, optionValue });
    onToggleOption(questionId, optionValue);
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
    }
    autoAdvanceTimerRef.current = window.setTimeout(() => {
      autoAdvanceTimerRef.current = null;
      advance();
    }, 200);
  };

  const selectOptionFromShortcut = useEffectEvent(handleOptionSelection);
  const backgroundThread = use(BackgroundThreadContext);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes a document keydown listener for digit shortcuts while a question is answerable
  useEffect(() => {
    if (!activeQuestion || responseDisabled || isCollapsed || backgroundThread) return;
    const handler = (event: globalThis.KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (isInSideChatPane(target)) return;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
        return;
      }
      if (
        target instanceof HTMLElement &&
        target.closest('[contenteditable]:not([contenteditable="false"])')
      ) {
        return;
      }
      const digit = Number.parseInt(event.key, 10);
      if (Number.isNaN(digit) || digit < 1 || digit > 9) return;
      const optionIndex = digit - 1;
      if (optionIndex >= activeQuestion.options.length) return;
      const option = activeQuestion.options[optionIndex];
      if (!option) return;
      event.preventDefault();
      selectOptionFromShortcut(activeQuestion.id, option.value ?? option.label);
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [activeQuestion, backgroundThread, isCollapsed, responseDisabled]);

  const readAloudThreadKey = scopedThreadKey(threadRef);
  const readAloudId = activeQuestion
    ? questionReadAloudId(prompt.requestId, activeQuestion.id)
    : undefined;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stops speechSynthesis once this question's Stop button is gone
  useEffect(() => {
    if (!readAloudId) return;
    return () => stopSpeakingMessage(readAloudThreadKey, readAloudId);
  }, [readAloudId, readAloudThreadKey]);

  if (!activeQuestion) {
    return null;
  }

  const promptDirection = markdownProseDirection(
    prompt.questions
      .flatMap((question) => [
        question.header,
        question.question,
        ...question.options.flatMap((option) => [option.label, option.description ?? ""]),
      ])
      .join(" "),
  );
  const questionTextAlign = promptDirection === "rtl" ? "text-right" : "text-left";

  return (
    <Collapsible
      ref={panelRef}
      dir={promptDirection}
      open={!isCollapsed}
      onOpenChange={(open) => {
        setCollapsedQuestionId(open ? null : activeQuestion.id);
      }}
    >
      <CollapsibleTrigger
        render={<ComposerBanner.Row render={<button type="button" />} />}
        title={
          isCollapsed ? "Show the question and its options" : "Hide the question and its options"
        }
        data-pending-user-input-toggle={isCollapsed ? "collapsed" : "expanded"}
        className="relative touch-none px-4 pt-2.5 sm:pt-1.5"
        {...headerSwipe}
      >
        <ComposerBanner.GrabBar />
        <ComposerBanner.Content>
          <span
            className={cn("min-w-0 truncate text-muted-foreground", isCollapsed && "max-w-1/2")}
            dir={textDirection(activeQuestion.header)}
          >
            {activeQuestion.header}
          </span>
          {isCollapsed ? (
            <>
              <ComposerBanner.Separator />
              <span
                className={cn("min-w-0 flex-1 truncate text-secondary-label", questionTextAlign)}
                dir={markdownProseDirection(activeQuestion.question)}
              >
                {activeQuestion.question}
              </span>
            </>
          ) : null}
        </ComposerBanner.Content>
        <ComposerBanner.Actions className="gap-0">
          {prompt.questions.length > 1 ? (
            <ComposerBanner.Count>
              {questionIndex + 1}/{prompt.questions.length}
            </ComposerBanner.Count>
          ) : null}
          <MessageReadAloudButton
            threadKey={readAloudThreadKey}
            messageId={questionReadAloudId(prompt.requestId, activeQuestion.id)}
            text={questionSpeechText(activeQuestion)}
            insideTrigger
          />
          <Button
            render={<span role="button" tabIndex={0} />}
            size="icon-xs"
            variant="ghost"
            aria-label={isExpanded ? "Shrink the question" : "Expand the question"}
            title={isExpanded ? "Shrink the question" : "Expand the question"}
            data-pending-user-input-expand={isExpanded ? "expanded" : "default"}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              toggleExpanded();
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              event.stopPropagation();
              toggleExpanded();
            }}
          >
            {isExpanded ? (
              <Minimize2Icon className="size-3.5" />
            ) : (
              <Maximize2Icon className="size-3.5" />
            )}
          </Button>
          <ComposerBanner.ToggleIcon expanded={!isCollapsed} />
          {prompt.dismissible ? (
            <ComposerBanner.Dismiss
              render={<span role="button" tabIndex={0} />}
              aria-label="Dismiss question without answering"
              title="Dismiss question without answering"
              disabled={isResponding}
              data-pending-user-input-dismiss
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onDismiss(prompt.requestId);
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                event.stopPropagation();
                onDismiss(prompt.requestId);
              }}
            />
          ) : null}
        </ComposerBanner.Actions>
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <ComposerBanner.Scroll ref={scrollRef}>
          <ComposerBanner.Body className="ps-6 pe-4 pb-1 wrap-anywhere sm:ps-5.5">
            <ChatMarkdown
              text={activeQuestion.question}
              cwd={cwd}
              threadRef={threadRef}
              className={cn("pt-2 text-foreground/85", questionTextAlign)}
            />
            {/* Rows span the header row's width so the radios align with the question text and the shortcut column sits under the dismiss button. */}
            <div className="-ms-2 mt-1.5 sm:-ms-1.5">
              {activeQuestion.options.map((option, index) => {
                const optionValue = option.value ?? option.label;
                const isOptimisticallySelected =
                  optimisticSingleSelect?.questionId === activeQuestion.id &&
                  optimisticSingleSelect.optionValue === optionValue;
                const isSelected =
                  isOptimisticallySelected || draftSelectedOptions?.[index] === true;
                const className = cn(
                  questionTextAlign,
                  "group flex w-full items-start gap-2.5 rounded-md bg-transparent py-1.5 ps-2 sm:ps-1.5 outline-none transition-colors duration-150 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary/25",
                  isSelected ? "text-foreground" : "text-foreground/70 hover:bg-muted/30",
                  (disabled || isResponding) && "opacity-50 cursor-not-allowed",
                  !disabled && !isResponding && "cursor-pointer",
                );
                // The h-5 slots match the label's line box, so the indicator and shortcut stay on its first line.
                const content = (
                  <>
                    <span className="pointer-events-none flex h-5 shrink-0 items-center">
                      {activeQuestion.multiSelect ? (
                        <CheckboxMark checked={isSelected} />
                      ) : (
                        <OptionRadio checked={isSelected} />
                      )}
                    </span>
                    <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                      <span className="text-sm font-medium" dir={textDirection(option.label)}>
                        {option.label}
                      </span>
                      {option.description && option.description !== option.label ? (
                        <span
                          className="text-secondary-label text-2xs"
                          dir={textDirection(option.description)}
                        >
                          {option.description}
                        </span>
                      ) : null}
                    </div>
                    {index < 9 ? (
                      <span className="flex h-5 w-7 shrink-0 items-center justify-center sm:w-6">
                        <Kbd>{index + 1}</Kbd>
                      </span>
                    ) : null}
                  </>
                );
                return (
                  <button
                    key={`${activeQuestion.id}:${optionValue}`}
                    type="button"
                    aria-pressed={isSelected}
                    disabled={disabled || isResponding}
                    onClick={() => {
                      handleOptionSelection(activeQuestion.id, optionValue);
                    }}
                    className={className}
                  >
                    {content}
                  </button>
                );
              })}
            </div>
          </ComposerBanner.Body>
        </ComposerBanner.Scroll>
      </CollapsiblePanel>
    </Collapsible>
  );
});

const SWIPE_DISTANCE_PX = 40;
const SWIPE_CLICK_WINDOW_MS = 500;
const EXPANDED_TOP_GAP_PX = 8;

function useVerticalSwipe(onSwipe: (direction: "up" | "down") => void) {
  const startYRef = useRef<number | null>(null);
  const swipedAtRef = useRef<number | null>(null);
  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      swipedAtRef.current = null;
      startYRef.current = event.pointerType === "touch" ? event.clientY : null;
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      const startY = startYRef.current;
      startYRef.current = null;
      if (startY === null) return;
      const distance = event.clientY - startY;
      if (Math.abs(distance) < SWIPE_DISTANCE_PX) return;
      swipedAtRef.current = event.timeStamp;
      onSwipe(distance < 0 ? "up" : "down");
    },
    onPointerCancel: () => {
      startYRef.current = null;
    },
    // Browsers may or may not follow a long touch move with a click, so only a prompt one is the swipe's.
    onClickCapture: (event: MouseEvent<HTMLElement>) => {
      const swipedAt = swipedAtRef.current;
      swipedAtRef.current = null;
      if (swipedAt === null || event.timeStamp - swipedAt > SWIPE_CLICK_WINDOW_MS) return;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}

// The composer overlay is anchored to the bottom of the chat area, so the scroll's bottom edge
// stays put while it grows and the height that reaches the area's top can be measured directly.
function useFillChatArea({
  panelRef,
  scrollRef,
  enabled,
}: {
  panelRef: RefObject<HTMLElement | null>;
  scrollRef: RefObject<HTMLElement | null>;
  enabled: boolean;
}) {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- sizes the expanded question to the chat area, which the keyboard and the composer resize
  useLayoutEffect(() => {
    const scroll = scrollRef.current;
    const panel = panelRef.current;
    if (!enabled || !scroll || !panel) return;
    const composer = scroll.closest<HTMLElement>("[data-chat-composer-stack]") ?? panel;
    const chatArea =
      scroll.closest<HTMLElement>("[data-chat-composer-overlay]")?.offsetParent ??
      document.documentElement;
    const fill = () => {
      const scrollBox = scroll.getBoundingClientRect();
      const aboveScroll = scrollBox.top - composer.getBoundingClientRect().top;
      const height =
        scrollBox.bottom - chatArea.getBoundingClientRect().top - aboveScroll - EXPANDED_TOP_GAP_PX;
      scroll.style.height = scroll.style.maxHeight = `${Math.max(height, 0)}px`;
    };
    fill();
    // The composer contains the scroll, so a fill inside its resize delivery would loop.
    let frame = 0;
    const stopObserving = observeResize([chatArea, composer], () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fill);
    });
    return () => {
      stopObserving();
      cancelAnimationFrame(frame);
      scroll.style.height = scroll.style.maxHeight = "";
    };
  }, [enabled, panelRef, scrollRef]);
}

function questionReadAloudId(requestId: RuntimeRequestId, questionId: string) {
  return `question:${requestId}:${questionId}`;
}

function questionSpeechText(question: UserInputQuestion): string {
  return [
    question.question,
    ...question.options.flatMap((option) =>
      option.description && option.description !== option.label
        ? [option.label, option.description]
        : [option.label],
    ),
  ].join("\n\n");
}

// Drawn with ui/radio-group's look instead of using its Radio: Radio only checks inside a
// RadioGroup, whose arrow keys select options and would trip the single-select auto-advance.
export function OptionRadio({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative inline-flex size-4.5 shrink-0 items-center justify-center rounded-full border border-input bg-background not-dark:bg-clip-padding sm:size-4 dark:bg-input/32",
        checked ? "shadow-none" : "shadow-xs/5",
      )}
    >
      {checked ? (
        <span className="-inset-px absolute flex items-center justify-center rounded-full bg-primary before:size-2 before:rounded-full before:bg-primary-foreground sm:before:size-1.5" />
      ) : null}
    </span>
  );
}

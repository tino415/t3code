import { memo, type KeyboardEvent, type MouseEvent } from "react";
import { Square, Volume2 } from "lucide";
import { Button } from "../ui/button";
import { MorphIcon } from "~/components/MorphIcon";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  isReadAloudSupported,
  markdownToSpeechChunks,
  speakMessage,
  stopSpeaking,
  useIsSpeakingMessage,
} from "./readAloud";

export const MessageReadAloudButton = memo(function MessageReadAloudButton({
  threadKey,
  messageId,
  text,
  insideTrigger = false,
}: {
  threadKey: string;
  messageId: string;
  text: string;
  insideTrigger?: boolean;
}) {
  const speaking = useIsSpeakingMessage(threadKey, messageId);
  if (!isReadAloudSupported()) return null;

  const label = speaking ? "Stop reading" : "Read aloud";
  const toggleReading = () =>
    speaking ? stopSpeaking() : speakMessage(threadKey, messageId, markdownToSpeechChunks(text));
  // Inside another trigger's button, a click or Enter must not also toggle that trigger.
  const triggerSafeProps = insideTrigger
    ? {
        render: <span role="button" tabIndex={0} />,
        onClick: (event: MouseEvent) => {
          event.preventDefault();
          event.stopPropagation();
          toggleReading();
        },
        onKeyDown: (event: KeyboardEvent) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          event.stopPropagation();
          toggleReading();
        },
      }
    : { type: "button" as const, onClick: toggleReading };
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Button aria-label={label} size="xs" variant="ghost-muted" {...triggerSafeProps} />}
      >
        <MorphIcon className="size-3" icon={speaking ? Square : Volume2} />
      </TooltipTrigger>
      <TooltipPopup>
        <p>{label}</p>
      </TooltipPopup>
    </Tooltip>
  );
});

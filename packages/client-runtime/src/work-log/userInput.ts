import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import type { UserInputAttachmentAnswerPayload } from "@t3tools/contracts/providerPolicy";
import { questionAnswerEntries, stripAttachmentPathLines } from "@t3tools/shared/questionAnswers";
import { mSource, msg, type M } from "gt-i18n";

export function userInputRequestQuestions(item: OrchestrationV2TurnItem | undefined) {
  return item?.type === "user_input_request" ? item.questions : undefined;
}

export function noneSelectedLabel(resolve: M = mSource) {
  return resolve(msg("None selected"));
}

export function getQuestionAnswerHistory(
  answer: UserInputAttachmentAnswerPayload,
  questions: ReturnType<typeof userInputRequestQuestions>,
  resolve: M = mSource,
) {
  const entries = questionAnswerEntries(answer, questions).map(({ noneSelected, ...entry }) => ({
    ...entry,
    text: noneSelected ? noneSelectedLabel(resolve) : entry.text,
  }));
  const preview =
    entries
      .map((entry) => entry.text)
      .filter(Boolean)
      .join(" · ") ||
    entries.flatMap((entry) => entry.attachments.map((file) => file.name)).join(", ");
  return { entries, preview: preview.replace(/\s+/g, " ").trim() };
}

export function getQuestionTextPreview(answer: UserInputAttachmentAnswerPayload): string {
  return Object.values(answer.questionTextById ?? {})
    .map((text) => text.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" · ");
}

/** The answer entries that carry text or files, in the order a question card shows them. */
export function answeredQuestionEntries(
  answer: UserInputAttachmentAnswerPayload,
  questions: ReturnType<typeof userInputRequestQuestions>,
  resolve: M = mSource,
) {
  return getQuestionAnswerHistory(answer, questions, resolve).entries.filter(
    (entry) => entry.text || entry.attachments.length > 0,
  );
}

export function isAnsweredQuestion(item: OrchestrationV2TurnItem | undefined): boolean {
  return (
    item?.type === "user_input_request" &&
    item.questionAnswer !== undefined &&
    answeredQuestionEntries(item.questionAnswer, item.questions).length > 0
  );
}

type UserInputQuestion = NonNullable<ReturnType<typeof userInputRequestQuestions>>[number];

export function questionOptionValue(option: UserInputQuestion["options"][number]): string {
  return option.value ?? option.label;
}

export function pickedOptionValues(
  question: UserInputQuestion,
  answer: UserInputAttachmentAnswerPayload | undefined,
): string[] {
  const given = answer
    ? answerValues(
        stripAttachmentPathLines(
          answer.answers[question.id],
          answer.attachmentsByQuestionId[question.id],
        ),
      )
    : [];
  return question.options.map(questionOptionValue).filter((value) => given.includes(value));
}

function answerValues(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(answerValues);
  if (value !== null && typeof value === "object" && "answers" in value) {
    return answerValues(value.answers);
  }
  return [];
}

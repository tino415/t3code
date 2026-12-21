import { RuntimeRequestId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import type { UserInputAttachmentAnswerPayload } from "@t3tools/contracts/providerPolicy";
import { describe, expect, it } from "vite-plus/test";

import { getQuestionAnswerText } from "@t3tools/shared/questionAnswers";

import {
  answeredQuestionEntries,
  getQuestionAnswerHistory,
  isAnsweredQuestion,
  pickedOptionValues,
} from "./userInput.js";

// agy's ask_question submits 1-based option values that differ from the labels shown.
const numberedQuestion = {
  id: "q1",
  header: "Question 1",
  question: "What should happen next?",
  options: [
    { label: "Add focused tests", description: "Add focused tests", value: "1" },
    { label: "Refactor the module", description: "Refactor the module", value: "2" },
  ],
};

describe("answers to questions whose option values differ from their labels", () => {
  it("shows the picked option labels, not the submitted values", () => {
    expect(getQuestionAnswerText("1", numberedQuestion)).toBe("Add focused tests");
    expect(getQuestionAnswerText(["1", "2"], numberedQuestion)).toBe(
      "Add focused tests, Refactor the module",
    );
    expect(
      getQuestionAnswerHistory(
        {
          requestId: "request-1",
          answers: { q1: "1" },
          attachmentsByQuestionId: {},
          questionTextById: { q1: "What should happen next?" },
        },
        [numberedQuestion],
      ).preview,
    ).toBe("Add focused tests");
  });
});

describe("answers with attached files", () => {
  const img = {
    type: "image" as const,
    id: "a",
    name: "screen.png",
    mimeType: "image/png",
    sizeBytes: 1,
  };
  const doc = {
    type: "file" as const,
    id: "b",
    name: 'spec "1".pdf',
    mimeType: "application/pdf",
    sizeBytes: 1,
  };
  const imgLine = 'Attached image "screen.png": "/srv/a.png"';
  const docLine =
    'Attached file "spec \\"1\\".pdf": "/srv/b.pdf" (text extracted to: "/srv/b.pdf.txt")';
  const text = (answer: unknown, attachments: ReadonlyArray<typeof img | typeof doc>) =>
    getQuestionAnswerHistory(
      { requestId: "r", answers: { q1: answer }, attachmentsByQuestionId: { q1: attachments } },
      [numberedQuestion],
    ).entries[0]?.text;

  it("hides the file paths the server appended for the provider", () => {
    expect(text(`My note\n\n${imgLine}\n${docLine}`, [img, doc])).toBe("My note");
    expect(text(["1", `${imgLine}\n${docLine}`], [img, doc])).toBe("Add focused tests");
    expect(text(imgLine, [img])).toBe("");
  });

  it("still marks the option picked beside an attached file", () => {
    const answer = {
      requestId: RuntimeRequestId.make("r"),
      answers: { q1: `2\n\n${imgLine}` },
      attachmentsByQuestionId: { q1: [img] },
    };
    expect(pickedOptionValues(numberedQuestion, answer)).toEqual(["2"]);
  });

  it("keeps text the user typed that only looks like a path line", () => {
    expect(text(imgLine, [])).toBe(imgLine);
    // Answers by message carry no appended paths, so a typed line naming the attachment stays.
    const typed = 'Attached image "screen.png": "/tmp/original.png"';
    expect(text(typed, [img])).toBe(typed);
    expect(text(`My note\n${imgLine}`, [img])).toBe(`My note\n${imgLine}`);
  });
});

describe("answered questions", () => {
  const requestId = RuntimeRequestId.make("question");
  const file = {
    type: "file" as const,
    id: "f1",
    name: "notes.txt",
    mimeType: "text/plain",
    sizeBytes: 4,
  };
  const question = (questionAnswer?: UserInputAttachmentAnswerPayload) =>
    ({
      type: "user_input_request",
      questions: [],
      ...(questionAnswer ? { questionAnswer } : {}),
    }) as unknown as OrchestrationV2TurnItem;

  it("picks a bubble only when something was answered", () => {
    expect(isAnsweredQuestion(undefined)).toBe(false);
    expect(isAnsweredQuestion(question())).toBe(false);
    expect(
      isAnsweredQuestion(question({ requestId, answers: {}, attachmentsByQuestionId: {} })),
    ).toBe(false);
    expect(
      isAnsweredQuestion(
        question({ requestId, answers: { a: "Blue" }, attachmentsByQuestionId: {} }),
      ),
    ).toBe(true);
    expect(
      isAnsweredQuestion(
        question({ requestId, answers: {}, attachmentsByQuestionId: { a: [file] } }),
      ),
    ).toBe(true);
  });

  it("pairs each question with its own answer and skips unanswered ones", () => {
    const entries = answeredQuestionEntries(
      {
        requestId,
        questionTextById: { store: "Which store?", keys: "Keep keys?", skipped: "Anything else?" },
        answers: { store: "Postgres", keys: ["No", "drop them"] },
        attachmentsByQuestionId: { skipped: [] },
      },
      undefined,
    );
    expect(entries.map((entry) => [entry.question, entry.text])).toEqual([
      ["Which store?", "Postgres"],
      ["Keep keys?", "No, drop them"],
    ]);
  });

  it("keeps an attachment-only answer", () => {
    const entries = answeredQuestionEntries(
      {
        requestId,
        questionTextById: { doc: "Send the doc" },
        answers: {},
        attachmentsByQuestionId: { doc: [file] },
      },
      undefined,
    );
    expect(entries).toMatchObject([{ text: "", attachments: [{ name: "notes.txt" }] }]);
  });

  it("finds the option values an answer picked", () => {
    const options = [
      { label: "Postgres", description: "Relational", value: "pg" },
      { label: "SQLite", description: "Embedded" },
    ];
    const single = { id: "store", header: "Store", question: "Which store?", options };
    const multi = { ...single, id: "extras", multiSelect: true };
    const answer = {
      requestId,
      answers: { store: "pg", extras: ["SQLite", "pg"], free: "Mongo" },
      attachmentsByQuestionId: {},
    };
    expect(pickedOptionValues(single, answer)).toEqual(["pg"]);
    expect(pickedOptionValues(multi, answer)).toEqual(["pg", "SQLite"]);
    expect(pickedOptionValues({ ...single, id: "free" }, answer)).toEqual([]);
    expect(pickedOptionValues(single, undefined)).toEqual([]);
  });
});

import { describe, expect, it } from "vite-plus/test";

import { markdownToSpeechChunks } from "./readAloud";

describe("markdownToSpeechChunks", () => {
  it("announces a fenced code block instead of reading it", () => {
    expect(
      markdownToSpeechChunks("Run this:\n\n```ts\nconst a = 1;\n```\n\nThen restart."),
    ).toEqual(["Run this:", "Code block skipped.", "Then restart."]);
  });

  it("announces a table instead of reading it", () => {
    expect(markdownToSpeechChunks("Results:\n\n| a | b |\n| - | - |\n| 1 | 2 |")).toEqual([
      "Results:",
      "Table skipped.",
    ]);
  });

  it("reads a link's text and inline code's content, and skips footnotes", () => {
    expect(
      markdownToSpeechChunks(
        "See [the docs](https://example.com/docs)[^1] and run `vp test`.\n\n[^1]: https://example.com",
      ),
    ).toEqual(["See the docs and run vp test."]);
  });

  it("splits a long paragraph into chunks under 200 characters at sentence ends", () => {
    const sentence = "This sentence is about sixty characters long, give or take.";
    const chunks = markdownToSpeechChunks(Array.from({ length: 8 }, () => sentence).join(" "));

    expect(chunks).toEqual([
      `${sentence} ${sentence} ${sentence}`,
      `${sentence} ${sentence} ${sentence}`,
      `${sentence} ${sentence}`,
    ]);
    expect(chunks.every((chunk) => chunk.length < 200)).toBe(true);
  });
});

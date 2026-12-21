import { describe, expect, it } from "vite-plus/test";

import { lastOutputRange } from "@t3tools/terminal-ghostty/commandMarks";

describe("lastOutputRange", () => {
  it.each([
    { name: "no marks", marks: [], cursor: 10, expected: null },
    {
      name: "output after the newest mark",
      marks: [2, 5],
      cursor: 9,
      expected: { start: 6, end: 8 },
    },
    {
      name: "an empty-prompt Enter after the output",
      marks: [2, 6, 7],
      cursor: 8,
      expected: { start: 3, end: 5 },
    },
    { name: "only empty-prompt Enters", marks: [4, 5], cursor: 6, expected: null },
    {
      name: "a mark on the cursor's row",
      marks: [3, 9],
      cursor: 9,
      expected: { start: 4, end: 8 },
    },
    {
      name: "marks out of order",
      marks: [6, 2],
      cursor: 7,
      expected: { start: 3, end: 5 },
    },
    {
      name: "a command that wraps onto the next rows",
      marks: [2],
      wrapped: [2, 3],
      cursor: 9,
      expected: { start: 5, end: 8 },
    },
    {
      name: "a wrapped command with no output",
      marks: [2, 4],
      wrapped: [2],
      cursor: 5,
      expected: null,
    },
  ])("$name", ({ marks, wrapped = [], cursor, expected }) => {
    expect(lastOutputRange(marks, cursor, (row) => wrapped.includes(row))).toEqual(expected);
  });
});

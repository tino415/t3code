import { describe, expect, it } from "vite-plus/test";

import { lastOutputRange } from "./terminalCommandMarks";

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
  ])("$name", ({ marks, cursor, expected }) => {
    expect(lastOutputRange(marks, cursor)).toEqual(expected);
  });
});

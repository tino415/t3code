export interface TerminalRowRange {
  readonly start: number;
  readonly end: number;
}

/** A mark sits on the command's row; the rows it soft-wraps onto are the command, not output. */
export function lastOutputRange(
  markRows: ReadonlyArray<number>,
  cursorRow: number,
  wrapsToNext: (row: number) => boolean,
): TerminalRowRange | null {
  const rows = [...new Set(markRows)].filter((row) => row < cursorRow).sort((a, b) => a - b);
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const end = (rows[index + 1] ?? cursorRow) - 1;
    let start = rows[index]! + 1;
    while (start <= end && wrapsToNext(start - 1)) start += 1;
    if (end >= start) return { start, end };
  }
  return null;
}

export interface TerminalRowRange {
  readonly start: number;
  readonly end: number;
}

export function lastOutputRange(
  markRows: ReadonlyArray<number>,
  cursorRow: number,
): TerminalRowRange | null {
  const rows = [...new Set(markRows)].filter((row) => row < cursorRow).sort((a, b) => a - b);
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const start = rows[index]! + 1;
    const end = (rows[index + 1] ?? cursorRow) - 1;
    if (end >= start) return { start, end };
  }
  return null;
}

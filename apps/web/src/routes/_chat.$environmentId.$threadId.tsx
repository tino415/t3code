import { createFileRoute } from "@tanstack/react-router";

import { validateRightPanelSearch } from "../rightPanelSearch";

// _chat owns ChatView; omitting component avoids fetching an empty code-split chunk on entry.
export const Route = createFileRoute("/_chat/$environmentId/$threadId")({
  validateSearch: (raw: Record<string, unknown>) => {
    const { panel: _panel, tab: _tab, line: _line, turn: _turn, ...rest } = raw;
    return { ...rest, ...validateRightPanelSearch(raw) };
  },
});

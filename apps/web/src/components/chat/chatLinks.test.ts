import { messageLinks } from "@t3tools/shared/threadFindText";
import { describe, expect, it } from "vite-plus/test";
import {
  chatLinkHintLabels,
  chatLinkMarkdown,
  hintBadgeWidth,
  matchingChatLinks,
  placeHintBadges,
} from "./chatLinks";

describe("chatLinkHintLabels", () => {
  it("uses single letters while they suffice", () => {
    expect(chatLinkHintLabels(3)).toEqual(["a", "s", "d"]);
    expect(chatLinkHintLabels(26)).toHaveLength(26);
    expect(chatLinkHintLabels(26).every((label) => label.length === 1)).toBe(true);
  });

  it("gives up the last letters as pair prefixes so no label starts another", () => {
    expect(chatLinkHintLabels(27).slice(24)).toEqual(["n", "ma", "ms"]);
    const labels = chatLinkHintLabels(200);
    expect(new Set(labels).size).toBe(200);
    for (const label of labels) {
      expect(labels.some((other) => other !== label && other.startsWith(label))).toBe(false);
    }
  });
});

describe("placeHintBadges", () => {
  it("moves a badge right past the badges it would cover, and leaves other lines alone", () => {
    const placed = placeHintBadges([
      { label: "a", rect: { left: 10, top: 0 } },
      { label: "s", rect: { left: 12, top: 0 } },
      { label: "d", rect: { left: 12, top: 40 } },
    ]);
    expect(placed).toEqual([
      { left: 10, top: 0 },
      { left: 10 + hintBadgeWidth("a") + 2, top: 0 },
      { left: 12, top: 40 },
    ]);
  });
});

describe("chatLinkMarkdown", () => {
  it.each([
    { href: "https://example.com/a?b=1#c", code: false },
    { href: "https://example.com/a_(b)%3Cc%3E%20d", code: false },
    { href: "src/main.ts:4", code: false },
    { href: "t3-thread://v1/thread-2", code: false },
    { href: "src/main.ts", code: true },
    { href: "src/main.ts:12", code: true },
  ])("renders $href back as the same link", (link) => {
    const [rendered] = messageLinks(
      { role: "assistant", text: chatLinkMarkdown(link) },
      "/workspace/repo",
    );
    expect(rendered).toMatchObject(link);
  });

  it.each([
    { href: "a`b", markdown: "``a`b``" },
    { href: "`a", markdown: "`` `a ``" },
    { href: "a``b`", markdown: "``` a``b` ```" },
  ])("fences code  so the backticks stay in the text", ({ href, markdown }) => {
    expect(chatLinkMarkdown({ href, code: true })).toBe(markdown);
  });
});

describe("matchingChatLinks", () => {
  const links = [
    { label: "Release notes", href: "https://example.com/releases", code: false },
    { label: "", href: "src/notes.ts", code: true },
    { label: "Docs", href: "https://example.com/docs", code: false },
  ];

  it("matches the label or the address, keeping newest first", () => {
    expect(matchingChatLinks(links, "notes").map((link) => link.href)).toEqual([
      "https://example.com/releases",
      "src/notes.ts",
    ]);
    expect(matchingChatLinks(links, "EXdocs").map((link) => link.href)).toEqual([
      "https://example.com/docs",
    ]);
    expect(matchingChatLinks(links, "  ")).toEqual(links);
  });
});

import type { Nodes } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { create } from "zustand";

// Chrome's desktop network voices cut off a single utterance after about 15 seconds.
const SPEECH_CHUNK_LIMIT = 200;
const SPEECH_LANG = "en-US";

const markdownParser = unified().use(remarkParse).use(remarkGfm).freeze();

export function markdownToSpeechChunks(markdown: string): string[] {
  return spokenBlocks(markdownParser.parse(markdown))
    .map((text) => text.replace(/\s+/g, " ").trim())
    .filter((text) => text.length > 0)
    .flatMap(splitIntoChunks);
}

function spokenBlocks(node: Nodes): string[] {
  switch (node.type) {
    case "code":
      return ["Code block skipped."];
    case "table":
      return ["Table skipped."];
    case "paragraph":
    case "heading":
      return [inlineText(node)];
    case "html":
    case "thematicBreak":
    case "definition":
    case "footnoteDefinition":
      return [];
    default:
      return "children" in node ? node.children.flatMap(spokenBlocks) : [];
  }
}

function inlineText(node: Nodes): string {
  switch (node.type) {
    case "text":
    case "inlineCode":
      return node.value;
    case "break":
      return " ";
    case "image":
      return node.alt ?? "";
    case "html":
    case "footnoteReference":
      return "";
    default:
      return "children" in node ? node.children.map(inlineText).join("") : "";
  }
}

function splitIntoChunks(text: string): string[] {
  const chunks: string[] = [];
  let current = "";
  for (const piece of sentencePieces(text)) {
    const candidate = current.length === 0 ? piece : `${current} ${piece}`;
    if (candidate.length < SPEECH_CHUNK_LIMIT) {
      current = candidate;
    } else {
      if (current.length > 0) chunks.push(current);
      current = piece;
    }
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

function sentencePieces(text: string): string[] {
  const sentences = Array.from(
    new Intl.Segmenter(SPEECH_LANG, { granularity: "sentence" }).segment(text),
    ({ segment }) => segment.trim(),
  ).filter((sentence) => sentence.length > 0);
  return sentences.flatMap((sentence) =>
    sentence.length < SPEECH_CHUNK_LIMIT ? [sentence] : wordPieces(sentence),
  );
}

function wordPieces(sentence: string): string[] {
  return sentence
    .split(" ")
    .flatMap((word) =>
      word.length < SPEECH_CHUNK_LIMIT
        ? [word]
        : (word.match(new RegExp(`.{1,${SPEECH_CHUNK_LIMIT - 1}}`, "gu")) ?? []),
    );
}

interface Playback {
  readonly threadKey: string;
  readonly messageId: string;
  // Chrome drops onend for utterances nothing references any more.
  readonly utterances: ReadonlyArray<SpeechSynthesisUtterance>;
}

const useReadAloudStore = create<{ readonly playback: Playback | null }>(() => ({
  playback: null,
}));

export function isReadAloudSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof Intl.Segmenter === "function"
  );
}

export function useIsSpeakingMessage(threadKey: string, messageId: string): boolean {
  return useReadAloudStore(
    (state) => state.playback?.threadKey === threadKey && state.playback.messageId === messageId,
  );
}

export function speakMessage(
  threadKey: string,
  messageId: string,
  chunks: ReadonlyArray<string>,
): void {
  const synth = window.speechSynthesis;
  const wasPlaying = synth.speaking || synth.pending;
  stopSpeaking();
  if (chunks.length === 0) return;
  const utterances = chunks.map((chunk) => {
    const utterance = new SpeechSynthesisUtterance(chunk);
    utterance.lang = SPEECH_LANG;
    return utterance;
  });
  const playback: Playback = { threadKey, messageId, utterances };
  const isCurrent = () => useReadAloudStore.getState().playback === playback;
  for (const utterance of utterances) {
    utterance.onerror = () => {
      if (isCurrent()) stopSpeaking();
    };
  }
  const lastUtterance = utterances.at(-1);
  if (lastUtterance) {
    lastUtterance.onend = () => {
      if (isCurrent()) useReadAloudStore.setState({ playback: null });
    };
  }
  useReadAloudStore.setState({ playback });
  const speakAll = () => {
    if (isCurrent()) for (const utterance of utterances) synth.speak(utterance);
  };
  // WebKit drops a speak() issued in the same task as the cancel() before it.
  if (wasPlaying) setTimeout(speakAll, 0);
  else speakAll();
}

export function stopSpeaking(): void {
  if (!isReadAloudSupported()) return;
  useReadAloudStore.setState({ playback: null });
  window.speechSynthesis.cancel();
}

export function stopSpeakingMessage(threadKey: string, messageId: string): void {
  const playback = useReadAloudStore.getState().playback;
  if (playback?.threadKey === threadKey && playback.messageId === messageId) stopSpeaking();
}

export function stopSpeakingInThread(threadKey: string): void {
  if (useReadAloudStore.getState().playback?.threadKey === threadKey) stopSpeaking();
}

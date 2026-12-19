import { describe, expect, it } from "vite-plus/test";

import { appBoxForKeyboardOverlay } from "./visibleViewport";

describe("appBoxForKeyboardOverlay", () => {
  it.each([
    {
      name: "a full-height visible area",
      measure: { pageHeight: 1656, visibleHeight: 1656, visibleTop: 0, scale: 1 },
      box: undefined,
    },
    {
      name: "a keyboard over the page",
      measure: { pageHeight: 1656, visibleHeight: 1330, visibleTop: 0, scale: 1 },
      box: { height: 1330, top: 0 },
    },
    {
      name: "a keyboard with the visible area panned",
      measure: { pageHeight: 1656, visibleHeight: 1330, visibleTop: 325, scale: 1 },
      box: { height: 1330, top: 325 },
    },
    {
      name: "a pinch zoom",
      measure: { pageHeight: 1656, visibleHeight: 828, visibleTop: 0, scale: 2 },
      box: undefined,
    },
    {
      name: "a keyboard over a zoomed page",
      measure: { pageHeight: 1656, visibleHeight: 665, visibleTop: 400, scale: 2 },
      box: { height: 1330, top: 0 },
    },
    {
      name: "a 100px gap",
      measure: { pageHeight: 1656, visibleHeight: 1556, visibleTop: 0, scale: 1 },
      box: undefined,
    },
  ])("$name", ({ measure, box }) => {
    expect(appBoxForKeyboardOverlay(measure)).toEqual(box);
  });
});

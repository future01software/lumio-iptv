import { useEffect, useRef } from "react";
import { DeviceEventEmitter } from "react-native";
import { IS_ANDROID_TV } from "@/src/tv/tv-size";

export type TvKey = "up" | "down" | "left" | "right" | "select" | "playPause" | "rewind" | "fastForward" | "stop" | "next" | "previous" | "info" | "menu";
type Handler = (key: TvKey, repeat: boolean) => void;

// React Native reports the remote's keys on Android as "onHWKeyEvent": one event per press,
// repeat and release (eventKeyAction 0 = down, 1 = up).
const handlers = new Set<Handler>();
/** When each key last went down. A release can be missed: it goes to whatever opened meanwhile. */
const downAt = new Map<string, number>();
const REPEAT_MS = 700;

// Holding OK. React Native only has long presses for fingers: with the remote it presses the
// item when the key is let go, however long that takes.
let okHold: (() => void) | null = null;
let okTimer: ReturnType<typeof setTimeout> | null = null;
let okUsed = false;
const HOLD_MS = 600;
function okHeld() {
  if (okTimer) clearTimeout(okTimer);
  okTimer = null;
  if (!okHold || okUsed) return;
  okUsed = true;
  okHold();
}

if (IS_ANDROID_TV) {
  DeviceEventEmitter.addListener("onHWKeyEvent", (e: { eventType?: string; eventKeyAction?: number }) => {
    const key = e?.eventType;
    if (!key) return;
    if (e.eventKeyAction === 1) {
      downAt.delete(key);
      if (key === "select" && okTimer) clearTimeout(okTimer);
    }
    if (e.eventKeyAction !== 0) return;
    const now = Date.now();
    const repeat = now - (downAt.get(key) ?? 0) < REPEAT_MS;
    downAt.set(key, now);
    if (key === "select") {
      if (repeat) okHeld();
      else {
        okUsed = false;
        if (okTimer) clearTimeout(okTimer);
        okTimer = okHold ? setTimeout(okHeld, HOLD_MS) : null;
      }
    }
    // A copy: what a key opens must not get that same press.
    for (const h of [...handlers]) h(key as TvKey, repeat);
  });
}

/**
 * Android TV: holding OK on a focused item calls `onHold` instead of pressing it. Call
 * `focus` and `blur` with the item's focus, and skip its press when `used`.
 */
export function useOkHold(onHold: (() => void) | undefined) {
  const latest = useRef(onHold);
  latest.current = onHold;
  const own = useRef(() => latest.current?.()).current;
  useEffect(() => () => { if (okHold === own) okHold = null; }, [own]);
  const has = !!onHold;
  return {
    focus: () => { if (IS_ANDROID_TV) okHold = has ? own : null; },
    blur: () => { if (okHold === own) okHold = null; },
    /** True when this press is the end of a hold. */
    used: () => IS_ANDROID_TV && has && okUsed,
  };
}

/** Android TV: every press of the remote while the component is shown. Nothing elsewhere. */
export function useTvKeys(handler: Handler) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    if (!IS_ANDROID_TV) return;
    const h: Handler = (k, r) => latest.current(k, r);
    handlers.add(h);
    return () => { handlers.delete(h); };
  }, []);
}

import { useCallback, useEffect, useMemo, useState } from "react";
import { IS_ANDROID_TV } from "@/src/tv/tv-size";

const FIRST = 240;
const STEP = 480;
/** Between the visible rows and each one below the screen that follows: a key press fits in. */
const REST_MS = 140;

/**
 * Android TV: a FlashList works out a place for every item as soon as it gets them, which with
 * thousands of channels or films held a TV box up for most of a second. It gets the first ones
 * and more while the remote moves down. Elsewhere the list is passed on whole.
 *
 * `key` names what is listed (category, search): a new one starts from the top again, with only
 * the `look` items that fit on the screen for a moment, so that they appear sooner.
 */
export function useGrowing<T>(list: T[], key: string, look: number) {
  const [grown, setGrown] = useState({ key, count: look });
  const count = grown.key === key ? grown.count : look;
  const rows = useMemo(() => (IS_ANDROID_TV && list.length > count ? list.slice(0, count) : list), [list, count]);
  const waiting = IS_ANDROID_TV && count < FIRST && list.length > count;
  useEffect(() => {
    if (!waiting) return;
    const next = count >= look * 1.6 ? FIRST : count + Math.ceil(look / 3);
    const t = setTimeout(() => setGrown((g) => (g.key === key && g.count >= next ? g : { key, count: next })), REST_MS);
    return () => clearTimeout(t);
  }, [waiting, key, count, look]);
  const more = useCallback(() => setGrown((g) => ({ key, count: (g.key === key ? Math.max(g.count, FIRST) : FIRST) + STEP })), [key]);
  /** Makes sure the item at `index` is among the rows. */
  const upTo = useCallback((index: number) => setGrown((g) => {
    const now = g.key === key ? g.count : look;
    return index + 60 < now ? g : { key, count: index + STEP };
  }), [key, look]);
  return { rows, more: IS_ANDROID_TV && list.length > count && !waiting ? more : undefined, upTo };
}

import { useCallback, useMemo, useState } from "react";
import { IS_ANDROID_TV } from "@/src/tv/tv-size";

const FIRST = 240;
const STEP = 480;

/**
 * Android TV: a FlashList works out a place for every item as soon as it gets them, which with
 * thousands of channels or films held a TV box up for most of a second. It gets the first ones
 * and more while the remote moves down. Elsewhere the list is passed on whole.
 *
 * `key` names what is listed (category, search): a new one starts from the top again.
 */
export function useGrowing<T>(list: T[], key: string) {
  const [grown, setGrown] = useState({ key, count: FIRST });
  const count = grown.key === key ? grown.count : FIRST;
  const rows = useMemo(() => (IS_ANDROID_TV && list.length > count ? list.slice(0, count) : list), [list, count]);
  const more = useCallback(() => setGrown((g) => ({ key, count: (g.key === key ? g.count : FIRST) + STEP })), [key]);
  /** Makes sure the item at `index` is among the rows. */
  const upTo = useCallback((index: number) => setGrown((g) => {
    const now = g.key === key ? g.count : FIRST;
    return index + 60 < now ? g : { key, count: index + STEP };
  }), [key]);
  return { rows, more: IS_ANDROID_TV && list.length > count ? more : undefined, upTo };
}

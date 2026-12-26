import type { RefObject } from "react";
import { IS_ANDROID_TV } from "@/src/tv/tv-size";

/**
 * Android TV: glides a FlashList so that the row with the cursor sits in the middle. Left to
 * itself Android waits until the cursor reaches the edge and then jumps half a page.
 */
export function centreOn(list: RefObject<any>, index: number) {
  if (!IS_ANDROID_TV) return;
  const row = list.current?.getLayout?.(index);
  const height = list.current?.getWindowSize?.().height;
  if (!row || !height) return;
  const top = list.current.getFirstItemOffset?.() ?? 0;
  list.current.scrollToOffset({ offset: Math.max(0, top + row.y - (height - row.height) / 2), animated: true });
}

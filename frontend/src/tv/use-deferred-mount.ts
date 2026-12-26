import { useEffect, useState } from "react";
import { IS_TIZEN } from "@/src/tv/is-tizen";

/**
 * False on a screen's first frame on a Samsung TV, true everywhere else. Building a poster
 * grid or the channel list takes the TV over a second; this lets the screen itself show first.
 */
export function useDeferredMount(delayMs = 40): boolean {
  const [ready, setReady] = useState(!IS_TIZEN);
  useEffect(() => {
    if (ready) return;
    const t = setTimeout(() => setReady(true), delayMs);
    return () => clearTimeout(t);
  }, [ready, delayMs]);
  return ready;
}

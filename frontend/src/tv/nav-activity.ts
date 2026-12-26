import { useEffect, useState } from "react";
import { IS_TIZEN } from "@/src/tv/is-tizen";

// While a remote button is held down, lists run past dozens of pictures nobody gets to see.
// Loading and decoding them is what the TV has least time for, so they wait for the release.

const IDLE_MS = 160;
const waiting = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

/** Called for every repeat of a held direction key. */
export function noteHeldKey() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    const ready = Array.from(waiting);
    waiting.clear();
    ready.forEach((show) => show());
  }, IDLE_MS);
}

/** Whether a picture may load now. Always true outside the Samsung TV build. */
export function useArtworkAllowed(): boolean {
  const [allowed, setAllowed] = useState(!IS_TIZEN || timer === null);
  useEffect(() => {
    if (allowed) return;
    if (timer === null) return setAllowed(true);
    const show = () => setAllowed(true);
    waiting.add(show);
    return () => {
      waiting.delete(show);
    };
  }, [allowed]);
  return allowed;
}

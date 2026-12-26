import { useEffect, useRef } from "react";
import { IS_TIZEN } from "@/src/tv/is-tizen";
import { focusControl } from "@/src/tv/spatial-nav";

// Samsung TV: things opened inside a screen (an option list, a small form) that Back should
// close before it leaves the screen itself.
const open: (() => boolean)[] = [];

/** Closes the newest opened part, if there is one. */
export function closeOpenPart(): boolean {
  for (let i = open.length - 1; i >= 0; i--) if (open[i]()) return true;
  return false;
}

/**
 * While `isOpen`, Back calls `close` and the cursor returns to the first control. Attach the
 * returned ref to the element holding the open part; a screen hidden behind another one
 * doesn't answer.
 */
export function useBackCloses(isOpen: boolean, close: () => void) {
  const box = useRef<any>(null);
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!IS_TIZEN || !isOpen) return;
    const fn = () => {
      const el = box.current as HTMLElement | null;
      if (!el || el.offsetParent === null || el.closest('[aria-hidden="true"]')) return false;
      latest.current();
      focusFirst(el);
      return true;
    };
    open.push(fn);
    return () => { open.splice(open.indexOf(fn), 1); };
  }, [isOpen]);
  return box;
}

/** Puts the cursor on the first control in `el` (the row that opened the part). */
export function focusFirst(el: HTMLElement | null) {
  const first = IS_TIZEN ? el?.querySelector<HTMLElement>('[tabindex="0"]') : null;
  if (first) focusControl(first);
}

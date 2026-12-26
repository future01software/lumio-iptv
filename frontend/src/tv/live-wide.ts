import { useEffect, useRef, type RefObject } from "react";
import { IS_TIZEN } from "@/src/tv/is-tizen";
import { focusControl } from "@/src/tv/spatial-nav";

// Samsung TV, Live TV: while the cursor is in the guide it has the whole screen; going back to
// the categories brings them and the side menu in from the left. Only the position of finished
// layers changes (see `data-tvlivewide` in TV_LIST_CSS), so nothing is laid out or drawn again.

const ATTR = "data-tvlivewide";
const setWide = (on: boolean) => document.documentElement.toggleAttribute(ATTR, on);

/**
 * `box` holds the categories and the guide, the guide being marked `data-tvwide`. Each new
 * `visit` (coming back from a channel) opens the guide with the cursor on its channel list.
 */
export function useLiveWide(active: boolean, box: RefObject<any>, visit: number) {
  const handled = useRef(0);
  useEffect(() => {
    const el = box.current as HTMLElement | null;
    if (!IS_TIZEN || !active || !el) return;
    // The router clips screens to the area beside the side menu.
    const clipping: HTMLElement[] = [];
    for (let p = el.parentElement; p && p.id !== "tv-tabs"; p = p.parentElement) {
      if (getComputedStyle(p).overflowX !== "visible") clipping.push(p);
    }
    clipping.forEach((p) => p.style.setProperty("overflow", "visible", "important"));

    let arriving: ReturnType<typeof setInterval> | null = null;
    const arrived = () => {
      if (arriving) clearInterval(arriving);
      arriving = null;
    };
    const follow = () => {
      const a = document.activeElement;
      if (arriving || !a) return;
      if (a.closest("[data-tvwide]")) setWide(true);
      else if (a.closest("[data-tvside]") || a.closest('[data-testid^="rail-"]')) setWide(false);
    };
    if (visit !== handled.current) {
      handled.current = visit;
      setWide(true);
      const until = Date.now() + 4000;
      const step = () => {
        const list = el.querySelector<HTMLElement>("[data-tvwide] [data-tvlist]");
        if (!list && Date.now() < until) return;
        arrived();
        if (list) focusControl(list);
        follow();
      };
      arriving = setInterval(step, 40);
      step();
    } else follow();
    document.addEventListener("focusin", follow);
    return () => {
      arrived();
      document.removeEventListener("focusin", follow);
      clipping.forEach((p) => p.style.removeProperty("overflow"));
      setWide(false);
    };
  }, [active, box, visit]);
}

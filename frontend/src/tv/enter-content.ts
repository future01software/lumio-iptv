import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { IS_ANDROID_TV } from "@/src/tv/tv-size";

// Android TV: OK in the left column moves the remote into the content beside it, like
// enterContent() on the Samsung TV. A view can only ask for the focus through
// hasTVPreferredFocus, so the first item of that screen gets it for a moment.
const useEnter = create<{ scope: string | null }>(() => ({ scope: null }));
let start: ReturnType<typeof setTimeout> | null = null;
let stop: ReturnType<typeof setTimeout> | null = null;

/** `scope` names the screen: the other tabs stay mounted behind it. */
export function enterFrom(scope: string | undefined, afterMs = 250) {
  if (!IS_ANDROID_TV || !scope) return;
  if (start) clearTimeout(start);
  if (stop) clearTimeout(stop);
  useEnter.setState({ scope: null });
  // The chosen category's content is drawn first.
  start = setTimeout(() => useEnter.setState({ scope }), afterMs);
  stop = setTimeout(() => useEnter.setState({ scope: null }), afterMs + 750);
}

/** For the hasTVPreferredFocus of the item that is entered first. */
export const useEntered = (scope: string, first: boolean) => useEnter((s) => first && s.scope === scope);

export function useOnEnter(scope: string, run: () => void) {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => useEnter.subscribe((s, before) => { if (s.scope === scope && before.scope !== scope) latest.current(); }), [scope]);
}

// Coming back to the left column lands on whichever item is level with the content; the open
// one takes the focus from it, as on the Samsung TV.
const useReturn = create<{ scope: string | null }>(() => ({ scope: null }));
let done: ReturnType<typeof setTimeout> | null = null;
/** `waitMs`: a screen opened for the first time may take a while to draw its column. */
export function returnToOpen(scope: string | undefined, waitMs = 300) {
  if (!IS_ANDROID_TV || !scope) return;
  if (done) clearTimeout(done);
  useReturn.setState({ scope });
  done = setTimeout(() => useReturn.setState({ scope: null }), waitMs);
}
/** The open item has the focus, or the viewer went elsewhere meanwhile. */
export function endReturn() {
  if (!useReturn.getState().scope) return;
  if (done) clearTimeout(done);
  useReturn.setState({ scope: null });
}
export function useReturned(scope: string | undefined, open: boolean) {
  const wanted = useReturn((s) => open && !!scope && s.scope === scope);
  // A view can't take the focus before it is on the screen: ask again just after.
  const [shown, setShown] = useState(!wanted);
  useEffect(() => {
    if (shown) return;
    const t = setTimeout(() => setShown(true), 60);
    return () => clearTimeout(t);
  }, [shown]);
  return wanted && shown;
}

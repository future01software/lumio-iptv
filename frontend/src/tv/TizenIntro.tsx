import { useEffect, useRef } from "react";

const MIN_VISIBLE_MS = 1100;
/** Lets the first screen finish its heavy mount, so the zoom doesn't reveal a half-drawn page. */
const SETTLE_MS = 150;
const EXIT_MS = 850; // the exit in tizen/intro.html

/** Plays the exit of the opening animation that tizen/intro.html put on screen. */
export function TizenIntro({ isAppReady, onFinish }: { isAppReady: boolean; onFinish: () => void }) {
  const finish = useRef(onFinish);
  finish.current = onFinish;

  useEffect(() => {
    const el = document.getElementById("lumio-intro");
    const done = () => {
      performance.mark("lumio-shown");
      el?.remove();
      finish.current();
    };
    if (!el) return done();
    // Whatever happens, never leave the overlay up.
    if (!isAppReady) {
      const guard = setTimeout(done, 12000);
      return () => clearTimeout(guard);
    }
    performance.mark("lumio-ready");
    let end: ReturnType<typeof setTimeout>;
    const start = setTimeout(() => {
      performance.mark("lumio-exit");
      el.classList.add("out");
      end = setTimeout(done, EXIT_MS);
    }, Math.max(SETTLE_MS, MIN_VISIBLE_MS - performance.now()));
    return () => {
      clearTimeout(start);
      clearTimeout(end);
    };
  }, [isAppReady]);
  return null;
}

import { useEffect, useRef } from "react";
import { IS_TIZEN } from "@/src/tv/is-tizen";

const HOLD_MS = 600;

/**
 * Samsung TV: react-native-web has no long press for keys, it presses the card at once.
 * Put the returned ref on a view around the card: a short OK clicks it when let go, holding
 * OK calls `onHold`.
 */
export function useHoldOk(onHold: () => void) {
  const ref = useRef<any>(null);
  const latest = useRef(onHold);
  latest.current = onHold;
  useEffect(() => {
    const el = ref.current as HTMLElement | null;
    if (!IS_TIZEN || !el) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const cancel = () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      e.stopPropagation();
      if (e.type === "keydown") {
        if (e.repeat) return;
        cancel();
        timer = setTimeout(() => {
          timer = null;
          latest.current();
        }, HOLD_MS);
      } else if (timer) {
        cancel();
        (e.target as HTMLElement).click();
      }
    };
    el.addEventListener("keydown", onKey, true);
    el.addEventListener("keyup", onKey, true);
    el.addEventListener("blur", cancel, true);
    return () => {
      cancel();
      el.removeEventListener("keydown", onKey, true);
      el.removeEventListener("keyup", onKey, true);
      el.removeEventListener("blur", cancel, true);
    };
  }, []);
  return ref;
}

import { useEffect, useRef, useState } from "react";
import { DeviceEventEmitter, findNodeHandle, type View } from "react-native";
import { IS_ANDROID_TV } from "@/src/tv/tv-size";

// Android TV: Left on the first item of a row goes to the navigation rail. Left to itself Android
// took a card of another row wherever the rail has no button at that height, and pulled the page
// along. nextFocusLeft can't name the rail: a scroll view only lets the focus out when it has
// nothing else inside. So the item keeps the focus and the rail asks for it.
let enterRail: (() => void) | null = null;
let onLeft: (() => void) | null = null;
if (IS_ANDROID_TV) {
  DeviceEventEmitter.addListener("onHWKeyEvent", (e: { eventType?: string; eventKeyAction?: number }) => {
    if (e?.eventType === "left" && e.eventKeyAction === 0) onLeft?.();
  });
}

/** Set by the rail: puts the focus on the open tab's button. */
export const setRailEntry = (enter: () => void) => { enterRail = enter; };

/** Spread on the item; `first` in its row. */
export function useLeftToRail(first: boolean, focused: boolean): any {
  const ref = useRef<View>(null);
  const [tag, setTag] = useState<number | null>(null);
  useEffect(() => {
    if (!IS_ANDROID_TV || !first || !focused) return;
    setTag(findNodeHandle(ref.current));
    const go = () => enterRail?.();
    onLeft = go;
    return () => { if (onLeft === go) onLeft = null; };
  }, [first, focused]);
  return IS_ANDROID_TV && first ? { ref, nextFocusLeft: tag ?? undefined } : null;
}

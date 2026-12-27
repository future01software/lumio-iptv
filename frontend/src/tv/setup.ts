// Samsung TV start-up: remote control keys, the Back button and visible focus.
// Imported first by app/_layout.tsx; does nothing in the other builds.

import { closeOpenPart } from "@/src/tv/back-first";
import { TV_LIST_CSS } from "@/src/tv/list-engine";
import { installInstantHistory } from "@/src/tv/instant-history";
import { Alert, BackHandler, Platform, ToastAndroid } from "react-native";
import { router } from "expo-router";
import { useTheme } from "@/src/store/theme-store";
import { ROW_TONE } from "@/src/theme/focus";
import { fillTone, withAlpha } from "@/src/utils/color";
import { IS_TIZEN } from "@/src/tv/is-tizen";
import { leavePane, startSpatialNav } from "@/src/tv/spatial-nav";

type BackFn = () => boolean | null | undefined;
const backStack: BackFn[] = [];
const BACK_KEY = 10009;

const app = () => (window as any).tizen?.application?.getCurrentApplication?.();

/** Short message at the bottom of the screen (ToastAndroid's role). */
export function tvToast(text: string) {
  if (Platform.OS === "android") return ToastAndroid.show(text, ToastAndroid.SHORT);
  if (Platform.OS !== "web") return Alert.alert(text);
  const el = document.createElement("div");
  el.textContent = text;
  el.style.cssText =
    "position:fixed;left:50%;bottom:64px;transform:translateX(-50%);padding:14px 26px;border-radius:28px;background:rgba(30,30,30,.95);color:#fff;font:600 22px sans-serif;z-index:99999";
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2000);
}

// One press is one step. A held button repeats, and a second press made while the TV is still
// drawing the previous screen would otherwise take the viewer two screens back.
let backReadyAt = 0;
function acceptBack(e: KeyboardEvent): boolean {
  if (e.repeat || e.timeStamp < backReadyAt) return false;
  backReadyAt = Infinity;
  const ready = () => { if (backReadyAt === Infinity) backReadyAt = performance.now(); };
  setTimeout(() => requestAnimationFrame(ready), 60);
  setTimeout(ready, 1500); // in case nothing is drawn
  return true;
}

function goBack() {
  // An open pop-up is always on top, so it closes before any screen gets the key.
  if (document.querySelector('[aria-modal="true"]')) {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    document.dispatchEvent(new KeyboardEvent("keyup", { key: "Escape", bubbles: true }));
    return;
  }
  if (closeOpenPart() || leavePane()) return;
  for (let i = backStack.length - 1; i >= 0; i--) if (backStack[i]()) return;
  if (router.canGoBack()) router.back();
  // Leaving the app is the main screen's job (it asks for a second press).
  else router.replace("/");
}

if (IS_TIZEN && typeof window !== "undefined") {
  installInstantHistory();
  // react-native-web stubs BackHandler; give it the same contract as Android, newest
  // listener first, so the screens' existing Back handling works with the TV remote.
  BackHandler.addEventListener = ((_event: string, fn: BackFn) => {
    backStack.push(fn);
    return {
      remove: () => {
        const i = backStack.lastIndexOf(fn);
        if (i >= 0) backStack.splice(i, 1);
      },
    };
  }) as any;
  BackHandler.exitApp = () => app()?.exit();

  window.addEventListener("keydown", (e) => {
    if (e.keyCode !== BACK_KEY && !(process.env.NODE_ENV !== "production" && e.key === "F9")) return;
    e.preventDefault();
    if (acceptBack(e)) goBack();
  }, true); // capture: react-native-web text fields swallow key events, Back included
  // Focus: small controls grow a little, wide rows light up (classes set in
  // spatial-nav.ts). No frames: the white borders the screens use elsewhere are hidden.
  // Small round choices (avatars, colours) grow more and the ones around them dim.
  const css = document.createElement("style");
  css.textContent = `
    *:focus { outline: none !important; }
    [data-tvmark] { border-color: transparent !important; }
    [data-tvmark="grow"] { transform: scale(1.08) !important; z-index: 2; }
    [data-tvmark="grow"]:not([data-tvfilled]) { background-color: var(--tv-fill) !important; }
    [data-tvmark="grow"] [dir] { color: #fff !important; }
    [data-tvmark="wash"]:not([data-tvfilled]), [data-tvmark="lit"] { background-color: var(--tv-row) !important; }
    [data-tvmark="grow"][data-tvfilled], [data-tvmark="wash"][data-tvfilled] { box-shadow: inset 0 0 0 200px rgba(255,255,255,0.2) !important; }
    [data-tvmark="icon"] { border-radius: 50% !important; background-color: var(--tv-fill) !important; box-shadow: 0 0 0 9px var(--tv-fill) !important; }
    [data-tvmark="card"] { transform: scale(1.08) !important; z-index: 2; }
    [data-tvmark="pick"] { transform: scale(1.3) !important; z-index: 2; }
    [data-tvown] > * { transition: transform 160ms ease-out; }
    [data-tvmark="own"] > * { transform: scale(1.18) !important; }
    [data-tvdim] > * { transition: opacity 160ms; }
    [data-tvdim]:focus-within > * { opacity: 0.4; }
    [data-tvdim]:focus-within > [data-tvmark], [data-tvdim]:focus-within > [data-tvdimself]:focus-within { opacity: 1; }
    /* The menu on the left marks its own row with the accent colour. */
    #tv-rail [data-tvmark] { box-shadow: none !important; transform: none !important; }
    /* Tabs behind the open one stay mounted; don't lay out or paint them. */
    [style*="z-index: -1"] > [aria-hidden="true"] { content-visibility: hidden; }
    /* Blur is two thirds of the drawing time on these TVs: show artwork dimmed instead,
       and give the player's glass panels a plain dark background. */
    img[style*="blur("] { filter: none !important; opacity: 0.5 !important; }
    [style*="backdrop-filter"] { -webkit-backdrop-filter: none !important; backdrop-filter: none !important; background-color: rgba(10,10,10,0.95) !important; }
    ::-webkit-scrollbar { display: none; }` + TV_LIST_CSS;
  document.head.appendChild(css);
  // The tones of the chosen thing (src/theme/focus.ts) in the accent colour of the settings.
  const paint = (accent: string) => {
    document.documentElement.style.setProperty("--tv-fill", fillTone(accent));
    document.documentElement.style.setProperty("--tv-row", withAlpha(accent, ROW_TONE));
  };
  paint(useTheme.getState().accentColor);
  useTheme.subscribe((s) => paint(s.accentColor));
  startSpatialNav();
}

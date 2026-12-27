import { useTheme } from "@/src/store/theme-store";
import { ON_TV } from "@/src/tv/tv-size";
import { fillTone, withAlpha } from "@/src/utils/color";

// How the chosen thing looks, the same in every part of every build: one even tone of the
// accent colour, never half of it. Buttons and tiles are filled with it (here), rows get a
// darker tone (here and components/RowLight.tsx), pictures keep their colours and get a line
// of it around them (FocusFrame in components/PosterArt.tsx).
// The Samsung build draws the same with CSS (src/tv/setup.ts, TV_LIST_CSS).

const accent = () => useTheme.getState().accentColor;

/** Tone of a chosen row. */
export const ROW_TONE = 0.5;

/** Buttons and chips: they also grow a little. `filled`: already in the accent colour, so lighter. */
export const focusGrow = (filled = false): any => ({
  transform: [{ scale: 1.08 }],
  borderColor: "transparent",
  ...(filled ? { boxShadow: "inset 0 0 0 200px rgba(255,255,255,0.2)" } : { backgroundColor: fillTone(accent()) }),
});

/** Wide rows and tiles: no growth, they would run into their neighbours. */
export const focusWash = (): any => ({ borderColor: "transparent", backgroundColor: withAlpha(accent(), ROW_TONE) });

/** The open one of several chips. On a TV it is pale, so the one under the remote stands out. */
export const chosenChip = (color = accent()): any => (ON_TV ? { backgroundColor: withAlpha(color, 0.3), borderColor: "transparent" } : { backgroundColor: fillTone(color), borderColor: fillTone(color) });
export const focusChip = (chosen: boolean) => focusGrow(chosen && !ON_TV);

// How the chosen control looks, the same in every build: it grows a little and lights up.
// No frames. The Samsung build draws the same with CSS (src/tv/setup.ts).

/** Buttons and chips, whatever colour they are filled with. */
export const focusGrow = { transform: [{ scale: 1.08 }], borderColor: "transparent", boxShadow: "inset 0 0 0 200px rgba(255,255,255,0.2)" } as const;
/** Wide rows and tiles: no growth, they would run into their neighbours. */
export const focusWash = { borderColor: "transparent", boxShadow: "inset 0 0 0 1000px rgba(255,255,255,0.16)" } as const;

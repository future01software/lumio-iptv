import { IS_TIZEN } from "@/src/tv/is-tizen";

/** Samsung TV counterpart of hasTVPreferredFocus: where src/tv/spatial-nav.ts starts. */
export const tvFocus = (on: boolean): any => (IS_TIZEN && on ? { dataSet: { tvfocus: "1" } } : null);

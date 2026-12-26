import { IS_TIZEN } from "@/src/tv/is-tizen";

/** `aspectRatio` for full-width boxes whose content is absolutely filled. TVs up to 2022 lack the CSS property. */
export const ratioBox = (ratio: number): any =>
  IS_TIZEN ? { height: 0, paddingTop: `${100 / ratio}%` } : { aspectRatio: ratio };

/** Goes on the artwork inside a ratioBox: "100%" of that box's zero height would be nothing. */
export const ratioFill: any = IS_TIZEN ? { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } : null;

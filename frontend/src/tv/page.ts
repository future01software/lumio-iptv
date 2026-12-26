import { IS_TIZEN } from "@/src/tv/is-tizen";

/** Samsung TV: room around the header of a full-screen page (TVs crop the edges). */
export const tvHeader = IS_TIZEN ? { paddingTop: 36, paddingHorizontal: 48, paddingBottom: 20, borderBottomWidth: 0 } : null;
export const tvTitle = IS_TIZEN ? { fontSize: 30 } : null;
/** The same side margin for the content below it. */
export const tvContent = IS_TIZEN ? { paddingHorizontal: 48 } : null;

/** Dataset markers; nothing in the other builds. See src/tv/spatial-nav.ts. */
export const tvData = (marks: Record<string, string>): any => (IS_TIZEN ? { dataSet: marks } : null);

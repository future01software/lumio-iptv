import { isNativeTVSync } from "@/src/utils/form-factor";
import { IS_TIZEN } from "@/src/tv/is-tizen";

// Text sizes for reading from the couch, shared by Samsung TV and Android TV.

export const IS_ANDROID_TV = !IS_TIZEN && isNativeTVSync();
/** Any TV. Computers, phones and tablets are not. */
export const ON_TV = IS_TIZEN || IS_ANDROID_TV;

/** Android TV text is already enlarged by this much (TV_TEXT_BOOST in TvScale.kt). */
const ANDROID_BOOST = 1.12;

/** A font size: `tv` as seen on a TV, `other` everywhere else. */
export const tvText = (tv: number, other: number) => (IS_TIZEN ? tv : IS_ANDROID_TV ? Math.round(tv / ANDROID_BOOST) : other);

/** The `font` tokens on Android TV; unchanged elsewhere. */
export const androidTvFont = <T extends { sm: number; base: number; lg: number; xl: number }>(font: T): T =>
  IS_ANDROID_TV ? { ...font, sm: tvText(17, font.sm), base: tvText(19, font.base), lg: tvText(22, font.lg), xl: tvText(27, font.xl) } : font;

/** A length that is larger on a TV. */
export const tvSize = (tv: number, other: number) => (ON_TV ? tv : other);

/** Capitals. toLocaleUpperCase takes ~18 ms per call on an Android TV box; only i and ı need care. */
export function upper(text: string, locale = "tr"): string {
  return (locale === "tr" ? text.replace(/i/g, "İ").replace(/ı/g, "I") : text).toUpperCase();
}

/** "#RRGGBB" + alpha (0–1) → "rgba(...)". Non-hex input is returned unchanged. */
export function withAlpha(hex: string, alpha: number) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** The colour as a ground for white text: light ones (gold, lime, turquoise) are darkened until it reads. */
export function fillTone(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const light = (k: number) =>
    [(n >> 16) & 255, (n >> 8) & 255, n & 255]
      .map((v) => (v * k) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  let k = 1;
  while (k > 0.4 && 1.05 / (light(k) + 0.05) < 3) k -= 0.02; // 3:1, the least for large and bold text
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * k).toString(16).padStart(2, "0")).join("")}`;
}

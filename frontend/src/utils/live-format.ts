// Live stream container (Settings > Canlı yayın formatı). Xtream panels serve the same
// channel as an HLS playlist (.m3u8) or as one continuous MPEG-TS stream (.ts); on some
// providers the TS stream stalls less. Applied when a live URL is played, so a setting
// change needs no playlist reload.

import type { LiveFormat } from "@/src/store/player-settings-store";

const XTREAM_LIVE = /^(.*\/live\/[^/]+\/[^/]+\/[^/?#]+)\.(m3u8|ts)(\?[^#]*)?$/i;

/** The same live URL in the chosen container. Other URLs come back unchanged. */
export function withLiveFormat(rawUrl: string, format: LiveFormat): string {
  const url = String(rawUrl || "");
  if (!url) return url;
  // Desktop: backend play token. The backend picks the extension from `fmt`.
  if (url.includes("/api/play/")) {
    const [base, query = ""] = url.split("?");
    const params = query.split("&").filter((p) => p && !p.startsWith("fmt="));
    if (format === "ts") params.push("fmt=ts");
    return params.length ? `${base}?${params.join("&")}` : base;
  }
  const m = url.match(XTREAM_LIVE);
  if (m) return `${m[1]}.${format === "ts" ? "ts" : "m3u8"}${m[3] || ""}`;
  return url;
}

/** True for a live MPEG-TS stream (played with mpegts.js on desktop, not hls.js). */
export function isTsStream(url: string): boolean {
  return /[?&]fmt=ts(&|$)/.test(url) || /\.ts(\?|$)/i.test(url);
}

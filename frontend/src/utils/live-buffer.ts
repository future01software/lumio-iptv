import type { BufferSize } from "@/src/store/player-settings-store";

// liveSyncDurationCount = how many segments behind the live edge to sit. IPTV
// streams aren't LL-HLS, so hugging the edge (lowLatencyMode) just leaves no
// cushion and stutters; 3-4 segments back is what keeps playback smooth.
//
// maxBufferLength is deliberately deep for live: some providers publish segments
// in bursts (two at once) and drop old ones from a short window just as fast. With
// only ~18s buffered, the player hadn't fetched a segment yet when it left the
// playlist, leaving a 10s hole: a freeze, then a skip, about once a minute.
//
// Some providers also publish faster than real time (measured: ~1.17x), so a
// player at 1x drifts further behind and content has to go eventually.
// liveMaxLatencyDurationCount makes that one clean jump back to the live sync
// point, well before the drift would outrun the buffer and open holes again
// (holes need latency > maxBufferLength + playlist window).
const HLS_BUFFER_PRESETS = {
  small: { backBufferLength: 12, maxBufferLength: 45, maxMaxBufferLength: 60, liveSyncDurationCount: 3, liveMaxLatencyDurationCount: 7 },
  normal: { backBufferLength: 30, maxBufferLength: 90, maxMaxBufferLength: 120, liveSyncDurationCount: 3, liveMaxLatencyDurationCount: 10 },
  // "Kesintisiz": play ~45 s behind the live edge. Some providers publish nothing for
  // 12-15 s at a time (measured on a real account); starting this far back keeps that
  // much video in hand. Seconds, not segment counts (hls.js rejects mixing the two).
  large: { backBufferLength: 60, maxBufferLength: 150, maxMaxBufferLength: 180, maxBufferSize: 120 * 1000 * 1000, liveSyncDuration: 45, liveMaxLatencyDuration: 120 },
} as const;

// "Özel" playback mode: the user picks how many seconds of video to keep in hand.
// Each engine gets the closest equivalent of that reserve.
export function hlsBufferConfig(size: BufferSize, sec: number) {
  if (size !== "custom") return HLS_BUFFER_PRESETS[size];
  // Seconds, not segment counts. The live delay is still capped by the provider's
  // playlist window; hls.js clamps it.
  return {
    backBufferLength: 30,
    maxBufferLength: Math.max(60, sec * 2),
    maxMaxBufferLength: Math.max(90, sec * 2 + 30),
    maxBufferSize: (sec > 30 ? 120 : 60) * 1000 * 1000,
    liveSyncDuration: sec,
    liveMaxLatencyDuration: Math.max(sec + 30, Math.round(sec * 2.5)),
  };
}

/** Seconds a live TS stream collects before it starts (desktop mpegts.js path). */
export function tsReserveSeconds(size: BufferSize, sec: number) {
  return size === "custom" ? sec : size === "large" ? 30 : size === "normal" ? 4 : 0;
}

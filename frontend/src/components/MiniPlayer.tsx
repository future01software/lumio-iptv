import React, { useEffect, useRef } from "react";
import { View, StyleSheet, Platform } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import { createRecoveringHls, readStreamStats, type StreamStats } from "@/src/services/recoveringHls";
import { createTsPlayer } from "@/src/services/tsPlayer";
import { isTsStream } from "@/src/utils/live-format";

type Props = {
  src: string,
  isPlaying: boolean,
  /** Previews are silent; multi-view unmutes the selected tile. */
  muted?: boolean,
  onReady?: () => void,
  onError?: (err: string) => void,
  /** Web only: called every 2s with resolution/codec/fps/bitrate/buffer (null until the first frame). */
  onStats?: (stats: StreamStats | null) => void,
};

/** Android TV / native: muted expo-video preview, same role as the web <video> below. */
function NativeMiniPlayer({ src, isPlaying, muted = true, onReady, onError }: Props) {
  const player = useVideoPlayer(src || null, (p) => {
    p.muted = muted;
    p.loop = false;
    if (isPlaying) p.play();
  });

  useEffect(() => {
    const sub = player.addListener("statusChange", ({ status, error }) => {
      if (status === "readyToPlay") onReady?.();
      if (status === "error") onError?.(error?.message || "Video oynatılamadı");
    });
    return () => sub.remove();
  }, [player, onReady, onError]);

  // Switch channels in place instead of tearing the player down (one stream connection).
  const firstSrc = useRef(src);
  useEffect(() => {
    if (src === firstSrc.current) return;
    firstSrc.current = src;
    try {
      player.replace(src || null);
      if (isPlaying) player.play();
    } catch {}
  }, [src, player, isPlaying]);

  useEffect(() => {
    try { isPlaying ? player.play() : player.pause(); } catch {}
  }, [isPlaying, player]);

  useEffect(() => {
    try { player.muted = muted; } catch {}
  }, [muted, player]);

  return (
    <View style={styles.container} pointerEvents="none">
      <VideoView player={player} nativeControls={false} contentFit="contain" style={StyleSheet.absoluteFill} />
    </View>
  );
}

export default function MiniPlayer(props: Props) {
  const { src, isPlaying, muted = true, onReady, onError, onStats } = props;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const onStatsRef = useRef(onStats);
  onStatsRef.current = onStats;

  useEffect(() => {
    if (Platform.OS !== "web") return;
    onStatsRef.current?.(null);
    const id = setInterval(() => onStatsRef.current?.(readStreamStats(videoRef.current)), 2000);
    return () => clearInterval(id);
  }, [src]);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const video = videoRef.current;
    if (!video || !src) return;

    let hls: any = null;
    let cancelled = false;
    // New channel: forget the previous stream's codec/bitrate.
    delete (video as any).__lumioStats;

    async function attachSource() {
      try {
        const looksLikeDirectMedia = /\.(mp4|webm|ogg|ogv|mov|m4v|mkv|avi|flv|wmv)(\?|$)/i.test(src);
        const canNativeHls = video!.canPlayType("application/vnd.apple.mpegurl") !== "";
        const isSafariOrIOS = /iPad|iPhone|iPod/i.test(navigator.userAgent) || (/Safari/i.test(navigator.userAgent) && !/Chrome/i.test(navigator.userAgent));

        if (isTsStream(src)) {
          // Settings > Canlı yayın formatı: TS (previews are always live channels).
          const ts = await createTsPlayer({
            media: video!,
            src,
            reserveSec: 0,
            autoPlay: isPlaying,
            onStarted: () => onReady?.(),
            onFatal: (message) => onError?.(message),
          });
          if (cancelled) ts.destroy();
          else hls = ts;
        } else if (looksLikeDirectMedia || (canNativeHls && isSafariOrIOS)) {
          video!.src = src;
          video!.load();
          if (isPlaying && !cancelled) await video!.play().catch(e => console.warn(e));
          onReady?.();
        } else {
          const mod = await import("hls.js/dist/hls.js");
          // Unmounted while hls.js was loading: the cleanup already ran, so don't start a player nobody destroys.
          if (cancelled) return;
          const Hls = mod.default;
          if (!Hls.isSupported()) throw new Error("HLS not supported");
          
          hls = createRecoveringHls({
            Hls,
            media: video!,
            src,
            // Deep enough that bursty providers don't drop a segment before it's fetched;
            // see HLS_BUFFER_PRESETS in app/player.tsx.
            config: { lowLatencyMode: false, startFragPrefetch: true, maxBufferLength: 60, liveSyncDurationCount: 3, liveMaxLatencyDurationCount: 8 },
            onManifestParsed: () => {
              if (isPlaying && !cancelled) {
                video!.play().catch(e => console.warn("HLS Play error", e));
              }
              onReady?.();
            },
            onFatal: (message) => onError?.(message),
          });
        }
      } catch (err: any) {
        if (!cancelled) onError?.(err?.message || "Hata");
      }
    }

    attachSource();

    return () => {
      cancelled = true;
      try { hls?.destroy?.(); } catch {}
      try {
        video?.pause();
        video?.removeAttribute("src");
        video?.load();
      } catch {}
    };
  }, [src]); // removed isPlaying to avoid reconnecting source when pausing

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const video = videoRef.current;
    if (!video) return;
    if (isPlaying) {
      video.play().catch(e => console.warn(e));
    } else {
      video.pause();
    }
  }, [isPlaying]);

  useEffect(() => {
    if (Platform.OS !== "web" || !videoRef.current) return;
    videoRef.current.muted = muted;
  }, [muted]);

  if (Platform.OS !== "web") return <NativeMiniPlayer {...props} />;

  return (
    <View style={styles.container} pointerEvents="none">
      {React.createElement("video", {
        ref: videoRef,
        style: { width: "100%", height: "100%", objectFit: "contain", backgroundColor: "#000" },
        playsInline: true,
        controls: false,
        muted, // previews stay silent so they don't annoy the user
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000",
    overflow: "hidden",
  }
});

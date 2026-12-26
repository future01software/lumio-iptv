import React, { useEffect, useRef } from "react";
import { View, StyleSheet, Platform } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import { createRecoveringHls, readStreamStats, type StreamStats } from "@/src/services/recoveringHls";
import { createTsPlayer } from "@/src/services/tsPlayer";
import { isTsStream } from "@/src/utils/live-format";
import { IS_TIZEN } from "@/src/tv/is-tizen";
import { closeStream, offerStream, takeStream, type LiveStream } from "@/src/tv/video-handoff";
import { hlsBufferConfig, tsReserveSeconds } from "@/src/utils/live-buffer";
import { usePlayerSettings } from "@/src/store/player-settings-store";

type Props = {
  src: string,
  isPlaying: boolean,
  /** Previews are silent; multi-view unmutes the selected tile. */
  muted?: boolean,
  onReady?: () => void,
  onError?: (err: string) => void,
  /** Web only: called every 2s with resolution/codec/fps/bitrate/buffer (null until the first frame). */
  onStats?: (stats: StreamStats | null) => void,
  /** Samsung TV: set to a function that hands the running stream to the full-screen player. */
  handOver?: React.MutableRefObject<(() => boolean) | null>,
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

  // Each of these waits for Android's main thread, so only what changed is passed on.
  const sent = useRef({ player, isPlaying, muted });
  useEffect(() => {
    const was = sent.current;
    sent.current = { player, isPlaying, muted };
    if (was.player !== player) return;
    try {
      if (was.isPlaying !== isPlaying) isPlaying ? player.play() : player.pause();
      if (was.muted !== muted) player.muted = muted;
    } catch {}
  }, [isPlaying, muted, player]);

  return (
    <View style={styles.container} pointerEvents="none">
      <VideoView player={player} nativeControls={false} contentFit="contain" style={StyleSheet.absoluteFill} />
    </View>
  );
}

export default function MiniPlayer(props: Props) {
  const { src, isPlaying, muted = true, onReady, onError, onStats, handOver } = props;
  const ownRef = useRef<HTMLVideoElement | null>(null);
  /** The one playing: our own, or one taken over from the full-screen player. */
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const boxRef = useRef<any>(null);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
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
    const taken = IS_TIZEN && src ? takeStream(src) : null;
    const video = (videoRef.current = taken?.stream.video ?? ownRef.current);
    if (!video || !src) return;

    let hls: any = null;
    let cancelled = false;
    let handedOver = false;
    const link: LiveStream["link"] = taken?.stream.link ?? { onFatal: () => {} };
    link.onFatal = (message) => onError?.(message);
    if (handOver) {
      handOver.current = () => {
        if (!hls || video.readyState < 2) return false;
        handedOver = true;
        const engine = hls;
        offerStream({ src, video, link, destroy: () => engine.destroy() });
        return true;
      };
    }
    if (taken) {
      hls = taken.stream;
      ownRef.current!.style.display = "none";
      video.muted = mutedRef.current;
      taken.moveInto(boxRef.current);
      onReady?.();
      return () => {
        if (handOver) handOver.current = null;
        if (!handedOver) closeStream(taken.stream);
        if (ownRef.current) ownRef.current.style.display = "";
      };
    }
    // New channel: forget the previous stream's codec/bitrate.
    delete (video as any).__lumioStats;

    const { bufferSize, bufferSeconds } = usePlayerSettings.getState();
    const reserve = tsReserveSeconds(bufferSize, bufferSeconds);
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
            reserveSec: IS_TIZEN && reserve > 4 ? reserve : 0,
            autoPlay: isPlaying,
            onStarted: () => onReady?.(),
            onFatal: (message) => link.onFatal(message),
          });
          if (cancelled) ts.destroy();
          else hls = ts;
        } else if (looksLikeDirectMedia || (canNativeHls && isSafariOrIOS && !IS_TIZEN)) {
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
            // Samsung TV: the stream may go on in the full-screen player, so the same as there.
            config: IS_TIZEN ? { lowLatencyMode: false, startFragPrefetch: true, ...hlsBufferConfig(bufferSize, bufferSeconds) } : { lowLatencyMode: false, startFragPrefetch: true, maxBufferLength: 60, liveSyncDurationCount: 3, liveMaxLatencyDurationCount: 8 },
            onManifestParsed: () => {
              if (isPlaying && !cancelled) {
                video!.play().catch(e => console.warn("HLS Play error", e));
              }
              onReady?.();
            },
            onFatal: (message) => link.onFatal(message),
          });
        }
      } catch (err: any) {
        if (!cancelled) onError?.(err?.message || "Hata");
      }
    }

    attachSource();

    return () => {
      if (handOver) handOver.current = null;
      if (handedOver) return;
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
    <View ref={boxRef} style={styles.container} pointerEvents="none">
      {React.createElement("video", {
        ref: ownRef,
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

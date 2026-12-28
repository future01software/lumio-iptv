import { IS_TIZEN } from "@/src/tv/is-tizen";
import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import Slider from "@react-native-community/slider";

import { PlayerIconButton } from "./PlayerIconButton";
import { PlayerMoreMenu, MoreMenuAction } from "./PlayerMoreMenu";
import { BOTTOM_GRADIENT, BOTTOM_GRADIENT_TV, shadeGradient } from "./styles";
import { usePlayerSettings } from "@/src/store/player-settings-store";
import { spacing, font } from "@/src/theme/tokens";
import { clockText } from "@/src/utils/clock";
import { tvSize, tvText } from "@/src/tv/tv-size";
import { useResponsive } from "@/src/hooks/use-responsive";

type Props = {
  /** Shown on a TV, where the top bar has only the time. */
  title: string;
  isLive: boolean;
  current: number;
  duration: number;
  formatTime: (t: number) => string;
  onScrubbing: (value: number) => void;
  onScrubComplete: (value: number) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onSeekBack: () => void;
  onSeekForward: () => void;
  prevIcon: React.ComponentProps<typeof PlayerIconButton>["icon"];
  nextIcon: React.ComponentProps<typeof PlayerIconButton>["icon"];
  accentColor: string;
  onInteract: () => void;
  /** Secondary actions (channels, tracks, speed, lock, sleep, pip, info). Inline on TV/desktop, collapsed behind "more" on phones. */
  actions: MoreMenuAction[];
  collapseActions: boolean;
  moreOpen: boolean;
  onToggleMore: () => void;
  /** Desktop/web: mute button + volume slider. Omitted on native (hardware keys). */
  volume?: { value: number; muted: boolean; onChange: (v: number) => void; onToggleMute: () => void };
};

export function volumeIcon(value: number, muted: boolean) {
  if (muted || value === 0) return "volume-mute" as const;
  if (value < 0.34) return "volume-low" as const;
  if (value < 0.67) return "volume-medium" as const;
  return "volume-high" as const;
}

export function PlayerControlBar({
  title,
  isLive,
  current,
  duration,
  formatTime,
  onScrubbing,
  onScrubComplete,
  isPlaying,
  onTogglePlay,
  onSeekBack,
  onSeekForward,
  prevIcon,
  nextIcon,
  accentColor,
  onInteract,
  actions,
  collapseActions,
  moreOpen,
  onToggleMore,
  volume,
}: Props) {
  const { isTV } = useResponsive();
  const insets = useSafeAreaInsets();
  // Play/Pause takes focus when the controls appear, then lets go. Left on, every re-render
  // (e.g. the resize label changing after a press) yanked focus back to Play/Pause, so the
  // next OK press hit the wrong button.
  const [preferPlay, setPreferPlay] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setPreferPlay(false), 500);
    return () => clearTimeout(t);
  }, []);
  const tv = isTV || IS_TIZEN;
  const left = Math.max(0, duration - current);
  const mute = volume && (
    <View style={styles.volumeCluster}>
      <PlayerIconButton icon={volumeIcon(volume.value, volume.muted)} onPress={volume.onToggleMute} testID="player-mute" accentColor={accentColor} onInteract={onInteract} />
      <Slider
        style={styles.volumeSlider}
        minimumValue={0}
        maximumValue={1}
        value={volume.muted ? 0 : volume.value}
        minimumTrackTintColor={accentColor}
        maximumTrackTintColor="rgba(255,255,255,0.25)"
        thumbTintColor="#fff"
        onValueChange={(v) => {
          onInteract();
          volume.onChange(v);
        }}
        testID="player-volume"
      />
    </View>
  );
  const seekRow = !isLive && (
    <View style={styles.seekRow}>
      <Text style={[styles.time, tv && styles.timeTV]}>{formatTime(current)}</Text>
      {tv ? (
        // The remote moves through the film with left and right while the controls are hidden.
        <View style={styles.track}><View style={[styles.fill, { width: `${duration > 0 ? Math.min(100, (current / duration) * 100) : 0}%`, backgroundColor: accentColor }]} /></View>
      ) : (
        <Slider
          style={styles.slider}
          minimumValue={0}
          maximumValue={duration || 1}
          value={current}
          minimumTrackTintColor={accentColor}
          maximumTrackTintColor="rgba(255,255,255,0.25)"
          thumbTintColor={accentColor}
          onValueChange={onScrubbing}
          onSlidingComplete={onScrubComplete}
        />
      )}
      <Text style={[styles.time, tv && styles.timeTV]}>{formatTime(duration)}</Text>
      {mute}
    </View>
  );
  const preferred = (Platform.isTV || IS_TIZEN) && preferPlay;
  return (
    <LinearGradient
      colors={shadeGradient(tv ? BOTTOM_GRADIENT_TV : BOTTOM_GRADIENT, usePlayerSettings.getState().osdShade) as any}
      style={[
        styles.root,
        tv ? styles.rootTV : { paddingLeft: spacing.lg + insets.left, paddingRight: spacing.lg + insets.right, paddingBottom: Math.max(insets.bottom + 8, Platform.OS === "web" ? 28 : 16) },
      ]}
      pointerEvents="box-none"
    >
      {tv && (
        <View>
          <Text style={styles.title} numberOfLines={1}>{title}</Text>
          {!isLive && duration > 0 && (
            <Text style={styles.line}>{`${Math.max(1, Math.round(left / 60))} dk. kaldı      ${clockText(Date.now() + left * 1000)}'de biter`}</Text>
          )}
        </View>
      )}
      {seekRow}

      {collapseActions ? (
        // Phones: the three main buttons for the thumb, the rest behind "more".
        <>
          {/* The menu takes the place of the buttons instead of lying over them. */}
          {moreOpen ? <PlayerMoreMenu visible actions={actions} accentColor={accentColor} onInteract={onInteract} /> : <View style={styles.transportRow}>
            <PlayerIconButton icon={prevIcon} size={30} onPress={onSeekBack} testID="player-seek-back" accentColor={accentColor} onInteract={onInteract} />
            <PlayerIconButton icon={isPlaying ? "pause" : "play"} size={34} bg={accentColor} onPress={onTogglePlay} testID="player-play-toggle" accentColor={accentColor} hasTVPreferredFocus={preferred} onInteract={onInteract} />
            <PlayerIconButton icon={nextIcon} size={30} onPress={onSeekForward} testID="player-seek-fwd" accentColor={accentColor} onInteract={onInteract} />
          </View>}
          <View style={styles.moreRow}>
            {isLive && mute}
            <PlayerIconButton icon={moreOpen ? "close" : "ellipsis-horizontal"} onPress={onToggleMore} testID="player-more" accentColor={accentColor} onInteract={onInteract} />
          </View>
        </>
      ) : (
        <View style={styles.tiles}>
          <PlayerIconButton icon={prevIcon} label={isLive ? "Önceki" : "10 sn geri"} onPress={onSeekBack} testID="player-seek-back" accentColor={accentColor} onInteract={onInteract} />
          <PlayerIconButton icon={isPlaying ? "pause" : "play"} label={isPlaying ? "Durdur" : "Oynat"} onPress={onTogglePlay} testID="player-play-toggle" accentColor={accentColor} hasTVPreferredFocus={preferred} onInteract={onInteract} />
          <PlayerIconButton icon={nextIcon} label={isLive ? "Sonraki" : "10 sn ileri"} onPress={onSeekForward} testID="player-seek-fwd" accentColor={accentColor} onInteract={onInteract} />
          {actions.map((a) => (
            <PlayerIconButton key={a.key} icon={a.icon} label={a.label} active={a.active} disabled={a.disabled} onPress={a.onPress} onInteract={onInteract} testID={a.testID} accentColor={accentColor} />
          ))}
          {isLive && mute}
        </View>
      )}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  volumeCluster: { flexDirection: "row", alignItems: "center" },
  volumeSlider: { width: 110, height: 32 },
  root: { paddingHorizontal: spacing.lg, paddingBottom: 28, paddingTop: spacing.xxl, gap: spacing.md },
  seekRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  slider: { flex: 1, height: 40 },
  time: { color: "#fff", fontSize: font.sm, fontVariant: ["tabular-nums"] },
  transportRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xxl },
  moreRow: { flexDirection: "row", justifyContent: "center", alignItems: "center" },
  tiles: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: tvSize(12, 8) },
  // TV: the same measures as the strip under live TV (LiveInfoBar.tsx).
  rootTV: { paddingHorizontal: 56, paddingBottom: 40, paddingTop: 120, gap: 18 },
  title: { color: "#fff", fontSize: tvText(28, 22), fontWeight: "800" },
  line: { color: "#D4D4D4", fontSize: tvText(18, 14), lineHeight: tvText(30, 22) },
  timeTV: { fontSize: tvText(18, 14), fontWeight: "600" },
  track: { flex: 1, height: 6, borderRadius: 3, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.22)" },
  fill: { height: "100%", borderRadius: 3 },
});

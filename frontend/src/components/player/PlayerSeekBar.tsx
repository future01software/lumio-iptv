import React, { forwardRef, useImperativeHandle, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { BOTTOM_GRADIENT_TV } from "./styles";
import { font, spacing } from "@/src/theme/tokens";

type Shown = { from: number; to: number; duration: number };
export type SeekBarHandle = { show: (at: Shown) => void; hide: () => void };

/**
 * Where left/right on the remote will jump to. It holds its own state: a held key moves it
 * many times a second, and drawing the whole player again each time is too much for a TV box.
 * Nothing in it takes focus, so the arrows keep going to the player.
 */
export const PlayerSeekBar = forwardRef<SeekBarHandle, { formatTime: (t: number) => string; accentColor: string }>(
  function PlayerSeekBar({ formatTime, accentColor }, ref) {
    const [at, setAt] = useState<Shown | null>(null);
    useImperativeHandle(ref, () => ({ show: setAt, hide: () => setAt(null) }), []);
    if (!at) return null;
    const { from, to, duration } = at;
    const moved = Math.round(to - from);
    const part = duration > 0 ? Math.min(1, to / duration) : 0;
    return (
      <LinearGradient colors={BOTTOM_GRADIENT_TV as any} style={styles.root} pointerEvents="none" testID="player-seek-bar">
        <Text style={styles.target}>
          {formatTime(to)}
          <Text style={styles.moved}>{`   ${moved < 0 ? "−" : "+"}${formatTime(Math.abs(moved))}`}</Text>
        </Text>
        <View style={styles.row}>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${part * 100}%`, backgroundColor: accentColor }]} />
          </View>
          {duration > 0 && <Text style={styles.time}>{formatTime(duration)}</Text>}
        </View>
      </LinearGradient>
    );
  },
);

const styles = StyleSheet.create({
  root: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 56, paddingBottom: 48, paddingTop: 120, gap: spacing.md },
  target: { color: "#fff", fontSize: 34, fontWeight: "700", fontVariant: ["tabular-nums"], textAlign: "center" },
  moved: { color: "rgba(255,255,255,0.7)", fontSize: font.xl, fontWeight: "600" },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  track: { flex: 1, height: 8, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.25)", overflow: "hidden" },
  fill: { height: 8, borderRadius: 4 },
  time: { color: "#fff", fontSize: font.lg, fontWeight: "600", fontVariant: ["tabular-nums"] },
});

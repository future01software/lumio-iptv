import React from "react";
import { StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { withAlpha } from "@/src/utils/color";
import { tvSize } from "@/src/tv/tv-size";

// How a chosen line looks in every list: light falls on it from the left and fades out.
// The Samsung build draws the same with CSS (.tvl-cur in src/tv/list-engine.ts).

/** Put it first inside a row with `overflow: "hidden"`. */
export const RowLight = React.memo(function RowLight({ color, soft }: { color: string; soft?: boolean }) {
  return (
    <>
      <View style={[StyleSheet.absoluteFill, soft ? styles.softBase : styles.base]} pointerEvents="none" />
      <LinearGradient
        colors={[withAlpha(color, soft ? 0.22 : 0.55), withAlpha(color, soft ? 0.06 : 0.16), withAlpha(color, 0)]}
        locations={[0, 0.45, 1]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
    </>
  );
});

/** Marks the channel that is playing. */
export const PlayingBars = React.memo(function PlayingBars({ color }: { color: string }) {
  return (
    <View style={styles.bars}>
      {[0.55, 1, 0.4].map((h, i) => <View key={i} style={{ width: tvSize(4, 3), height: `${h * 100}%`, borderRadius: 1, backgroundColor: color }} />)}
    </View>
  );
});

const styles = StyleSheet.create({
  base: { backgroundColor: "rgba(255,255,255,0.10)" },
  softBase: { backgroundColor: "rgba(255,255,255,0.04)" },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 2, height: tvSize(18, 13), marginLeft: 10 },
});

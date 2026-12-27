import React from "react";
import { StyleSheet, View } from "react-native";
import { ROW_TONE } from "@/src/theme/focus";
import { withAlpha } from "@/src/utils/color";
import { tvSize } from "@/src/tv/tv-size";

// How a chosen line looks in every list: one even tone of the accent colour.
// The Samsung build draws the same with CSS (.tvl-cur in src/tv/list-engine.ts).

/** Put it first inside a row with `overflow: "hidden"`. */
export const RowLight = React.memo(function RowLight({ color, soft }: { color: string; soft?: boolean }) {
  return <View style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(color, soft ? 0.16 : ROW_TONE) }]} pointerEvents="none" />;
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
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 2, height: tvSize(18, 13), marginLeft: 10 },
});

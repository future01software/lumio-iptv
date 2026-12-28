import React from "react";
import { View, Text, StyleSheet, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";

import { CastButton, AirPlayButton } from "@/src/components/CastButton";
import { PlayerIconButton } from "./PlayerIconButton";
import { TOP_GRADIENT, shadeGradient } from "./styles";
import { usePlayerSettings } from "@/src/store/player-settings-store";
import { spacing, font } from "@/src/theme/tokens";
import { kindLabel } from "@/src/utils/kind-label";
import { clockText } from "@/src/utils/clock";
import { ON_TV, tvText } from "@/src/tv/tv-size";
import { useResponsive } from "@/src/hooks/use-responsive";

type Props = {
  title: string;
  liveLabel: string;
  isLive: boolean;
  kind?: string;
  resizeMode: "contain" | "cover" | "fill" | "zoom";
  onBack: () => void;
  onToggleResize: () => void;
  onToggleFullscreen?: () => void;
  onAirPlayUnavailable: () => void;
  onCastUnavailable: () => void;
  isCastNativeAvailable: boolean;
  accentColor: string;
  onInteract: () => void;
};

const RESIZE_ICONS = { contain: "scan", cover: "expand", fill: "contract", zoom: "search" } as const;

export function PlayerTopBar({
  title,
  liveLabel,
  isLive,
  kind,
  resizeMode,
  onBack,
  onToggleResize,
  onToggleFullscreen,
  onAirPlayUnavailable,
  onCastUnavailable,
  isCastNativeAvailable,
  accentColor,
  onInteract,
}: Props) {
  const { isTV } = useResponsive();
  const insets = useSafeAreaInsets();
  if (ON_TV) {
    // As over live TV: what it is on the left, the time on the right; Back is on the remote.
    return (
      <LinearGradient colors={["rgba(0,0,0,0.75)", "rgba(0,0,0,0)"]} style={styles.strip} pointerEvents="none">
        <Text style={styles.stripText}>{isLive ? liveLabel : kindLabel(kind)}</Text>
        <Text style={styles.stripText}>{`${new Date().toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "short" })} ${clockText(Date.now())}`}</Text>
      </LinearGradient>
    );
  }
  return (
    <LinearGradient colors={shadeGradient(TOP_GRADIENT, usePlayerSettings.getState().osdShade) as any} style={[styles.root, { paddingTop: Math.max(insets.top + 6, Platform.OS === "web" ? 30 : 14), paddingLeft: spacing.lg + insets.left, paddingRight: spacing.lg + insets.right }]} pointerEvents="box-none">
      <PlayerIconButton icon="chevron-down" size={26} onPress={onBack} testID="player-back" accentColor={accentColor} onInteract={onInteract} />
      <View style={styles.titleBlock}>
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
        <Text style={styles.subtitle}>{isLive ? liveLabel : kindLabel(kind)}</Text>
      </View>
      {/* On TV the remote can't reach the top bar from the transport row; resize lives in the
          bottom action row there instead. */}
      {!isTV && (
        <PlayerIconButton
          icon={RESIZE_ICONS[resizeMode]}
          size={22}
          onPress={onToggleResize}
          testID="player-resize"
          accentColor={accentColor}
          onInteract={onInteract}
        />
      )}
      {Platform.OS === "web" && onToggleFullscreen && (
        <PlayerIconButton icon="resize-outline" size={22} onPress={onToggleFullscreen} testID="player-fullscreen" accentColor={accentColor} onInteract={onInteract} />
      )}
      <AirPlayButton onPress={onAirPlayUnavailable} testID="player-airplay" />
      {/* A TV box is the cast target itself; casting from it makes no sense. */}
      {Platform.OS !== "ios" && !isTV && (
        <CastButton onUnavailable={onCastUnavailable} testID="player-cast" />
      )}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  strip: { height: 130, paddingTop: 32, paddingHorizontal: 56, flexDirection: "row", justifyContent: "space-between" },
  stripText: { color: "#fff", fontSize: tvText(21, 16), fontWeight: "600" },
  titleBlock: { flex: 1 },
  title: { color: "#fff", fontSize: Platform.OS === "web" ? font.xl : font.lg, fontWeight: "800" },
  subtitle: { color: "rgba(255,255,255,0.6)", fontSize: font.sm, fontWeight: "700", letterSpacing: 1 },
});

import React from "react";
import { View, Text, StyleSheet, ScrollView, Pressable } from "react-native";
import { BlurView } from "expo-blur";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";

import { glassPanel } from "./styles";
import { FocusPressable } from "@/src/components/FocusPressable";
import { focusGrow, focusWash } from "@/src/theme/focus";
import { tvSize, tvText } from "@/src/tv/tv-size";
import { colors, spacing } from "@/src/theme/tokens";

type Track = { id?: string | number; language?: string; label?: string };

type Props = {
  visible: boolean;
  onClose: () => void;
  audioTracks: Track[];
  subtitleTracks: Track[];
  selectedAudioId?: string | number | null;
  selectedSubtitleId?: string | number | null;
  onSelectAudio: (track: Track) => void;
  onSelectSubtitle: (track: Track | null) => void;
  accentColor: string;
};

const nameOf = (t: Track) => t.label || t.language || "Bilinmiyor";

/** Sound and subtitles, in a panel at the right like the episodes (PlayerEpisodesPanel). */
export function PlayerTracksPanel({
  visible,
  onClose,
  audioTracks,
  subtitleTracks,
  selectedAudioId,
  selectedSubtitleId,
  onSelectAudio,
  onSelectSubtitle,
  accentColor,
}: Props) {
  if (!visible) return null;
  const row = (key: string, label: string, on: boolean, onPress: () => void, first = false) => (
    <FocusPressable key={key} onPress={onPress} hasTVPreferredFocus={first} style={({ focused, hovered }: any) => [styles.row, (focused || hovered) && focusWash()]}>
      {({ focused, hovered }: any) => (
        <>
          <Text style={[styles.rowText, on && { color: "#fff", fontWeight: "800" }]} numberOfLines={1}>{label}</Text>
          {on && <Ionicons name="checkmark" size={tvSize(24, 18)} color={focused || hovered ? "#fff" : accentColor} />}
        </>
      )}
    </FocusPressable>
  );
  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <Pressable style={{ flex: 1 }} onPress={onClose} focusable={false} />
      <View style={styles.panel}>
        <BlurView intensity={glassPanel.blurIntensity} tint={glassPanel.blurTint} style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: glassPanel.backgroundColor }]} />
        <SafeAreaView style={{ flex: 1 }}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Dil ve Altyazı</Text>
            <FocusPressable onPress={onClose} hitSlop={10} style={({ focused, hovered }: any) => [styles.close, (focused || hovered) && focusGrow()]} testID="tracks-close">
              <Ionicons name="close" size={22} color="#fff" />
            </FocusPressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 32 }}>
            <Text style={styles.section}>Ses</Text>
            {audioTracks.map((t, i) => row(`a${i}`, nameOf(t), selectedAudioId === t.id, () => onSelectAudio(t), i === 0))}
            {!audioTracks.length && <Text style={styles.empty}>Seçenek yok</Text>}
            <Text style={styles.section}>Altyazı</Text>
            {row("off", "Kapalı", !selectedSubtitleId, () => onSelectSubtitle(null), !audioTracks.length)}
            {subtitleTracks.map((t, i) => row(`s${i}`, nameOf(t), selectedSubtitleId === t.id, () => onSelectSubtitle(t)))}
          </ScrollView>
        </SafeAreaView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, flexDirection: "row", zIndex: 30 },
  panel: { width: 400, maxWidth: "90%", height: "100%", overflow: "hidden", borderLeftWidth: 1, borderLeftColor: glassPanel.borderColor },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: spacing.xl, paddingTop: tvSize(32, 16), paddingBottom: spacing.sm },
  headerTitle: { color: "#fff", fontSize: tvText(26, 18), fontWeight: "800" },
  close: { padding: 6, borderRadius: 20 },
  section: { color: colors.textMuted, fontSize: tvText(16, 12), fontWeight: "700", marginTop: spacing.lg, marginBottom: 6, marginHorizontal: spacing.xl },
  row: { flexDirection: "row", alignItems: "center", gap: 12, height: tvSize(56, 44), marginHorizontal: spacing.md, paddingHorizontal: spacing.md, borderRadius: 10 },
  rowText: { flex: 1, color: "#D4D4D4", fontSize: tvText(20, 15), fontWeight: "600" },
  empty: { color: colors.textMuted, fontSize: tvText(18, 14), marginHorizontal: spacing.xl },
});

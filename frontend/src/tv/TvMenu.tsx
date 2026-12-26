import React, { useEffect } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { IS_TIZEN } from "@/src/tv/is-tizen";
import { tvSize, tvText } from "@/src/tv/tv-size";
import { FocusPressable } from "@/src/components/FocusPressable";

// A click beside the menu closes it. Not on the Samsung TV: the browser gave the focus to the
// clickable box instead of the first item, and the arrows then did nothing.
const Layer: typeof Pressable = IS_TIZEN ? (View as any) : Pressable;

export type TvMenuItem = { icon: React.ComponentProps<typeof Ionicons>["name"]; label: string; onPress: () => void; stay?: boolean };

/** What holding OK, a long press or a right click on a list item opens. Back closes it. */
export function TvMenu({ title, note, items, onClose }: { title: string; note?: string; items: TvMenuItem[]; onClose: () => void }) {
  // OK is still held down when this opens; without this, letting go would press the first item.
  useEffect(() => {
    if (!IS_TIZEN) return;
    const block = (e: KeyboardEvent) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.type === "keyup") off();
    };
    const off = () => {
      window.removeEventListener("keydown", block, true);
      window.removeEventListener("keyup", block, true);
    };
    window.addEventListener("keydown", block, true);
    window.addEventListener("keyup", block, true);
    return off;
  }, []);
  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose}>
      <Layer style={styles.back} onPress={onClose} focusable={false}>
        <Layer style={styles.box} focusable={false} testID="tv-menu">
          <Text style={styles.title} numberOfLines={2}>{title}</Text>
          {!!note && <Text style={styles.note}>{note}</Text>}
          {items.map((i, n) => (
            <FocusPressable
              key={n}
              onPress={() => {
                if (!i.stay) onClose();
                i.onPress();
              }}
              hasTVPreferredFocus={n === 0}
              style={({ focused, hovered }: any) => [styles.item, (focused || hovered) && styles.itemOn]}
              testID={`tv-menu-${n}`}
            >
              <Ionicons name={i.icon} size={tvSize(24, 20)} color="#fff" />
              <Text style={styles.label}>{i.label}</Text>
            </FocusPressable>
          ))}
        </Layer>
      </Layer>
    </Modal>
  );
}

const styles = StyleSheet.create({
  back: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
  box: { width: tvSize(480, 360), maxWidth: "92%", padding: tvSize(16, 12), borderRadius: 18, backgroundColor: "#1A1A1A", borderWidth: 1, borderColor: "rgba(255,255,255,0.09)" },
  title: { color: "#fff", fontSize: tvText(24, 19), fontWeight: "800", marginHorizontal: 16, marginTop: 10 },
  note: { color: "#9CA3AF", fontSize: tvText(17, 13), marginHorizontal: 16, marginTop: 4 },
  item: { flexDirection: "row", alignItems: "center", gap: 16, height: tvSize(60, 46), paddingHorizontal: 16, borderRadius: 10, marginTop: 6 },
  itemOn: { backgroundColor: "rgba(255,255,255,0.14)" },
  label: { color: "#fff", fontSize: tvText(20, 15), fontWeight: "600" },
});

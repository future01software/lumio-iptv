import React, { useEffect } from "react";
import { Modal, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { FocusPressable } from "@/src/components/FocusPressable";

export type TvMenuItem = { icon: React.ComponentProps<typeof Ionicons>["name"]; label: string; onPress: () => void; stay?: boolean };

/** What holding OK on a list item opens on the Samsung TV. Back closes it. */
export function TvMenu({ title, note, items, onClose }: { title: string; note?: string; items: TvMenuItem[]; onClose: () => void }) {
  // OK is still held down when this opens; without this, letting go would press the first item.
  useEffect(() => {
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
      <View style={styles.back}>
        <View style={styles.box} testID="tv-menu">
          <Text style={styles.title} numberOfLines={2}>{title}</Text>
          {!!note && <Text style={styles.note}>{note}</Text>}
          {items.map((i, n) => (
            <FocusPressable
              key={n}
              onPress={() => {
                if (!i.stay) onClose();
                i.onPress();
              }}
              style={({ focused }: any) => [styles.item, focused && styles.itemOn]}
              testID={`tv-menu-${n}`}
            >
              <Ionicons name={i.icon} size={24} color="#fff" />
              <Text style={styles.label}>{i.label}</Text>
            </FocusPressable>
          ))}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  back: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
  box: { width: 480, padding: 16, borderRadius: 18, backgroundColor: "#1A1A1A", borderWidth: 1, borderColor: "rgba(255,255,255,0.09)" },
  title: { color: "#fff", fontSize: 24, fontWeight: "800", marginHorizontal: 16, marginTop: 10 },
  note: { color: "#9CA3AF", fontSize: 17, marginHorizontal: 16, marginTop: 4 },
  item: { flexDirection: "row", alignItems: "center", gap: 16, height: 60, paddingHorizontal: 16, borderRadius: 10, marginTop: 6 },
  itemOn: { backgroundColor: "rgba(255,255,255,0.14)" },
  label: { color: "#fff", fontSize: 20, fontWeight: "600" },
});

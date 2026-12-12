// Small "Kaydedildi" pill for the Settings screen. Settings are already persisted
// on every change; this only makes that visible. It listens to the setting stores
// directly, so new setters show it without extra wiring. Settings that live outside
// a store (performance mode) call flashSaved() themselves.

import React from "react";
import { Animated, StyleSheet, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useIsFocused } from "@react-navigation/native";

import { usePlayerSettings } from "@/src/store/player-settings-store";
import { useTheme } from "@/src/store/theme-store";
import { useI18n } from "@/src/store/i18n-store";
import { useAppLock } from "@/src/store/app-lock-store";
import { useIPTV } from "@/src/store/iptv-store";
import { font, radius, spacing } from "@/src/theme/tokens";

const VISIBLE_MS = 1400;
// Player state that changes while watching, not from Settings.
const IGNORED_PLAYER_KEYS = new Set(["volume", "muted"]);

const listeners = new Set<() => void>();
/** Show the toast for a setting that isn't kept in one of the watched stores. */
export function flashSaved() {
  listeners.forEach((l) => l());
}

function changed<T extends object>(next: T, prev: T, ignore?: Set<string>) {
  return (Object.keys(next) as (keyof T)[]).some(
    (k) => typeof next[k] !== "function" && !ignore?.has(k as string) && next[k] !== prev[k],
  );
}

export function SavedToast({ accentColor }: { accentColor: string }) {
  const isFocused = useIsFocused();
  const t = useI18n((s) => s.t);
  const opacity = React.useRef(new Animated.Value(0)).current;
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    if (!isFocused) return;
    const show = () => {
      if (timer.current) clearTimeout(timer.current);
      Animated.timing(opacity, { toValue: 1, duration: 120, useNativeDriver: true }).start();
      timer.current = setTimeout(() => {
        Animated.timing(opacity, { toValue: 0, duration: 250, useNativeDriver: true }).start();
      }, VISIBLE_MS);
    };
    listeners.add(show);
    const unsubs = [
      usePlayerSettings.subscribe((s, p) => { if (changed(s, p, IGNORED_PLAYER_KEYS)) show(); }),
      useTheme.subscribe((s, p) => { if (s.accentColor !== p.accentColor) show(); }),
      useI18n.subscribe((s, p) => { if (s.locale !== p.locale) show(); }),
      useAppLock.subscribe((s, p) => {
        if (s.enabled !== p.enabled || s.biometricEnabled !== p.biometricEnabled || s.hasPin !== p.hasPin) show();
      }),
      useIPTV.subscribe((s, p) => { if (s.tmdbApiKey !== p.tmdbApiKey) show(); }),
    ];
    return () => {
      listeners.delete(show);
      unsubs.forEach((u) => u());
      if (timer.current) clearTimeout(timer.current);
      opacity.setValue(0);
    };
  }, [isFocused, opacity]);

  return (
    <Animated.View pointerEvents="none" style={[styles.pill, { opacity }]} testID="settings-saved-toast">
      <Ionicons name="checkmark-circle" size={18} color={accentColor} />
      <Text style={styles.text}>{t("settings.saved")}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  pill: {
    position: "absolute",
    bottom: spacing.xl,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
    borderRadius: radius.pill,
    backgroundColor: "rgba(20,20,20,0.92)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  text: { color: "#fff", fontSize: font.base, fontWeight: "600" },
});

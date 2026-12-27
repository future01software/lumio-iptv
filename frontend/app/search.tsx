import { fillTone } from "@/src/utils/color";
import React, { useMemo, useRef, useState, useDeferredValue } from "react";
import { View, Text, StyleSheet, TextInput, TouchableOpacity } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { FocusPressable } from "@/src/components/FocusPressable";
import { IS_TIZEN } from "@/src/tv/is-tizen";
import { tvText } from "@/src/tv/tv-size";
import { tvFocus } from "@/src/tv/tv-focus";
import { PHONE_INPUT, usePhoneInput } from "@/src/tv/phone-input";
import { PhoneInputModal } from "@/src/tv/PhoneInputModal";
import { arrangeItems, useListPrefs } from "@/src/store/list-prefs-store";
import { tvContent, tvHeader } from "@/src/tv/page";
import { useIPTV } from "@/src/store/iptv-store";
import { useI18n } from "@/src/store/i18n-store";
import { startVoiceSearch, isVoiceSearchSupported, type VoiceSession } from "@/src/utils/voice-search";
import { colors, spacing, radius, font } from "@/src/theme/tokens";
import { cleanChannelName } from "@/src/utils/clean-name";
import { ChannelAvatar } from "@/src/components/ChannelAvatar";
import { PosterArt } from "@/src/components/PosterArt";
import { useTheme } from "@/src/store/theme-store";

type ResultKind = "live" | "movie" | "series";
type Result = { id: string; name: string; logo?: string | null; kind: ResultKind; url?: string };

export default function Search() {
  const { accentColor } = useTheme();
  const router = useRouter();
  const playlist = useIPTV((s) => s.playlist);
  const listPrefs = useListPrefs();
  const { t, locale } = useI18n();
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"all" | ResultKind>("all");
  const [listening, setListening] = useState(false);
  const [voiceMsg, setVoiceMsg] = useState<string | null>(null);
  const voiceRef = useRef<VoiceSession | null>(null);

  function toggleVoice() {
    if (listening) {
      voiceRef.current?.stop();
      setListening(false);
      return;
    }
    if (!isVoiceSearchSupported()) {
      setVoiceMsg(t("search.voice_unavailable"));
      setTimeout(() => setVoiceMsg(null), 3000);
      return;
    }
    setVoiceMsg(null);
    setListening(true);
    voiceRef.current = startVoiceSearch({
      locale: locale === "tr" ? "tr-TR" : "en-US",
      onResult: (text, isFinal) => { setQuery(text); if (isFinal) setListening(false); },
      onError: (m) => { setVoiceMsg(m); setListening(false); },
      onEnd: () => setListening(false),
    });
    if (!voiceRef.current) setListening(false);
  }

  // TVs: once a phone is connected, the search follows what is typed there.
  const phone = usePhoneInput({ title: "TV'de ara", live: true, fields: [{ name: "q", label: "Kanal, film ya da dizi", value: query }] }, (v) => setQuery(v.q ?? ""));

  const deferredQuery = useDeferredValue(query);

  const results = useMemo<Result[]>(() => {
    const q = deferredQuery.trim().toLowerCase();
    if (!playlist || !q) return [];
    const chs: Result[] = arrangeItems("live", playlist.channels).filter((c) => c.name.toLowerCase().includes(q)).slice(0, 50)
      .map((c) => ({ id: c.id, name: c.name, logo: c.logo, kind: "live", url: c.url }));
    const mvs: Result[] = arrangeItems("movie", playlist.movies).filter((m) => m.name.toLowerCase().includes(q)).slice(0, 50)
      .map((m) => ({ id: m.id, name: m.name, logo: m.logo, kind: "movie", url: m.url }));
    const sr: Result[] = arrangeItems("series", playlist.series).filter((s) => s.name.toLowerCase().includes(q)).slice(0, 50)
      .map((s) => ({ id: s.id, name: s.name, logo: s.logo, kind: "series" }));
    const all = [...chs, ...mvs, ...sr];
    return tab === "all" ? all : all.filter((r) => r.kind === tab);
  }, [playlist, deferredQuery, tab, listPrefs]);

  return (
    <View style={styles.root}>
      <SafeAreaView edges={["top"]} style={[styles.header, tvHeader]}>
        <View style={styles.searchRow}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={10}>
            <Ionicons name="chevron-back" size={26} color={colors.onSurface} />
          </TouchableOpacity>
          <View style={styles.searchBox}>
            <Ionicons name="search" size={18} color={colors.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              autoFocus={!IS_TIZEN}
              {...tvFocus(true)}
              placeholder={t("search.placeholder")}
              placeholderTextColor={colors.textMuted}
              style={styles.input}
              testID="search-input"
            />
            {query.length > 0 && (
              <TouchableOpacity onPress={() => setQuery("")} hitSlop={10}>
                <Ionicons name="close-circle" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            )}
            {!IS_TIZEN && (
              <TouchableOpacity onPress={toggleVoice} hitSlop={10} testID="search-voice-button">
                <Ionicons
                  name={listening ? "mic" : "mic-outline"}
                  size={20}
                  color={listening ? accentColor : colors.textMuted}
                />
              </TouchableOpacity>
            )}
          </View>
          {PHONE_INPUT && (
            <FocusPressable onPress={phone.start} style={styles.phoneBtn} testID="search-phone">
              <Ionicons name="phone-portrait-outline" size={20} color="#fff" />
              <Text style={{ color: "#fff", fontSize: 18, fontWeight: "600" }}>Telefondan yaz</Text>
            </FocusPressable>
          )}
        </View>
        {phone.open && <PhoneInputModal title="Telefondan yaz" address={phone.address} onClose={phone.stop} />}
        {listening && (
          <Text style={{ color: accentColor, fontSize: font.sm, marginTop: 4 }} testID="search-listening">
            {t("search.listening")}
          </Text>
        )}
        {voiceMsg && (
          <Text style={{ color: colors.warning, fontSize: font.sm, marginTop: 4 }}>{voiceMsg}</Text>
        )}
        <View style={styles.tabs}>
          {(["all", "live", "movie", "series"] as const).map((t) => (
            <TouchableOpacity
              key={t}
              style={[styles.tabBtn, tab === t && [styles.tabActive, { backgroundColor: fillTone(accentColor), borderColor: fillTone(accentColor) }]]}
              onPress={() => setTab(t)}
              testID={`search-tab-${t}`}
            >
              <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>{t === "all" ? "Tümü" : t === "live" ? "Kanallar" : t === "movie" ? "Filmler" : "Diziler"}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </SafeAreaView>

      <FlashList
        data={results}
        keyExtractor={(i) => `${i.kind}-${i.id}`}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, ...tvContent }}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.resultRow}
            onPress={() => {
              if (item.kind === "movie") router.push({ pathname: "/movie/[id]", params: { id: item.id } });
              else if (item.kind === "series") router.push({ pathname: "/series/[id]", params: { id: item.id } });
              else if (item.url) router.push({ pathname: "/player", params: { url: item.url, title: item.name, kind: "live", itemId: item.id, logo: item.logo || "" } });
            }}
            testID={`search-result-${item.id}`}
          >
            {/* The key: rows are reused, and a film would keep the channel logo shown there before. */}
            <View key={`${item.kind}-${item.id}`} style={styles.resultImg}>
              {item.kind === "live" ? (
                <ChannelAvatar name={item.name} logo={item.logo} imageStyle={styles.resultLogo} textStyle={{ fontSize: 18 }} />
              ) : (
                <PosterArt uri={item.logo} style={styles.resultPoster} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.resultName} numberOfLines={2}>{item.kind === "live" ? cleanChannelName(item.name) : item.name}</Text>
              <Text style={[styles.resultKind, { color: accentColor }]}>{item.kind === "live" ? "KANAL" : item.kind === "movie" ? "FİLM" : "DİZİ"}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <View style={{ alignItems: "center", marginTop: spacing.xxxl }}>
            <Ionicons name="search" size={48} color={colors.textMuted} />
            <Text style={{ color: colors.textMuted, marginTop: spacing.md, fontSize: font.base }}>
              {query ? "Sonuç bulunamadı" : "Aramak için yazın"}
            </Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: { backgroundColor: colors.surface, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.divider },
  searchRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingTop: spacing.sm },
  searchBox: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: 10 },
  input: { flex: 1, color: colors.onSurface, fontSize: tvText(22, font.lg), padding: 0 },
  phoneBtn: { flexDirection: "row", alignItems: "center", gap: 8, height: 44, paddingHorizontal: 18, borderRadius: radius.md, backgroundColor: colors.surfaceSecondary },
  tabs: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md },
  tabBtn: { paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border },
  tabActive: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  tabText: { color: colors.onSurfaceSecondary, fontSize: tvText(17, font.sm), fontWeight: "600" },
  tabTextActive: { color: "#fff" },
  resultRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  resultImg: { width: 72, height: 60, borderRadius: radius.sm, backgroundColor: colors.surfaceTertiary, overflow: "hidden" },
  resultLogo: { width: "100%", height: "100%" },
  resultPoster: { borderRadius: radius.sm },
  resultName: { color: colors.onSurface, fontSize: tvText(21, font.base), fontWeight: "600" },
  resultKind: { color: colors.brandPrimary, fontSize: tvText(15, 11), fontWeight: "700", letterSpacing: 1, marginTop: 4 },
});

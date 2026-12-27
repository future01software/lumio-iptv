import { fillTone } from "@/src/utils/color";
import React, { useMemo, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";

import { useIPTV } from "@/src/store/iptv-store";
import { usePlayerSettings } from "@/src/store/player-settings-store";
import { useTheme } from "@/src/store/theme-store";
import { TvMenu } from "@/src/tv/TvMenu";
import { TvPosterGrid } from "@/src/tv/TvLists";
import { TV_SIDE_W, tvSide } from "@/src/tv/side";
import { IS_ANDROID_TV, tvSize, tvText } from "@/src/tv/tv-size";
import { IS_TIZEN } from "@/src/tv/is-tizen";
import { SideItem } from "@/src/components/SideItem";
import { LibraryGrid } from "@/src/components/LibraryGrid";
import { BackButton } from "@/src/components/BackButton";
import { useResponsive } from "@/src/hooks/use-responsive";
import { SafeAreaView } from "react-native-safe-area-context";
import { tvToast } from "@/src/tv/setup";
import { enterContent } from "@/src/tv/spatial-nav";
import { clockText } from "@/src/utils/clock";
import { looksAdult } from "@/src/utils/content-filter";
import { WATCHED_RATIO } from "@/src/utils/continue-watching";
import type { FavoriteItem, HistoryItem } from "@/src/types/iptv";

export type LibraryTab = "favorites" | "history" | "watchlist";

const TABS: { id: LibraryTab; label: string; icon: React.ComponentProps<typeof Ionicons>["name"]; empty: string }[] = [
  { id: "history", label: "İzleme Geçmişi", icon: "time-outline", empty: "İzlediğin film, dizi ve kanallar burada görünür." },
  { id: "favorites", label: "Favoriler", icon: "heart-outline", empty: "Bir filmin sayfasındaki kalple ya da kanala basılı tutarak favori ekle." },
  { id: "watchlist", label: "İzleme Listesi", icon: "bookmark-outline", empty: "Film ve dizi sayfalarından listeye ekle." },
];

const IS_COMPUTER = Platform.OS === "web" && !IS_TIZEN;

type Row = FavoriteItem & { id: string; saved: FavoriteItem | HistoryItem };

/** "Bugün 21:40", "Dün 9:05", "12 Aralık" */
function when(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const ago = Math.round((day(new Date()) - day(d)) / 86400000);
  if (ago <= 0) return `Bugün ${clockText(d.getTime())}`;
  if (ago === 1) return `Dün ${clockText(d.getTime())}`;
  return d.toLocaleDateString("tr-TR", { day: "numeric", month: "long" });
}

const progress = (i: FavoriteItem | HistoryItem) =>
  "position" in i && i.kind !== "live" && i.duration > 0 ? Math.min(1, i.position / i.duration) : 0;

/** Watch history, favourites and the watch list, laid out like the settings; on a phone the choices are on top. */
export function TvLibrary({ initial }: { initial: LibraryTab }) {
  const router = useRouter();
  const { accentColor } = useTheme();
  const [tab, setTab] = useState<LibraryTab>(initial);
  const [menuFor, setMenuFor] = useState<Row | null>(null);
  const favorites = useIPTV((s) => s.favorites);
  const history = useIPTV((s) => s.history);
  const watchlists = useIPTV((s) => s.watchlists);
  const playlist = useIPTV((s) => s.playlist);
  const hideAdult = usePlayerSettings((s) => s.hideAdult);

  const lists = useMemo(() => {
    const rows = (l: (FavoriteItem | HistoryItem)[]): Row[] =>
      l.filter((i) => !hideAdult || !looksAdult(i.name)).map((i) => ({ ...i, id: i.item_id, saved: i }));
    return { history: rows(history), favorites: rows(Object.values(favorites)), watchlist: rows(Object.values(watchlists)) };
  }, [history, favorites, watchlists, hideAdult]);
  const known = useMemo(
    () => (playlist ? new Set([...playlist.channels, ...playlist.movies, ...playlist.series].map((i) => String(i.id))) : null),
    [playlist],
  );
  const items = lists[tab];

  function details(i: Row) {
    const seriesId = (i.saved as HistoryItem).series_id;
    const id = i.kind === "series" && seriesId ? seriesId : i.id;
    if (known && !known.has(String(id))) return tvToast("Bu içerik şu anki listende yok");
    router.push({ pathname: i.kind === "movie" ? "/movie/[id]" : "/series/[id]", params: { id } });
  }

  function open(i: Row) {
    const h = i.saved as HistoryItem;
    const part = progress(h);
    // Half-watched: go on from there. Anything else opens its page.
    if (i.url && (i.kind === "live" || (part > 0 && part < WATCHED_RATIO))) {
      const id = h.series_id || i.id;
      if (known && !known.has(String(id))) return tvToast("Bu içerik şu anki listende yok");
      router.push({
        pathname: "/player",
        params: { url: i.url, title: i.name, kind: i.kind, itemId: i.id, seriesId: h.series_id || "", position: String(i.kind === "live" ? 0 : h.position), logo: i.logo || "" },
      });
    } else details(i);
  }

  function remove(i: Row) {
    const s = useIPTV.getState();
    if (tab === "history") s.removeHistory(i.id);
    else if (tab === "favorites") s.toggleFavorite(i.saved);
    else s.toggleWatchlist(i.saved);
  }

  const note = (i: Row) => {
    if (tab !== "history") return i.kind === "live" ? "Kanal" : i.kind === "movie" ? "Film" : "Dizi";
    const part = progress(i.saved);
    return [when((i.saved as HistoryItem).updated_at), i.kind === "live" ? "Kanal" : part >= WATCHED_RATIO ? "İzlendi" : ""].filter(Boolean).join(" · ");
  };

  const current = TABS.find((t) => t.id === tab)!;
  const { isPhone } = useResponsive();
  return (
    <View style={[styles.root, isPhone && { flexDirection: "column" }]}>
      {isPhone && (
        <SafeAreaView edges={["top"]}>
          <View style={styles.phoneHead}>
            <BackButton router={router} />
            <Text style={styles.title}>Kütüphane</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {TABS.map((t) => (
              <Pressable key={t.id} onPress={() => setTab(t.id)} style={[styles.chip, t.id === tab && { backgroundColor: fillTone(accentColor) }]} testID={`fav-tab-${t.id}`}>
                <Text style={[styles.chipText, t.id === tab && { color: "#fff", fontWeight: "800" }]}>{t.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </SafeAreaView>
      )}
      {!isPhone && !IS_TIZEN && (
        <View style={tvSide.column}>
          <View style={styles.sideHead}>
            {!IS_ANDROID_TV && <BackButton router={router} />}
            <Text style={[tvSide.title, !IS_ANDROID_TV && { marginLeft: 0, marginBottom: 0 }]}>Kütüphane</Text>
          </View>
          {TABS.map((t, i) => (
            <SideItem last={i === TABS.length - 1} scope="library" key={t.id} label={t.label} icon={t.icon} count={lists[t.id].length} active={t.id === tab} accentColor={accentColor} onSelect={() => setTab(t.id)} testID={`fav-tab-${t.id}`} />
          ))}
        </View>
      )}
      {IS_TIZEN && (
      <View style={tvSide.column} {...({ dataSet: { tvside: "1" } } as any)}>
        <Text style={tvSide.title}>Kütüphane</Text>
        {TABS.map((t) => {
          const on = t.id === tab;
          return (
            <Pressable
              key={t.id}
              onFocus={() => setTab(t.id)}
              onPress={() => enterContent()}
              style={styles.item}
              testID={`fav-tab-${t.id}`}
              {...({ dataSet: on ? { tvactive: "1", tvfocus: "1" } : {} } as any)}
            >
              <View style={[styles.bar, on && { backgroundColor: accentColor }]} />
              <Ionicons name={t.icon} size={24} color={on ? accentColor : "#9CA3AF"} />
              <Text style={[styles.label, on && { color: "#fff", fontWeight: "700" }]} numberOfLines={1}>{t.label}</Text>
              <Text style={styles.count}>{lists[t.id].length}</Text>
            </Pressable>
          );
        })}
      </View>
      )}
      <View style={[styles.pane, isPhone && { paddingTop: 12 }]} {...({ dataSet: { tvpane: "1" } } as any)}>
        <View style={styles.head}>
          <Text style={styles.title}>{current.label}</Text>
          {items.length > 0 && <Text style={styles.hint}>{IS_TIZEN || IS_ANDROID_TV ? "Kaldırmak için OK'a basılı tut" : IS_COMPUTER ? "Kaldırmak için sağ tıkla" : "Kaldırmak için basılı tut"}</Text>}
        </View>
        {items.length && !IS_TIZEN ? (
          <LibraryGrid key={tab} items={items} accentColor={accentColor} note={note} progress={(i) => progress(i.saved)} onOpen={open} onHold={setMenuFor} />
        ) : items.length ? (
          <TvPosterGrid
            items={items}
            cols={6}
            width={1600 - TV_SIDE_W}
            resetKey={tab}
            accentColor={accentColor}
            name={(i) => i.name}
            note={note}
            progress={(i) => progress(i.saved)}
            contain={(i) => i.kind === "live"}
            onOpen={open}
            onHold={setMenuFor}
          />
        ) : (
          <View style={styles.empty}>
            <Ionicons name={current.icon} size={56} color="#4B5563" />
            <Text style={styles.emptyTitle}>Burası boş</Text>
            <Text style={styles.emptyText}>{current.empty}</Text>
          </View>
        )}
      </View>
      {menuFor && (
        <TvMenu
          title={menuFor.name}
          onClose={() => setMenuFor(null)}
          items={[
            ...(menuFor.kind === "live" ? [] : [{ icon: "information-circle-outline" as const, label: "Sayfasını aç", onPress: () => details(menuFor) }]),
            { icon: "trash-outline", label: tab === "history" ? "Geçmişten kaldır" : tab === "favorites" ? "Favorilerden çıkar" : "Listeden çıkar", onPress: () => remove(menuFor) },
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  phoneHead: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 8 },
  sideHead: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: tvSize(0, 14) },
  chips: { paddingHorizontal: 16, gap: 8 },
  chip: { height: 36, paddingHorizontal: 14, borderRadius: 18, justifyContent: "center", backgroundColor: "rgba(255,255,255,0.07)" },
  chipText: { color: "#9CA3AF", fontSize: 13, fontWeight: "600" },
  root: { flex: 1, flexDirection: "row", backgroundColor: "#000" },
  item: { flexDirection: "row", alignItems: "center", gap: 14, height: 62, paddingRight: 14, borderRadius: 10, overflow: "hidden", marginBottom: 4 },
  bar: { width: 4, height: 28, borderRadius: 2 },
  label: { flex: 1, color: "#9CA3AF", fontSize: 20, fontWeight: "600" },
  count: { color: "#6B7280", fontSize: 17, fontWeight: "600" },
  pane: { flex: 1, paddingTop: tvSize(48, 26) },
  head: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingLeft: tvSize(28, 20), paddingRight: tvSize(52, 20), marginBottom: 12 },
  title: { color: "#fff", fontSize: tvText(28, 22), fontWeight: "800" },
  hint: { color: "#9CA3AF", fontSize: tvText(16, 13) },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14, paddingBottom: 120, paddingHorizontal: 24 },
  emptyTitle: { color: "#fff", fontSize: tvText(24, 19), fontWeight: "700" },
  emptyText: { textAlign: "center", color: "#9CA3AF", fontSize: tvText(18, 14) },
});

import { useEntered, useOnEnter } from "@/src/tv/enter-content";
import { CategoryMenu } from "@/src/tv/list-menus";
import { arrangeGroups, useListPrefs } from "@/src/store/list-prefs-store";
import { usePlayerSettings } from "@/src/store/player-settings-store";
import { sortVod, VOD_SORTS } from "@/src/utils/sort-vod";
import { inGroup } from "@/src/utils/in-group";
import { FocusPressable } from "@/src/components/FocusPressable";
import { LightText, LightView } from "@/src/tv/light";
import { TvCategories, TvPosterGrid} from "@/src/tv/TvLists";
import { tvSide } from "@/src/tv/side";
import { useDeferredMount } from "@/src/tv/use-deferred-mount";
import { useGrowing } from "@/src/hooks/use-growing";
import { centreOn } from "@/src/tv/centre";
import { IS_TIZEN } from "@/src/tv/is-tizen";
import { androidTvFont, IS_ANDROID_TV, tvSize } from "@/src/tv/tv-size";
import { ratioBox, ratioFill } from "@/src/tv/aspect";
import React, { useMemo, useState, useDeferredValue, useRef } from "react";
import { View, Text, StyleSheet, Platform, Pressable, ActivityIndicator, FlatList } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { FocusMemoryScope, useRememberedFocus } from "@/src/hooks/use-focus-memory";
import type { Series } from "@/src/types/iptv";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { useIPTV } from "@/src/store/iptv-store";
import { useProfiles } from "@/src/store/profile-store";
import { useResponsive } from "@/src/hooks/use-responsive";
import { useI18n } from "@/src/store/i18n-store";
import { useTheme } from "@/src/store/theme-store";
import { filterSeries } from "@/src/utils/content-filter";
import { PosterArt, FocusFrame, POSTER_GROW, CARD_GUTTER } from "@/src/components/PosterArt";
import { SideCategories } from "@/src/components/SideItem";
import { SideSearch } from "@/src/components/SideSearch";
import { PhoneCategoryBar, prettyGroup } from "@/src/components/PhoneCategoryBar";
import { colors, spacing, radius, font as baseFont, screenBackground } from "@/src/theme/tokens";
import { cleanIPTVName } from "@/src/utils/clean-name";

const MemoizedSeriesCard = React.memo(SeriesCard, (prev, next) => {
  return prev.item.id === next.item.id && prev.index === next.index && prev.COL === next.COL && prev.GAP === next.GAP && prev.gutter === next.gutter;
});

const ALL = "all";
const CardPressable = IS_ANDROID_TV ? FocusPressable : Pressable;

// Web/Electron: FlashList v2 keeps every cell it ever created in its recycle
// pool, so one bad measurement (e.g. mid-resize) left all ~1600 posters mounted
// and the whole app sluggish. RN-web's FlatList really unmounts off-screen rows.
const IS_WEB = Platform.OS === "web";
const PosterGrid: any = IS_WEB ? FlatList : FlashList;
const WEB_GRID_PROPS = (cols: number) => ({
  initialNumToRender: cols * (IS_TIZEN ? 3 : 4),
  maxToRenderPerBatch: cols * (IS_TIZEN ? 1 : 2),
  windowSize: IS_TIZEN ? 3 : 5,
  removeClippedSubviews: true,
});

function SeriesCard({ item, first, index, list, router, COL, GAP, gutter = CARD_GUTTER }: any) {
  const entered = useEntered("series", !!first);
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const { hasTVPreferredFocus, onFocusRemember } = useRememberedFocus(item.id);
  const title = cleanIPTVName(item.name);
  return (
    <LightView style={{ width: "100%", paddingVertical: GAP / 2, paddingHorizontal: gutter }}>
      <CardPressable
        onFocus={() => { setFocused(true); onFocusRemember(); centreOn(list, index); }}
        onBlur={() => setFocused(false)}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        onPress={() => router.push({ pathname: "/series/[id]", params: { id: item.id } })}
        style={[{ width: "100%", ...ratioBox(2 / 3) }, focused && { transform: [{ scale: POSTER_GROW }] }]}
        focusable={true}
        hasTVPreferredFocus={entered || hasTVPreferredFocus}
      >
        <PosterArt style={ratioFill} uri={item.logo} title={title} recyclingKey={item.id} />
        <FocusFrame visible={focused || hovered} />
      </CardPressable>
      <LightText style={[styles.cardName, focused && styles.cardNameFocused]} numberOfLines={2} ellipsizeMode="tail">{title}</LightText>
    </LightView>
  );
}



function SeriesScreen() {
  const gridRef = useRef<any>(null);
  useOnEnter("series", () => gridRef.current?.scrollToOffset({ offset: 0, animated: false }));
  const router = useRouter();
  const playlist = useIPTV((s) => s.playlist);
  const vodsLoading = useIPTV((s) => s.vodsLoading);
  const { width, posterCols, isTVStyle, isPhone } = useResponsive();
  const GUTTER = isPhone ? 6 : CARD_GUTTER;
  const { t } = useI18n();
  const { accentColor } = useTheme();
  const COL = posterCols;
  const GAP = spacing.md;
  const [group, setGroup] = useState(ALL);
  const [search, setSearch] = useState("");
  const gridReady = useDeferredMount();
  const activeProfile = useProfiles((s) => s.active());
  const blocked = useMemo(() => activeProfile?.blockedKeywords || [], [activeProfile?.blockedKeywords]);

  const prefs = useListPrefs();
  const sort = usePlayerSettings((s) => s.vodSort);
  const setSort = usePlayerSettings((s) => s.setVodSort);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  // `prefs` is what arrangeGroups and the filter read.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const groups = useMemo(() => [ALL, ...arrangeGroups("series", playlist?.groups.series || [])], [playlist, prefs]);

  const deferredSearch = useDeferredValue(search);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const shown = useMemo(() => (playlist ? filterSeries(sortVod(playlist.series, sort), blocked) : []), [playlist, blocked, sort, prefs]);
  const items = useMemo(() => {
    let list = group === ALL ? shown : inGroup(shown, group);
    if (deferredSearch.trim()) {
      const q = deferredSearch.toLowerCase();
      list = list.filter((m) => m.name.toLowerCase().includes(q));
    }
    return list;
  }, [shown, group, deferredSearch]);

  const grow = useGrowing(items, `${group}|${deferredSearch}|${sort}`, COL * 3);

  if (!playlist) return <SafeAreaView style={styles.empty}><Text style={styles.emptyText}>{t("home.no_playlist") || "Çalma listesi yok"}</Text></SafeAreaView>;

  return (
    <FocusMemoryScope screenKey="series">
    <View style={[styles.container, isPhone && { flexDirection: "column" }]}>
      {/* SIDEBAR (TV/tablet/desktop; phones get PhoneCategoryBar) */}
      {!isPhone && (
      <View style={[styles.sidebar, tvSide.column]} {...(IS_TIZEN ? ({ dataSet: { tvside: "1" } } as any) : null)}>
        <Text style={tvSide.title}>{t("series.title")}</Text>
        <SideSearch value={search} onChange={setSearch} placeholder={t("series.search")} />
        <FocusPressable
          onPress={() => setSort(VOD_SORTS[(VOD_SORTS.findIndex((o) => o.value === sort) + 1) % VOD_SORTS.length].value)}
          style={({ focused }: any) => [tvSide.search, tvSide.button, focused && { backgroundColor: "rgba(255,255,255,0.14)" }]}
          testID="vod-sort"
        >
          <Ionicons name="swap-vertical" size={tvSize(18, 16)} color="#fff" />
          <Text style={tvSide.buttonText}>{`Sıra: ${VOD_SORTS.find((o) => o.value === sort)?.label}`}</Text>
        </FocusPressable>
        {IS_TIZEN ? (
          <TvCategories items={groups} active={group} label={(g) => (g === ALL ? t("live.all") : prettyGroup(g))} accentColor={accentColor} onSelect={setGroup} onHold={(g) => g !== ALL && setMenuFor(g)} />
        ) : (
          <SideCategories scope="series" items={groups} active={group} label={(g) => (g === ALL ? t("live.all") : prettyGroup(g))} accentColor={accentColor} onSelect={setGroup} onHold={(g) => g !== ALL && setMenuFor(g)} />
        )}
      </View>
      )}

        {menuFor && (
          <CategoryMenu
            kind="series"
            name={menuFor}
            names={playlist?.groups.series || []}
            label={prettyGroup(menuFor)}
            onHidden={() => setGroup(groups[groups.indexOf(menuFor) + 1] ?? groups[groups.indexOf(menuFor) - 1] ?? ALL)}
            onClose={() => setMenuFor(null)}
          />
        )}
      {/* CONTENT */}
      <View style={styles.content}>
        <SafeAreaView edges={["top"]} style={isTVStyle && { paddingTop: spacing.md }}>
          {isPhone ? (
            <PhoneCategoryBar
              title={t("series.title")}
              search={search}
              onSearch={setSearch}
              placeholder={t("series.search")}
              groups={groups}
              group={group}
              onGroup={setGroup}
              allLabel={t("live.all")}
              allKey={ALL}
              accentColor={accentColor}
              onHold={(g) => g !== ALL && setMenuFor(g)}
            />
          ) : null}
        </SafeAreaView>

        {vodsLoading && items.length === 0 ? (
          <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
            <ActivityIndicator size="large" color={accentColor} />
          </View>
        ) : IS_TIZEN && gridReady && items.length > 0 ? (
          <TvPosterGrid
            items={items}
            cols={COL}
            accentColor={accentColor}
            resetKey={`${group}|${deferredSearch}|${sort}`}
            name={(i) => cleanIPTVName(i.name)}
            onOpen={(i) => router.push({ pathname: "/series/[id]", params: { id: i.id } })}
          />
        ) : (
          gridReady && <PosterGrid
            ref={gridRef}
            data={grow.rows}
            onEndReached={grow.more}
            onEndReachedThreshold={3}
            numColumns={COL}
            key={`grid-${COL}`}
            keyExtractor={(i: Series) => i.id}
            contentContainerStyle={{ paddingLeft: isPhone ? spacing.md - GUTTER : spacing.lg - CARD_GUTTER, // TV: keep the last column clear of the screen edge (overscan).
              paddingRight: isPhone ? spacing.md - GUTTER : isTVStyle ? 40 : spacing.lg - CARD_GUTTER, paddingTop: isPhone ? spacing.md : 20, paddingBottom: 140 }}
            keyboardDismissMode="on-drag"
            renderItem={({ item, index }: { item: Series; index: number }) =>
              IS_WEB ? (
                // FlatList rows don't size cells; FlashList does (1/COL each).
                <View style={{ width: `${100 / COL}%` }}>
                  <MemoizedSeriesCard item={item} first={index === 0} index={index} list={gridRef} router={router} COL={COL} GAP={GAP} gutter={GUTTER} />
                </View>
              ) : (
                <MemoizedSeriesCard item={item} first={index === 0} index={index} list={gridRef} router={router} COL={COL} GAP={GAP} gutter={GUTTER} />
              )
            }
            {...(IS_WEB ? WEB_GRID_PROPS(COL) : null)}
            ListEmptyComponent={<Text style={[styles.emptyText, { textAlign: "center", marginTop: 40 }]}>{t("series.no_results")}</Text>}
          />
        )}
      </View>
    </View>
    </FocusMemoryScope>
  );
}

const font = androidTvFont(baseFont);

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: "row", backgroundColor: screenBackground },
  sidebar: { width: 220, backgroundColor: colors.surfaceSecondary, borderRightWidth: 1, borderColor: colors.border },
  groupItem: { paddingHorizontal: spacing.lg, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
  groupText: { color: colors.textMuted, fontSize: font.sm, fontWeight: "600", textTransform: "uppercase" },
  groupTextActive: { color: colors.onSurface, fontWeight: "800" },
  content: { flex: 1, flexDirection: "column" },
  title: { color: colors.onSurface, fontSize: font.xxl, fontWeight: "800", paddingTop: spacing.xl, paddingHorizontal: spacing.lg, marginBottom: spacing.md },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  emptyText: { color: colors.textMuted },
  poster: { borderRadius: radius.md, backgroundColor: colors.surfaceSecondary },
  name: { color: colors.onSurface, fontSize: font.sm, fontWeight: "600", marginTop: 6 },
  // Focus = opacity, not colour: a colour change re-lays out the text on the UI thread.
  cardName: { color: colors.onSurface, fontSize: font.sm, fontWeight: "600", paddingHorizontal: 4, marginTop: 10, opacity: 0.75 },
  cardNameFocused: { opacity: 1 },
});

// The router redraws every tab whenever the screen changes; without props this stops there.
const SeriesScreenScreen = React.memo(SeriesScreen);
export default function SeriesScreenTab() {
  return <SeriesScreenScreen />;
}

import { useEntered } from "@/src/tv/enter-content";
import { IS_TIZEN } from "@/src/tv/is-tizen";
import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  FlatList,
  TextInput,
  Platform,
  Animated,
  PanResponder,
  BackHandler,
} from "react-native";
import { BlurView } from "expo-blur";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";

import { LinearGradient } from "expo-linear-gradient";
import { PlayingBars, RowLight } from "@/src/components/RowLight";
import { ChannelAvatar, TILE } from "@/src/components/ChannelAvatar";
import { prettyGroup } from "@/src/components/PhoneCategoryBar";
import { useIPTV, currentEPG, getEpgNow } from "@/src/store/iptv-store";
import { useProfiles } from "@/src/store/profile-store";
import { useI18n } from "@/src/store/i18n-store";
import { arrangeGroups } from "@/src/store/list-prefs-store";
import { filterChannels } from "@/src/utils/content-filter";
import { sortLiveGroups } from "@/src/utils/sort-groups";
import { FocusPressable } from "@/src/components/FocusPressable";
import { cleanChannelName } from "@/src/utils/clean-name";
import { SideCategories } from "@/src/components/SideItem";
import { clockText } from "@/src/utils/clock";
import { IS_ANDROID_TV, tvSize, tvText } from "@/src/tv/tv-size";
import { TvChannelPanel } from "@/src/tv/TvChannelPanel";
import { glassPanel } from "./styles";
import { spacing, font, radius } from "@/src/theme/tokens";
import type { Channel, EPGProgram } from "@/src/types/iptv";

/**
 * - side:  desktop / tablet / landscape phone - frosted panel on the left, video stays visible.
 * - sheet: portrait phone - bottom sheet within thumb reach, drag down to close.
 */
export type ChannelsDrawerVariant = "side" | "sheet";

type Props = {
  visible: boolean;
  open: boolean;
  /** Category the viewer opened the channel from (Samsung TV). */
  group?: string;
  onToggle: () => void;
  onClose: () => void;
  channels: Channel[];
  selectedId?: string;
  onSelect: (channel: Channel) => void;
  accentColor: string;
  variant: ChannelsDrawerVariant;
};

const ALL = "all";
const FAVS = "favs";
/** The channels watched last, newest first. */
const RECENT = "recent";


/** Groups, filter and search shared by all three layouts. */
function useChannelBrowser(channels: Channel[], selectedId: string | undefined, open: boolean, openedGroup?: string) {
  const recentIds = useIPTV((s) => s.recentChannels);
  const playlist = useIPTV((s) => s.playlist);
  const favorites = useIPTV((s) => s.favorites);
  const activeProfile = useProfiles((s) => s.active());
  const blocked = useMemo(() => activeProfile?.blockedKeywords || [], [activeProfile?.blockedKeywords]);

  const groups = useMemo(() => {
    const live = sortLiveGroups(playlist?.groups.live || [], playlist?.channels || []);
    return [ALL, FAVS, RECENT, ...arrangeGroups("live", live)];
  }, [playlist]);

  const [group, setGroup] = useState(ALL);
  const [search, setSearch] = useState("");
  const query = useDeferredValue(search);

  // Each time the list opens, start in the current channel's category.
  useEffect(() => {
    if (!open) return;
    const current = channels.find((c) => String(c.id) === String(selectedId));
    const own = current?.group && groups.includes(current.group) ? current.group : ALL;
    // The category it was opened from, if the channel is in it.
    const holds = openedGroup === RECENT || openedGroup === ALL || (openedGroup === FAVS && !!favorites[String(selectedId)]);
    setGroup(openedGroup && holds ? openedGroup : own);
    setSearch("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const list = useMemo(() => {
    let out = filterChannels(channels, blocked);
    const q = query.trim().toLowerCase();
    // A search looks through every channel, not only the open category.
    if (q) return out.filter((c) => c.name.toLowerCase().includes(q) || (c.number || "") === q);
    if (group === RECENT) {
      const byId = new Map(out.map((c) => [String(c.id), c]));
      return recentIds.map((id) => byId.get(String(id))).filter((c): c is Channel => !!c);
    }
    if (group === FAVS) out = out.filter((c) => favorites[c.id]);
    else if (group !== ALL) out = out.filter((c) => c.group === group);
    return out;
  }, [channels, blocked, group, favorites, query, recentIds]);

  const selectedIndex = list.findIndex((c) => String(c.id) === String(selectedId));
  return useMemo(
    () => ({ groups, group, setGroup, search, setSearch, list, selectedIndex, favorites }),
    [groups, group, search, list, selectedIndex, favorites],
  );
}

function useNowPlaying(channel: Channel) {
  const programs = useIPTV((s) => s.epgByChannel[channel.epg_channel_id || ""]);
  return currentEPG(programs).current;
}

function progressOf(p?: EPGProgram) {
  if (!p) return 0;
  const start = new Date(p.start).getTime();
  const stop = new Date(p.stop).getTime();
  const now = new Date(getEpgNow()).getTime();
  return stop > start ? Math.min(1, Math.max(0, (now - start) / (stop - start))) : 0;
}

function groupLabel(g: string, t: (k: string) => string) {
  return g === ALL ? t("live.all") : g === FAVS ? t("live.favorites") : g === RECENT ? "Son izlenenler" : prettyGroup(g);
}

export function useCloseOnBack(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open || (Platform.OS === "web" && !IS_TIZEN)) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [open, onClose]);
}

export function PlayerChannelsDrawer(props: Props) {
  if (!props.visible) return null;
  if (IS_TIZEN) return <TvSidePanel {...props} />;
  if (IS_ANDROID_TV) return <AndroidTvPanel {...props} />;
  if (props.variant === "sheet") return <ChannelSheet {...props} />;
  return <ChannelSidePanel {...props} />;
}

// ---------------------------------------------------------------------------
// Shared pieces

const TV_SHADE = ["rgba(0,0,0,0.97)", "rgba(0,0,0,0.94)", "rgba(0,0,0,0.72)", "rgba(0,0,0,0)"] as const;

/** The open category and how many channels it holds. */
function PanelHead({ title, count }: { title: string; count: number }) {
  return (
    <View style={styles.head}>
      <Text style={styles.headTitle} numberOfLines={1}>{title}</Text>
      <Text style={styles.headCount}>{`${count} kanal`}</Text>
    </View>
  );
}

function EdgeTab({ onPress }: { onPress: () => void }) {
  // Phones have "Kanallar" among the buttons; the sign stayed on the picture all the time.
  if (Platform.OS !== "web") return null;
  return (
    <Pressable style={styles.edgeTab} onPress={onPress} hitSlop={10} testID="player-channels-tab">
      <Ionicons name="list" size={20} color="#fff" />
    </Pressable>
  );
}

function SearchField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useI18n();
  return (
    <View style={styles.search}>
      <Ionicons name="search" size={16} color="rgba(255,255,255,0.6)" />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={t("live.search")}
        placeholderTextColor="rgba(255,255,255,0.45)"
        style={styles.searchInput}
        autoCorrect={false}
        autoCapitalize="none"
        testID="player-channels-search"
      />
      {!!value && (
        <Pressable onPress={() => onChange("")} hitSlop={8}>
          <Ionicons name="close-circle" size={16} color="rgba(255,255,255,0.6)" />
        </Pressable>
      )}
    </View>
  );
}

type Browser = ReturnType<typeof useChannelBrowser>;

/** The open category; a press on it brings the categories, as Left does on a TV. */
function BrowserHeader({ browser, cats, setCats, accentColor, onClose }: {
  browser: Browser; cats: boolean; setCats: (v: boolean) => void; accentColor: string; onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <View style={styles.header}>
      <Pressable style={styles.headerOpen} onPress={() => { browser.setSearch(""); setCats(!cats); }} testID="player-channels-categories">
        {!cats && <Ionicons name="chevron-back" size={20} color={accentColor} />}
        <Text style={styles.headerTitle} numberOfLines={1}>{cats ? "Kategoriler" : groupLabel(browser.group, t)}</Text>
        {!cats && <Text style={styles.headCount}>{`${browser.list.length} kanal`}</Text>}
      </Pressable>
      <Pressable onPress={onClose} hitSlop={10} testID="player-channels-close">
        <Ionicons name="close" size={22} color="#fff" />
      </Pressable>
    </View>
  );
}

/** The channels, or the categories with the search above them. */
function BrowserBody({ browser, cats, setCats, selectedId, accentColor, onSelect, highlighted }: {
  browser: Browser; cats: boolean; setCats: (v: boolean) => void; selectedId?: string; accentColor: string;
  onSelect: (c: Channel) => void; highlighted?: number;
}) {
  const { t } = useI18n();
  return (
    <>
      {cats && <View style={styles.sideTools}><SearchField value={browser.search} onChange={browser.setSearch} /></View>}
      {cats && !browser.search ? (
        <View style={styles.cats}>
          <SideCategories items={browser.groups} active={browser.group} label={(g) => groupLabel(g, t)} accentColor={accentColor} onSelect={(g) => { browser.setGroup(g); setCats(false); }} />
        </View>
      ) : (
        <ChannelList browser={browser} selectedId={selectedId} accentColor={accentColor} onSelect={onSelect} highlighted={highlighted} />
      )}
    </>
  );
}

const ROW_HEIGHT = tvSize(84, 64);

const ChannelRow = React.memo(function ChannelRow({ item, index, selected, highlighted, isFav, accentColor, onSelect, onFocus, first, claim }: {
  item: Channel;
  index: number;
  selected: boolean;
  highlighted: boolean;
  isFav: boolean;
  accentColor: string;
  onSelect: (c: Channel) => void;
  onFocus?: (c: Channel) => void;
  first: boolean;
  claim: boolean;
}) {
  const entered = useEntered("player", first);
  const now = useNowPlaying(item);
  return (
    <FocusPressable
      hasTVPreferredFocus={entered || (claim && selected)}
      onFocus={() => onFocus?.(item)}
      onPress={() => onSelect(item)}
      style={({ focused, hovered }: any) => [
        styles.row,
        hovered && styles.rowHover,
      ]}
    >
      {({ focused }: any) => {
      const mark = focused || highlighted ? "#fff" : accentColor; // on the red row, small red signs would not show
      return (<>
      {(focused || highlighted) && <RowLight color={accentColor} />}
      {(focused || highlighted) && <View style={[styles.rowMarker, { backgroundColor: accentColor }]} />}
      <View style={styles.rowLogo}>
        <ChannelAvatar name={item.name} logo={item.logo} imageStyle={styles.logoImg} textStyle={{ fontSize: tvText(16, 13) }} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.rowName, selected && styles.rowPlaying]} numberOfLines={1}>
          {cleanChannelName(item.name)}
        </Text>
        <Text style={styles.rowProg} numberOfLines={1}>
          <Text style={styles.rowNum}>{item.number || index + 1}</Text>
          {now ? `   ${now.title}` : ""}
        </Text>
        {now && (
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${Math.round(progressOf(now) * 100)}%`, backgroundColor: mark }]} />
            </View>
        )}
      </View>
      {isFav && <Ionicons name="heart" size={14} color={mark} style={{ marginLeft: 6 }} />}
      {selected && <PlayingBars color={mark} />}
      </>);
      }}
    </FocusPressable>
  );
});

const ChannelList = React.memo(function ChannelList({ browser, selectedId, accentColor, onSelect, onFocus, claim, highlighted = -1 }: {
  browser: ReturnType<typeof useChannelBrowser>;
  selectedId?: string;
  accentColor: string;
  onSelect: (c: Channel) => void;
  onFocus?: (c: Channel) => void;
  highlighted?: number;
  /** Android TV: focus the playing channel. */
  claim?: boolean;
}) {
  const { t } = useI18n();
  const ref = useRef<FlatList<Channel>>(null);
  const { list, selectedIndex, favorites } = browser;

  useEffect(() => {
    if (highlighted < 0 || highlighted >= list.length) return;
    ref.current?.scrollToIndex({ index: highlighted, viewPosition: 0.5, animated: true });
  }, [highlighted, list.length]);

  // Android TV: the list glides under the cursor instead of jumping half a page at the edge.
  const latest = useRef({ list, onFocus });
  latest.current = { list, onFocus };
  const height = useRef(0);
  const cursor = useCallback((c: Channel) => {
    latest.current.onFocus?.(c);
    const at = latest.current.list.indexOf(c);
    if (!IS_ANDROID_TV || at < 0 || !height.current) return;
    ref.current?.scrollToOffset({ offset: Math.max(0, at * ROW_HEIGHT - (height.current - ROW_HEIGHT) / 2), animated: true });
  }, []);

  if (!list.length) {
    return <Text style={styles.empty}>{t("live.no_results")}</Text>;
  }
  return (
    <FlatList
      ref={ref}
      onLayout={(e) => { height.current = e.nativeEvent.layout.height; }}
      data={list}
      // A new category or search starts a fresh list (and its initial scroll position).
      key={`${browser.group}|${browser.search}`}
      keyExtractor={(c) => String(c.id)}
      initialNumToRender={IS_ANDROID_TV ? 11 : 16}
      maxToRenderPerBatch={IS_ANDROID_TV ? 6 : 16}
      windowSize={IS_ANDROID_TV ? 3 : 7}
      removeClippedSubviews={Platform.OS === "android"}
      getItemLayout={(_, index) => ({ length: ROW_HEIGHT, offset: ROW_HEIGHT * index, index })}
      initialScrollIndex={selectedIndex > 3 ? selectedIndex - 3 : 0}
      keyboardShouldPersistTaps="handled"
      renderItem={({ item, index }) => (
        <ChannelRow
          item={item}
          index={index}
          selected={String(item.id) === String(selectedId)}
          highlighted={index === highlighted}
          isFav={!!favorites[item.id]}
          accentColor={accentColor}
          onSelect={onSelect}
          onFocus={cursor}
          first={index === Math.max(0, selectedIndex)}
          claim={!!claim}
        />
      )}
    />
  );
});

// ---------------------------------------------------------------------------
// Desktop / tablet: left side panel

function ChannelSidePanel({ open, onToggle, onClose, channels, selectedId, onSelect, accentColor }: Props) {
  const [cats, setCats] = useState(false);
  useEffect(() => setCats(false), [open]);
  const browser = useChannelBrowser(channels, selectedId, open);
  const [highlighted, setHighlighted] = useState(-1);
  useCloseOnBack(open, onClose);

  useEffect(() => {
    setHighlighted(-1);
  }, [open, browser.group, browser.search]);

  // Keyboard (Mac / PC): C toggles, Esc closes, arrows + Enter pick a channel.
  const keyState = useRef({ open, cats, highlighted, list: browser.list, selectedIndex: browser.selectedIndex, onToggle, onClose, onSelect });
  keyState.current = { open, cats, highlighted, list: browser.list, selectedIndex: browser.selectedIndex, onToggle, onClose, onSelect };
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const onKeyDown = (e: KeyboardEvent) => {
      const s = keyState.current;
      const typing = (e.target as HTMLElement | null)?.tagName === "INPUT";
      const isC = e.key.toLowerCase() === "c" && !e.metaKey && !e.ctrlKey && !e.altKey;
      if (!s.open) {
        if (!typing && isC) {
          e.preventDefault();
          s.onToggle();
        }
        return;
      }
      if (e.key === "Escape" || (!typing && isC)) {
        e.preventDefault();
        s.onClose();
      } else if (!typing && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        e.stopPropagation();
        setCats(e.key === "ArrowLeft");
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!s.list.length) return;
        const from = s.highlighted >= 0 ? s.highlighted : Math.max(0, s.selectedIndex);
        const step = s.highlighted >= 0 || s.selectedIndex < 0 ? (e.key === "ArrowDown" ? 1 : -1) : 0;
        setHighlighted(Math.min(s.list.length - 1, Math.max(0, from + step)));
      } else if (e.key === "Enter" && s.highlighted >= 0 && s.list[s.highlighted]) {
        e.preventDefault();
        s.onSelect(s.list[s.highlighted]);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  if (!open) return <EdgeTab onPress={onToggle} />;
  return (
    <View style={styles.sideOverlay} pointerEvents="box-none">
      <SafeAreaView edges={["top", "bottom", "left"]} style={styles.sidePanel} testID="player-channels-panel">
        <BlurView intensity={glassPanel.blurIntensity} tint={glassPanel.blurTint} style={StyleSheet.absoluteFillObject} />
        <BrowserHeader browser={browser} cats={cats} setCats={setCats} accentColor={accentColor} onClose={onClose} />
        <BrowserBody browser={browser} cats={cats} setCats={setCats} selectedId={selectedId} accentColor={accentColor} onSelect={onSelect} highlighted={highlighted} />
      </SafeAreaView>
      <Pressable style={styles.backdrop} onPress={onClose} />
    </View>
  );
}

/** Android TV: OK while watching. Categories, channels and the schedule of the chosen one, like TvChannelPanel. */
function AndroidTvPanel(props: Props) {
  useCloseOnBack(props.open, props.onClose);
  return props.open ? <AndroidTvColumns key={props.group} {...props} /> : null;
}

function AndroidTvColumns({ channels, selectedId, onSelect: select, accentColor, group }: Props) {
  // The player passes a new function each time it redraws; the rows need not follow.
  const latest = useRef(select);
  latest.current = select;
  const onSelect = useRef((c: Channel) => latest.current(c)).current;
  const { t } = useI18n();
  const browser = useChannelBrowser(channels, selectedId, true, group);
  // The playing channel takes the focus when the panel opens, not when another category is shown.
  const [picked, setPicked] = useState(false);
  const [shown, setShown] = useState<Channel | undefined>(() => channels.find((c) => String(c.id) === String(selectedId)));
  const programmes = useIPTV((s) => s.epgByChannel[shown?.epg_channel_id || ""]);
  const now = Date.parse(getEpgNow());
  const coming = (programmes || []).filter((p) => Date.parse(p.stop) > now).slice(0, 12);
  return (
    <View style={styles.tvOverlay} testID="player-channels-panel">
      <LinearGradient colors={TV_SHADE} locations={[0, 0.3, 0.62, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={styles.tvCats}>
        <SideCategories scope="player" items={browser.groups} active={browser.group} label={(g) => groupLabel(g, t)} accentColor={accentColor} onSelect={(g) => { setPicked(true); browser.setGroup(g); }} />
      </View>
      <View style={styles.tvList}>
        <PanelHead title={groupLabel(browser.group, t)} count={browser.list.length} />
        <ChannelList browser={browser} selectedId={selectedId} accentColor={accentColor} onSelect={onSelect} onFocus={setShown} claim={!picked} />
      </View>
      {!!shown && (
        <View style={styles.tvInfo}>
          <Text style={styles.tvHead} numberOfLines={1}>{cleanChannelName(shown.name)}</Text>
          {coming.map((p, i) => (
            <Text key={p.start} style={[styles.tvProg, i === 0 && Date.parse(p.start) <= now && { color: accentColor, fontWeight: "700" }]} numberOfLines={1}>
              {`${clockText(Date.parse(p.start))}   ${p.title}`}
            </Text>
          ))}
          {!coming.length && <Text style={styles.tvProg}>Yayın akışı yok</Text>}
        </View>
      )}
    </View>
  );
}

function TvSidePanel({ open, onClose, channels, selectedId, onSelect, accentColor, group }: Props) {
  useCloseOnBack(open, onClose);
  if (!open) return null;
  return <TvChannelPanel key={group} channels={channels} selectedId={selectedId} openedGroup={group} accentColor={accentColor} onSelect={onSelect} />;
}


// ---------------------------------------------------------------------------
// Phone (portrait): bottom sheet

function ChannelSheet({ open, onToggle, onClose, channels, selectedId, onSelect, accentColor }: Props) {
  const [cats, setCats] = useState(false);
  useEffect(() => setCats(false), [open]);
  const browser = useChannelBrowser(channels, selectedId, open);
  useCloseOnBack(open, onClose);
  const drag = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (open) drag.setValue(0);
  }, [open, drag]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) => drag.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_, g) => {
          if (g.dy > 120 || g.vy > 1) onClose();
          else Animated.spring(drag, { toValue: 0, useNativeDriver: Platform.OS !== "web" }).start();
        },
      }),
    [drag, onClose]
  );

  if (!open) return <EdgeTab onPress={onToggle} />;
  return (
    <View style={styles.sheetOverlay} pointerEvents="box-none">
      <Pressable style={styles.backdrop} onPress={onClose} />
      <Animated.View style={[styles.sheet, { transform: [{ translateY: drag }] }]} testID="player-channels-sheet">
        <BlurView intensity={glassPanel.blurIntensity} tint={glassPanel.blurTint} style={StyleSheet.absoluteFillObject} />
        <View {...pan.panHandlers} style={styles.sheetGrab}>
          <View style={styles.sheetHandle} />
          <BrowserHeader browser={browser} cats={cats} setCats={setCats} accentColor={accentColor} onClose={onClose} />
        </View>
        <SafeAreaView edges={["bottom"]} style={{ flex: 1 }}>
          <BrowserBody browser={browser} cats={cats} setCats={setCats} selectedId={selectedId} accentColor={accentColor} onSelect={onSelect} />
        </SafeAreaView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  tvOverlay: { ...StyleSheet.absoluteFillObject, zIndex: 30, flexDirection: "row" },
  tvCats: { width: 320, paddingTop: 40, paddingLeft: 24, paddingRight: 12 },
  tvList: { width: 500, paddingHorizontal: 16 },
  tvInfo: { flex: 1, paddingHorizontal: 28 },
  tvHead: { color: "#fff", fontSize: tvText(26, 18), fontWeight: "800", marginTop: 28, marginBottom: 14, marginLeft: 12 },
  tvProg: { color: "#EBEBEB", fontSize: tvText(18, 14), lineHeight: tvText(48, 28), marginLeft: 12 },
  head: { flexDirection: "row", alignItems: "baseline", gap: 16, marginTop: tvSize(28, 4), marginBottom: tvSize(14, 8), marginHorizontal: tvSize(12, spacing.md) },
  headTitle: { flex: 1, color: "#fff", fontSize: tvText(26, 17), fontWeight: "800" },
  headCount: { color: "#9CA3AF", fontSize: tvText(16, 12) },
  edgeTab: {
    position: "absolute",
    left: 0,
    top: "50%",
    marginTop: -24,
    width: 28,
    height: 48,
    borderTopRightRadius: 14,
    borderBottomRightRadius: 14,
    backgroundColor: "rgba(0,0,0,0.7)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 20,
  },
  backdrop: { flex: 1 },

  // side
  sideOverlay: { ...StyleSheet.absoluteFillObject, flexDirection: "row", zIndex: 30 },
  sidePanel: {
    width: 380,
    maxWidth: "85%",
    height: "100%",
    overflow: "hidden",
    backgroundColor: glassPanel.backgroundColor,
    borderRightWidth: 1,
    borderRightColor: "rgba(255,255,255,0.12)",
  },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md },
  headerOpen: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  headerTitle: { flex: 1, color: "#fff", fontSize: 18, fontWeight: "800" },
  cats: { flex: 1, paddingHorizontal: spacing.md },
  sideTools: { paddingHorizontal: spacing.md, gap: spacing.sm, paddingBottom: spacing.sm },

  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 36,
    paddingHorizontal: 10,
    borderRadius: radius.md,
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  searchInput: {
    flex: 1,
    color: "#fff",
    fontSize: font.base,
    height: "100%",
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : null),
  },


  row: {
    height: ROW_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    borderRadius: 10,
    overflow: "hidden",
  },
  rowHover: { backgroundColor: "rgba(255,255,255,0.08)" },
  rowPlaying: { fontWeight: "800" },
  rowMarker: { position: "absolute", left: 0, top: 0, bottom: 0, width: tvSize(4, 3) },
  rowNum: { color: "#9CA3AF", fontVariant: ["tabular-nums"] },
  rowLogo: { width: tvSize(72, 54), height: tvSize(48, 36), borderRadius: radius.sm, marginRight: tvSize(16, 12), backgroundColor: TILE, overflow: "hidden" },
  logoImg: { width: "100%", height: "100%" },
  rowName: { color: "#fff", fontSize: tvText(20, 15), fontWeight: "600" },
  rowProg: { color: "rgba(255,255,255,0.55)", fontSize: tvText(16, 12), marginTop: 1 },
  track: { height: 3, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.15)", marginTop: 5, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 2 },
  empty: { color: "rgba(255,255,255,0.6)", textAlign: "center", padding: spacing.lg },

  // sheet (phone)
  sheetOverlay: { ...StyleSheet.absoluteFillObject, zIndex: 30 },
  sheet: {
    height: "68%",
    overflow: "hidden",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    backgroundColor: glassPanel.backgroundColor,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.12)",
  },
  sheetGrab: { paddingTop: 8 },
  sheetHandle: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.35)" },
});

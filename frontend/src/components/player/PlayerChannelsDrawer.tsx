import { useEntered } from "@/src/tv/enter-content";
import { focusGrow } from "@/src/theme/focus";
import { IS_TIZEN } from "@/src/tv/is-tizen";
import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  FlatList,
  ScrollView,
  TextInput,
  Platform,
  Animated,
  PanResponder,
  BackHandler,
} from "react-native";
import { BlurView } from "expo-blur";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";

import { ChannelAvatar } from "@/src/components/ChannelAvatar";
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

function EdgeTab({ onPress }: { onPress: () => void }) {
  return (
    <Pressable style={styles.edgeTab} onPress={onPress} hitSlop={10} testID="player-channels-tab">
      <Ionicons name="list" size={20} color="#fff" />
    </Pressable>
  );
}

function CategoryChips({ groups, group, setGroup, accentColor, large, selectOnFocus }: {
  groups: string[];
  group: string;
  setGroup: (g: string) => void;
  accentColor: string;
  large?: boolean;
  selectOnFocus?: boolean;
}) {
  const { t } = useI18n();
  // Keep the active category in view (it may be far to the right when the list opens).
  const scrollRef = useRef<ScrollView>(null);
  const offsets = useRef<Record<string, number>>({});
  const scrollToActive = (g: string) => {
    const x = offsets.current[g];
    if (x != null) scrollRef.current?.scrollTo({ x: Math.max(0, x - 24), animated: true });
  };
  useEffect(() => {
    scrollToActive(group);
  }, [group]);

  return (
    <ScrollView ref={scrollRef} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      {groups.map((g) => {
        const active = g === group;
        return (
          <Pressable
            key={g}
            onLayout={(e) => {
              offsets.current[g] = e.nativeEvent.layout.x;
              if (g === group) scrollToActive(g);
            }}
            focusable
            onFocus={selectOnFocus ? () => setGroup(g) : undefined}
            onPress={() => setGroup(g)}
            style={({ focused }: any) => [
              styles.chip,
              large && styles.chipLarge,
              active && { backgroundColor: accentColor, borderColor: accentColor },
              focused && focusGrow,
            ]}
          >
            <Text style={[styles.chipText, large && styles.chipTextLarge, active && styles.chipTextActive]} numberOfLines={1}>
              {groupLabel(g, t)}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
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
        (hovered || highlighted) && styles.rowHover,
        selected && styles.rowSelected,
        (focused || highlighted) && { backgroundColor: "rgba(255,255,255,0.2)" },
      ]}
    >
      {({ focused }: any) => (<>
      {selected && <View style={[styles.rowMarker, { backgroundColor: accentColor }]} />}
      <Text style={styles.rowNum}>{item.number || index + 1}</Text>
      <View style={styles.rowLogo}>
        <ChannelAvatar name={item.name} logo={item.logo} imageStyle={styles.logoImg} textStyle={{ fontSize: 12 }} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.rowName, selected && !focused && !highlighted && { color: accentColor }]} numberOfLines={1}>
          {cleanChannelName(item.name)}
        </Text>
        {now ? (
          <>
            <Text style={styles.rowProg} numberOfLines={1}>{now.title}</Text>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${Math.round(progressOf(now) * 100)}%`, backgroundColor: accentColor }]} />
            </View>
          </>
        ) : (
          !!item.group && <Text style={styles.rowProg} numberOfLines={1}>{prettyGroup(item.group)}</Text>
        )}
      </View>
      {isFav && <Ionicons name="heart" size={14} color={accentColor} style={{ marginLeft: 6 }} />}
      </>)}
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
  const browser = useChannelBrowser(channels, selectedId, open);
  const [highlighted, setHighlighted] = useState(-1);
  useCloseOnBack(open, onClose);

  useEffect(() => {
    setHighlighted(-1);
  }, [open, browser.group, browser.search]);

  // Keyboard (Mac / PC): C toggles, Esc closes, arrows + Enter pick a channel.
  const keyState = useRef({ open, highlighted, list: browser.list, selectedIndex: browser.selectedIndex, onToggle, onClose, onSelect });
  keyState.current = { open, highlighted, list: browser.list, selectedIndex: browser.selectedIndex, onToggle, onClose, onSelect };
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
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Kanallar</Text>
          {Platform.OS === "web" && <Text style={styles.headerHint}>C · Esc · ↑↓</Text>}
          <Pressable onPress={onClose} hitSlop={10} testID="player-channels-close">
            <Ionicons name="close" size={22} color="#fff" />
          </Pressable>
        </View>
        <View style={styles.sideTools}>
          <SearchField value={browser.search} onChange={browser.setSearch} />
          <CategoryChips groups={browser.groups} group={browser.group} setGroup={browser.setGroup} accentColor={accentColor} />
        </View>
        <ChannelList browser={browser} selectedId={selectedId} accentColor={accentColor} onSelect={onSelect} highlighted={highlighted} />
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
      <View style={styles.tvCats}>
        <SideCategories scope="player" items={browser.groups} active={browser.group} label={(g) => groupLabel(g, t)} accentColor={accentColor} onSelect={(g) => { setPicked(true); browser.setGroup(g); }} />
      </View>
      <View style={styles.tvList}>
        <Text style={styles.tvHead} numberOfLines={1}>{groupLabel(browser.group, t)}</Text>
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
          <View style={styles.sheetHeader}>
            <Text style={styles.headerTitle}>Kanallar</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={22} color="#fff" />
            </Pressable>
          </View>
        </View>
        <View style={styles.sideTools}>
          <SearchField value={browser.search} onChange={browser.setSearch} />
          <CategoryChips groups={browser.groups} group={browser.group} setGroup={browser.setGroup} accentColor={accentColor} />
        </View>
        <SafeAreaView edges={["bottom"]} style={{ flex: 1 }}>
          <ChannelList browser={browser} selectedId={selectedId} accentColor={accentColor} onSelect={onSelect} />
        </SafeAreaView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  tvOverlay: { ...StyleSheet.absoluteFillObject, zIndex: 30, flexDirection: "row", backgroundColor: "rgba(0,0,0,0.35)" },
  tvCats: { width: 320, paddingTop: 40, paddingLeft: 24, paddingRight: 12, backgroundColor: "rgba(5,5,5,0.92)" },
  tvList: { width: 500, paddingHorizontal: 16, backgroundColor: "rgba(18,18,20,0.94)" },
  tvInfo: { flex: 1, paddingHorizontal: 28, backgroundColor: "rgba(0,0,0,0.45)" },
  tvHead: { color: "#fff", fontSize: tvText(22, 18), fontWeight: "800", marginTop: 28, marginBottom: 14, marginLeft: 12 },
  tvProg: { color: "#E5E7EB", fontSize: tvText(18, 14), lineHeight: tvText(48, 28), marginLeft: 12 },
  edgeTab: {
    position: "absolute",
    left: 0,
    top: "50%",
    marginTop: -24,
    width: 28,
    height: 48,
    borderTopRightRadius: 14,
    borderBottomRightRadius: 14,
    backgroundColor: "rgba(20,20,24,0.7)",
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
  header: { flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.md, paddingBottom: spacing.sm },
  headerTitle: { color: "#fff", fontSize: font.lg, fontWeight: "bold", flex: 1 },
  headerHint: { color: "rgba(255,255,255,0.45)", fontSize: 12 },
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

  chips: { gap: 6, paddingRight: spacing.md },
  chip: {
    paddingHorizontal: 12,
    height: 28,
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  chipLarge: { height: 40, paddingHorizontal: 18, borderWidth: 2 },
  chipText: { color: "rgba(255,255,255,0.75)", fontSize: 13, maxWidth: 180 },
  chipTextLarge: { fontSize: 16, maxWidth: 260 },
  chipTextActive: { color: "#fff", fontWeight: "700" },

  row: {
    height: ROW_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    borderRadius: 10,
  },
  rowHover: { backgroundColor: "rgba(255,255,255,0.08)" },
  rowSelected: { backgroundColor: "rgba(255,255,255,0.12)" },
  rowMarker: { position: "absolute", left: 0, top: 10, bottom: 10, width: 3, borderRadius: 2 },
  rowNum: { width: tvSize(48, 34), color: "rgba(255,255,255,0.45)", fontSize: tvText(16, 12), fontVariant: ["tabular-nums"] },
  rowLogo: { width: tvSize(64, 36), height: tvSize(46, 36), borderRadius: radius.sm, marginRight: 10, backgroundColor: "rgba(255,255,255,0.1)", overflow: "hidden" },
  logoImg: { width: "100%", height: "100%" },
  rowName: { color: "#fff", fontSize: tvText(18, font.base), fontWeight: "600" },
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
  sheetHeader: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
});

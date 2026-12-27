import { fillTone } from "@/src/utils/color";
import { useOnEnter } from "@/src/tv/enter-content";
import { chosenChip, focusChip, focusGrow, focusWash } from "@/src/theme/focus";
import { FocusFrame } from "@/src/components/PosterArt";
import { clockText } from "@/src/utils/clock";
import { CategoryMenu, ChannelMenu } from "@/src/tv/list-menus";
import { arrangeGroups, useListPrefs } from "@/src/store/list-prefs-store";
import { TV_GUIDE_PAD, TvGuide } from "@/src/tv/TvGuide";
import { useLiveReturn } from "@/src/tv/live-return";
import { useLiveWide } from "@/src/tv/live-wide";
import { TvCategories } from "@/src/tv/TvLists";
import { TV_SIDE_W as SIDE_W, tvSide } from "@/src/tv/side";
import { rightClick, SideCategories } from "@/src/components/SideItem";
import { SideSearch } from "@/src/components/SideSearch";
import { useDeferredMount } from "@/src/tv/use-deferred-mount";
import { useGrowing } from "@/src/hooks/use-growing";
import { centreOn } from "@/src/tv/centre";
import { IS_TIZEN } from "@/src/tv/is-tizen";
import { androidTvFont, IS_ANDROID_TV, ON_TV, tvText, tvSize } from "@/src/tv/tv-size";
import { tvToast } from "@/src/tv/setup";
import React, { useMemo, useState, useEffect, useDeferredValue, useRef, useCallback } from "react";
import { LOW_END } from "@/src/utils/perf";
import { View, Text, StyleSheet, Pressable, ScrollView, Platform, useWindowDimensions } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useIsFocused } from "@react-navigation/native";

import { useIPTV } from "@/src/store/iptv-store";
import { useProfiles } from "@/src/store/profile-store";
import { useI18n } from "@/src/store/i18n-store";
import { usePlayerSettings } from "@/src/store/player-settings-store";
import { withLiveFormat } from "@/src/utils/live-format";
import { filterChannels } from "@/src/utils/content-filter";
import { inGroup } from "@/src/utils/in-group";
import { sortLiveGroups } from "@/src/utils/sort-groups";
import { PlayingBars, RowLight } from "@/src/components/RowLight";
import { cleanChannelName } from "@/src/utils/clean-name";
import { ChannelAvatar } from "@/src/components/ChannelAvatar";
import { useTheme } from "@/src/store/theme-store";
import { colors, spacing, radius, font as baseFont, screenBackground } from "@/src/theme/tokens";
import type { Channel, EPGProgram } from "@/src/types/iptv";
import type { Reminder } from "@/src/store/reminders-store";
import MiniPlayer from "./MiniPlayer";
import type { StreamStats } from "@/src/services/recoveringHls";
import { FocusPressable } from "./FocusPressable";
import { create } from "zustand";
import { LightText, LightView } from "@/src/tv/light";
import { fetchCatchupUrl } from "@/src/services/provider";
import { useReminders, reminderId } from "@/src/store/reminders-store";
import { prettyGroup } from "@/src/components/PhoneCategoryBar";

const ALL = "all";
const NO_CHANNELS: Channel[] = [];
const FAVS = "favs";

const PIXELS_PER_MINUTE = 6;
const ROW_H = tvSize(64, 60);
// TV boxes draw the guide with a weak CPU: every programme block is a view, so keep the
// window to the hours anyone browses from the couch (1h back, 5h ahead).
// The Samsung TV build is a web page, but behaves like the other TVs here.
const IS_NATIVE = Platform.OS !== "web" || IS_TIZEN;
const HOURS_BACK = IS_NATIVE ? 1 : 2;
const HOURS_TO_SHOW = IS_NATIVE ? 6 : 24;
const TOTAL_WIDTH = HOURS_TO_SHOW * 60 * PIXELS_PER_MINUTE;
// On TV the preview stream starts only once the selection settles: decoding video is the
// heaviest thing a cheap box does, so zapping through the list shouldn't open each channel.
// Light mode waits longer so scrolling the channel list never starts a decode.
// On a Samsung TV only OK starts a preview, never moving through the list.
const PREVIEW_DELAY_MS = IS_TIZEN ? 250 : IS_NATIVE ? (LOW_END ? 2500 : 1000) : 0;

const HOUR_STEP_PX = 3 * 60 * PIXELS_PER_MINUTE;

/** "#RRGGBB" + alpha → rgba(), for tinted fills of the accent color. */
function withAlpha(hex: string, a: number) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return `rgba(255,255,255,${a})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function resolutionLabel(h: number) {
  if (h >= 2000) return "4K";
  if (h >= 1000) return "1080p";
  if (h >= 700) return "720p";
  return `${h}p`;
}

function buildWebVideoUrl(rawUrl: string) {
  const uri = String(rawUrl || "");
  if (!uri || !uri.includes("/api/play/") || uri.includes("proxy=1")) return uri;
  return `${uri}${uri.includes("?") ? "&" : "?"}proxy=1`;
}

export default function LiveTVDesktop() {
  const router = useRouter();
  const playlist = useIPTV((s) => s.playlist);
  const epgByChannel = useIPTV((s) => s.epgByChannel);
  const favorites = useIPTV((s) => s.favorites);
  const toggleFavorite = useIPTV((s) => s.toggleFavorite);
  const pushRecent = useIPTV((s) => s.pushRecent);
  const config = useIPTV((s) => s.config);
  const reminders = useReminders((s) => s.reminders);
  const toggleReminder = useReminders((s) => s.toggle);

  const [activeGroup, setActiveGroup] = useState<string>(ALL);
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  // Remembered across launches (Settings > Live TV shows the same switch).
  // Without any guide data the switch would hide every channel, so then it does nothing.
  const hasGuide = useIPTV((s) => Object.values(s.epgByChannel).some((l) => l.length > 0));
  const hideNoGuide = usePlayerSettings((s) => s.hideNoGuide) && hasGuide;
  const liveFormat = usePlayerSettings((s) => s.liveFormat);
  usePlayerSettings((s) => s.clock24); // redraw the times when the format changes
  const setHideNoGuideSetting = usePlayerSettings((s) => s.setHideNoGuide);
  const setHideNoGuide = (fn: (v: boolean) => boolean) => setHideNoGuideSetting(fn(hideNoGuide));
  const [streamStats, setStreamStats] = useState<StreamStats | null>(null);
  // Every update re-renders both lists. A Samsung TV can't afford that every 2 s, so there it
  // only changes with the channel (and the live buffer figure is left out).
  const onPreviewStats = useCallback((s: StreamStats | null) => {
    if (!IS_TIZEN) return setStreamStats(s);
    setStreamStats((prev) => (prev && s && prev.height === s.height && prev.codec === s.codec ? prev : s));
  }, []);
  const activeProfile = useProfiles((s) => s.active());
  const blocked = useMemo(() => activeProfile?.blockedKeywords || [], [activeProfile?.blockedKeywords]);
  const { t, locale } = useI18n();
  const dateLocale = ON_TV ? (locale === "en" ? "en-GB" : "tr-TR") : undefined;
  const { accentColor } = useTheme();

  // Small windows (laptops, half-screen): shrink the preview so the info panel keeps
  // room, and drop the toolbar's long labels instead of letting buttons overlap.
  const { width: winW } = useWindowDimensions();
  const contentW = IS_TIZEN ? window.innerWidth : winW - 72 - SIDE_W; // nav rail + groups sidebar
  const compact = contentW < 1000;
  const previewH = Math.round(Math.min(320, Math.max(180, (contentW * 0.5 * 9) / 16)));
  const channelColW = IS_ANDROID_TV ? 400 : compact ? 210 : 260;

  const sortedLiveGroups = useMemo(
    () => sortLiveGroups(playlist?.groups.live || [], playlist?.channels || []),
    [playlist]
  );
  const prefs = useListPrefs();
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [channelMenu, setChannelMenu] = useState<Channel | null>(null);
  // `prefs` is what arrangeGroups and the filter read.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const groups = useMemo(() => [ALL, FAVS, ...arrangeGroups("live", sortedLiveGroups)], [sortedLiveGroups, prefs]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const shownChannels = useMemo(() => (playlist ? filterChannels(playlist.channels, blocked) : NO_CHANNELS), [playlist, blocked, prefs]);
  // Favourites and the guide matter only while they choose what is listed.
  const favs = activeGroup === FAVS ? favorites : null;
  const guide = hideNoGuide ? epgByChannel : null;
  const channels: Channel[] = useMemo(() => {
    let list = shownChannels;
    if (favs) {
      list = list.filter((c) => favs[c.id]);
    } else if (activeGroup !== ALL) {
      list = inGroup(list, activeGroup);
    }
    if (deferredSearch.trim()) {
      const q = deferredSearch.toLowerCase();
      list = list.filter((c) => c.name.toLowerCase().includes(q));
    }
    if (guide) list = list.filter((c) => (guide[c.epg_channel_id || ""] || []).length > 0);
    return list;
  }, [shownChannels, activeGroup, favs, deferredSearch, guide]);

  const [previewChannel, setPreviewChannel] = useState<Channel | null>(null);
  // The channel actually streaming in the preview (lags previewChannel on TV, see PREVIEW_DELAY_MS).
  const [streamChannel, setStreamChannel] = useState<Channel | null>(null);
  useEffect(() => {
    if (!PREVIEW_DELAY_MS) {
      setStreamChannel(previewChannel);
      return;
    }
    const t = setTimeout(() => setStreamChannel(previewChannel), PREVIEW_DELAY_MS);
    return () => clearTimeout(t);
  }, [previewChannel]);

  // The Xtream account allows a single stream connection: the preview must be gone
  // before the full-screen player connects, and must not keep streaming while this tab
  // sits in the background.
  const isFocused = useIsFocused();
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (isFocused) setLeaving(false);
  }, [isFocused]);
  // Android TV: building the player holds the app up for a second, so the screen comes first.
  const [settled, setSettled] = useState(!IS_ANDROID_TV);
  useEffect(() => {
    if (!IS_ANDROID_TV) return;
    if (!isFocused) return setSettled(false);
    const t = setTimeout(() => setSettled(true), 700);
    return () => clearTimeout(t);
  }, [isFocused]);
  const previewActive = isFocused && !leaving && settled;
  // Samsung TV: back from a channel. Its stream goes on in the preview, with sound, and the
  // guide opens on it. Set while rendering, so that no other channel is started first.
  const box = useRef<any>(null);
  const handOver = useRef<(() => boolean) | null>(null);
  const [sound, setSound] = useState(false);
  const playerMuted = usePlayerSettings((s) => s.muted);
  const back = useLiveReturn();
  const [visit, setVisit] = useState(0);
  if (back.visit !== visit) {
    setVisit(back.visit);
    const ch = playlist?.channels.find((c) => c.id === back.id);
    if (ch) {
      setPreviewChannel(ch);
      setStreamChannel(ch);
      setSound(true);
      if (!channels.some((c) => c.id === ch.id)) {
        setSearch("");
        setActiveGroup(ch.group && groups.includes(ch.group) ? ch.group : ALL);
      }
    }
  }
  useEffect(() => {
    if (!isFocused && !leaving) setSound(false);
  }, [isFocused, leaving]);
  useLiveWide(isFocused, box, visit);

  const openFullscreen = (ch: Channel) => {
    pushRecent(ch.id);
    const go = () =>
      router.push({ pathname: "/player", params: { url: ch.url, title: ch.name, kind: "live", itemId: ch.id, logo: ch.logo || "", group: activeGroup } });
    if (!IS_NATIVE) return go();
    // Already playing: the same video grows to the full screen.
    if (IS_TIZEN && streamChannel?.id === ch.id && handOver.current?.()) {
      setLeaving(true);
      return go();
    }
    setLeaving(true); // unmount the preview (releases its connection) first
    setTimeout(go, 300);
  };

  // TV remote: first press previews a channel, pressing it again goes full screen
  // (the desktop equivalent of click-to-preview + clicking the preview).
  const onChannelPress = (item: Channel) => {
    if (IS_NATIVE && previewChannel?.id === item.id) openFullscreen(item);
    else {
      setPreviewChannel(item);
      if (ON_TV) setSound(true);
    }
  };

  useEffect(() => {
    // Samsung TV: the category follows the cursor. Keep the running preview meanwhile; the
    // account allows one connection and reconnecting on every step would block it.
    if (ON_TV && previewChannel) return;
    if (channels.length > 0 && (!previewChannel || !channels.find(c => c.id === previewChannel.id))) {
      setPreviewChannel(channels[0]);
    }
  }, [channels, previewChannel]);

  // --- Numeric zapping: type a channel number to jump straight to it ---
  const [zapBuffer, setZapBuffer] = useState("");
  const zapTimer = useRef<any>(null);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (!/^[0-9]$/.test(e.key)) return;

      setZapBuffer((prev) => {
        const next = (prev + e.key).slice(-4);
        if (zapTimer.current) clearTimeout(zapTimer.current);
        zapTimer.current = setTimeout(() => {
          setZapBuffer((current) => {
            const match = channels.find((c, idx) => (c.number || String(idx + 1)) === current);
            if (match) setPreviewChannel(match);
            return "";
          });
        }, 1200);
        return next;
      });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (zapTimer.current) clearTimeout(zapTimer.current);
    };
  }, [channels]);

  // --- Connection prewarm: open the socket to the stream before the user clicks it ---
  const prewarmed = useRef<Set<string>>(new Set());
  const prewarmChannel = (item: Channel) => {
    if (IS_NATIVE || prewarmed.current.has(item.id)) return;
    prewarmed.current.add(item.id);
    // Only the connection is wanted: drop the body as soon as headers arrive. A live .ts
    // URL never ends, so an unread response kept downloading in the background for good.
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    fetch(buildWebVideoUrl(item.url), { signal: ctrl.signal })
      .then(() => ctrl.abort())
      .catch(() => {})
      .finally(() => clearTimeout(timer));
  };

  // --- Catch-up: build a timeshift URL for a past program and play it ---
  const playCatchup = async (item: Channel, prog: any) => {
    if (!config || config.type !== "xtream" || !config.server || !config.username || !config.password) return;
    try {
      const durationMin = Math.round(getDurationMin(prog.start, prog.stop));
      const url = await fetchCatchupUrl(config, item.id, new Date(prog.start).toISOString(), durationMin);
      const data = { url };
      if (data.url) {
        pushRecent(item.id);
        router.push({ pathname: "/player", params: { url: data.url, title: `${item.name} · ${prog.title}`, kind: "live", itemId: item.id, logo: item.logo || "" } });
      }
    } catch {
      // provider unreachable or catchup not actually supported - silently ignore
    }
  };

  // Stable handler for the memoized guide rows (playCatchup/toggleReminder change every render).
  const programActions = useRef({ playCatchup, toggleReminder });
  programActions.current = { playCatchup, toggleReminder };
  const onProgramPress = useCallback((ch: Channel, prog: EPGProgram, action: "catchup" | "remind") => {
    if (action === "catchup") programActions.current.playCatchup(ch, prog);
    else programActions.current.toggleReminder(ch, prog);
  }, []);

  // EPG Grid Calculations
  const [now, setNow] = useState(Date.now());
  // Only tick while this screen is visible: behind the full-screen player every tick
  // re-rendered the whole guide.
  useEffect(() => {
    if (!isFocused) return;
    setNow(Date.now());
    const int = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(int);
  }, [isFocused]);

  // Day picker: 0 = today (window starts HOURS_BACK before now), other days start at
  // midnight on the web (24h window) or at the same clock time on TV (short window).
  const [dayOffset, setDayOffset] = useState(0);
  const gridStart = useMemo(() => {
    const d = new Date();
    if (dayOffset === 0 || IS_NATIVE) {
      d.setHours(d.getHours() - HOURS_BACK, 0, 0, 0);
    } else {
      d.setHours(0, 0, 0, 0);
    }
    d.setDate(d.getDate() + dayOffset);
    return d.getTime();
  }, [dayOffset]);
  const gridScrollRef = useRef<any>(null);
  const gridScrollX = useRef(0);
  // Left edge of the visible guide, updated when scrolling settles: titles of programmes
  // that started off-screen are shifted to stay readable (TV boxes skip this; it re-renders rows).
  const [viewLeft, setViewLeft] = useState(0);
  const viewLeftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noteScrollX = useCallback((x: number) => {
    gridScrollX.current = x;
    if (IS_NATIVE) return;
    if (viewLeftTimer.current) clearTimeout(viewLeftTimer.current);
    viewLeftTimer.current = setTimeout(() => setViewLeft(Math.round(x)), 120);
  }, []);
  const scrollGridTo = useCallback((x: number, animated = true) => {
    const max = Math.max(0, TOTAL_WIDTH - 400);
    const clamped = Math.min(max, Math.max(0, x));
    gridScrollRef.current?.scrollTo({ x: clamped, y: 0, animated });
    noteScrollX(clamped);
  }, [noteScrollX]);
  const revealProgram = useCallback((left: number) => {
    const seen = winW - 96 - SIDE_W - channelColW;
    if (left < gridScrollX.current || left > gridScrollX.current + seen - 240) scrollGridTo(Math.max(0, left - 60));
  }, [scrollGridTo, winW, channelColW]);
  const goToNow = useCallback(() => {
    setDayOffset(0);
    // After the day switch re-renders the grid, put "now" a little in from the left edge.
    setTimeout(() => {
      const d = new Date();
      d.setHours(d.getHours() - HOURS_BACK, 0, 0, 0);
      scrollGridTo(((Date.now() - d.getTime()) / 60000) * PIXELS_PER_MINUTE - 30 * PIXELS_PER_MINUTE, false);
    }, 0);
  }, [scrollGridTo]);
  useEffect(() => { goToNow(); }, [goToNow]);
  const dayChips = useMemo(() => {
    const maxBack = playlist?.channels?.some((c) => c.catchup) ? 3 : 1;
    const out: { offset: number; label: string }[] = [];
    for (let o = -maxBack; o <= 1; o++) {
      const d = new Date();
      d.setDate(d.getDate() + o);
      const label = o === 0 ? t("epg.today") : o === -1 ? t("epg.yesterday") : o === 1 ? t("epg.tomorrow")
        : d.toLocaleDateString(dateLocale, { weekday: "short", day: "numeric" });
      out.push({ offset: o, label });
    }
    return out;
  }, [playlist, t, dateLocale]);
  const dayTitle = useMemo(() => new Date(gridStart + HOURS_BACK * 3600000).toLocaleDateString(dateLocale, { weekday: "long", day: "numeric", month: "long" }), [gridStart, dateLocale]);

  const currentTimeOffset = ((now - gridStart) / 60000) * PIXELS_PER_MINUTE;

  const leftListRef = useRef<any>(null);
  const rightListRef = useRef<any>(null);
  // The two lists mirror each other's vertical offset. Only the list the user is
  // scrolling drives the other; the mirrored scroll's own onScroll is ignored, otherwise
  // each programmatic scroll bounced back and forth on every frame.
  const scrollDriver = useRef<"left" | "right" | null>(null);
  const driverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listY = useRef(0);
  const syncScroll = (from: "left" | "right", y: number) => {
    if (isFocused) listY.current = y;
    if (scrollDriver.current && scrollDriver.current !== from) return;
    scrollDriver.current = from;
    if (driverTimer.current) clearTimeout(driverTimer.current);
    driverTimer.current = setTimeout(() => { scrollDriver.current = null; }, 150);
    (from === "left" ? rightListRef : leftListRef).current?.scrollToOffset({ offset: y, animated: false });
  };

  // While another screen (the full-screen player) covers this one, the lists get no size,
  // and a FlashList with no size draws every row: ~10,000 channels and their guide rows
  // (135k DOM nodes), re-rendered on each tick. That froze the app for seconds at a time
  // and starved the player's buffer. Give the lists no rows while hidden and put the
  // scroll position back when the screen returns.
  const listsReady = useDeferredMount();
  // Android keeps the size of a covered screen, so there the rows stay: drawing them all again
  // on each return took a good part of a second.
  const grow = useGrowing(channels, `${activeGroup}|${deferredSearch}`, 8);
  const guideData = (isFocused || Platform.OS === "android") && listsReady ? grow.rows : NO_CHANNELS;
  // Android TV: back from a channel, the remote's focus goes to that channel.
  const claimed = useRef(0);
  useOnEnter("live", () => {
    const at = Math.max(0, channels.findIndex((c) => c.id === previewChannel?.id));
    if (!channels[at]) return;
    grow.upTo(at);
    const wait = at < grow.rows.length ? 0 : 200;
    setTimeout(() => leftListRef.current?.scrollToOffset({ offset: Math.max(0, (at - 2) * ROW_H), animated: false }), wait);
    setTimeout(() => useClaim.setState({ id: channels[at].id }), wait + 120);
    setTimeout(() => useClaim.setState({ id: null }), wait + 700);
  });
  useEffect(() => {
    if (!isFocused) return;
    if (IS_ANDROID_TV && claimed.current !== visit) {
      claimed.current = visit;
      const at = channels.findIndex((c) => c.id === back.id);
      if (at >= 0) {
        grow.upTo(at);
        listY.current = Math.max(0, (at - 2) * ROW_H);
        setTimeout(() => useClaim.setState({ id: back.id }), 350);
        setTimeout(() => useClaim.setState({ id: null }), 900);
      }
    }
    const t = setTimeout(() => {
      leftListRef.current?.scrollToOffset({ offset: listY.current, animated: false });
      rightListRef.current?.scrollToOffset({ offset: listY.current, animated: false });
      scrollGridTo(gridScrollX.current, false);
    }, 50);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFocused, scrollGridTo]);

  const rowExtra = useMemo(() => ({ previewChannel, favorites, accentColor }), [previewChannel, favorites, accentColor]);
  // Always the latest handlers behind one stable object, so rows don't re-render for them.
  const rowActions = useRef({ press: onChannelPress, hover: prewarmChannel, favorite: toggleFavorite, menu: setChannelMenu, cursor: (i: number) => centreOn(leftListRef, i) });
  rowActions.current = { press: onChannelPress, hover: prewarmChannel, favorite: toggleFavorite, menu: setChannelMenu, cursor: (i: number) => centreOn(leftListRef, i) };

  // Kept between redraws: this screen redraws often (preview, sound, clock) and on a TV box
  // each pass over these lists took a tenth of a second.
  const categories = useMemo(() => IS_TIZEN ? null : (
    <SideCategories
      scope="live"
      items={groups}
      active={activeGroup}
      label={(g) => (g === ALL ? t("live.all") : g === FAVS ? t("live.favorites") : prettyGroup(g))}
      accentColor={accentColor}
      onSelect={setActiveGroup}
      onHold={(g) => g !== ALL && g !== FAVS && setMenuFor(g)}
    />
  ), [groups, activeGroup, accentColor, t]);
  const sync = useRef(syncScroll);
  sync.current = syncScroll;
  const channelList = useMemo(() => IS_TIZEN ? null : (
    <FlashList
      ref={leftListRef}
      data={guideData}
      onEndReached={grow.more}
      onEndReachedThreshold={3}
      keyExtractor={(c: Channel) => c.id}
      showsVerticalScrollIndicator={false}
      scrollEventThrottle={16}
      onScroll={(e: any) => sync.current("left", e.nativeEvent.contentOffset.y)}
      extraData={rowExtra}
      renderItem={({ item, index }: { item: Channel; index: number }) => (
        <ChannelRow
          item={item}
          index={index}
          isSelected={previewChannel?.id === item.id}
          isFavorite={!!favorites[item.id]}
          accentColor={accentColor}
          actions={rowActions}
        />
      )}
    />
  ), [guideData, grow.more, rowExtra, previewChannel?.id, favorites, accentColor]);
  const guideList = useMemo(() => IS_TIZEN ? null : (
    <FlashList
      ref={rightListRef}
      data={guideData}
      // Follows the channel column; see GridPane.
      scrollEnabled={!IS_ANDROID_TV}
      keyExtractor={(c: Channel) => c.id}
      showsVerticalScrollIndicator={true}
      scrollEventThrottle={16}
      onScroll={(e: any) => sync.current("right", e.nativeEvent.contentOffset.y)}
      renderItem={({ item }: { item: Channel }) => (
        <GuideRow
          channel={item}
          progs={epgByChannel[item.epg_channel_id || ""]}
          gridStart={gridStart}
          now={now}
          isSelected={previewChannel?.id === item.id}
          accentColor={accentColor}
          reminders={reminders}
          onProgramPress={onProgramPress}
          noScheduleLabel={t("epg.no_schedule")}
          viewLeft={viewLeft}
          onReveal={IS_ANDROID_TV ? revealProgram : undefined}
        />
      )}
    />
  ), [guideData, epgByChannel, gridStart, now, previewChannel?.id, accentColor, reminders, onProgramPress, t, viewLeft, revealProgram]);

  const previewEpg = previewChannel ? (epgByChannel[previewChannel.epg_channel_id || ""] || []) : [];
  const previewCurrentProg = previewEpg.find((p: any) => new Date(p.start).getTime() <= now && new Date(p.stop).getTime() > now);
  const previewNextProg = previewEpg.find((p: any) => new Date(p.start).getTime() > now);

  const fmtTime = clockText;

  const getDurationMin = (start: string, stop: string) => {
    return Math.max(1, (new Date(stop).getTime() - new Date(start).getTime()) / 60000);
  };

  return (
    <View ref={box} style={styles.container} {...(IS_TIZEN ? ({ dataSet: { tvlive: "1" } } as any) : null)}>
      {/* EXTREME LEFT SIDEBAR: GROUPS */}
      <View style={[styles.sidebar, tvSide.column]} {...({ dataSet: { tvside: "1" } } as any)}>
        <Text style={tvSide.title}>{t("tab.live")}</Text>
        <SideSearch value={search} onChange={setSearch} placeholder={t("live.search")} />
        <FocusPressable
          onPress={() => router.push("/multiview")}
          style={({ focused }: any) => [tvSide.search, tvSide.button, focused && focusWash()]}
          testID="live-multiview"
        >
          <Ionicons name="grid-outline" size={16} color="#fff" />
          <Text style={tvSide.buttonText}>Çoklu Ekran</Text>
        </FocusPressable>
        {menuFor && (
          <CategoryMenu
            kind="live"
            name={menuFor}
            names={sortedLiveGroups}
            label={prettyGroup(menuFor)}
            onHidden={() => setActiveGroup(groups[groups.indexOf(menuFor) + 1] ?? groups[groups.indexOf(menuFor) - 1] ?? ALL)}
            onClose={() => setMenuFor(null)}
          />
        )}
        {channelMenu && (
          <ChannelMenu
            channel={channelMenu}
            label={cleanChannelName(channelMenu.name)}
            favorite={!!favorites[channelMenu.id]}
            onFavorite={() => toggleFavorite({ item_id: channelMenu.id, kind: "live", name: channelMenu.name, logo: channelMenu.logo, url: channelMenu.url })}
            onClose={() => setChannelMenu(null)}
          />
        )}
        {IS_TIZEN ? (
          <TvCategories
            items={groups}
            active={activeGroup}
            label={(g) => (g === ALL ? t("live.all") : g === FAVS ? t("live.favorites") : prettyGroup(g))}
            accentColor={accentColor}
            onSelect={setActiveGroup}
            onHold={(g) => g !== ALL && g !== FAVS && setMenuFor(g)}
          />
        ) : (
          categories
        )}
      </View>

      <View style={[styles.content, IS_TIZEN && { flexGrow: 0, flexShrink: 0, flexBasis: "100vw" as any, paddingLeft: TV_GUIDE_PAD }]} {...(IS_TIZEN ? ({ dataSet: { tvwide: "1" } } as any) : null)}>
        {/* TOP: MINI PLAYER & INFO */}
        <View style={[styles.topArea, { height: previewH }]}>
          <View style={[styles.playerWrapper, { height: previewH }]}>
            {streamChannel && previewActive ? (
              <MiniPlayer src={buildWebVideoUrl(withLiveFormat(streamChannel.url, liveFormat))} isPlaying={true} muted={!sound || playerMuted} onStats={onPreviewStats} handOver={handOver} />
            ) : (
              <View style={styles.noPlayer}><Ionicons name="tv" size={48} color={colors.textMuted} /></View>
            )}
            {zapBuffer.length > 0 && (
              <View style={styles.zapOverlay} pointerEvents="none">
                <Text style={styles.zapText}>{zapBuffer}</Text>
              </View>
            )}
            {previewChannel && (
              <FocusPressable
                style={StyleSheet.absoluteFill}
                onPress={() => openFullscreen(previewChannel)}
              >
                {({ focused }: any) => (
                  <>
                    <FocusFrame visible={focused} round={0} />
                    <View style={[styles.fullscreenIcon, focused && focusGrow()]}>
                      <Ionicons name="expand" size={24} color="#fff" />
                    </View>
                  </>
                )}
              </FocusPressable>
            )}
          </View>
          <View style={styles.infoWrapper}>
            {previewChannel ? (
              <>
                <View style={styles.infoChHeader}>
                  <View style={{ width: 64, height: 64, borderRadius: 8, overflow: "hidden" }}>
                    <ChannelAvatar
                      name={previewChannel.name}
                      logo={previewChannel.logo}
                      imageStyle={styles.infoChLogo}
                      textStyle={{ fontSize: 22 }}
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.infoChName} numberOfLines={1}>{cleanChannelName(previewChannel.name)}</Text>
                    <Text style={styles.infoChGroup}>{prettyGroup(previewChannel.group || "")}</Text>
                    {streamStats && streamChannel?.id === previewChannel.id && (
                      <View style={styles.badgeRow} testID="live-stream-stats">
                        <Text style={[styles.badge, { borderColor: accentColor, color: accentColor }]}>{resolutionLabel(streamStats.height)}</Text>
                        {!!streamStats.codec && <Text style={styles.badge}>{streamStats.codec}</Text>}
                        {!!streamStats.fps && <Text style={styles.badge}>{streamStats.fps} fps</Text>}
                        {!!streamStats.kbps && <Text style={styles.badge}>{(streamStats.kbps / 1000).toFixed(1)} Mb/s</Text>}
                        {!IS_TIZEN && (
                        <View style={styles.bufferBadge}>
                          <View style={[styles.bufferDot, { backgroundColor: streamStats.bufferSec >= 10 ? "#34C759" : streamStats.bufferSec >= 4 ? "#FFB020" : "#FF453A" }]} />
                          <Text style={styles.bufferText}>{t("stats.buffer")} {Math.round(streamStats.bufferSec)} sn</Text>
                        </View>
                        )}
                      </View>
                    )}
                  </View>
                </View>

                {previewCurrentProg ? (
                  <View style={styles.infoProgBox}>
                    <Text style={styles.infoNowPlaying}>ŞİMDİ YAYINDA</Text>
                    <Text style={styles.infoProgTitle} numberOfLines={2}>{previewCurrentProg.title}</Text>
                    
                    <View style={styles.progMeta}>
                      <Text style={styles.progTime}>{fmtTime(previewCurrentProg.start)} - {fmtTime(previewCurrentProg.stop)}</Text>
                      <Text style={styles.progDuration}>{Math.round(getDurationMin(previewCurrentProg.start, previewCurrentProg.stop))} dk</Text>
                    </View>
                    
                    {/* Progress Bar */}
                    <View style={styles.progressTrack}>
                      <View style={[styles.progressFill, { width: `${Math.min(100, Math.max(0, ((now - new Date(previewCurrentProg.start).getTime()) / (new Date(previewCurrentProg.stop).getTime() - new Date(previewCurrentProg.start).getTime())) * 100))}%`, backgroundColor: accentColor }]} />
                    </View>
                    
                    <Text style={styles.infoProgDesc} numberOfLines={3}>{previewCurrentProg.desc || "Açıklama yok."}</Text>

                    {previewNextProg && (
                      <View style={styles.upNextBox}>
                        <Text style={styles.infoNowPlaying}>SIRADAKİ</Text>
                        <Text style={styles.upNextTitle}>{previewNextProg.title}</Text>
                        <Text style={styles.progTime}>{fmtTime(previewNextProg.start)} - {fmtTime(previewNextProg.stop)}</Text>
                        {(() => {
                          const on = !!reminders[reminderId(previewChannel.id, previewNextProg.start)];
                          return (
                            <FocusPressable
                              onPress={() => toggleReminder(previewChannel, previewNextProg)}
                              style={({ focused }: any) => [
                                styles.remindBtn,
                                on && chosenChip(),
                                focused && focusChip(on),
                              ]}
                              testID="live-remind-next"
                            >
                              <Ionicons name={on ? "notifications" : "notifications-outline"} size={14} color="#fff" />
                              <Text style={styles.remindText}>{on ? "Hatırlatıcı kuruldu" : "Hatırlat"}</Text>
                            </FocusPressable>
                          );
                        })()}
                      </View>
                    )}
                  </View>
                ) : (
                  <View style={styles.infoProgBox}>
                    <Text style={styles.infoProgDesc}>Bu kanal için yayın akışı bilgisi yok.</Text>
                  </View>
                )}
              </>
            ) : null}
          </View>
        </View>

        {/* GUIDE TOOLBAR: day, day picker, hour navigation */}
        <View style={styles.guideBar}>
          {!compact && <Text style={styles.guideDay} numberOfLines={1}>{dayTitle}</Text>}
          <View style={styles.dayChips}>
            {dayChips.map(({ offset, label }) => {
              const on = offset === dayOffset;
              return (
                <FocusPressable
                  key={offset}
                  onPress={() => { setDayOffset(offset); setTimeout(() => scrollGridTo(offset === 0 ? (((now - gridStart) / 60000) - 30) * PIXELS_PER_MINUTE : 18 * 60 * PIXELS_PER_MINUTE, false), 0); }}
                  style={({ focused }: any) => [styles.dayChip, on && chosenChip(), focused && focusChip(on)]}
                  testID={`epg-day-${offset}`}
                >
                  <Text style={[styles.dayChipText, on && { color: "#fff" }]}>{label}</Text>
                </FocusPressable>
              );
            })}
          </View>
          <View style={styles.hourNav}>
            <FocusPressable onPress={() => scrollGridTo(gridScrollX.current - HOUR_STEP_PX)} style={({ focused }: any) => [styles.navBtn, focused && focusGrow()]} testID="epg-back">
              <Text style={styles.navBtnText}>{t("epg.back")}</Text>
            </FocusPressable>
            <FocusPressable onPress={goToNow} style={({ focused }: any) => [styles.navBtn, { borderColor: accentColor }, focused && focusGrow()]} testID="epg-now">
              {({ focused }: any) => <Text style={[styles.navBtnText, { color: focused ? "#fff" : accentColor }]}>{t("epg.now")}</Text>}
            </FocusPressable>
            <FocusPressable onPress={() => scrollGridTo(gridScrollX.current + HOUR_STEP_PX)} style={({ focused }: any) => [styles.navBtn, focused && focusGrow()]} testID="epg-fwd">
              <Text style={styles.navBtnText}>{t("epg.fwd")}</Text>
            </FocusPressable>
            <FocusPressable onPress={() => (hasGuide || !IS_TIZEN ? setHideNoGuide((v) => !v) : tvToast("Bu listede yayın akışı yok"))} style={({ focused }: any) => [styles.navBtn, hideNoGuide && { backgroundColor: withAlpha(accentColor, 0.25), borderColor: accentColor }, focused && focusGrow()]} testID="epg-hide-empty" accessibilityLabel={t("epg.hide_empty")}>
              <Ionicons name={hideNoGuide ? "eye-off" : "eye-off-outline"} size={14} color="#fff" />
              {!compact && <Text style={styles.navBtnText}>{t("epg.hide_empty")}</Text>}
            </FocusPressable>
          </View>
        </View>

        {/* BOTTOM: 2D EPG GRID */}
        {IS_TIZEN ? (
          listsReady && (
            <TvGuide
              channels={channels}
              epg={epgByChannel}
              favorites={favorites}
              hasReminder={(ch, p) => !!reminders[reminderId(ch.id, p.start)]}
              reminders={reminders}
              selectedId={previewChannel?.id}
              gridStart={gridStart}
              hours={HOURS_TO_SHOW}
              now={now}
              accentColor={accentColor}
              noSchedule={t("epg.no_schedule")}
              heading={activeGroup === ALL ? t("live.all") : activeGroup === FAVS ? t("live.favorites") : prettyGroup(activeGroup)}
              resetKey={`${activeGroup}|${deferredSearch}`}
              onChannel={onChannelPress}
              onHold={setChannelMenu}
              onProgram={onProgramPress}
              scroller={gridScrollRef}
            />
          )
        ) : (
        <View style={styles.gridContainer}>
          {/* LEFT COLUMN: Channels */}
          <View style={[styles.gridLeftCol, { width: channelColW }]}>
            <View style={styles.gridHeaderLeft}>
              <Ionicons name="search" size={16} color={colors.textMuted} />
              <Text style={styles.gridHeaderText}>Kanallar</Text>
            </View>
            {channelList}
          </View>

          {/* RIGHT COLUMN: Scrolling Grid */}
          <GridScroll
            ref={gridScrollRef}
            horizontal
            showsHorizontalScrollIndicator={true}
            style={styles.gridScrollArea}
            contentContainerStyle={{ width: TOTAL_WIDTH, flexDirection: "column" }}
            scrollEventThrottle={32}
            onScroll={(e: any) => noteScrollX(e.nativeEvent.contentOffset.x)}
          >
            {/* Timeline Header */}
            <View style={styles.timelineHeader}>
              {Array.from({ length: HOURS_TO_SHOW }).map((_, i) => {
                const d = new Date(gridStart + i * 3600000);
                return (
                  <View key={i} style={[styles.timeSlot, { width: 60 * PIXELS_PER_MINUTE }]}>
                    <Text style={styles.timeSlotText}>{clockText(d)}</Text>
                  </View>
                );
              })}
            </View>

            {/* Now: time pill on the ruler + line through the rows */}
            {currentTimeOffset > 0 && currentTimeOffset < TOTAL_WIDTH && (
              <>
                <View style={[styles.currentTimeLine, { left: currentTimeOffset, backgroundColor: accentColor }]} pointerEvents="none" />
                <View style={[styles.nowPill, { left: currentTimeOffset - 28, backgroundColor: fillTone(accentColor) }]} pointerEvents="none" testID="epg-now-pill">
                  <Text style={styles.nowPillText}>{fmtClock(now)}</Text>
                </View>
              </>
            )}

            {/* Programs List. Needs an explicit width: inside the horizontal ScrollView a
                flex child collapses to 0px wide, which left the whole guide blank. */}
            <View style={{ width: TOTAL_WIDTH, flex: 1 }}>
            {guideList}
            </View>
          </GridScroll>
        </View>
        )}
      </View>
    </View>
  );
}

const fmtClock = clockText;

/**
 * Android TV: the guide's hours, moved by scrollTo only. Android makes every scrollable area
 * focusable, so the remote landed on the empty grid, where Down paged through the list and OK
 * did nothing.
 */
const GridPane = React.forwardRef<any, any>(function GridPane({ style, contentContainerStyle, onScroll, children }, ref) {
  const [x, setX] = useState(0);
  React.useImperativeHandle(ref, () => ({
    scrollTo: (to: { x?: number }) => {
      setX(to.x ?? 0);
      onScroll?.({ nativeEvent: { contentOffset: { x: to.x ?? 0 } } });
    },
  }));
  return (
    <View style={[style, { overflow: "hidden" }]}>
      <View style={[contentContainerStyle, { flex: 1, marginLeft: -x }]}>{children}</View>
    </View>
  );
});
const GridScroll: any = IS_ANDROID_TV ? GridPane : ScrollView;

/** Android TV: the channel the remote should go to. Only its row listens, not the whole list. */
const useClaim = create<{ id: string | null }>(() => ({ id: null }));

/**
 * One channel in the left column. Memoized: the list calls renderItem for every visible row
 * each time it scrolls or loads more, and redrawing them all made holding Down stutter on TVs.
 */
const ChannelRow = React.memo(function ChannelRow({
  item,
  index,
  isSelected,
  isFavorite,
  accentColor,
  actions,
}: {
  item: Channel;
  index: number;
  isSelected: boolean;
  isFavorite: boolean;
  accentColor: string;
  actions: React.MutableRefObject<{ press: (c: Channel) => void; hover: (c: Channel) => void; favorite: (i: any) => void; menu: (c: Channel) => void; cursor: (i: number) => void }>;
}) {
  const claimed = useClaim((s) => s.id === item.id);
  const heart = <Ionicons name={isFavorite ? "heart" : "heart-outline"} size={16} color={isFavorite ? colors.error : colors.textMuted} />;
  return (
    <FocusPressable
      style={({ focused }: any) => [
        styles.channelCell,
        isSelected && { backgroundColor: "rgba(255,255,255,0.05)" },
        focused && { backgroundColor: colors.surfaceTertiary, borderLeftColor: accentColor },
      ]}
      hasTVPreferredFocus={claimed}
      onFocus={() => actions.current.cursor(index)}
      onPress={() => actions.current.press(item)}
      onLongPress={() => actions.current.menu(item)}
      {...rightClick(() => actions.current.menu(item))}
      // @ts-ignore - web-only hover event, used to prewarm the stream connection
      onHoverIn={() => actions.current.hover(item)}
    >
      {({ focused }: any) => (
        <>
          {focused && <RowLight color={accentColor} />}
          <LightText style={styles.chNum}>{String(item.number || index + 1)}</LightText>
          <LightView style={{ width: tvSize(42, 34), height: tvSize(42, 34), marginRight: tvSize(14, 10), borderRadius: 4, overflow: "hidden" }}>
            <ChannelAvatar name={item.name} logo={item.logo} imageStyle={styles.chLogo} textStyle={{ fontSize: tvText(15, 12) }} />
          </LightView>
          <LightText style={[styles.chNameText, isSelected && { fontWeight: "800" }]} numberOfLines={1} ellipsizeMode="tail">{cleanChannelName(item.name)}</LightText>
          {isSelected && <View style={{ marginRight: 10 }}><PlayingBars color={focused ? "#fff" : accentColor} /></View>}
          {item.catchup && <Ionicons name="time-outline" size={14} color={colors.textMuted} style={{ marginRight: 4 }} />}
          {/* Android TV: as a button the heart would take the remote's focus from the channel; hold OK there. */}
          {IS_ANDROID_TV ? (
            heart
          ) : (
            <Pressable onPress={() => actions.current.favorite({ item_id: item.id, kind: "live", name: item.name, logo: item.logo, url: item.url })}>{heart}</Pressable>
          )}
        </>
      )}
    </FocusPressable>
  );
});

/**
 * One channel's row of the guide. Memoized: on a TV box re-rendering every row's
 * programme blocks on each selection change was a large part of the lag.
 */
const GuideRow = React.memo(function GuideRow({
  channel,
  progs,
  gridStart,
  now,
  isSelected,
  accentColor,
  reminders,
  onProgramPress,
  noScheduleLabel,
  viewLeft,
  onReveal,
}: {
  channel: Channel;
  progs: EPGProgram[] | undefined;
  gridStart: number;
  now: number;
  isSelected: boolean;
  accentColor: string;
  reminders: Record<string, Reminder>;
  onProgramPress: (ch: Channel, prog: EPGProgram, action: "catchup" | "remind") => void;
  noScheduleLabel: string;
  viewLeft: number;
  /** Android TV: the remote reached the programme at this position. */
  onReveal?: (left: number) => void;
}) {
  usePlayerSettings((s) => s.clock24);
  const gridEnd = gridStart + HOURS_TO_SHOW * 3600000;
  const blocks = useMemo(() => {
    const out: { p: EPGProgram; s: number; e: number }[] = [];
    for (const p of progs || []) {
      const s = new Date(p.start).getTime();
      const e = new Date(p.stop).getTime();
      if (s < gridEnd && e > gridStart) out.push({ p, s, e });
    }
    return out;
  }, [progs, gridStart, gridEnd]);

  return (
    <View style={[styles.programsRow, isSelected && { backgroundColor: "rgba(255,255,255,0.02)" }]}>
      {blocks.length > 0 ? blocks.map(({ p, s, e }, idx) => {
        const blockStart = Math.max(gridStart, s);
        const blockEnd = Math.min(gridEnd, e);
        const width = ((blockEnd - blockStart) / 60000) * PIXELS_PER_MINUTE;
        const left = ((blockStart - gridStart) / 60000) * PIXELS_PER_MINUTE;
        const isLive = s <= now && e > now;
        const canCatchup = e <= now && !!channel.catchup;
        const isFuture = s > now;
        const isPast = e <= now;
        const progress = isLive ? Math.min(1, Math.max(0, (now - s) / (e - s))) : 0;
        const hasReminder = isFuture && !!reminders[reminderId(channel.id, p.start)];
        const BlockTag: any = canCatchup || isFuture ? (onReveal ? FocusPressable : Pressable) : LightView;
        const action = canCatchup ? "catchup" : isFuture ? "remind" : null;
        return (
          <BlockTag
            key={`${p.start}-${idx}`}
            style={onReveal && action ? ({ focused }: any) => [styles.progBlock, { left, width }, isPast && { opacity: canCatchup ? 0.7 : 0.45 }, isLive && { backgroundColor: "rgba(255,255,255,0.08)", borderColor: accentColor }, canCatchup && { borderColor: accentColor, borderStyle: "dashed" }, hasReminder && { backgroundColor: "rgba(255,255,255,0.06)" }, focused && { ...focusWash(), opacity: 1 }] : [styles.progBlock, { left, width }, isPast && { opacity: canCatchup ? 0.7 : 0.45 }, isLive && { backgroundColor: "rgba(255,255,255,0.08)", borderColor: accentColor }, canCatchup && { borderColor: accentColor, borderStyle: "dashed" }, hasReminder && { backgroundColor: "rgba(255,255,255,0.06)" }]}
            {...(action ? { onPress: () => onProgramPress(channel, p, action) } : {})}
            {...(action && onReveal ? { onFocus: () => onReveal(left) } : {})}
          >
            {isLive && (
              <View pointerEvents="none" style={[styles.liveFill, { width: `${progress * 100}%`, backgroundColor: withAlpha(accentColor, 0.18) }]} />
            )}
            <LightView style={{ marginLeft: Math.max(0, Math.min(viewLeft - left, width - 140)) }}>
            <LightText style={[styles.progBlockTitle, isLive && { color: accentColor }]} numberOfLines={1} ellipsizeMode="tail">
              {`${hasReminder ? "🔔 " : ""}${p.title}`}
            </LightText>
            <LightText style={styles.progBlockTime}>{`${fmtClock(p.start)} - ${fmtClock(p.stop)}${canCatchup ? "  ↻" : ""}`}</LightText>
            </LightView>
          </BlockTag>
        );
      }) : (
        <LightView style={styles.noDataRow}><LightText style={[styles.noDataText, { marginLeft: viewLeft }]}>{noScheduleLabel}</LightText></LightView>
      )}
    </View>
  );
});

const font = androidTvFont(baseFont);

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: "row", backgroundColor: screenBackground },
  sidebar: { width: SIDE_W, backgroundColor: colors.surfaceSecondary, borderRightWidth: 1, borderColor: colors.border },
  multiViewBtn: { flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: spacing.md, marginBottom: spacing.md, paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: radius.md, backgroundColor: "rgba(255,255,255,0.05)", borderWidth: 2, borderColor: "transparent" },
  multiViewText: { color: colors.onSurface, fontSize: font.sm, fontWeight: "700" },
  groupItem: { paddingHorizontal: spacing.lg, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
  groupText: { color: colors.textMuted, fontSize: font.sm, fontWeight: "600", textTransform: "uppercase" },
  groupTextActive: { color: colors.onSurface, fontWeight: "800" },
  
  content: { flex: 1, flexDirection: "column" },
  topArea: { height: 320, flexDirection: "row", borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  playerWrapper: { aspectRatio: 16 / 9, width: IS_TIZEN ? 569 : undefined, height: 320, backgroundColor: "#000", position: "relative" },
  noPlayer: { flex: 1, alignItems: "center", justifyContent: "center" },
  fullscreenIcon: { position: "absolute", bottom: 16, right: 16, backgroundColor: "rgba(0,0,0,0.5)", padding: 8, borderRadius: 20 },
  zapOverlay: { position: "absolute", top: 12, right: 12, backgroundColor: "rgba(0,0,0,0.75)", paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.md, zIndex: 30 },
  zapText: { color: "#fff", fontSize: 22, fontWeight: "800", letterSpacing: 2, fontVariant: ["tabular-nums"] },
  
  infoWrapper: { overflow: "hidden", flex: 1, minWidth: 0, padding: spacing.lg, backgroundColor: colors.surfaceSecondary, borderLeftWidth: 1, borderColor: colors.border },
  infoChHeader: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 24, borderBottomWidth: 1, borderColor: colors.border, paddingBottom: 16 },
  infoChLogo: { width: 64, height: 64, borderRadius: 8, backgroundColor: colors.surface },
  infoChName: { color: colors.onSurface, fontSize: tvText(26, 20), fontWeight: "800" },
  infoChGroup: { color: colors.textMuted, fontSize: tvText(18, 13), marginTop: 2, textTransform: "uppercase" },
  
  infoProgBox: { flex: 1 },
  infoNowPlaying: { color: colors.textMuted, fontSize: tvText(16, 12), textTransform: "uppercase", fontWeight: "700", marginBottom: 6 },
  // A clipped text shrinks to nothing on the web when the card is too short for everything.
  infoProgTitle: { flexShrink: 0, color: colors.onSurface, fontSize: 24, fontWeight: "700", marginBottom: 12 },
  progMeta: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 12 },
  progTime: { color: colors.textMuted, fontSize: tvText(18, 14), fontWeight: "600" },
  progDuration: { color: colors.textMuted, fontSize: tvText(17, 14) },
  progressTrack: { height: 4, backgroundColor: colors.border, borderRadius: 2, marginBottom: 16, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 2 },
  infoProgDesc: { flexShrink: 0, color: colors.textMuted, fontSize: tvText(18, 14), lineHeight: ON_TV ? 26 : 22 },
  upNextBox: { marginTop: 24, paddingTop: 16, borderTopWidth: 1, borderColor: colors.border },
  remindBtn: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginTop: 10, paddingVertical: 6, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: 2, borderColor: colors.borderStrong },
  remindText: { color: "#fff", fontSize: tvText(16, 12), fontWeight: "700" },
  upNextTitle: { color: colors.onSurface, fontSize: tvText(20, 16), fontWeight: "600", marginBottom: 4 },
  
  gridContainer: { flex: 1, flexDirection: "row", backgroundColor: colors.surface },
  gridLeftCol: { width: 260, borderRightWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSecondary, zIndex: 10 },
  gridHeaderLeft: { height: 40, flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.md, gap: 8, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSecondary },
  gridHeaderText: { color: colors.textMuted, fontSize: tvText(16, 12), fontWeight: "700" },
  channelCell: { flexDirection: "row", alignItems: "center", borderLeftWidth: 3, borderLeftColor: "transparent", height: ROW_H, paddingHorizontal: spacing.md, borderBottomWidth: 1, borderColor: colors.border },
  chNum: { color: colors.textMuted, fontSize: tvText(16, 12), width: ON_TV ? 48 : 36 },
  chLogo: { width: "100%", height: "100%", borderRadius: 4, backgroundColor: colors.border },
  chNameText: { color: colors.onSurface, fontSize: tvText(20, 14), fontWeight: "600", flex: 1 },
  
  gridScrollArea: { flex: 1, backgroundColor: colors.surface, position: "relative" },
  timelineHeader: { height: 40, flexDirection: "row", borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSecondary },
  timeSlot: { justifyContent: "center", paddingLeft: 8, borderLeftWidth: 1, borderColor: colors.border },
  timeSlotText: { color: colors.textMuted, fontSize: tvText(17, 12), fontWeight: "600" },
  
  currentTimeLine: { position: "absolute", top: 40, bottom: 0, width: 2, zIndex: 20 },
  nowPill: { position: "absolute", top: 9, width: 56, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center", zIndex: 21 },
  nowPillText: { color: "#fff", fontSize: tvText(14, 11), fontWeight: "800", fontVariant: ["tabular-nums"] },
  liveFill: { position: "absolute", left: 0, top: 0, bottom: 0 },

  guideBar: { height: ON_TV ? 54 : 48, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: spacing.md, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSecondary },
  guideDay: { color: colors.onSurface, fontSize: tvText(19, 14), fontWeight: "800", minWidth: 150 },
  dayChips: { flexDirection: "row", gap: 6, flex: 1, minWidth: 0, overflow: "hidden" },
  dayChip: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.borderStrong },
  dayChipText: { color: colors.textMuted, fontSize: tvText(17, 12), fontWeight: "700" },
  hourNav: { flexDirection: "row", gap: 6 },
  navBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.md, borderWidth: 1, borderColor: colors.borderStrong },
  navBtnText: { color: colors.onSurface, fontSize: tvText(17, 12), fontWeight: "700" },

  badgeRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, marginTop: 8 },
  badge: { color: colors.onSurface, fontSize: tvText(15, 11), fontWeight: "800", paddingHorizontal: 7, paddingVertical: 2, borderRadius: 5, borderWidth: 1, borderColor: colors.borderStrong, overflow: "hidden" },
  bufferBadge: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 5, backgroundColor: "rgba(255,255,255,0.06)" },
  bufferDot: { width: 7, height: 7, borderRadius: 4 },
  bufferText: { color: colors.textMuted, fontSize: tvText(15, 11), fontWeight: "700" },
  
  programsRow: { height: ROW_H, borderBottomWidth: 1, borderColor: colors.border, position: "relative" },
  progBlock: { position: "absolute", height: "100%", justifyContent: "center", paddingHorizontal: 12, borderLeftWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  progBlockTitle: { color: colors.onSurface, fontSize: tvText(18, 13), fontWeight: "500", marginBottom: 2 },
  progBlockTime: { color: colors.textMuted, fontSize: tvText(14, 11) },
  
  noDataRow: { position: "absolute", left: 0, right: 0, top: 6, bottom: 6, justifyContent: "center", paddingLeft: 16, borderRadius: radius.md, backgroundColor: "rgba(255,255,255,0.03)" },
  noDataText: { color: colors.textMuted, fontSize: tvText(17, 12), opacity: 0.6 }
});

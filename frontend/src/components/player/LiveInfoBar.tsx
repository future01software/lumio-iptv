import React, { useEffect, useMemo, useRef, useState } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";

import type { Channel } from "@/src/types/iptv";
import type { MoreMenuAction } from "@/src/components/player/PlayerMoreMenu";
import type { InfoRow } from "@/src/tv/TvInfoBar";
import { ChannelAvatar } from "@/src/components/ChannelAvatar";
import { FocusPressable } from "@/src/components/FocusPressable";
import { prettyGroup } from "@/src/components/PhoneCategoryBar";
import { currentEPG, getEpgNow, useIPTV } from "@/src/store/iptv-store";
import { usePlayerSettings } from "@/src/store/player-settings-store";
import { useProfiles } from "@/src/store/profile-store";
import { useI18n } from "@/src/store/i18n-store";
import { useTvKeys } from "@/src/tv/android-keys";
import { tvText } from "@/src/tv/tv-size";
import { cleanChannelName } from "@/src/utils/clean-name";
import { clockText } from "@/src/utils/clock";
import { filterChannels } from "@/src/utils/content-filter";

const FAVS = "favs";
/** Closes by itself when the remote is left alone. */
const IDLE_MS = 7000;
const CARD_W = 164;
const GAP = 12;

type Item = { key: string; label: string; icon?: any; channel?: Channel; first?: boolean; tint?: string; onPress: () => void; testID?: string };

/**
 * Android TV: Down while watching a channel, the same as TvInfoBar on the Samsung TV. What is on
 * and the other channels of the category; Down once more swaps those for pause and the other buttons.
 */
export function LiveInfoBar({ channel, channels, group, start, accentColor, isPlaying, actions, onTogglePlay, onZap, onSelect, onGuide, onHistory, onClose }: {
  channel: Channel; channels: Channel[]; group?: string; start: InfoRow; accentColor: string; isPlaying: boolean; actions: MoreMenuAction[];
  onTogglePlay: () => void; onZap: (delta: number) => void; onSelect: (c: Channel) => void; onGuide: () => void; onHistory: () => void; onClose: () => void;
}) {
  const { t } = useI18n();
  const epg = useIPTV((s) => s.epgByChannel);
  const favorites = useIPTV((s) => s.favorites);
  const blocked = useProfiles((s) => s.active())?.blockedKeywords;
  usePlayerSettings((s) => s.clock24);
  const [row, setRow] = useState<InfoRow>(start);
  useEffect(() => setRow(start), [start]);
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 15000);
    return () => clearInterval(id);
  }, []);

  const close = useRef(onClose);
  close.current = onClose;
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stayOpen = useRef(() => {
    if (idle.current) clearTimeout(idle.current);
    idle.current = setTimeout(() => close.current(), IDLE_MS);
  }).current;
  useEffect(() => {
    stayOpen();
    return () => { if (idle.current) clearTimeout(idle.current); };
  }, [stayOpen]);
  useTvKeys((key, repeat) => {
    stayOpen();
    if (repeat) return;
    if (key === "down") setRow("buttons");
    else if (key === "up") {
      if (row === "buttons") setRow("channels");
      else onClose();
    }
  });

  // The rest of the category, from the next channel on and round to the previous one.
  const inFavorites = group === FAVS && !!favorites[channel.id];
  const others = useMemo(() => {
    const list = filterChannels(channels, blocked || []).filter((c) => (inFavorites ? favorites[c.id] : c.group === channel.group));
    const i = list.findIndex((c) => c.id === channel.id);
    return [...list.slice(i + 1), ...list.slice(0, Math.max(0, i))];
  }, [channels, blocked, favorites, inFavorites, channel.id, channel.group]);

  const items: Item[] =
    row === "channels"
      ? [
          { key: "guide", label: "TV rehberi", icon: "list", first: true, onPress: onGuide, testID: "info-guide" },
          { key: "history", label: "Geçmiş", icon: "time-outline", onPress: onHistory, testID: "info-history" },
          ...others.map((c) => ({ key: c.id, label: cleanChannelName(c.name), channel: c, onPress: () => onSelect(c), testID: "info-channel" })),
        ]
      : [
          { key: "prev", label: "Önceki", icon: "play-skip-back", onPress: () => onZap(-1) },
          { key: "play", label: isPlaying ? "Durdur" : "Oynat", icon: isPlaying ? "pause" : "play", first: true, onPress: onTogglePlay, testID: "info-play" },
          { key: "next", label: "Sonraki", icon: "play-skip-forward", onPress: () => onZap(1) },
          ...actions.map((a) => ({ key: a.key, label: a.label, icon: a.icon, tint: a.active ? accentColor : undefined, onPress: a.onPress, testID: a.testID })),
        ];

  const { current, next } = currentEPG(epg[channel.epg_channel_id || ""]);
  const now = Date.parse(getEpgNow());
  const from = current ? Date.parse(current.start) : 0;
  const to = current ? Date.parse(current.stop) : 0;
  const part = current && to > from ? Math.min(1, Math.max(0, (now - from) / (to - from))) : 0;
  const name = cleanChannelName(channel.name);
  const number = channel.number || channels.indexOf(channel) + 1;

  return (
    <View style={styles.root} testID="player-info-bar">
      <LinearGradient colors={["rgba(0,0,0,0.75)", "rgba(0,0,0,0)"]} style={styles.top}>
        <Text style={styles.topText}>{inFavorites ? t("live.favorites") : prettyGroup(channel.group || "")}</Text>
        <Text style={styles.topText}>{`${new Date().toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "short" })} ${clockText(Date.now())}`}</Text>
      </LinearGradient>
      <LinearGradient colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.82)", "rgba(0,0,0,0.92)"]} locations={[0, 0.38, 1]} style={styles.low}>
        <View style={styles.info}>
          <View style={styles.logoBox}><ChannelAvatar key={channel.id} name={channel.name} logo={channel.logo} imageStyle={LOGO} textStyle={{ fontSize: tvText(30, 24) }} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.title} numberOfLines={1}>{current?.title || name}</Text>
            <Text style={styles.line} numberOfLines={1}>
              {current ? `${clockText(from)} – ${clockText(to)}      ${Math.max(1, Math.round((to - now) / 60000))} dk.      ${number}  ${name}` : `${number}  ·  Yayın akışı yok`}
            </Text>
            {!!next && <Text style={styles.line} numberOfLines={1}>{`${clockText(Date.parse(next.start))} – ${clockText(Date.parse(next.stop))}      ${next.title}`}</Text>}
          </View>
        </View>
        <View style={styles.track}><View style={{ width: `${part * 100}%`, height: "100%", backgroundColor: accentColor }} /></View>
        <FlatList
          key={row}
          horizontal
          data={items}
          extraData={isPlaying}
          keyExtractor={(i) => i.key}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.row, row === "buttons" && styles.centered]}
          getItemLayout={(_, index) => ({ length: CARD_W + GAP, offset: 56 + (CARD_W + GAP) * index, index })}
          initialNumToRender={10}
          windowSize={5}
          renderItem={({ item }) => (
            <FocusPressable
              hasTVPreferredFocus={!!item.first}
              onPress={() => {
                stayOpen();
                item.onPress();
              }}
              style={({ focused }: any) => [styles.card, focused && styles.cardOn]}
              testID={item.testID}
            >
              {({ focused }: any) => (
                <>
                  <View style={styles.pic}>
                    {item.channel ? (
                      <ChannelAvatar name={item.channel.name} logo={item.channel.logo} imageStyle={CARD} textStyle={{ fontSize: tvText(20, 16) }} />
                    ) : (
                      <Ionicons name={item.icon} size={38} color={item.tint || "#fff"} />
                    )}
                  </View>
                  <Text style={[styles.label, focused && { color: "#fff" }]} numberOfLines={1}>{item.label}</Text>
                  {focused && <View style={[styles.foot, { backgroundColor: accentColor }]} />}
                </>
              )}
            </FocusPressable>
          )}
        />
        <Ionicons style={{ alignSelf: "center" }} name={row === "channels" ? "chevron-down" : "chevron-up"} size={22} color="#C4C8CE" />
      </LinearGradient>
    </View>
  );
}

const LOGO = { width: 120, height: 90, resizeMode: "contain" } as const;
const CARD = { width: 120, height: 62, resizeMode: "contain" } as const;

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, justifyContent: "space-between", zIndex: 30 },
  top: { height: 130, paddingTop: 32, paddingHorizontal: 56, flexDirection: "row", justifyContent: "space-between" },
  topText: { color: "#fff", fontSize: tvText(21, 16), fontWeight: "600" },
  low: { paddingTop: 110, paddingBottom: 14 },
  info: { flexDirection: "row", alignItems: "center", minHeight: 104, paddingHorizontal: 56 },
  logoBox: { width: 120, height: 90, marginRight: 28, borderRadius: 10, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  title: { color: "#fff", fontSize: tvText(28, 22), fontWeight: "800" },
  line: { color: "#D4D7DC", fontSize: tvText(18, 14), lineHeight: tvText(30, 22) },
  track: { height: 4, marginHorizontal: 56, marginTop: 16, marginBottom: 14, borderRadius: 2, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.22)" },
  row: { paddingHorizontal: 56, paddingVertical: 8 },
  centered: { flexGrow: 1, justifyContent: "center" },
  card: { width: CARD_W, height: 122, marginRight: GAP, padding: 10, borderRadius: 12, overflow: "hidden", alignItems: "center", justifyContent: "space-between", backgroundColor: "rgba(52,54,60,0.88)" },
  cardOn: { backgroundColor: "rgb(98,101,110)", transform: [{ scale: 1.05 }] },
  pic: { width: 120, height: 66, borderRadius: 6, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  label: { color: "#D4D7DC", fontSize: tvText(15, 13), fontWeight: "600" },
  foot: { position: "absolute", left: 14, right: 14, bottom: 0, height: 4, borderRadius: 2 },
});

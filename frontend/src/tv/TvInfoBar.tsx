import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import type { Channel } from "@/src/types/iptv";
import type { StreamStats } from "@/src/services/recoveringHls";
import type { MoreMenuAction } from "@/src/components/player/PlayerMoreMenu";
import { ChannelAvatar } from "@/src/components/ChannelAvatar";
import { prettyGroup } from "@/src/components/PhoneCategoryBar";
import { currentEPG, getEpgNow, useIPTV } from "@/src/store/iptv-store";
import { usePlayerSettings } from "@/src/store/player-settings-store";
import { useI18n } from "@/src/store/i18n-store";
import { FAVS } from "@/src/tv/TvChannelPanel";
import { useProfiles } from "@/src/store/profile-store";
import { filterChannels } from "@/src/utils/content-filter";
import { cleanChannelName } from "@/src/utils/clean-name";
import { clockText } from "@/src/utils/clock";
import { focusControl } from "@/src/tv/spatial-nav";
import type { TvDir, TvListElement } from "@/src/tv/list-engine";

/** Closes by itself when the remote is left alone. */
const IDLE_MS = 7000;
/** Cards drawn at a time; more follow as the cursor nears the end. */
const CARDS = 16;

export type InfoRow = "channels" | "buttons";

type Props = {
  channel: Channel;
  channels: Channel[];
  /** The category opened in Live TV. */
  group?: string;
  /** The row to start on; Down and Up switch between them. */
  start: InfoRow;
  accentColor: string;
  isPlaying: boolean;
  actions: MoreMenuAction[];
  readStats: () => StreamStats | null;
  onTogglePlay: () => void;
  onZap: (delta: number) => void;
  onSelect: (c: Channel) => void;
  onGuide: () => void;
  onHistory: () => void;
  onClose: () => void;
};

const quality = (s: StreamStats) => (s.height >= 2000 ? "4K" : s.height >= 1000 ? "FHD" : s.height >= 700 ? "HD" : "SD");

/**
 * Samsung TV: Down while watching a channel. What is on, and the other channels of the category;
 * Down once more swaps those for pause and the other buttons.
 */
export function TvInfoBar({ channel, channels, group, start, accentColor, isPlaying, actions, readStats, onTogglePlay, onZap, onSelect, onGuide, onHistory, onClose }: Props) {
  const { t } = useI18n();
  const epg = useIPTV((s) => s.epgByChannel);
  const favorites = useIPTV((s) => s.favorites);
  const blocked = useProfiles((s) => s.active())?.blockedKeywords;
  usePlayerSettings((s) => s.clock24);
  const [row, setRow] = useState<InfoRow>(start);
  const [, tick] = useState(0);
  const [stats, setStats] = useState<StreamStats | null>(null);
  const rowBox = useRef<HTMLDivElement | null>(null);

  const latest = useRef({ row, onClose, readStats });
  latest.current = { row, onClose, readStats };
  useEffect(() => setRow(start), [start]);
  useEffect(() => {
    const read = () => {
      setStats(latest.current.readStats());
      tick((n) => n + 1);
    };
    const first = setTimeout(read, 150);
    const id = setInterval(read, 3000);
    return () => { clearTimeout(first); clearInterval(id); };
  }, [channel.id]);

  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stayOpen = useRef(() => {
    if (idle.current) clearTimeout(idle.current);
    idle.current = setTimeout(() => latest.current.onClose(), IDLE_MS);
  }).current;
  useEffect(() => {
    stayOpen();
    return () => { if (idle.current) clearTimeout(idle.current); };
  }, [stayOpen]);

  // The rest of the category, from the next channel on and round to the previous one.
  const inFavorites = group === FAVS && !!favorites[channel.id];
  const others = useMemo(() => {
    const list = filterChannels(channels, blocked || []).filter((c) => (inFavorites ? favorites[c.id] : c.group === channel.group));
    const i = list.findIndex((c) => c.id === channel.id);
    return [...list.slice(i + 1), ...list.slice(0, Math.max(0, i))];
  }, [channels, blocked, favorites, inFavorites, channel.id, channel.group]);
  const [cards, setCards] = useState(CARDS);
  useEffect(() => setCards(CARDS), [others]);

  // The arrows stay inside the row; Up and Down change it.
  useLayoutEffect(() => {
    const buttons = Array.from(rowBox.current?.querySelectorAll<TvListElement>("button") ?? []);
    buttons.forEach((b, i) => {
      b.tvMove = (dir: TvDir) => {
        stayOpen();
        const to = dir === "left" ? buttons[i - 1] : dir === "right" ? buttons[i + 1] : null;
        if (to) {
          focusControl(to);
          to.scrollIntoView({ inline: "nearest", block: "nearest" });
          if (dir === "right" && i > buttons.length - 6) setCards((n) => n + CARDS);
        } else if (dir === "down") setRow("buttons");
        else if (dir === "up") {
          if (latest.current.row === "buttons") setRow("channels");
          else latest.current.onClose();
        }
        return true;
      };
    });
  });
  useLayoutEffect(() => {
    const el = rowBox.current?.querySelector<HTMLElement>("[data-tvfocus]");
    if (el) focusControl(el);
  }, [row]);

  const programmes = epg[channel.epg_channel_id || ""];
  const { current, next } = currentEPG(programmes);
  const now = Date.parse(getEpgNow());
  const from = current ? Date.parse(current.start) : 0;
  const to = current ? Date.parse(current.stop) : 0;
  const name = cleanChannelName(channel.name);
  const number = channel.number || channels.indexOf(channel) + 1;
  const press = (run: () => void) => () => {
    stayOpen();
    run();
  };

  return (
    <div className="tvl-bar" data-tvscope="1" data-testid="player-info-bar" style={{ "--tv-accent": accentColor } as any}>
      <div className="tvl-bar-top">
        <span className="tvl-line">{inFavorites ? t("live.favorites") : prettyGroup(channel.group || "")}</span>
        <span>{`${new Date().toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "short" })} ${clockText(Date.now())}`}</span>
      </div>
      <div className="tvl-bar-low">
        <div className="tvl-bar-info">
          <div className="tvl-bar-logo"><ChannelAvatar key={channel.id} name={channel.name} logo={channel.logo} imageStyle={LOGO} textStyle={{ fontSize: 30 }} /></div>
          <div className="tvl-side-text">
            <div className="tvl-bar-title tvl-line">{current?.title || name}</div>
            <div className="tvl-bar-line">
              {!!current && <span>{`${clockText(from)} – ${clockText(to)}`}</span>}
              {!!current && <span>{`${Math.max(1, Math.round((to - now) / 60000))} dk.`}</span>}
              <span>{current ? `${number}  ${name}` : `${number}  ·  Yayın akışı yok`}</span>
              {!!stats && <em>{quality(stats)}</em>}
              {!!stats?.codec && <em>{stats.codec}</em>}
              {!!stats?.fps && <em>{`${stats.fps} FPS`}</em>}
            </div>
            {!!next && <div className="tvl-bar-line tvl-line"><span>{`${clockText(Date.parse(next.start))} – ${clockText(Date.parse(next.stop))}`}</span><span>{next.title}</span></div>}
          </div>
        </div>
        <i className="tvl-side-part tvl-bar-part" style={{ "--part": current && to > from ? Math.min(1, Math.max(0, (now - from) / (to - from))) : 0 } as any} />
        {row === "channels" ? (
          <div className="tvl-bar-row" ref={rowBox} key="channels">
            <button data-tvown="1" data-tvfocus="1" onClick={press(onGuide)} data-testid="info-guide"><Ionicons name="list" size={40} color="#fff" /><b>TV rehberi</b></button>
            <button data-tvown="1" onClick={press(onHistory)} data-testid="info-history"><Ionicons name="time-outline" size={40} color="#fff" /><b>Geçmiş</b></button>
            {others.slice(0, cards).map((c) => (
              <button key={c.id} data-tvown="1" onClick={press(() => onSelect(c))} data-testid="info-channel">
                <div className="tvl-bar-pic"><ChannelAvatar name={c.name} logo={c.logo} imageStyle={CARD} textStyle={{ fontSize: 20 }} /></div>
                <b className="tvl-line">{cleanChannelName(c.name)}</b>
              </button>
            ))}
          </div>
        ) : (
          <div className="tvl-bar-row buttons" ref={rowBox} key="buttons">
            <button data-tvown="1" onClick={press(() => onZap(-1))}><Ionicons name="play-skip-back" size={34} color="#fff" /><b>Önceki</b></button>
            <button data-tvown="1" data-tvfocus="1" onClick={press(onTogglePlay)} data-testid="info-play"><Ionicons name={isPlaying ? "pause" : "play"} size={40} color="#fff" /><b>{isPlaying ? "Durdur" : "Oynat"}</b></button>
            <button data-tvown="1" onClick={press(() => onZap(1))}><Ionicons name="play-skip-forward" size={34} color="#fff" /><b>Sonraki</b></button>
            {actions.map((a) => (
              <button key={a.key} data-tvown="1" onClick={press(a.onPress)} data-testid={a.testID}><Ionicons name={a.icon as any} size={34} color={a.active ? accentColor : "#fff"} /><b className="tvl-line">{a.label}</b></button>
            ))}
          </div>
        )}
        <div className="tvl-bar-more"><Ionicons name={row === "channels" ? "chevron-down" : "chevron-up"} size={22} color="#D4D4D4" /></div>
      </div>
    </div>
  );
}

const LOGO = { width: 120, height: 90, resizeMode: "contain" } as const;
const CARD = { width: 120, height: 62, resizeMode: "contain" } as const;

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { Channel, EPGProgram } from "@/src/types/iptv";
import { ChannelAvatar, channelInitials } from "@/src/components/ChannelAvatar";
import { prettyGroup } from "@/src/components/PhoneCategoryBar";
import { currentEPG, getEpgNow, useIPTV } from "@/src/store/iptv-store";
import { useProfiles } from "@/src/store/profile-store";
import { useI18n } from "@/src/store/i18n-store";
import { arrangeGroups } from "@/src/store/list-prefs-store";
import { filterChannels } from "@/src/utils/content-filter";
import { sortLiveGroups } from "@/src/utils/sort-groups";
import { cleanChannelName } from "@/src/utils/clean-name";
import { ownLogo } from "@/src/utils/generic-logos";
import { clockText } from "@/src/utils/clock";
import { BARS, clearPicture, div, setPicture } from "@/src/tv/list-engine";
import { TvCategories, useTvList } from "@/src/tv/TvLists";
import { focusControl } from "@/src/tv/spatial-nav";

export const ALL = "all";
export const FAVS = "favs";
/** The channels watched last, newest first. */
export const RECENT = "recent";
const ROW_H = 88;
/** The details follow the cursor once it rests. */
const REST_MS = 120;
const PAST_SHOWN = 3;
const PROGRAMMES_SHOWN = 16;

type Cell = { el: HTMLElement; logo: HTMLElement; initials: Text; img: HTMLImageElement; num: HTMLElement; name: HTMLElement; now: HTMLElement; part: HTMLElement };

const part = (p: EPGProgram | undefined, now: number) => {
  if (!p) return 0;
  const s = Date.parse(p.start);
  const e = Date.parse(p.stop);
  return e > s ? Math.min(1, Math.max(0, (now - s) / (e - s))) : 0;
};

/**
 * Samsung TV: OK while watching a channel. The channels of the open category over the running
 * picture, with the schedule of the one under the cursor beside them; Left brings the categories.
 */
export function TvChannelPanel({ channels, selectedId, openedGroup, accentColor, onSelect }: {
  channels: Channel[]; selectedId?: string; openedGroup?: string; accentColor: string; onSelect: (c: Channel) => void;
}) {
  const { t } = useI18n();
  const playlist = useIPTV((s) => s.playlist);
  const favorites = useIPTV((s) => s.favorites);
  const epg = useIPTV((s) => s.epgByChannel);
  const recentIds = useIPTV((s) => s.recentChannels);
  const blocked = useProfiles((s) => s.active())?.blockedKeywords;
  const [now, setNow] = useState(() => Date.parse(getEpgNow()));
  useEffect(() => {
    const id = setInterval(() => setNow(Date.parse(getEpgNow())), 30000);
    return () => clearInterval(id);
  }, []);

  const groups = useMemo(
    () => [ALL, FAVS, RECENT, ...arrangeGroups("live", sortLiveGroups(playlist?.groups.live || [], playlist?.channels || []))],
    [playlist],
  );
  const all = useMemo(() => filterChannels(channels, blocked || []), [channels, blocked]);
  const recent = () => {
    const byId = new Map(all.map((c) => [String(c.id), c]));
    return recentIds.map((id) => byId.get(String(id))).filter((c): c is Channel => !!c);
  };
  const pick = (g: string) => (g === ALL ? all : g === RECENT ? recent() : all.filter((c) => (g === FAVS ? favorites[c.id] : c.group === g)));
  const isPlaying = (c: Channel) => String(c.id) === String(selectedId);
  // The category opened in Live TV; a channel from elsewhere brings its own.
  const [group, setGroup] = useState(() => {
    if (openedGroup === RECENT) return RECENT;
    if (openedGroup && pick(openedGroup).some(isPlaying)) return openedGroup;
    const own = all.find(isPlaying)?.group;
    return own && groups.includes(own) ? own : ALL;
  });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const list = useMemo(() => pick(group), [all, group, favorites, recentIds]);
  const playingAt = Math.max(0, list.findIndex(isPlaying));
  const label = (g: string) => (g === ALL ? t("live.all") : g === FAVS ? t("live.favorites") : g === RECENT ? "Son izlenenler" : prettyGroup(g));

  const [cats, setCats] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  const [shown, setShown] = useState<Channel | undefined>(() => list[playingAt]);
  const rest = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (rest.current) clearTimeout(rest.current); }, []);
  useEffect(() => setShown(list[playingAt]), [list, playingAt]);

  const latest = useRef({ now, onSelect });
  latest.current = { now, onSelect };
  const options = useMemo(
    () => ({
      count: list.length,
      cols: 1,
      rowH: ROW_H,
      create: (): Cell => {
        const el = div("tvl-side");
        const logo = div("tvl-side-logo", el);
        const initials = document.createTextNode("");
        logo.appendChild(initials);
        const img = document.createElement("img");
        img.decoding = "async";
        logo.appendChild(img);
        const text = div("tvl-side-text", el);
        const first = div("tvl-side-first", text);
        const name = div("tvl-side-name tvl-line", first);
        const second = div("tvl-side-second", text);
        const num = div("tvl-side-num", second);
        const now = div("tvl-side-now tvl-line", second);
        const part = div("tvl-side-part", text);
        div("tvl-bars", el).innerHTML = BARS;
        return { el, logo, initials, img, num, name, now, part };
      },
      fill: (c: Cell, i: number) => {
        const ch = list[i];
        c.num.textContent = String(ch.number || i + 1);
        c.name.textContent = cleanChannelName(ch.name) + (favorites[ch.id] ? "  ♥" : "");
        c.initials.data = channelInitials(ch.name);
        c.el.classList.toggle("on", String(ch.id) === String(selectedId));
        clearPicture(c.img);
        const p = currentEPG(epg[ch.epg_channel_id || ""]).current;
        c.now.textContent = p?.title || "";
        c.part.style.display = p ? "" : "none";
        c.part.style.setProperty("--part", String(part(p, latest.current.now)));
      },
      fillLate: (c: Cell, i: number) => setPicture(c.img, ownLogo(list[i].logo)),
      sideways: (dir: "left" | "right") => {
        if (dir === "left") {
          setCats(true);
          const el = box.current?.querySelector<HTMLElement>(".tvl-side-cats [data-tvlist]");
          if (el) focusControl(el);
        }
        return true;
      },
      onCursor: (i: number) => {
        if (rest.current) clearTimeout(rest.current);
        rest.current = setTimeout(() => setShown(list[i]), REST_MS);
      },
      onPress: (i: number) => latest.current.onSelect(list[i]),
    }),
    // `now` moves the progress lines.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list, favorites, epg, selectedId, now],
  );
  const { host, list: engine } = useTvList<Cell>(options, group, playingAt);
  useEffect(() => {
    // Past it first, so that the playing channel isn't the last row in view.
    engine.current?.goTo(Math.min(list.length - 1, playingAt + 4));
    engine.current?.goTo(playingAt);
    if (host.current) focusControl(host.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const programmes = shown ? epg[shown.epg_channel_id || ""] || [] : [];
  const current = programmes.findIndex((p) => Date.parse(p.stop) > now);
  const visible = current < 0 ? [] : programmes.slice(Math.max(0, current - PAST_SHOWN)).slice(0, PROGRAMMES_SHOWN);
  const live = current >= 0 && Date.parse(programmes[current].start) <= now ? programmes[current] : undefined;
  const at = shown ? list.indexOf(shown) : -1;

  return (
    <div ref={box} className={`tvl-over${cats ? " cats" : ""}`} data-tvscope="1" data-testid="player-channel-panel" style={{ "--tv-accent": accentColor } as any}>
      <div className="tvl-side-cols">
        <div className="tvl-side-cats">
          <TvCategories items={groups} active={group} label={label} accentColor={accentColor} onSelect={setGroup} />
        </div>
        <div className="tvl-side-list" onFocus={() => setCats(false)}>
          <div className="tvl-side-head"><i>‹</i><b className="tvl-line">{label(group)}</b><span>{list.length} kanal</span></div>
          {!list.length && <div className="tvl-side-empty">Bu kategoride kanal yok</div>}
          <div ref={host} tabIndex={0} data-tvlist="1" data-tvfocus="1" data-tvrow="selected" />
        </div>
        {!!shown && (
          <div className="tvl-side-info">
            <div className="tvl-side-title">
              <div className="tvl-side-logo"><ChannelAvatar key={shown.id} name={shown.name} logo={shown.logo} imageStyle={LOGO} textStyle={{ fontSize: 16 }} /></div>
              <div className="tvl-side-text">
                <div className="tvl-side-channel tvl-line">{cleanChannelName(shown.name)}</div>
                <div className="tvl-side-group tvl-line">{`${shown.number || at + 1}  ·  ${prettyGroup(shown.group || "")}`}</div>
              </div>
            </div>
            {visible.map((p) => (
              <div key={p.start} className={`tvl-side-prog tvl-line${p === live ? " live" : Date.parse(p.stop) <= now ? " past" : ""}`}>
                <span>{clockText(Date.parse(p.start))}</span>{p.title}
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="tvl-side-card">
        <b className="tvl-line">{live?.title || t("epg.no_schedule")}</b>
        {live ? (
          <div className="tvl-side-when">
            <span>{`${clockText(Date.parse(live.start))} – ${clockText(Date.parse(live.stop))}`}</span>
            <i className="tvl-side-part" style={{ "--part": part(live, now) } as any} />
            <span>{`${Math.max(1, Math.round((Date.parse(live.stop) - now) / 60000))} dk.`}</span>
          </div>
        ) : (
          <div className="tvl-side-when"><span>{clockText(Date.now())}</span></div>
        )}
      </div>
    </div>
  );
}

const LOGO = { width: 72, height: 48, resizeMode: "contain" } as const;

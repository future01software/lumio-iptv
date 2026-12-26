import React, { useEffect, useMemo, useRef, type MutableRefObject } from "react";
import type { Channel, EPGProgram } from "@/src/types/iptv";
import { ownLogo } from "@/src/utils/generic-logos";
import { cleanChannelName } from "@/src/utils/clean-name";
import { channelColor, channelInitials } from "@/src/components/ChannelAvatar";
import { clockText } from "@/src/utils/clock";
import { usePlayerSettings } from "@/src/store/player-settings-store";
import { clearPicture, div, setPicture } from "@/src/tv/list-engine";
import { useTvList } from "@/src/tv/TvLists";

type Block = { p: EPGProgram; s: number; e: number };
type Cell = {
  el: HTMLElement; num: HTMLElement; logo: HTMLElement; initials: Text; img: HTMLImageElement; title: HTMLElement; fav: HTMLElement; arc: HTMLElement;
  strip: HTMLElement;
};

/** Free space at the left edge of the screen (TVs crop a little). */
export const TV_GUIDE_PAD = 28;
const PX_PER_MIN = 6;
const CHANNEL_W = 260; // also in TV_LIST_CSS
const CLOCK_SVG =
  '<svg viewBox="0 0 14 14" width="14" height="14" fill="none" stroke="#9CA3AF" stroke-width="1.2"><circle cx="7" cy="7" r="6"/><path d="M7 3.5V7l2.5 1.5"/></svg>';
const clock = clockText;

type Props = {
  channels: Channel[];
  epg: Record<string, EPGProgram[]>;
  favorites: Record<string, unknown>;
  hasReminder: (ch: Channel, p: EPGProgram) => boolean;
  /** Changes when reminders do, to redraw the bells. */
  reminders: unknown;
  selectedId?: string;
  gridStart: number;
  hours: number;
  now: number;
  accentColor: string;
  noSchedule: string;
  /** The open category. */
  heading: string;
  resetKey: string;
  onChannel: (c: Channel) => void;
  /** OK held on a row: favourite, hide, keep on top. */
  onHold: (c: Channel) => void;
  onProgram: (c: Channel, p: EPGProgram, action: "catchup" | "remind") => void;
  /** Receives scrollTo({ x }) for the toolbar's time buttons, like the ScrollView it replaces. */
  scroller: MutableRefObject<any>;
};

/** Channels with their programmes: the Samsung TV version of the guide in LiveTVDesktop. */
export function TvGuide(props: Props) {
  const { channels, epg, favorites, reminders, selectedId, gridStart, hours, now, accentColor, noSchedule, resetKey } = props;
  const clock24 = usePlayerSettings((s) => s.clock24);
  const latest = useRef(props);
  latest.current = props;
  const viewX = useRef(0);
  /** Programme under the cursor by its start time; null while the cursor is on the channel. */
  const at = useRef<number | null>(null);
  const ruler = useRef<HTMLDivElement | null>(null);
  const line = useRef<HTMLDivElement | null>(null);

  const options = useMemo(() => {
    const end = gridStart + hours * 3600000;
    const total = hours * 60 * PX_PER_MIN;
    const cache = new Map<string, Block[]>();
    const blocksOf = (c: Channel) => {
      let out = cache.get(c.id);
      if (!out) {
        out = [];
        for (const p of epg[c.epg_channel_id || ""] || []) {
          const s = Date.parse(p.start);
          const e = Date.parse(p.stop);
          if (s < end && e > gridStart) out.push({ p, s, e });
        }
        cache.set(c.id, out);
      }
      return out;
    };
    const mark = (cell: Cell | null, i: number) => {
      if (!cell) return;
      const blocks = at.current === null ? [] : blocksOf(channels[i]);
      const t = at.current;
      const k = t === null ? -1 : blocks.findIndex((b) => b.s <= t && b.e > t);
      cell.el.classList.toggle("prog", k >= 0);
      Array.from(cell.strip.children).forEach((n, j) => n.classList.toggle("at", j === k));
    };
    return {
      count: channels.length,
      cols: 1,
      rowH: 60,
      mark,
      create: (): Cell => {
        const el = div("tvl-ch");
        const chan = div("tvl-chan", el);
        const num = div("tvl-num", chan);
        const logo = div("tvl-logo", chan);
        const initials = document.createTextNode("");
        logo.appendChild(initials);
        const img = document.createElement("img");
        img.decoding = "async";
        logo.appendChild(img);
        const title = div("tvl-title tvl-line", chan);
        const arc = div("tvl-arc", chan);
        arc.innerHTML = CLOCK_SVG;
        const fav = div("tvl-fav", chan);
        const strip = div("tvl-strip", div("tvl-time", el));
        strip.style.width = `${total}px`;
        return { el, num, logo, initials, img, title, fav, arc, strip };
      },
      fill: (c: Cell, i: number) => {
        const ch = channels[i];
        c.num.textContent = String(ch.number || i + 1);
        c.title.textContent = cleanChannelName(ch.name);
        c.initials.data = channelInitials(ch.name);
        c.logo.style.backgroundColor = channelColor(ch.name || "?");
        c.arc.classList.toggle("has", !!ch.catchup);
        c.fav.textContent = favorites[ch.id] ? "♥" : "";
        c.el.classList.toggle("on", ch.id === latest.current.selectedId);
        c.el.classList.remove("prog");
        clearPicture(c.img);
        if (c.strip.firstChild) c.strip.textContent = "";
      },
      fillLate: (c: Cell, i: number) => {
        const ch = channels[i];
        setPicture(c.img, ownLogo(ch.logo));
        const blocks = blocksOf(ch);
        const parts = document.createDocumentFragment();
        const n = latest.current.now;
        for (const { p, s, e } of blocks) {
          const left = ((Math.max(gridStart, s) - gridStart) / 60000) * PX_PER_MIN;
          const width = ((Math.min(end, e) - gridStart) / 60000) * PX_PER_MIN - left;
          const live = s <= n && e > n;
          const past = e <= n;
          const can = past && !!ch.catchup;
          const d = document.createElement("div");
          d.className = `tvl-prog${live ? " live" : ""}${past ? " past" : ""}${can ? " can" : ""}`;
          d.style.left = `${left}px`;
          d.style.width = `${width}px`;
          if (live) d.appendChild(document.createElement("u")).style.width = `${((n - s) / (e - s)) * 100}%`;
          // Programmes that began before the visible part keep their title in view.
          const shift = Math.max(0, Math.min(viewX.current - left, width - 140));
          const b = document.createElement("b");
          b.textContent = (!past && !live && latest.current.hasReminder(ch, p) ? "🔔 " : "") + p.title;
          const t = document.createElement("i");
          t.textContent = `${clock(s)} - ${clock(e)}${can ? "  ↻" : ""}`;
          if (shift) b.style.marginLeft = t.style.marginLeft = `${shift}px`;
          d.appendChild(b);
          d.appendChild(t);
          parts.appendChild(d);
        }
        if (!blocks.length) {
          const none = document.createElement("div");
          none.className = "tvl-none";
          none.textContent = noSchedule;
          none.style.left = `${viewX.current}px`;
          parts.appendChild(none);
        }
        c.strip.textContent = "";
        c.strip.appendChild(parts);
        c.strip.style.transform = `translateX(${-viewX.current}px)`;
        if (c.el.classList.contains("tvl-cur")) mark(c, i);
      },
      sideways: (dir: "left" | "right", i: number): boolean => {
        const blocks = blocksOf(channels[i]);
        const n = latest.current.now;
        const t = at.current;
        let k = t === null ? -1 : blocks.findIndex((b) => b.s <= t && b.e > t);
        if (dir === "left") {
          if (t === null) return false; // on the channel: leave for the categories
          // Past programmes can only be opened on channels with catch-up.
          k = k > 0 && (channels[i].catchup || blocks[k - 1].e > n) ? k - 1 : -1;
        } else {
          if (!blocks.length) return true;
          const live = blocks.findIndex((b) => b.e > n);
          k = k < 0 ? (live >= 0 ? live : 0) : Math.min(blocks.length - 1, k + 1);
        }
        at.current = k < 0 ? null : Math.max(blocks[k].s, gridStart);
        if (k >= 0) {
          const left = ((at.current! - gridStart) / 60000) * PX_PER_MIN;
          const right = ((Math.min(end, blocks[k].e) - gridStart) / 60000) * PX_PER_MIN;
          const w = window.innerWidth - TV_GUIDE_PAD - CHANNEL_W;
          if (left < viewX.current && right - viewX.current < 200) setX.current(left - 60);
          else if (right > viewX.current + w && left > viewX.current + w * 0.4) setX.current(left - 60);
        }
        mark(listRef.current?.cellAt(i) ?? null, i);
        return true;
      },
      onCursor: (i: number) => {
        if (at.current !== null) mark(listRef.current?.cellAt(i) ?? null, i);
      },
      onHold: (i: number) => latest.current.onHold(channels[i]),
      onPress: (i: number) => {
        const ch = channels[i];
        const t = at.current;
        const b = t === null ? undefined : blocksOf(ch).find((x) => x.s <= t && x.e > t);
        const n = latest.current.now;
        if (b && b.s > n) latest.current.onProgram(ch, b.p, "remind");
        else if (b && b.e <= n && ch.catchup) latest.current.onProgram(ch, b.p, "catchup");
        else latest.current.onChannel(ch);
      },
    };
    // `reminders`, `now` (minutes) and `favorites` are inputs of what the rows show.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channels, epg, favorites, reminders, gridStart, hours, now, noSchedule, clock24]);

  const { host, list } = useTvList<Cell>(options, resetKey);
  const listRef = list;

  const setX = useRef((x: number) => {});
  setX.current = (x: number) => {
    const w = window.innerWidth - TV_GUIDE_PAD - CHANNEL_W;
    viewX.current = Math.round(Math.max(0, Math.min(x, hours * 60 * PX_PER_MIN - w)));
    placeRuler();
    list.current?.refresh();
  };
  const placeRuler = () => {
    if (ruler.current) ruler.current.style.transform = `translateX(${-viewX.current}px)`;
    if (line.current) {
      const x = ((latest.current.now - latest.current.gridStart) / 60000) * PX_PER_MIN - viewX.current;
      line.current.style.display = x >= 0 && x < window.innerWidth - CHANNEL_W ? "" : "none";
      line.current.style.left = `${CHANNEL_W + x}px`;
    }
  };
  useEffect(placeRuler);
  useEffect(() => {
    props.scroller.current = { scrollTo: ({ x }: { x: number }) => setX.current(x) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The playing channel changed (pressed, or typed as a number): show it in the list.
  useEffect(() => {
    const i = channels.findIndex((c) => c.id === selectedId);
    const l = list.current;
    if (!l) return;
    if (i >= 0) l.goTo(i);
    l.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);
  // Another category or day: back to the channel names.
  useEffect(() => {
    at.current = null;
  }, [resetKey, gridStart]);

  const nowX = ((now - gridStart) / 60000) * PX_PER_MIN;
  return (
    <div style={{ position: "relative", display: "flex", flexDirection: "column", flex: 1, minHeight: 0, "--tv-accent": accentColor } as any}>
      <div className="tvl-ruler">
        <div className="tvl-strip" ref={ruler}>
          {Array.from({ length: hours }).map((_, i) => (
            <span key={i} style={{ left: i * 60 * PX_PER_MIN }}>{clock(gridStart + i * 3600000)}</span>
          ))}
          {nowX > 0 && nowX < hours * 60 * PX_PER_MIN && <em style={{ left: nowX - 28 }}>{clock(now)}</em>}
        </div>
        <div className="tvl-head"><b className="tvl-line">{props.heading}</b><span>☰ OK'a basılı tut</span></div>
      </div>
      <div ref={host} tabIndex={0} data-tvlist="1" data-tvrow="selected" />
      <div ref={line} className="tvl-now" />
    </div>
  );
}

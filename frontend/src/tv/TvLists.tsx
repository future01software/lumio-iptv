import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { posterUri } from "@/src/utils/perf";
import { enterContent } from "@/src/tv/spatial-nav";
import { TvList, clearPicture, div, setPicture, type TvListElement, type TvListOptions } from "@/src/tv/list-engine";

/** Hosts a TvList. `resetKey` changing (another category, a search) starts at the top again. */
export function useTvList<C extends { el: HTMLElement }>(options: TvListOptions<C>, resetKey: unknown, resetTo = 0) {
  const host = useRef<HTMLDivElement | null>(null);
  const list = useRef<TvList<C> | null>(null);
  const lastKey = useRef(resetKey);
  useLayoutEffect(() => {
    if (!list.current) list.current = new TvList(host.current as TvListElement, options);
    else list.current.update(options, Object.is(lastKey.current, resetKey) ? undefined : resetTo);
    lastKey.current = resetKey;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options]);
  useEffect(
    () => () => {
      list.current?.destroy();
      list.current = null;
    },
    [],
  );
  return { host, list };
}

function useLatest<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

/** Width of the category column, the same on every screen that has one (settings too). */
export const TV_SIDE_W = 340;
const FOLLOW_MS = 280;

/** The column's frame: same place, size and heading as in the settings. */
export const tvSide = {
  column: { width: TV_SIDE_W, backgroundColor: "#050505", borderRightWidth: 0, paddingTop: 44, paddingLeft: 28, paddingRight: 20 },
  title: { color: "#fff", fontSize: 34, fontWeight: "800", marginBottom: 20, marginLeft: 16 },
  search: { height: 52, margin: 0, marginBottom: 12, paddingHorizontal: 18, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.07)" },
  searchText: { fontSize: 18 },
} as const;

/** Category column (Live TV, Movies, Series). */
export function TvCategories({ items, active, label, accentColor, onSelect, onHold }: {
  items: string[]; active: string; label: (item: string) => string; accentColor: string; onSelect: (item: string) => void;
  /** OK held down: the menu for hiding and moving. */
  onHold?: (item: string) => void;
}) {
  const latest = useLatest({ label, onSelect, onHold });
  // The content follows the cursor, once it rests: filtering thousands of titles on every
  // step would stall the list.
  const pending = useRef<{ item: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const flush = useRef(() => {
    const p = pending.current;
    if (!p) return;
    clearTimeout(p.timer);
    pending.current = null;
    latest.current.onSelect(p.item);
  }).current;
  useEffect(() => () => { if (pending.current) clearTimeout(pending.current.timer); }, []);
  const options = useMemo(
    () => ({
      count: items.length,
      cols: 1,
      rowH: 56,
      padBottom: 40,
      create: () => ({ el: div("tvl-cat tvl-line") }),
      fill: (c: { el: HTMLElement }, i: number) => {
        c.el.textContent = latest.current.label(items[i]);
        c.el.classList.toggle("on", items[i] === active);
      },
      onCursor: (i: number) => {
        if (pending.current) clearTimeout(pending.current.timer);
        pending.current = { item: items[i], timer: setTimeout(flush, FOLLOW_MS) };
      },
      onPress: (i: number) => {
        flush();
        latest.current.onSelect(items[i]);
        enterContent();
      },
      onHold: (i: number) => {
        flush();
        latest.current.onSelect(items[i]);
        latest.current.onHold?.(items[i]);
      },
    }),
    [items, active, latest, flush],
  );
  const { host, list } = useTvList(options, items, Math.max(0, items.indexOf(active)));
  // Chosen elsewhere (or open from the start): the cursor waits on the open category.
  useEffect(() => {
    if (document.activeElement !== host.current) list.current?.goTo(items.indexOf(active));
  }, [items, active, host, list]);
  return <div ref={host} tabIndex={0} data-tvlist="1" data-tvfocus="1" onBlur={flush} style={{ "--tv-accent": accentColor } as any} />;
}

type Poster = { id: string; name: string; logo?: string | null };

/** Poster grid (Movies, Series, the library pages). */
export function TvPosterGrid<T extends Poster>({ items, cols, width = 1600 - 68 - TV_SIDE_W, resetKey, accentColor, name, note, progress, contain, onOpen, onHold }: {
  items: T[]; cols: number; accentColor: string; resetKey: string; name: (item: T) => string; onOpen: (item: T) => void;
  /** Room for the grid; the screen is always 1600 px wide. */
  width?: number;
  /** A second line under the name. */
  note?: (item: T) => string;
  /** Watched part, 0 to 1. */
  progress?: (item: T) => number;
  /** Show the picture whole (channel logos). */
  contain?: (item: T) => boolean;
  onHold?: (item: T) => void;
}) {
  const latest = useLatest({ name, note, progress, contain, onOpen, onHold });
  const extra = !!note;
  const holds = !!onHold;
  const options = useMemo(() => {
    // 16 + 40 kept clear at the sides.
    const artW = Math.floor((width - 56) / cols) - 24;
    const artH = Math.round(artW * 1.5);
    return {
      count: items.length,
      cols,
      rowH: artH + 56 + (extra ? 22 : 0),
      padTop: 12,
      padBottom: 24,
      fade: true,
      create: () => {
        const el = div("tvl-poster");
        const art = div("tvl-art", el);
        art.style.height = `${artH}px`;
        const fallback = document.createElement("span");
        const img = document.createElement("img");
        img.decoding = "async";
        art.appendChild(fallback);
        art.appendChild(img);
        const bar = extra ? div("tvl-part", art) : null;
        const cell = { el, img, fallback, bar, title: div("tvl-name", el), note: extra ? div("tvl-note tvl-line", el) : null };
        if (extra) cell.title.classList.add("tvl-line", "one");
        return cell;
      },
      fill: (c: { el: HTMLElement; img: HTMLImageElement; fallback: HTMLElement; title: HTMLElement; bar: HTMLElement | null; note: HTMLElement | null }, i: number) => {
        const text = latest.current.name(items[i]);
        c.title.textContent = text;
        c.fallback.textContent = posterUri(items[i].logo) ? "" : text;
        if (c.note) c.note.textContent = latest.current.note?.(items[i]) ?? "";
        if (c.bar) c.bar.style.setProperty("--part", String(latest.current.progress?.(items[i]) ?? 0));
        if (extra) c.img.style.objectFit = latest.current.contain?.(items[i]) ? "contain" : "";
        clearPicture(c.img);
      },
      fillLate: (c: { img: HTMLImageElement; fallback: HTMLElement }, i: number) =>
        setPicture(c.img, posterUri(items[i].logo), () => (c.fallback.textContent = latest.current.name(items[i]))),
      onPress: (i: number) => latest.current.onOpen(items[i]),
      onHold: holds ? (i: number) => latest.current.onHold?.(items[i]) : undefined,
    };
  }, [items, cols, width, extra, holds, latest]);
  const { host } = useTvList(options, resetKey);
  return <div ref={host} tabIndex={0} data-tvlist="1" data-tvrow="selected" style={{ marginLeft: 16, marginRight: 40, "--tv-accent": accentColor } as any} />;
}

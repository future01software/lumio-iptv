// Lists for the Samsung TV build, drawn straight to the DOM.
//
// The TV's CPU needs 100+ ms to run a React list through one key press. Here the whole list is
// a single focusable element: a press moves a CSS class, slides one GPU layer and refills only
// the row that scrolled into view. src/tv/spatial-nav.ts hands the arrow keys over (tvMove).

export type TvDir = "up" | "down" | "left" | "right";

export type TvListOptions<C extends { el: HTMLElement }> = {
  count: number;
  cols: number;
  rowH: number;
  /** Builds an empty cell; it is reused for different items while scrolling. */
  create: () => C;
  /** Text and layout for an item. Runs on the scrolling path: keep it cheap. */
  fill: (cell: C, index: number) => void;
  /** Pictures and other slow parts. Waits until a held key is released. */
  fillLate?: (cell: C, index: number) => void;
  /** Left/right inside a row (programmes in the guide). Returns whether it was used. */
  sideways?: (dir: "left" | "right", index: number) => boolean;
  onCursor?: (index: number) => void;
  onPress: (index: number) => void;
  /** OK held down. With it set, onPress waits for the key to be released. */
  onHold?: (index: number) => void;
  padTop?: number;
  padBottom?: number;
  /** Another category fades in over the old one instead of popping up in pieces. */
  fade?: boolean;
};

export type TvListElement = HTMLElement & {
  tvMove?: (dir: TvDir, heldMs: number) => boolean;
  tvCursorRect?: () => DOMRect;
};

const SETTLE_MS = 140;
const HOLD_MS = 600;
/** How long a new page of posters waits for its pictures before it fades in without them. */
const FADE_WAIT_MS = 350;
const FADE_MS = 260;
const GLIDE_MS = 220;

/** Rows per step while a direction is held: one at first, then faster through long lists. */
function stride(heldMs: number, rows: number): number {
  if (rows < 60 || heldMs < 1500) return 1;
  if (heldMs < 3000) return 2;
  if (heldMs < 5000 || rows < 1000) return 5;
  return 15;
}

type Pool<C> = { inner: HTMLElement; cells: { cell: C; index: number; late: boolean }[]; poolRows: number };

export class TvList<C extends { el: HTMLElement }> {
  cursor = 0;
  private cells: Pool<C>["cells"] = [];
  private poolRows = 0;
  /** The page being replaced, kept for the next change. */
  private spare: Pool<C> | null = null;
  private preparing = false;
  private scroll = 0;
  private height = 0;
  private inner: HTMLElement;
  private settle: ReturnType<typeof setTimeout> | null = null;
  private lit: HTMLElement | null = null;
  private okTimer: ReturnType<typeof setTimeout> | null = null;
  private resize: ResizeObserver;
  private fadeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(readonly root: TvListElement, private o: TvListOptions<C>) {
    this.inner = this.newInner();
    root.tvMove = (dir, heldMs) => this.move(dir, heldMs);
    root.tvCursorRect = () => (this.cellAt(this.cursor)?.el ?? root).getBoundingClientRect();
    root.addEventListener("keydown", this.onKey);
    root.addEventListener("keyup", this.onKeyUp);
    root.addEventListener("blur", this.cancelOk);
    root.addEventListener("click", this.onClick);
    this.resize = new ResizeObserver(() => this.measure());
    this.resize.observe(root);
    this.measure();
  }

  destroy() {
    this.resize.disconnect();
    if (this.settle) clearTimeout(this.settle);
    if (this.fadeTimer) clearTimeout(this.fadeTimer);
    this.cancelOk();
    this.root.removeEventListener("keydown", this.onKey);
    this.root.removeEventListener("keyup", this.onKeyUp);
    this.root.removeEventListener("blur", this.cancelOk);
    this.root.removeEventListener("click", this.onClick);
    this.inner.remove();
    this.spare?.inner.remove();
    delete this.root.tvMove;
    delete this.root.tvCursorRect;
  }

  /** New data or handlers. `reset` puts the cursor on that item; otherwise it stays put. */
  update(o: TvListOptions<C>, reset?: number) {
    const rebuild = o.cols !== this.o.cols || o.rowH !== this.o.rowH;
    this.o = o;
    if (rebuild) {
      this.inner.textContent = "";
      this.spare?.inner.remove();
      this.spare = null;
      this.preparing = false;
      if (this.fadeTimer) clearTimeout(this.fadeTimer);
      this.fadeTimer = null;
      this.inner.style.opacity = "1";
      this.cells = [];
      this.poolRows = 0;
    }
    if (reset !== undefined) {
      this.cursor = reset;
      this.scroll = 0;
    }
    this.cursor = Math.max(0, Math.min(this.cursor, o.count - 1));
    this.cells.forEach((c) => (c.index = -1));
    if (reset !== undefined && o.fade && !rebuild) this.fadeIn();
    this.measure();
  }

  /**
   * Prepares the new page out of sight while the old one stays on screen, then fades it in on
   * top: the screen never goes dark in between. Both pages are layers of their own, so the
   * TV redraws nothing while it fades.
   */
  private fadeIn() {
    if (this.fadeTimer) clearTimeout(this.fadeTimer);
    // Still preparing the previous request: refill that page, the old one is still showing.
    if (!this.preparing) {
      const old = { inner: this.inner, cells: this.cells, poolRows: this.poolRows };
      const next = this.spare ?? { inner: this.newInner(), cells: [], poolRows: 0 };
      next.cells.forEach((c) => (c.index = -1));
      this.inner = next.inner;
      this.cells = next.cells;
      this.poolRows = next.poolRows;
      this.spare = old;
      this.lit?.classList.remove("tvl-cur");
      this.lit = null;
      old.inner.className = "tvl-inner";
      old.inner.style.opacity = "1";
      old.inner.style.zIndex = "0";
      next.inner.className = "tvl-inner";
      next.inner.style.display = "";
      next.inner.style.opacity = "0";
      next.inner.style.zIndex = "1";
    }
    this.preparing = true;
    const { inner } = this;
    const old = this.spare!.inner;
    const until = performance.now() + FADE_WAIT_MS;
    const check = () => {
      if (performance.now() < until && inner.querySelector("img[data-loading]")) {
        this.fadeTimer = setTimeout(check, 40);
        return;
      }
      this.preparing = false;
      inner.classList.add("tvl-fade");
      inner.style.opacity = "1";
      // Then let go of what the new page doesn't cover (a shorter category). Waits for the
      // fade itself: on a busy TV it starts late, and a timer alone would leave a dark moment.
      const after = (el: HTMLElement, then: () => void) => {
        const done = () => {
          el.removeEventListener("transitionend", done);
          if (this.fadeTimer) clearTimeout(this.fadeTimer);
          this.fadeTimer = null;
          if (this.inner === inner && !this.preparing) then();
        };
        el.addEventListener("transitionend", done);
        this.fadeTimer = setTimeout(done, FADE_MS * 4);
      };
      after(inner, () => {
        old.classList.add("tvl-fade");
        old.style.opacity = "0";
        after(old, () => (old.style.display = "none"));
      });
    };
    this.fadeTimer = setTimeout(check, 40);
  }

  private newInner() {
    const inner = document.createElement("div");
    inner.className = "tvl-inner";
    this.root.appendChild(inner);
    return inner;
  }

  goTo(index: number) {
    if (index < 0 || index >= this.o.count || index === this.cursor) return;
    this.cursor = index;
    this.draw(false);
  }

  /** Redraw one item in place, e.g. after its favourite or selected state changed. */
  refresh() {
    this.cells.forEach((c) => (c.index = -1));
    this.draw(false);
  }

  cellAt(index: number): C | null {
    return this.cells.find((c) => c.index === index)?.cell ?? null;
  }

  private onKey = (e: KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (e.repeat || !this.o.count) return;
    if (!this.o.onHold) return this.o.onPress(this.cursor);
    this.cancelOk();
    this.okTimer = setTimeout(() => {
      this.okTimer = null;
      this.o.onHold?.(this.cursor);
    }, HOLD_MS);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || !this.okTimer) return;
    this.cancelOk();
    if (this.o.count) this.o.onPress(this.cursor);
  };

  private cancelOk = () => {
    if (this.okTimer) clearTimeout(this.okTimer);
    this.okTimer = null;
  };

  private onClick = (e: MouseEvent) => {
    const hit = this.cells.find((c) => c.index >= 0 && c.cell.el.contains(e.target as Node));
    if (!hit) return;
    this.cursor = hit.index;
    this.draw(false);
    this.o.onPress(hit.index);
  };

  private measure() {
    // Hidden (another tab or the player is in front): keep everything as it is.
    if (this.root.clientHeight > 0) this.height = this.root.clientHeight;
    if (!this.height) return;
    const { cols, rowH, create } = this.o;
    const rows = Math.ceil(this.height / rowH) + 2;
    while (this.poolRows < rows) {
      for (let i = 0; i < cols; i++) {
        const cell = create();
        cell.el.classList.add("tvl-cell");
        cell.el.style.width = `${100 / cols}%`;
        cell.el.style.height = `${rowH}px`;
        this.inner.appendChild(cell.el);
        this.cells.push({ cell, index: -1, late: false });
      }
      this.poolRows++;
      // A different pool size maps items to other cells.
      this.cells.forEach((c) => (c.index = -1));
    }
    this.draw(false);
  }

  private move(dir: TvDir, heldMs: number): boolean {
    const { cols, count, sideways } = this.o;
    if (!count) return false;
    let next = this.cursor;
    if (dir === "left" || dir === "right") {
      if (sideways) return sideways(dir, this.cursor);
      const col = this.cursor % cols;
      if (dir === "left" && col === 0) return false;
      if (dir === "right" && (col === cols - 1 || this.cursor === count - 1)) return cols > 1;
      next += dir === "right" ? 1 : -1;
    } else {
      const rows = Math.ceil(count / cols);
      const row = Math.floor(this.cursor / cols);
      const step = stride(heldMs, rows);
      const target = dir === "down" ? Math.min(rows - 1, row + step) : Math.max(0, row - step);
      if (target === row) return heldMs > 0; // a held key stops at the end of the list
      next = Math.min(count - 1, target * cols + (this.cursor % cols));
    }
    this.cursor = next;
    this.draw(heldMs > 0, heldMs === 0);
    this.o.onCursor?.(next);
    return true;
  }

  /** `glide`: slide to the new place (single presses only; a held key would trail behind). */
  private draw(held: boolean, glide = false) {
    const { cols, rowH, count, fill, padTop = 0, padBottom = 0 } = this.o;
    const rows = Math.ceil(count / cols);
    const top = Math.floor(this.cursor / cols) * rowH + padTop;
    // One row of context beyond the cursor when the list is tall enough for it.
    const margin = this.height > rowH * 4 ? rowH : 0;
    let y = this.scroll;
    if (top - margin < y) y = top - margin;
    if (top + rowH + margin > y + this.height) y = top + rowH + margin - this.height;
    if (this.height < rowH * 2.5) y = top - padTop;
    y = Math.max(0, Math.min(y, rows * rowH + padTop + padBottom - this.height));
    this.scroll = Math.round(y);
    this.inner.classList.toggle("tvl-glide", glide);
    this.inner.style.transform = `translate3d(0,${-this.scroll}px,0)`;

    const first = Math.max(0, Math.floor((this.scroll - padTop) / rowH) - (held ? 0 : 1));
    for (let r = first; r < first + this.poolRows; r++) {
      const slot = (r % this.poolRows) * cols;
      for (let c = 0; c < cols; c++) {
        const s = this.cells[slot + c];
        const index = r * cols + c;
        if (s.index === index) continue;
        s.index = index;
        s.late = false;
        if (index >= count) {
          s.cell.el.style.display = "none";
          continue;
        }
        s.cell.el.style.display = "";
        s.cell.el.style.transform = `translate(${c * 100}%,${r * rowH + padTop}px)`;
        fill(s.cell, index);
      }
    }
    const lit = this.cellAt(this.cursor)?.el ?? null;
    if (lit !== this.lit) {
      this.lit?.classList.remove("tvl-cur");
      this.lit = lit;
    }
    if (count) lit?.classList.add("tvl-cur");

    if (this.settle) clearTimeout(this.settle);
    if (held) this.settle = setTimeout(this.drawLate, SETTLE_MS);
    else this.drawLate();
  }

  private drawLate = () => {
    this.settle = null;
    const { count, fillLate } = this.o;
    if (!fillLate) return;
    for (const c of this.cells) {
      if (c.late || c.index < 0 || c.index >= count) continue;
      c.late = true;
      fillLate(c.cell, c.index);
    }
  };
}

/** Loads a picture into a reused <img>, keeping the previous item's artwork from showing. */
export function setPicture(img: HTMLImageElement, url: string | null | undefined, onFail?: () => void) {
  if (img.dataset.want === (url || "")) return;
  img.dataset.want = url || "";
  img.style.opacity = "0";
  if (!url) {
    delete img.dataset.loading;
    img.removeAttribute("src");
    return;
  }
  img.dataset.loading = "1";
  img.onload = () => {
    delete img.dataset.loading;
    img.style.opacity = "1";
  };
  img.onerror = () => {
    delete img.dataset.loading;
    onFail?.();
  };
  img.src = url;
}

/** Marks the channel that is playing (PlayingBars elsewhere). */
export const BARS = '<u style="height:55%"></u><u style="height:100%"></u><u style="height:40%"></u>';

/** Drops the picture as soon as the cell gets another item (the new one comes in fillLate). */
export function clearPicture(img: HTMLImageElement) {
  img.style.opacity = "0";
  if (!img.dataset.want) return;
  img.dataset.want = "";
  delete img.dataset.loading;
  // Without this, a picture still on its way would appear on the new item when it arrives.
  img.onload = img.onerror = null;
  img.removeAttribute("src");
}

export function div(className: string, parent?: HTMLElement): HTMLDivElement {
  const d = document.createElement("div");
  d.className = className;
  parent?.appendChild(d);
  return d;
}

export const TV_LIST_CSS = `
  [data-tvlist] { position: relative; overflow: hidden; contain: strict; flex: 1 1 0%; min-height: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #fff; }
  .tvl-inner { position: absolute; top: 0; left: 0; right: 0; will-change: transform, opacity; }
  .tvl-inner.tvl-glide { transition: transform ${GLIDE_MS}ms cubic-bezier(0.2, 0.7, 0.2, 1); }
  .tvl-inner.tvl-fade { transition: opacity ${FADE_MS}ms ease-out; }
  .tvl-cell { position: absolute; top: 0; left: 0; box-sizing: border-box; overflow: hidden; }
  .tvl-cell img { transition: none; }
  .tvl-line { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  [data-tvlive], #tv-rail { transition: transform 220ms ease-out; will-change: transform; }
  html[data-tvlivewide] [data-tvlive] { transform: translate3d(-408px,0,0); }
  html[data-tvlivewide] #tv-rail { transform: translate3d(-100px,0,0); }

  .tvl-cat { padding: 0 14px 0 20px; line-height: 56px; font-size: 20px; font-weight: 600; color: #9CA3AF; border-radius: 10px; }
  .tvl-cat.on { color: #fff; font-weight: 700; }
  .tvl-cat.on::before { content: ""; position: absolute; left: 0; top: 14px; width: 4px; height: 28px; border-radius: 2px; background: var(--tv-accent); }
  [data-tvlist]:focus .tvl-cat.tvl-cur { color: #fff; }
  /* The light on the chosen line: components/RowLight.tsx draws the same elsewhere. */
  .tvl-side::before, .tvl-chan::before, .tvl-cat::after { content: ""; position: absolute; z-index: -1; top: 0; right: 0; bottom: 0; left: 0; border-radius: inherit; opacity: 0; background: linear-gradient(90deg, var(--tv-accent), transparent); }
  .tvl-side, .tvl-chan, .tvl-cat { z-index: 0; }
  [data-tvlist]:focus .tvl-cat.tvl-cur::after, [data-tvlist]:focus .tvl-side.tvl-cur::before, [data-tvlist]:focus .tvl-ch.tvl-cur:not(.prog) .tvl-chan::before { opacity: 0.45; }
  [data-tvlist]:focus .tvl-cat.tvl-cur, [data-tvlist]:focus .tvl-side.tvl-cur { background: rgba(255,255,255,0.10); }
  .tvl-bars { flex: none; display: none; align-items: flex-end; height: 18px; margin-left: 12px; }
  .tvl-bars u { width: 4px; margin-left: 2px; border-radius: 1px; background: var(--tv-accent); }
  .tvl-side.on .tvl-bars, .tvl-ch.on .tvl-bars { display: flex; }
  .tvl-side-logo, .tvl-logo { background: #26262C; color: #E8E8EC; }
  .tvl-side .tvl-side-logo::after, .tvl-logo::after { content: "."; color: var(--tv-accent); }

  .tvl-poster { padding: 8px 12px; overflow: visible; }
  .tvl-art { position: relative; border-radius: 10px; background: #1A1A1A; }
  .tvl-art img { position: absolute; top: 0; left: 0; width: 100%; height: 100%; object-fit: cover; border-radius: 10px; }
  .tvl-art span { position: absolute; left: 10px; right: 10px; top: 40%; text-align: center; font-size: 12px; font-weight: 600; color: #EBEBEB; max-height: 48px; overflow: hidden; }
  .tvl-name { margin-top: 8px; font-size: 12px; font-weight: 600; line-height: 16px; height: 32px; overflow: hidden; color: #D4D4D4; background: #000; }
  .tvl-name.one { height: 20px; font-size: 15px; line-height: 20px; }
  .tvl-note { font-size: 13px; line-height: 18px; height: 18px; color: #9CA3AF; }
  .tvl-part { position: absolute; left: 0; right: 0; bottom: 0; height: 6px; overflow: hidden; border-radius: 0 0 10px 10px; z-index: 1; }
  .tvl-part::after { content: ""; position: absolute; top: 0; bottom: 0; left: 0; width: 100%; transform-origin: 0 0; transform: scaleX(var(--part, 0)); background: var(--tv-accent); }
  [data-tvlist]:focus .tvl-poster.tvl-cur .tvl-art { transform: scale(1.05); }
  .tvl-poster.tvl-cur { z-index: 2; }
  .tvl-art::after { content: ""; position: absolute; left: 12px; right: 12px; bottom: 8px; height: 4px; border-radius: 2px; background: var(--tv-accent); opacity: 0; }
  [data-tvlist]:focus .tvl-poster.tvl-cur .tvl-art::after { opacity: 1; }
  [data-tvlist]:focus .tvl-poster.tvl-cur .tvl-name { color: #fff; }

  .tvl-ch { display: flex; }
  .tvl-chan { width: 400px; height: 64px; box-sizing: border-box; flex: none; display: flex; align-items: center; padding: 0 12px 0 9px; position: relative; background: #1A1A1A; border-bottom: 1px solid #262626; border-right: 1px solid #262626; border-left: 3px solid transparent; }
  .tvl-num { width: 48px; flex: none; font-size: 16px; color: #9CA3AF; }
  .tvl-logo { position: relative; width: 42px; height: 42px; margin-right: 14px; flex: none; border-radius: 4px; overflow: hidden; display: flex; align-items: center; justify-content: center; font-size: 15px; font-weight: 800; }
  .tvl-logo img { position: absolute; top: 0; left: 0; width: 42px; height: 42px; object-fit: contain; background: #262626; }
  .tvl-title { flex: 1; min-width: 0; font-size: 20px; font-weight: 600; }
  .tvl-fav { flex: none; width: 16px; margin-left: 6px; font-size: 18px; color: #FF453A; }
  .tvl-arc { flex: none; display: none; width: 14px; height: 14px; margin-left: 6px; } .tvl-arc.has { display: block; }
  .tvl-head span { float: right; margin-right: 12px; font-weight: 500; font-size: 14px; opacity: 0.8; }
  .tvl-ch.on .tvl-title { font-weight: 800; }
  .tvl-ch.on .tvl-chan { background: #262626; }
  [data-tvlist]:focus .tvl-ch.tvl-cur:not(.prog) .tvl-chan { background: #303036; border-left-color: var(--tv-accent); }
  .tvl-time { position: relative; flex: 1; height: 64px; overflow: hidden; box-sizing: border-box; border-bottom: 1px solid #262626; }
  .tvl-strip { position: absolute; top: 0; left: 0; height: 64px; }
  .tvl-prog { position: absolute; top: 0; height: 63px; box-sizing: border-box; padding: 9px 14px 0; border: 1px solid transparent; border-left-color: #262626; overflow: hidden; }
  .tvl-prog b { display: block; font-size: 18px; font-weight: 500; line-height: 24px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .tvl-prog i { display: block; font-style: normal; font-size: 14px; line-height: 20px; color: #9CA3AF; white-space: nowrap; }
  .tvl-prog u { position: absolute; left: 0; top: 0; bottom: 0; background: var(--tv-accent); opacity: 0.18; }
  .tvl-prog.past { opacity: 0.45; } .tvl-prog.past.can { opacity: 0.75; border: 1px dashed var(--tv-accent); }
  .tvl-prog.live { background: rgba(255,255,255,0.08); border-color: var(--tv-accent); } .tvl-prog.live b { color: var(--tv-accent); }
  [data-tvlist]:focus .tvl-cur .tvl-prog.at { background: #3a3a3a; border: 1px solid #3a3a3a; border-bottom: 3px solid var(--tv-accent); opacity: 1; }
  .tvl-none { position: absolute; left: 0; right: 0; top: 6px; bottom: 6px; padding-left: 16px; line-height: 50px; border-radius: 12px; background: rgba(255,255,255,0.03); font-size: 17px; color: #9CA3AF; }

  .tvl-over { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 30; overflow: hidden; color: #fff; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
  /* The shade moves with the columns and runs out into the picture. */
  .tvl-side-cols::before { content: ""; position: absolute; z-index: -1; top: 0; bottom: 0; left: 0; width: 1600px; background: linear-gradient(90deg, rgba(8,8,10,0.97) 0, rgba(8,8,10,0.94) 700px, rgba(8,8,10,0.7) 960px, rgba(8,8,10,0) 1500px); }
  .tvl-side-cols { position: absolute; top: 0; bottom: 0; left: 0; display: flex; transform: translate3d(-320px,0,0); transition: transform 200ms ease-out; will-change: transform; }
  .tvl-over.cats .tvl-side-cols { transform: translate3d(0,0,0); }
  .tvl-side-cats { width: 320px; flex: none; display: flex; flex-direction: column; box-sizing: border-box; padding: 40px 12px 0 24px; }
  .tvl-side-list { width: 500px; flex: none; display: flex; flex-direction: column; box-sizing: border-box; padding: 0 16px 0 24px; }
  .tvl-side-head { flex: none; display: flex; height: 88px; padding: 32px 16px 0 12px; box-sizing: border-box; font-size: 26px; line-height: 40px; }
  .tvl-side-head i { flex: none; margin-right: 12px; font-style: normal; color: var(--tv-accent); } .tvl-side-head b { flex: 1; min-width: 0; font-weight: 800; }
  .tvl-side-head span { flex: none; margin-left: 16px; font-size: 16px; color: #A3A9B3; }
  .tvl-side { display: flex; align-items: center; padding: 0 16px 0 14px; border-radius: 10px; border-left: 4px solid transparent; }
  .tvl-side-logo { position: relative; flex: none; width: 72px; height: 48px; margin-right: 16px; border-radius: 6px; overflow: hidden; display: flex; align-items: center; justify-content: center; font-size: 16px; font-weight: 800; }
  .tvl-side-logo img { position: absolute; top: 0; left: 0; width: 72px; height: 48px; object-fit: contain; background: #262626; }
  .tvl-side-text { flex: 1; min-width: 0; }
  .tvl-side-first { display: flex; font-size: 20px; font-weight: 600; line-height: 28px; } .tvl-side-second { display: flex; font-size: 16px; line-height: 22px; }
  .tvl-side-num { flex: none; margin-right: 10px; color: #A3A9B3; } .tvl-side-name { min-width: 0; flex: 1; }
  .tvl-side-now { flex: 1; min-width: 0; color: #C4C8CE; }
  .tvl-side-part { position: relative; display: block; height: 3px; margin-top: 5px; border-radius: 2px; overflow: hidden; background: rgba(255,255,255,0.22); }
  .tvl-side-part::after { content: ""; position: absolute; top: 0; bottom: 0; left: 0; width: 100%; transform-origin: 0 0; transform: scaleX(var(--part, 0)); background: var(--tv-accent); }
  .tvl-side.on .tvl-side-name { font-weight: 800; }
  [data-tvlist]:focus .tvl-side.tvl-cur { border-left-color: var(--tv-accent); }
  .tvl-side-info { width: 460px; flex: none; padding: 22px 0 0 28px; }
  .tvl-side-title { display: flex; align-items: center; margin-bottom: 18px; }
  .tvl-side-channel { font-size: 21px; font-weight: 700; line-height: 28px; } .tvl-side-group { font-size: 16px; line-height: 22px; color: #C4C8CE; }
  .tvl-side-prog { font-size: 18px; line-height: 48px; color: #E5E7EB; } .tvl-side-prog span { display: inline-block; min-width: 84px; color: #A3A9B3; }
  .tvl-side-prog.live { color: var(--tv-accent); font-weight: 700; } .tvl-side-prog.live span { color: inherit; } .tvl-side-prog.past { opacity: 0.55; }
  .tvl-side-card { position: absolute; top: 32px; right: 40px; width: 420px; box-sizing: border-box; padding: 16px 20px; border-radius: 12px; background: rgba(24,24,27,0.85); }
  .tvl-side-card { transition: opacity 160ms; } .tvl-over.cats .tvl-side-card { opacity: 0; }
  .tvl-side-empty { padding: 12px; font-size: 18px; color: #A3A9B3; }
  .tvl-side-card b { display: block; font-size: 20px; line-height: 28px; }
  .tvl-side-when { display: flex; align-items: center; margin-top: 4px; font-size: 16px; line-height: 24px; color: #C4C8CE; }
  .tvl-side-when .tvl-side-part { flex: 1; margin: 0 14px; }

  .tvl-bar { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 30; color: #fff; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
  .tvl-bar-top { position: absolute; top: 0; left: 0; right: 0; height: 130px; box-sizing: border-box; padding: 32px 56px 0; display: flex; justify-content: space-between; font-size: 21px; font-weight: 600; background: linear-gradient(180deg, rgba(0,0,0,0.75), rgba(0,0,0,0)); }
  .tvl-bar-low { position: absolute; left: 0; right: 0; bottom: 0; padding: 110px 0 16px; background: linear-gradient(0deg, rgba(0,0,0,0.92) 0, rgba(0,0,0,0.82) 62%, rgba(0,0,0,0) 100%); }
  .tvl-bar-info { display: flex; align-items: center; padding: 0 56px; min-height: 104px; }
  .tvl-bar-logo { flex: none; width: 120px; height: 90px; margin-right: 28px; border-radius: 10px; overflow: hidden; display: flex; align-items: center; justify-content: center; }
  .tvl-bar-title { font-size: 28px; line-height: 38px; font-weight: 800; }
  .tvl-bar-line { font-size: 18px; line-height: 30px; color: #D4D7DC; } .tvl-bar-line span { margin-right: 22px; }
  .tvl-bar-line em { display: inline-block; margin-right: 8px; padding: 0 8px; border-radius: 5px; font-style: normal; font-size: 13px; line-height: 22px; font-weight: 800; color: #fff; background: rgba(255,255,255,0.2); }
  .tvl-bar-part { height: 4px; margin: 16px 56px 18px; }
  .tvl-bar-row { display: flex; padding: 8px 56px; overflow: hidden; scroll-padding: 0 56px; }
  .tvl-bar-row button { position: relative; flex: none; width: 164px; height: 122px; margin: 0 12px 0 0; padding: 10px 10px 8px; box-sizing: border-box; border: 0; outline: none; border-radius: 12px; overflow: hidden; display: flex; flex-direction: column; align-items: center; justify-content: space-between; color: #D4D7DC; font-family: inherit; background: rgba(52,54,60,0.88); }
  .tvl-bar-row.buttons { justify-content: center; } .tvl-bar-row.buttons button { width: 136px; height: 122px; padding-top: 22px; }
  .tvl-bar-row b { max-width: 100%; font-size: 15px; line-height: 22px; font-weight: 600; }
  .tvl-bar-pic { width: 120px; height: 62px; margin-top: 4px; border-radius: 6px; overflow: hidden; display: flex; align-items: center; justify-content: center; }
  .tvl-bar-row button:focus { color: #fff; background: rgb(98,101,110); transform: scale(1.06); z-index: 1; }
  .tvl-bar-row button:focus::after { content: ""; position: absolute; left: 14px; right: 14px; bottom: 0; height: 4px; border-radius: 2px; background: var(--tv-accent); }
  .tvl-bar-more { height: 24px; margin-top: 2px; display: flex; justify-content: center; }

  .tvl-ruler { position: relative; height: 44px; flex: none; overflow: hidden; background: #1A1A1A; border-bottom: 1px solid #262626; color: #9CA3AF; font: 600 17px/44px -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif; }
  .tvl-ruler .tvl-strip { height: 44px; left: 400px; }
  .tvl-ruler .tvl-strip span { position: absolute; top: 0; padding-left: 8px; border-left: 1px solid #262626; }
  .tvl-ruler .tvl-strip em { position: absolute; top: 8px; width: 72px; white-space: nowrap; height: 28px; line-height: 28px; border-radius: 14px; text-align: center; font-style: normal; font-size: 15px; font-weight: 800; color: #fff; background: var(--tv-accent); }
  .tvl-head { display: flex; } .tvl-head b { flex: 1; min-width: 0; margin-right: 10px; color: #fff; font-size: 19px; }
  .tvl-head { position: absolute; left: 0; top: 0; width: 399px; height: 44px; padding-left: 12px; box-sizing: border-box; background: #1A1A1A; border-right: 1px solid #262626; }
  .tvl-now { position: absolute; top: 44px; bottom: 0; width: 2px; background: var(--tv-accent); pointer-events: none; }
`;

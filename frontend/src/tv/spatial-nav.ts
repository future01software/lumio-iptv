// D-pad navigation for the Samsung TV build. Android TV moves focus natively; a web page
// on Tizen only gets keydown events, so this picks the next focusable element itself.
//
// Markers a screen can set through react-native-web's `dataSet`:
//   dataSet={{ tvscope: "1" }}  an open panel: focus stays inside the topmost one
//   dataSet={{ tvfocus: "1" }}  where focus should start on this screen/panel
//   dataSet={{ tvside: "1" }}   a category column; Right goes to the list of tvrow items
//   dataSet={{ tvpane: "1" }}   what a tvside column shows (settings): Right enters it at the
//                               top, Left returns to the tvactive item of the column
//   dataSet={{ tvpick: "1" }}   a round picture or colour to choose: grows a lot
//   dataSet={{ tvdim: "1" }}    around such choices: all but the focused one dim
//   dataSet={{ tvown: "1" }}    draws its focus itself
//   dataSet={{ tvwide: "1" }}   the Live TV guide, which covers the categories while in use
//   dataSet={{ tvrow: "1" }}    a row of that list ("selected" for the current one)

import { noteHeldKey } from "@/src/tv/nav-activity";

import type { TvListElement } from "@/src/tv/list-engine";

type Dir = "up" | "down" | "left" | "right";
type Rect = { left: number; top: number; right: number; bottom: number };

const FOCUSABLE = '[tabindex="0"], button, input, textarea, a[href]';
const ARROWS: Record<string, Dir> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
const EDGE = 60;
const REPEAT_MIN_MS = 40; // after the previous move has been drawn
const REPEAT_STALE_MS = 120;
let lastMoveEnd = 0;
let heldKey = "";
let heldSince = 0;

const rememberedByPath = new Map<string, { el: HTMLElement; rect: Rect }>();
/** The player owns the arrow keys while its controls are hidden. */
let suspended: (() => boolean) | null = null;
let onActivity: (() => void) | null = null;

export function setPlayerNav(opts: { suspended: () => boolean; onActivity: () => void } | null) {
  suspended = opts?.suspended ?? null;
  onActivity = opts?.onActivity ?? null;
}

const rectOf = (el: Element): Rect => el.getBoundingClientRect();
const isText = (el: Element | null) => !!el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !/^(button|checkbox|range)$/.test((el as HTMLInputElement).type)));
const railOf = (el: Element | null) => el?.closest('[data-testid^="rail-"]') ?? null;

function scrollers(el: Element): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (/(auto|scroll)/.test(s.overflowX + s.overflowY) && (p.scrollHeight > p.clientHeight + 1 || p.scrollWidth > p.clientWidth + 1)) out.push(p);
  }
  return out;
}

/** The element is what the viewer sees at that point (not covered by a panel or another screen). */
function hits(el: Element, r: Rect): boolean {
  const x = (Math.max(0, r.left) + Math.min(innerWidth, r.right)) / 2;
  const y = (Math.max(0, r.top) + Math.min(innerHeight, r.bottom)) / 2;
  const at = document.elementFromPoint(x, y);
  return !!at && (el === at || el.contains(at) || at.contains(el));
}

function reachable(el: HTMLElement): boolean {
  if ((el as any).disabled || el.getAttribute("aria-disabled") === "true" || el.closest('[aria-hidden="true"]')) return false;
  if (getComputedStyle(el).visibility === "hidden") return false;
  const r = rectOf(el);
  if (r.right - r.left < 6 || r.bottom - r.top < 6) return false;
  const inView = r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight;
  if (inView) {
    const x = Math.min(innerWidth - 1, Math.max(0, (r.left + r.right) / 2));
    const y = Math.min(innerHeight - 1, Math.max(0, (r.top + r.bottom) / 2));
    const at = document.elementFromPoint(x, y);
    if (at && (el === at || el.contains(at))) return true;
  }
  // Scrolled out of its list: fine as long as the list itself is what's on screen.
  const s = scrollers(el)[0];
  if (!s) return false;
  const c = rectOf(s);
  const clipped = r.left < c.left - 1 || r.right > c.right + 1 || r.top < c.top - 1 || r.bottom > c.bottom + 1 || !inView;
  return clipped && hits(s, c);
}

function scope(): ParentNode {
  const open = Array.from(document.querySelectorAll<HTMLElement>('[aria-modal="true"], [data-tvscope]')).filter((e) => {
    const r = rectOf(e);
    return getComputedStyle(e).visibility !== "hidden" && r.right > r.left && r.bottom > r.top && !!e.querySelector(FOCUSABLE);
  });
  return open[open.length - 1] ?? document;
}

function measured(root: ParentNode): { el: HTMLElement; r: Rect }[] {
  const out: { el: HTMLElement; r: Rect }[] = [];
  const tooBig = innerWidth * innerHeight * 0.6;
  root.querySelectorAll<HTMLElement>(FOCUSABLE).forEach((el) => {
    const r = rectOf(el);
    const area = (r.right - r.left) * (r.bottom - r.top);
    // Press-anywhere layers (panel backdrops, the player surface) aren't targets.
    if (area > 0 && (area < tooBig || el.dataset.tvlist)) out.push({ el, r });
  });
  return out;
}
const candidates = (root: ParentNode) => measured(root).map((m) => m.el);

/** Single presses glide; a held key jumps, or the picture would trail behind the cursor. */
let gliding = false;
function scrollBy(s: HTMLElement, left: number, top: number) {
  // React Native's ScrollView puts its own scrollTo (other arguments) on the element.
  if (gliding) (Element.prototype.scrollTo as (o: ScrollToOptions) => void).call(s, { left: s.scrollLeft + left, top: s.scrollTop + top, behavior: "smooth" });
  else {
    s.scrollLeft += left;
    s.scrollTop += top;
  }
}

/** Scroll only real scroll containers; scrollIntoView also shifts overflow:hidden layouts. */
function reveal(el: HTMLElement) {
  for (const s of scrollers(el)) {
    const r = rectOf(el);
    const c = rectOf(s);
    // Home: a row sits at the top of the screen with its title, wherever in it the cursor is,
    // so moving sideways never moves the page.
    const row = el.closest<HTMLElement>("[data-tvsection]");
    // The first control of a settings page: show the heading and the plain text above it too.
    if (el.closest("[data-tvpane]") && s.closest("[data-tvpane]") && s.querySelector(FOCUSABLE) === el && r.bottom - c.top + s.scrollTop < s.clientHeight) {
      s.scrollTop = 0;
      continue;
    }
    if (row && s.contains(row)) {
      const by = rectOf(row).top - c.top - (row.dataset.tvsection === "top" ? 0 : 24);
      if (Math.abs(by) > 2) scrollBy(s, 0, by);
    } else if (s.scrollHeight > s.clientHeight + 1) {
      if (r.top < c.top + EDGE * 2 || r.bottom > c.bottom - EDGE) scrollBy(s, 0, (r.top + r.bottom) / 2 - (c.top + c.bottom) / 2);
    }
    if (s.scrollWidth > s.clientWidth + 1) {
      if (r.left < c.left + EDGE || r.right > c.right - EDGE) scrollBy(s, (r.left + r.right) / 2 - (c.left + c.right) / 2, 0);
    }
  }
}

/**
 * Marks the focused control (an attribute: React rewrites class names on focus). Text
 * fields, the menu rail and DOM lists have their own look.
 */
function mark(el: HTMLElement) {
  if (isText(el)) {
    // The box around the field, when there is one.
    const box = el.parentElement && el.parentElement.offsetHeight < 80 && !el.parentElement.querySelector("button, [tabindex]") ? el.parentElement : el;
    box.setAttribute("data-tvmark", "lit");
    el.addEventListener("blur", () => box.removeAttribute("data-tvmark"), { once: true });
    return;
  }
  if (el.dataset.tvlist || railOf(el)) return;
  const small = el.offsetWidth <= 56 && el.offsetHeight <= 56 && getComputedStyle(el).borderRadius === "0px";
  // Long rows and buttons would grow over their neighbours or out of their box.
  const wide = el.offsetWidth > 240 && !el.querySelector("img");
  el.removeAttribute("data-tvmark"); // its style must not count as the button's own colour
  el.toggleAttribute("data-tvfilled", isFilled(el));
  el.setAttribute("data-tvmark", el.dataset.tvself || el.closest(".tvl-bar-row") ? "self" : el.dataset.tvpick ? "pick" : el.dataset.tvown ? "own" : el.offsetWidth > 460 || !!el.closest("[data-tvside]") ? "lit" : small ? "icon" : wide ? "wash" : el.querySelector("img") ? "card" : "grow");
  el.addEventListener("blur", () => el.removeAttribute("data-tvmark"), { once: true });
}

/** Already in a strong colour (the accent one): coloured light would not show on it. */
function isFilled(el: HTMLElement) {
  // The page has already dressed it for the remote (focusGrow): then its own light tells.
  if (el.style.transform.includes("scale")) return el.style.boxShadow.includes("inset");
  const [r, g, b, a = 1] = (getComputedStyle(el).backgroundColor.match(/[\d.]+/g) ?? []).map(Number);
  return a > 0.6 && Math.max(r, g, b) - Math.min(r, g, b) > 70;
}

/**
 * The TV's keyboard opens as soon as a text field gets focus, and then keeps the arrow keys:
 * the viewer could not get past the field. So a field is read-only until OK is pressed on it.
 */
let editing: HTMLInputElement | null = null;
const lock = (el: Element | null) => {
  if (isText(el) && el !== editing) (el as HTMLInputElement).readOnly = true;
};
function edit(el: HTMLInputElement) {
  editing = el;
  el.readOnly = false;
  el.blur();
  // After this key press, so that the keyboard doesn't take it as its own first key.
  setTimeout(() => {
    el.focus({ preventScroll: true });
    el.setSelectionRange?.(el.value.length, el.value.length);
    mark(el);
  }, 60);
}
function stopEditing() {
  const el = editing;
  editing = null;
  lock(el);
}

function focus(el: HTMLElement) {
  if (el !== editing) stopEditing();
  lock(el);
  el.focus({ preventScroll: true });
  if (document.activeElement === el) mark(el);
  reveal(el);
  if (!railOf(el) && scope() === document) rememberedByPath.set(location.pathname, { el, rect: rectOf(el) });
}

/** The settings page beside the category column, on the screen that is open. */
function pane(): HTMLElement | null {
  return Array.from(document.querySelectorAll<HTMLElement>("[data-tvpane]")).find((e) => e.offsetParent !== null && !e.closest('[aria-hidden="true"]')) ?? null;
}

const activeSideItem = () =>
  Array.from(document.querySelectorAll<HTMLElement>("[data-tvactive]")).find((e) => e.offsetParent !== null && !e.closest('[aria-hidden="true"]')) ?? null;

const onScreen = (e: HTMLElement) => e.offsetParent !== null && !e.closest('[aria-hidden="true"]');
const visible = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector)).filter(onScreen);

/** The category column's own cursor: the open settings page or the category list. */
const sideCursor = () => activeSideItem() ?? visible("[data-tvside] [data-tvlist]")[0] ?? null;

/** Back in the content: return to its category. False when the cursor isn't in the content. */
export function leavePane(): boolean {
  const a = document.activeElement as HTMLElement | null;
  const item = sideCursor();
  if (!item || !a || scope() !== document) return false;
  if (!pane()?.contains(a) && !a.matches("[data-tvrow]") && !a.closest("[data-tvwide]")) return false;
  focus(item);
  return true;
}

/** OK on a category: go on to its content, as soon as that is drawn. */
export function enterContent(tries = 15) {
  const from = document.activeElement;
  const step = (left: number) => {
    if (document.activeElement !== from) return; // the viewer has moved on
    const page = pane();
    const to = page
      ? Array.from(page.querySelectorAll<HTMLElement>(FOCUSABLE)).find(reachable)
      : visible('[data-tvrow="selected"]').find(reachable);
    if (to) focus(to);
    else if (left > 0) setTimeout(() => step(left - 1), 100);
  };
  setTimeout(() => step(tries), 60);
}

/** OK on a side-menu item: move from the menu to the screen it opens. */
export function enterPage(path: string) {
  const step = (left: number) => {
    if (!railOf(document.activeElement) || scope() !== document) return; // moved on already
    const here = location.pathname === path;
    const to = here ? sideCursor() : null;
    if (to && reachable(to)) return focus(to);
    // Home has no category column.
    if (here && path === "/") {
      focusDefault();
      if (!railOf(document.activeElement)) return;
    }
    if (left > 0) setTimeout(() => step(left - 1), 100);
  };
  setTimeout(() => step(40), 60);
}

export { focus as focusControl };

function score(from: Rect, to: Rect, dir: Dir): number | null {
  const horizontal = dir === "left" || dir === "right";
  const fc = { x: (from.left + from.right) / 2, y: (from.top + from.bottom) / 2 };
  const tc = { x: (to.left + to.right) / 2, y: (to.top + to.bottom) / 2 };
  const major =
    dir === "right" ? to.left - from.right : dir === "left" ? from.left - to.right : dir === "down" ? to.top - from.bottom : from.top - to.bottom;
  const ahead = dir === "right" ? tc.x - fc.x : dir === "left" ? fc.x - tc.x : dir === "down" ? tc.y - fc.y : fc.y - tc.y;
  // Focused cards are drawn larger than their neighbours, so allow a little overlap.
  if (ahead <= 2 || major < -24) return null;
  const gap = horizontal
    ? Math.max(0, to.top - from.bottom, from.top - to.bottom)
    : Math.max(0, to.left - from.right, from.left - to.right);
  const drift = horizontal ? Math.abs(tc.y - fc.y) : Math.abs(tc.x - fc.x);
  // The player's buttons sit in full-width rows: always go to the next row.
  if (!horizontal && location.pathname === "/player") return Math.max(0, major) + (gap + drift) * 0.02;
  return Math.max(0, major) + gap * (horizontal ? 6 : 1.5) + drift * 0.15;
}

function best(from: Rect, dir: Dir, root: ParentNode, exclude: Element | null): HTMLElement | null {
  const ranked: { el: HTMLElement; s: number }[] = [];
  const vertical = dir === "up" || dir === "down";
  const inRail = !!railOf(exclude);
  for (const { el, r } of measured(root)) {
    if (el === exclude) continue;
    const s = score(from, r, dir);
    // The side menu is entered and left sideways only.
    if (s !== null && !(vertical && !!railOf(el) !== inRail)) ranked.push({ el, s });
  }
  ranked.sort((a, b) => a.s - b.s);
  for (const c of ranked) if (reachable(c.el)) return c.el;
  return null;
}

function activeRailItem(): HTMLElement | null {
  const p = location.pathname;
  const id = p === "/search" ? "search" : /more$/.test(p) ? "settings" : /(live|movies|series)$/.exec(p)?.[1] ?? "index";
  return document.querySelector<HTMLElement>(`[data-testid="rail-${id}"]`);
}

function move(dir: Dir, retry = true, heldMs = 0) {
  const cur = current();
  if (!cur) return focusDefault();
  // Lists drawn by src/tv/list-engine.ts are one element and move their own cursor.
  const tvList = cur as TvListElement;
  if (tvList.tvMove?.(dir, heldMs)) return;
  const root = scope();
  const page = root === document ? pane() : null;
  const from = tvList.tvCursorRect?.() ?? rectOf(cur);
  // Try the list the focus is in before the whole page (other tabs stay mounted behind this
  // one): on the TV measuring every control costs more than drawing the result.
  const vertical = dir === "up" || dir === "down";
  const list = scrollers(cur).find((s) => (vertical ? s.scrollHeight > s.clientHeight + 1 : s.scrollWidth > s.clientWidth + 1));
  // Up and down stay in the settings page or in its column. Looking only there matters: a
  // row of the other one can be nearer, and would hide the control below.
  const column = page && vertical ? (page.contains(cur) ? page : cur.closest<HTMLElement>("[data-tvside]")) : null;
  let next = (list && best(from, dir, list, cur)) || best(from, dir, column ?? root, cur);
  if (dir === "right" && cur.closest("[data-tvside]")) {
    const rows = Array.from(root.querySelectorAll<HTMLElement>("[data-tvrow]")).filter(reachable);
    next = rows.find((e) => e.dataset.tvrow === "selected") ?? rows.sort((a, b) => rectOf(a).top - rectOf(b).top)[0] ?? next;
  }

  if (page) {
    const inPage = page.contains(cur);
    const side = cur.closest("[data-tvside]");
    if (dir === "right" && side) {
      const first = Array.from(page.querySelectorAll<HTMLElement>(FOCUSABLE)).find(reachable);
      if (first) focus(first);
      return;
    }
    if (dir === "left" && inPage && !(next && page.contains(next))) next = activeSideItem() ?? next;
    if (dir === "left" && inPage && next && !page.contains(next)) return focus(next);
  }

  // The categories are off the screen then, so no measuring would find them.
  if (dir === "left" && cur.closest("[data-tvwide]") && !next?.closest("[data-tvwide]")) next = sideCursor() ?? next;

  // A list renders its next items only after it scrolls: nudge it and look again.
  if (retry && list && (!next || !list.contains(next))) {
    const before = [list.scrollLeft, list.scrollTop];
    if (dir === "down") list.scrollTop += list.clientHeight * 0.5;
    else if (dir === "up") list.scrollTop -= list.clientHeight * 0.5;
    else if (dir === "right") list.scrollLeft += list.clientWidth * 0.5;
    else list.scrollLeft -= list.clientWidth * 0.5;
    if (list.scrollLeft !== before[0] || list.scrollTop !== before[1]) {
      setTimeout(() => move(dir, false), 80);
      return;
    }
  }
  if (!next) return;
  // Entering the menu from the page lands on the open tab, not on the nearest button.
  if (railOf(next) && !railOf(cur)) next = activeRailItem() ?? next;
  // ...and leaving it returns to where the viewer was on the page.
  if (railOf(cur) && !railOf(next)) {
    const was = rememberedByPath.get(location.pathname)?.el;
    if (was?.isConnected && reachable(was)) next = was;
    else next = activeSideItem() ?? next;
  }
  // The end of a row must not jump to another row of the same page.
  if ((dir === "right" || dir === "left") && !railOf(next) && !railOf(cur)) {
    const r = rectOf(next);
    const page = (e: Element) => scrollers(e).find((x) => x.scrollHeight > x.clientHeight + 1);
    if ((r.top > from.bottom || r.bottom < from.top) && (list || page(cur) === page(next)) && !cur.closest("[data-tvside]")) return;
  }
  focus(next);
}

function current(): HTMLElement | null {
  const a = document.activeElement as HTMLElement | null;
  if (!a || a === document.body || !a.matches(FOCUSABLE) || a.offsetParent === null || a.closest('[aria-hidden="true"]')) return null;
  // A pop-up opens with the focus on the press-to-close layer behind it, where the arrows
  // have nowhere to go. That isn't a place to be: the caller then picks a real control.
  if (!a.dataset.tvlist && a.offsetWidth * a.offsetHeight >= innerWidth * innerHeight * 0.6) return null;
  const root = scope();
  return root === document || (root as Element).contains(a) ? a : null;
}

/**
 * Moves the cursor to content that arrived after the screen opened, unless the viewer has
 * already moved on from the control it started on.
 */
export function focusLate(selector: string, startedOn: RegExp) {
  const a = document.activeElement as HTMLElement | null;
  if (a && a !== document.body && !startedOn.test(a.dataset.testid || "")) return;
  const el = Array.from(document.querySelectorAll<HTMLElement>(selector)).find(reachable);
  if (el) focus(el);
}

export function focusDefault() {
  const root = scope();
  const marked = Array.from(root.querySelectorAll<HTMLElement>("[data-tvfocus]")).filter(reachable);
  const remembered = root === document ? rememberedByPath.get(location.pathname) : null;
  if (remembered && remembered.el.isConnected && reachable(remembered.el)) return focus(remembered.el);
  if (marked.length) return focus(marked[marked.length - 1]);
  const all = candidates(root).filter((e) => !railOf(e) && !isText(e));
  // The focused item was re-rendered (lists recycle rows): stay where the viewer was.
  const near = remembered ? remembered.rect : { left: 0, top: 0, right: 0, bottom: 0 };
  const dist = (e: HTMLElement) => {
    const r = rectOf(e);
    // Start on the content rather than on the Back / close button in the corner.
    const corner = near.bottom === 0 && (/back|close/.test(e.dataset.testid || "") || (r.top < 70 && r.right < 90)) ? 5000 : 0;
    return corner + Math.abs(r.left - near.left) + Math.abs(r.top - near.top) * 2;
  };
  all.sort((a, b) => dist(a) - dist(b));
  const el = all.slice(0, 40).find(reachable) ?? candidates(root).find(reachable);
  if (el) focus(el);
}

export function startSpatialNav() {
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.keyCode === 65376 || e.keyCode === 65385) {
        // On-screen keyboard closed. Done: on to what is below; Cancel: stay on the field.
        const field = document.activeElement as HTMLElement | null;
        stopEditing();
        if (isText(field) && e.keyCode === 65376) {
          const r = rectOf(field!);
          const next = best(r, "down", scope(), field) ?? best(r, "right", scope(), field);
          if (next) focus(next);
          else field!.blur();
        }
        return;
      }
      const dir = ARROWS[e.key];
      if (!dir) {
        if (e.key === "Enter" && !suspended?.()) {
          onActivity?.();
          if (!current()) focusDefault();
          const f = document.activeElement as HTMLInputElement | null;
          if (isText(f) && f !== editing) {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (!e.repeat) edit(f!);
          }
        }
        return;
      }
      if (suspended?.()) return;
      onActivity?.();
      const a = document.activeElement;
      if (isText(a) && a === editing && (dir === "left" || dir === "right")) {
        const f = a as HTMLInputElement;
        const at = f.selectionStart ?? 0;
        if (dir === "left" ? at > 0 : at < f.value.length) return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      // Held key: the remote repeats faster than the TV can draw. Without dropping the extra
      // ones they pile up and the list keeps running after the button is released.
      const now = performance.now();
      if (e.repeat) noteHeldKey();
      if (e.repeat && (now - lastMoveEnd < REPEAT_MIN_MS || now - e.timeStamp > REPEAT_STALE_MS)) return;
      if (!e.repeat || heldKey !== e.key) {
        heldKey = e.key;
        heldSince = now;
      }
      gliding = !e.repeat;
      move(dir, true, e.repeat ? now - heldSince : 0);
      gliding = false;
      requestAnimationFrame(() => { lastMoveEnd = performance.now(); });
      lastMoveEnd = Infinity;
      setTimeout(() => { if (lastMoveEnd === Infinity) lastMoveEnd = performance.now(); }, 250);
    },
    true,
  );
  // Fields that focus themselves when their screen opens.
  document.addEventListener("focusin", (e) => {
    const el = e.target as HTMLElement;
    if (!isText(el) || el === editing) return;
    lock(el);
    mark(el);
  }, true);
  // Keep something focused: after a screen opens, a panel closes or a row is recycled.
  setInterval(() => {
    if (!suspended?.() && !current()) focusDefault();
  }, 350);
}

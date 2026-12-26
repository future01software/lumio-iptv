import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";

// The viewer's own arrangement of the source's lists: hidden categories and channels, the
// order of the categories, and channels kept at the top. Nothing is removed from the saved
// list itself, so everything can be brought back.

export type ListKind = "live" | "movie" | "series";
type PerKind = Record<ListKind, string[]>;
export type HiddenChannel = { id: string; name: string };

const KEY = "iptv.listPrefs.v1";
const none = (): PerKind => ({ live: [], movie: [], series: [] });

type State = {
  hiddenGroups: PerKind;
  /** Categories in the chosen order; ones not named here follow in the usual order. */
  groupOrder: PerKind;
  hiddenChannels: HiddenChannel[];
  topChannels: string[];

  hideGroup: (kind: ListKind, name: string) => void;
  showGroup: (kind: ListKind, name: string) => void;
  setGroupOrder: (kind: ListKind, names: string[]) => void;
  hideChannel: (c: HiddenChannel) => void;
  showChannel: (id: string) => void;
  toggleTopChannel: (id: string) => void;
  showAll: () => void;
};

export const useListPrefs = create<State>((set, get) => {
  const save = (next: Partial<State>) => {
    set(next);
    const { hiddenGroups, groupOrder, hiddenChannels, topChannels } = get();
    AsyncStorage.setItem(KEY, JSON.stringify({ hiddenGroups, groupOrder, hiddenChannels, topChannels })).catch(() => {});
  };
  const without = (list: string[], x: string) => list.filter((y) => y !== x);
  return {
    hiddenGroups: none(),
    groupOrder: none(),
    hiddenChannels: [],
    topChannels: [],

    hideGroup: (kind, name) => {
      const h = get().hiddenGroups;
      save({ hiddenGroups: { ...h, [kind]: [...without(h[kind], name), name] } });
    },
    showGroup: (kind, name) => {
      const h = get().hiddenGroups;
      save({ hiddenGroups: { ...h, [kind]: without(h[kind], name) } });
    },
    setGroupOrder: (kind, names) => save({ groupOrder: { ...get().groupOrder, [kind]: names } }),
    hideChannel: (c) => save({ hiddenChannels: [...get().hiddenChannels.filter((x) => x.id !== c.id), c] }),
    showChannel: (id) => save({ hiddenChannels: get().hiddenChannels.filter((x) => x.id !== id) }),
    toggleTopChannel: (id) => {
      const top = get().topChannels;
      save({ topChannels: top.includes(id) ? without(top, id) : [id, ...top] });
    },
    showAll: () => save({ hiddenGroups: none(), hiddenChannels: [] }),
  };
});

AsyncStorage.getItem(KEY)
  .then((raw) => {
    if (!raw) return;
    const s = JSON.parse(raw);
    useListPrefs.setState({
      hiddenGroups: { ...none(), ...s.hiddenGroups },
      groupOrder: { ...none(), ...s.groupOrder },
      hiddenChannels: s.hiddenChannels || [],
      topChannels: s.topChannels || [],
    });
  })
  .catch(() => {});

/** The items left after hiding, with the kept-on-top channels first. Same array if nothing applies. */
export function arrangeItems<T extends { id: string; group?: string | null }>(kind: ListKind, list: T[]): T[] {
  const s = useListPrefs.getState();
  const groups = new Set(s.hiddenGroups[kind]);
  const ids = new Set(kind === "live" ? s.hiddenChannels.map((c) => c.id) : []);
  let out = groups.size || ids.size ? list.filter((i) => !(i.group && groups.has(i.group)) && !ids.has(i.id)) : list;
  if (kind === "live" && s.topChannels.length) {
    const top = new Set(s.topChannels);
    const byId = new Map(out.filter((i) => top.has(i.id)).map((i) => [i.id, i]));
    if (byId.size) {
      out = [...(s.topChannels.map((id) => byId.get(id)).filter(Boolean) as T[]), ...out.filter((i) => !top.has(i.id))];
    }
  }
  return out;
}

/** The categories to list, in the chosen order. */
export function arrangeGroups(kind: ListKind, names: string[]): string[] {
  const s = useListPrefs.getState();
  const hidden = new Set(s.hiddenGroups[kind]);
  const order = s.groupOrder[kind];
  const shown = hidden.size ? names.filter((n) => !hidden.has(n)) : names;
  if (!order.length) return shown;
  const known = new Set(shown);
  const first = order.filter((n) => known.has(n));
  const placed = new Set(first);
  return [...first, ...shown.filter((n) => !placed.has(n))];
}

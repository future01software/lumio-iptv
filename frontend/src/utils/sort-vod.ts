import type { VodSort } from "@/src/store/player-settings-store";
import { cleanIPTVName } from "@/src/utils/clean-name";

type Item = { name: string; rating?: string | null; added?: number | null };

export const VOD_SORTS: { value: VodSort; label: string }[] = [
  { value: "default", label: "Varsayılan" },
  { value: "new", label: "En yeni" },
  { value: "rating", label: "Puana göre" },
  { value: "name", label: "A-Z" },
];

// Sorting 11,000 films takes a while on a TV: keep the result for as long as the list lives.
const cache = new WeakMap<object, Partial<Record<VodSort, unknown[]>>>();
const collator = new Intl.Collator("tr", { sensitivity: "base", numeric: true });

/** The whole list in the chosen order; items without a date or rating go last. */
export function sortVod<T extends Item>(list: T[], sort: VodSort): T[] {
  if (sort === "default" || !list.length) return list;
  let hit = cache.get(list);
  if (!hit) cache.set(list, (hit = {}));
  if (!hit[sort]) {
    // By the name on screen: without the provider's tags in front.
    if (sort === "name") hit[sort] = list.map((i) => ({ i, k: cleanIPTVName(i.name) })).sort((a, b) => collator.compare(a.k, b.k)).map((x) => x.i);
    else {
      const key = (i: T) => (sort === "new" ? i.added : parseFloat(i.rating || "")) || 0;
      hit[sort] = list.map((i) => ({ i, k: key(i) })).sort((a, b) => b.k - a.k).map((x) => x.i);
    }
  }
  return hit[sort] as T[];
}

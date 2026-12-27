type Item = { group?: string | null };

const cache = new WeakMap<object, Map<string, unknown[]>>();

/** The items of one category. The list is gone through once, not again for every category. */
export function inGroup<T extends Item>(list: T[], group: string): T[] {
  let byGroup = cache.get(list);
  if (!byGroup) {
    byGroup = new Map();
    for (const i of list) {
      if (!i.group) continue;
      const items = byGroup.get(i.group);
      if (items) items.push(i);
      else byGroup.set(i.group, [i]);
    }
    cache.set(list, byGroup);
  }
  return (byGroup.get(group) ?? NONE) as T[];
}
const NONE: unknown[] = [];

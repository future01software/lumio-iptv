import { useIPTV } from "@/src/store/iptv-store";

// Some providers put their own logo on every channel they have no picture for. It then looks
// as if hundreds of different channels were the same one, so such pictures don't count.
const SHARED_BY = 100;

let forList: unknown = null;
let generic = new Set<string>();

/** The channel's own logo, or null when the same picture is used for a hundred other names. */
export function ownLogo(logo: string | null | undefined): string | null {
  if (!logo) return null;
  const list = useIPTV.getState().playlist?.channels;
  if (list && list !== forList) {
    forList = list;
    const names = new Map<string, Set<string>>();
    for (const c of list) {
      if (!c.logo) continue;
      let s = names.get(c.logo);
      if (!s) names.set(c.logo, (s = new Set()));
      if (s.size < SHARED_BY) s.add(c.name);
    }
    generic = new Set([...names].filter(([, s]) => s.size >= SHARED_BY).map(([l]) => l));
  }
  return generic.has(logo) ? null : logo;
}

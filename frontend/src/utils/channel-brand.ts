import { useIPTV } from "@/src/store/iptv-store";

// Some providers begin the names of all their own channels with their own word ("XBOX MATRIX",
// "XBOX SUPERMAN"). In a list only the rest tells them apart, so that word is left out.
const DISTINCT = 25;
/** Words that say what a channel is, or real broadcasters. */
const KEEP = new Set([
  "tv", "kanal", "channel", "radyo", "radio", "film", "filmler", "movie", "movies", "sinema", "cinema", "cine", "dizi", "series",
  "spor", "sport", "sports", "haber", "news", "belgesel", "çocuk", "cocuk", "kids", "müzik", "muzik", "music", "yerli", "yabanci",
  "trt", "bein", "tivibu", "sky", "fox", "bbc", "cnn", "discovery", "eurosport", "digi", "rai", "rtl", "canal", "the", "al", "super", "süper",
]);
// "BEIN" and "bein", "SİNEMA" and "SINEMA" are the same word here.
const low = (w: string) => w.toLocaleLowerCase("tr").replace(/ı/g, "i");

let forList: unknown = null;
/** The words left out, as written in the list. */
let known = new Set<string>();

/** Where the name begins after a country code like "TR: ". Plain steps: a TV has 20,000 of these to go through. */
function start(name: string) {
  let i = 0;
  for (let k = 2; k <= 5 && k < name.length; k++) {
    const c = name[k];
    if (c === ":" || c === "|") {
      i = k + 1;
      break;
    }
  }
  while (name[i] === " ") i++;
  return i;
}

function findBrands(list: { name: string }[]) {
  const byWord = new Map<string, string[]>();
  for (const c of list) {
    const name = c.name || "";
    const from = start(name);
    const to = name.indexOf(" ", from);
    if (to - from < 4) continue;
    const w = name.slice(from, to);
    const rest = byWord.get(w);
    // More than enough to tell; a list can hold thousands of one kind.
    if (!rest) byWord.set(w, [name.slice(to + 1)]);
    else if (rest.length < 1000) rest.push(name.slice(to + 1));
  }
  const out = new Set<string>();
  for (const [w, rest] of byWord) {
    if (rest.length < DISTINCT || !/^\p{L}+$/u.test(w) || KEEP.has(low(w))) continue;
    const second = new Set<string>();
    for (const r of rest) {
      const next = r.trimStart().split(" ", 1)[0];
      // A number after it ("XTRA 1") is no name of its own.
      if (/\p{L}/u.test(next)) second.add(next);
      if (second.size >= DISTINCT) break;
    }
    if (second.size >= DISTINCT) out.add(w);
  }
  return out;
}

/** `name` (already without its country code) without the provider's own word, if something readable is left. */
export function withoutBrand(name: string): string {
  const list = useIPTV.getState().playlist?.channels;
  if (list && list !== forList) {
    forList = list;
    known = findBrands(list);
  }
  if (!known.size) return name;
  const at = name.indexOf(" ");
  if (at < 0 || !known.has(name.slice(0, at))) return name;
  const rest = name.slice(at).replace(/^[\s\-_:|•]+/, "");
  return /\p{L}/u.test(rest) ? rest : name;
}

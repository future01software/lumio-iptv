// The router waits 100 ms for the browser to go back. A Samsung TV closing a video can take
// longer; the screens then got out of step and the next Back closed the app. Nobody sees an
// address bar there, so keep the entries here and make every step immediate.

type Entry = { state: unknown; url: string };

export function installInstantHistory() {
  const h = window.history;
  const nativeReplace = h.replaceState.bind(h);
  const entries: Entry[] = [{ state: h.state, url: location.href }];
  let at = 0;

  h.pushState = (state: unknown, _title: string, url?: string | URL | null) => {
    nativeReplace(state, "", url);
    entries.splice(++at, entries.length, { state, url: location.href });
  };
  h.replaceState = (state: unknown, _title: string, url?: string | URL | null) => {
    nativeReplace(state, "", url);
    entries[at] = { state, url: location.href };
  };
  h.go = (n = 0) => {
    const next = Math.max(0, Math.min(entries.length - 1, at + n));
    if (next === at) return;
    at = next;
    nativeReplace(entries[at].state, "", entries[at].url);
    // Listeners are attached before go() is called; answer after the caller has finished.
    setTimeout(() => window.dispatchEvent(new PopStateEvent("popstate", { state: entries[at].state })), 0);
  };
  h.back = () => h.go(-1);
  h.forward = () => h.go(1);
}

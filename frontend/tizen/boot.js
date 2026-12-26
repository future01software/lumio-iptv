// Runs before the app bundle on the Samsung TV.
(function () {
  // Some providers only answer known IPTV players, and fetch() can't set this header here.
  // The TV applies it by reloading the page, so it has to happen before the URL changes.
  var UA = "IPTVSmarters/1.0 ";
  if (window.tizen && navigator.userAgent.indexOf(UA) !== 0 && sessionStorage.getItem("lumio.ua") !== "1") {
    sessionStorage.setItem("lumio.ua", "1");
    sessionStorage.setItem("lumio.t0", String(Date.now()));
    try {
      tizen.websetting.setUserAgentString(UA + navigator.userAgent, function () { location.reload(); }, function () { location.reload(); });
      window.stop();
      return;
    } catch (e) {}
  }

  // The page is file:///index.html; the router needs to start at "/".
  try { history.replaceState(null, "", "/"); } catch (e) {}

  // Start reading the saved channel list (several MB) while the app's script is loading.
  // Same database as src/tv/idb-cache.ts, which picks the result up.
  try {
    window.__lumioList = new Promise(function (resolve, reject) {
      var open = indexedDB.open("lumio-cache", 1);
      open.onupgradeneeded = function () { open.result.createObjectStore("files"); };
      open.onerror = function () { reject(open.error); };
      open.onsuccess = function () {
        var get = open.result.transaction("files").objectStore("files").get("iptv_playlist.json");
        get.onsuccess = function () { open.result.close(); resolve(get.result); };
        get.onerror = function () { reject(get.error); };
      };
    });
    window.__lumioList.catch(function () {});
  } catch (e) {}

  // Chromium 85 (2022 TVs) and older lack these.
  function def(o, k, f) { if (!o[k]) Object.defineProperty(o, k, { value: f, writable: true, configurable: true }); }
  function at(i) { i = Math.trunc(i) || 0; if (i < 0) i += this.length; return this[i]; }
  [Array.prototype, String.prototype, Object.getPrototypeOf(Int8Array.prototype)].forEach(function (p) { def(p, "at", at); });
  def(Object, "hasOwn", function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); });
  def(Array.prototype, "findLast", function (f, t) { for (var i = this.length - 1; i >= 0; i--) if (f.call(t, this[i], i, this)) return this[i]; });
  def(Array.prototype, "findLastIndex", function (f, t) { for (var i = this.length - 1; i >= 0; i--) if (f.call(t, this[i], i, this)) return i; return -1; });
  def(Array.prototype, "toSorted", function (f) { return this.slice().sort(f); });
  def(Array.prototype, "toReversed", function () { return this.slice().reverse(); });
  def(window, "structuredClone", function (v) { return v === undefined ? v : JSON.parse(JSON.stringify(v)); });
  if (window.crypto && !crypto.randomUUID) {
    def(Object.getPrototypeOf(crypto), "randomUUID", function () {
      var b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
      var h = Array.from(b, function (x) { return (x + 256).toString(16).slice(1); }).join("");
      return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
    });
  }

  if (!window.tizen) return;
  ["MediaPlayPause", "MediaPlay", "MediaPause", "MediaStop", "MediaRewind", "MediaFastForward", "ChannelUp", "ChannelDown",
    "0", "1", "2", "3", "4", "5", "6", "7", "8", "9"].forEach(function (k) {
    try { tizen.tvinputdevice.registerKey(k); } catch (e) {}
  });
})();

// Runs beside the app on the Samsung TV (Node.js): a small page on the home network where a
// phone can type for the TV. It only answers while the app shows the QR code (or, for search,
// while the search screen is open); the address contains a one-time code, and nothing leaves
// the home network. The app side is src/tv/phone-input.ts.
var http = require("http");
var os = require("os");

var PORT = 8097;
var MAX_BODY = 20000;
var MAX_WRONG = 20; // wrong codes before the session closes
var QUIET_MS = 40000; // the app asks every 20 s; without it the service ends

var server = null;
var session = null; // { code, title, fields, live, wrong, queue }
var outcome = null; // { code, state, text }: what became of the values, for the phone to show
var waiting = null; // the app's open /tv/next request
var lastSeen = 0;
var watchdog = null;

function lanAddress() {
  var nets = os.networkInterfaces();
  var found = [];
  Object.keys(nets).forEach(function (n) {
    nets[n].forEach(function (a) { if (a.family === "IPv4" && !a.internal) found.push(a.address); });
  });
  return found.filter(function (a) { return /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(a); })[0] || found[0] || null;
}

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; });
}

function body(req, done) {
  var parts = [], size = 0;
  req.on("data", function (d) {
    size += d.length;
    if (size > MAX_BODY) req.destroy();
    else parts.push(d);
  });
  req.on("end", function () {
    var v = null;
    try { v = JSON.parse(Buffer.concat(parts).toString("utf8")); } catch (e) {}
    done(v && typeof v === "object" ? v : null);
  });
}

function json(res, status, value) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(value));
}

function answerApp() {
  if (!waiting || !session || !session.queue.length) return;
  var res = waiting;
  waiting = null;
  json(res, 200, { values: session.queue.shift() });
}

/** Requests from the app itself. */
function fromApp(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  lastSeen = Date.now();
  if (req.url === "/tv/open") {
    return body(req, function (v) {
      if (!v || !/^[A-Z2-9]{6}$/.test(v.code)) return json(res, 400, {});
      session = { code: v.code, title: v.title, fields: v.fields || [], live: !!v.live, wrong: 0, queue: [] };
      outcome = null;
      json(res, 200, { address: lanAddress(), port: PORT });
    });
  }
  if (req.url === "/tv/next") {
    if (!session) return json(res, 410, {});
    waiting = res;
    setTimeout(function () { if (waiting === res) { waiting = null; json(res, 200, {}); } }, 20000);
    return answerApp();
  }
  if (req.url === "/tv/status") {
    return body(req, function (v) {
      if (v && session) outcome = { code: session.code, state: v.state, text: String(v.text || "").slice(0, 300) };
      json(res, 200, {});
    });
  }
  if (req.url === "/tv/close") {
    json(res, 200, {});
    return stop();
  }
  json(res, 404, {});
}

function fromPhone(req, res) {
  var parts = req.url.slice(1).split("?")[0].split("/");
  var code = parts[0].toUpperCase();
  // Still answered for a moment after the session closed: the phone wants to know how it ended.
  if (parts[1] === "status" && outcome && outcome.code === code) return json(res, 200, { state: outcome.state, text: outcome.text });
  if (!session || session.wrong >= MAX_WRONG || code !== session.code) {
    if (session && code && !/^(FAVICON|APPLE-)/.test(code)) session.wrong++;
    res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(page("Bağlantı geçersiz", '<p class="note">TV ekranındaki QR kodu yeniden okut.</p>'));
  }
  if (req.method === "POST") {
    return body(req, function (v) {
      if (!v || !session) return json(res, 400, {});
      var out = {};
      session.fields.forEach(function (f) { if (typeof v[f.name] === "string") out[f.name] = v[f.name].slice(0, 4000); });
      if (session.live) session.queue = []; // only the latest text matters
      session.queue.push(out);
      if (!session.live) outcome = { code: session.code, state: "busy", text: "" };
      answerApp();
      json(res, 200, { ok: true });
    });
  }
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'",
  });
  res.end(form());
}

function page(title, content) {
  return '<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Lumio</title><style>' +
    "body{margin:0;background:#0b0b0c;color:#fff;font:17px/1.45 -apple-system,Roboto,sans-serif}main{max-width:480px;margin:0 auto;padding:28px 20px 60px}" +
    ".logo{font-weight:800;font-size:26px;letter-spacing:-.5px}.logo b{color:#e50914}h1{font-size:24px;margin:22px 0 18px}" +
    "label{display:block;color:#a1a1aa;font-size:14px;margin:16px 0 6px}input{width:100%;box-sizing:border-box;height:52px;padding:0 16px;border:1px solid #2c2c30;border-radius:14px;background:#17171a;color:#fff;font-size:17px;outline:none}input:focus{border-color:#e50914}" +
    ".tabs{display:flex;gap:8px}.tabs button{flex:1;height:44px;border:0;border-radius:12px;background:#17171a;color:#a1a1aa;font-size:16px;font-weight:600}.tabs button.on{background:#2c2c30;color:#fff}" +
    ".show{display:flex;align-items:center;gap:10px;margin-top:12px;color:#fff;font-size:15px}.show input{width:20px;height:20px}" +
    ".send{width:100%;height:54px;margin-top:26px;border:0;border-radius:27px;background:#e50914;color:#fff;font-size:18px;font-weight:700}.note{color:#a1a1aa}#msg{min-height:26px;margin-top:16px;font-weight:600}[hidden]{display:none}" +
    '</style></head><body><main><div class="logo"><b>lumi</b>o</div><h1>' + esc(title) + "</h1>" + content + "</main></body></html>";
}

function form() {
  var groups = [];
  session.fields.forEach(function (f) { if (f.group && groups.indexOf(f.group) < 0) groups.push(f.group); });
  var secret = session.fields.some(function (f) { return f.secret; });
  var html = groups.length > 1
    ? '<div class="tabs">' + groups.map(function (g) { return '<button type="button" data-tab="' + esc(g) + '">' + esc(g) + "</button>"; }).join("") + "</div>"
    : "";
  html += '<form autocomplete="off">' + session.fields.map(function (f) {
    return '<div data-group="' + esc(f.group) + '"><label for="' + esc(f.name) + '">' + esc(f.label) + '</label><input id="' + esc(f.name) + '" name="' + esc(f.name) +
      '" value="' + esc(f.value) + '" placeholder="' + esc(f.placeholder) + '" type="' + (f.secret ? "password" : f.url ? "url" : "text") + '"' +
      (f.secret ? ' data-secret="1"' : "") + ' autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="off"></div>';
  }).join("") +
    (secret ? '<label class="show"><input type="checkbox" id="show">Şifreyi göster</label>' : "") +
    (session.live ? "" : '<button class="send">TV\'ye gönder</button>') + '<div id="msg"></div></form>' +
    '<p class="note">' + (session.live ? "Yazdıkça TV'de görünür." : "Bilgiler doğrudan televizyonuna gider, internete çıkmaz.") + "</p>";
  html += "<script>(" + function (live) {
    var f = document.querySelector("form"), msg = document.getElementById("msg"), tabs = document.querySelectorAll("[data-tab]"), group = null;
    function say(t, ok) { msg.textContent = t; msg.style.color = ok ? "#4ade80" : "#f87171"; }
    function pick(g) {
      group = g;
      tabs.forEach(function (b) { b.className = b.dataset.tab === g ? "on" : ""; });
      document.querySelectorAll("[data-group]").forEach(function (d) { d.hidden = !!d.dataset.group && d.dataset.group !== g; });
    }
    tabs.forEach(function (b) { b.onclick = function () { pick(b.dataset.tab); }; });
    if (tabs.length) pick(tabs[0].dataset.tab);
    var show = document.getElementById("show");
    if (show) show.onchange = function () { document.querySelectorAll("[data-secret]").forEach(function (i) { i.type = show.checked ? "text" : "password"; }); };
    function busy(on) { var b = document.querySelector(".send"); b.disabled = on; b.style.opacity = on ? 0.5 : 1; }
    // Asks the TV how it went; after a mistake the form can be corrected and sent again.
    function follow(missed) {
      setTimeout(function () {
        fetch(location.pathname + "/status").then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (s) {
          if (s.state === "busy") return follow(0);
          if (s.state === "ok") return say(s.text || "Tamam. TV'ye bakabilirsin.", true);
          busy(false);
          say(s.text || "Olmadı. Bilgileri kontrol edip tekrar gönder.");
        }).catch(function () {
          if (missed < 5) return follow(missed + 1);
          busy(false);
          say("TV'ye ulaşılamadı. TV'deki QR kodu yeniden okut.");
        });
      }, 800);
    }
    function send() {
      var v = {};
      document.querySelectorAll("[data-group]").forEach(function (d) { if (!d.hidden) { var i = d.querySelector("input"); v[i.name] = i.value; } });
      if (!live) for (var k in v) if (!v[k].trim()) { say("Bütün alanları doldur."); return; }
      fetch(location.pathname, { method: "POST", body: JSON.stringify(v) }).then(function (r) {
        if (!r.ok) throw 0;
        if (!live) { busy(true); say("Televizyon deniyor…", true); follow(0); }
        else say("");
      }).catch(function () { say("TV'ye ulaşılamadı. TV'deki QR ekranı açık mı?"); });
    }
    f.onsubmit = function (e) { e.preventDefault(); if (document.activeElement) document.activeElement.blur(); send(); };
    var timer;
    if (live) f.oninput = function () { clearTimeout(timer); timer = setTimeout(send, 350); };
  } + ")(" + session.live + ")</script>";
  return page(session.title, html);
}

function stop() {
  session = null;
  // The viewer may open the QR code again at once: only end if nothing new has begun.
  setTimeout(function () {
    if (session) return;
    clearInterval(watchdog);
    if (server) server.close();
    server = null;
    try { tizen.application.getCurrentApplication().exit(); } catch (e) {}
  }, 6000);
}

function start() {
  if (server) return;
  lastSeen = Date.now();
  server = http.createServer(function (req, res) {
    var from = req.socket.remoteAddress || "";
    if (/^\/tv\//.test(req.url)) {
      if (/(^|:)127\.0\.0\.1$/.test(from) || from === "::1") return fromApp(req, res);
      return json(res, 403, {});
    }
    fromPhone(req, res);
  });
  server.on("error", function () { server = null; });
  server.listen(PORT, "0.0.0.0");
  clearInterval(watchdog);
  watchdog = setInterval(function () { if (Date.now() - lastSeen > QUIET_MS) stop(); }, 5000);
}

module.exports.onStart = start;
module.exports.onRequest = start;
module.exports.onExit = function () { if (server) server.close(); };
// For trying it on a computer: node tizen/phone-service.js
if (require.main === module) start();

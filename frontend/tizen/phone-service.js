// Runs beside the app on the Samsung TV (Node.js): a small page on the home network where a
// phone can type for the TV. It only answers while the app shows the QR code (or, for search,
// while the search screen is open); the address contains a one-time code, and nothing leaves
// the home network. The app side is src/tv/phone-input.ts.
var http = require("http");
var os = require("os");
var page = require("./phone-page.js");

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
    return res.end(page.invalid());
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
  res.writeHead(200, page.HEADERS);
  res.end(page.form(session));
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

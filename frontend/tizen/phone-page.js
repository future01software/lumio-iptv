// The page a phone opens to type for the TV. Used by tizen/phone-service.js (Samsung TV, Node.js)
// and src/tv/phone-server.ts (Android TV). Its script is kept as text: the app's own engine on
// Android can't turn a function back into source.

var HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'",
};

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; });
}

var SCRIPT = `function (live) {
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
}`;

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

/** The form for a session: { title, fields, live }. */
function form(session) {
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
  html += "<script>(" + SCRIPT + ")(" + !!session.live + ")</script>";
  return page(session.title, html);
}

/** Shown for a wrong or used address. */
function invalid() {
  return page("Bağlantı geçersiz", '<p class="note">TV ekranındaki QR kodu yeniden okut.</p>');
}

module.exports = { HEADERS: HEADERS, form: form, invalid: invalid };

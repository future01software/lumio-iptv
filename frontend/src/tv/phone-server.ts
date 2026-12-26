import { requireOptionalNativeModule } from "expo";
import { IS_ANDROID_TV } from "@/src/tv/tv-size";
import type { PhoneRequest } from "@/src/tv/phone-input";
// @ts-ignore - plain JS without types, shared with the Samsung TV service
import * as page from "@/tizen/phone-page";

// Android TV: the same as tizen/phone-service.js, inside the app. modules/lumio-phone carries
// the requests; what they mean is decided here. Nothing leaves the home network.

const PORT = 8097;
const MAX_WRONG = 20; // wrong codes before the session closes

type Request = { id: number; method: string; path: string; body: string };
type Native = {
  start: (port: number) => Promise<string | null>;
  reply: (id: number, status: number, headers: Record<string, string>, body: string) => void;
  stop: () => void;
  addListener: (name: "onRequest", fn: (r: Request) => void) => { remove: () => void };
};
const native = IS_ANDROID_TV ? requireOptionalNativeModule<Native>("LumioPhone") : null;

/** False on builds made before the native part existed. */
export const PHONE_SERVER = !!native;

type Values = Record<string, string>;
type Outcome = { code: string; state: string; text: string };
let session: (PhoneRequest & { code: string; wrong: number; queue: Values[] }) | null = null;
let outcome: Outcome | null = null;
let waiting: ((v: { values?: Values }) => void) | null = null;
let listener: { remove: () => void } | null = null;
let closing: ReturnType<typeof setTimeout> | null = null;

function answerApp() {
  if (!waiting || !session?.queue.length) return;
  const answer = waiting;
  waiting = null;
  answer({ values: session.queue.shift() });
}

function fromPhone(r: Request) {
  const json = (status: number, value: unknown) =>
    native!.reply(r.id, status, { "Content-Type": "application/json", "Cache-Control": "no-store" }, JSON.stringify(value));
  const parts = r.path.slice(1).split("?")[0].split("/");
  const code = parts[0].toUpperCase();
  // Still answered for a moment after the session closed: the phone wants to know how it ended.
  if (parts[1] === "status" && outcome?.code === code) return json(200, { state: outcome.state, text: outcome.text });
  if (!session || session.wrong >= MAX_WRONG || code !== session.code) {
    if (session && code && !/^(FAVICON|APPLE-)/.test(code)) session.wrong++;
    return native!.reply(r.id, 404, { "Content-Type": "text/html; charset=utf-8" }, page.invalid());
  }
  if (r.method !== "POST") return native!.reply(r.id, 200, page.HEADERS, page.form(session));
  let sent: any = null;
  try { sent = JSON.parse(r.body); } catch {}
  if (!sent || typeof sent !== "object") return json(400, {});
  const values: Values = {};
  for (const f of session.fields) if (typeof sent[f.name] === "string") values[f.name] = sent[f.name].slice(0, 4000);
  if (session.live) session.queue = []; // only the latest text matters
  session.queue.push(values);
  if (!session.live) outcome = { code: session.code, state: "busy", text: "" };
  answerApp();
  json(200, { ok: true });
}

/** What the app asks of the Samsung TV service over HTTP, answered here directly. */
export async function phoneServer(path: string, data: any): Promise<any> {
  if (!native) throw new Error("no phone server");
  if (path === "open") {
    if (closing) clearTimeout(closing);
    closing = null;
    session = { ...data, wrong: 0, queue: [] };
    outcome = null;
    listener ??= native.addListener("onRequest", fromPhone);
    return { address: await native.start(PORT), port: PORT };
  }
  if (path === "next") {
    if (!session) throw new Error("closed");
    waiting?.({});
    return new Promise((done) => {
      waiting = done;
      answerApp();
    });
  }
  if (path === "status") {
    if (session) outcome = { code: session.code, state: data.state, text: String(data.text || "").slice(0, 300) };
    return {};
  }
  // close
  session = null;
  waiting?.({});
  waiting = null;
  // The phone may still ask how it went.
  closing = setTimeout(() => {
    closing = null;
    listener?.remove();
    listener = null;
    native.stop();
  }, 6000);
  return {};
}

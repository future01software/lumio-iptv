import { useCallback, useEffect, useRef, useState } from "react";
import * as Crypto from "expo-crypto";
import { IS_TIZEN } from "@/src/tv/is-tizen";
import { PHONE_SERVER, phoneServer } from "@/src/tv/phone-server";

// TVs: typing on a phone instead of with the remote. The page the phone opens comes from the
// TV itself: tizen/phone-service.js on a Samsung TV, src/tv/phone-server.ts on Android TV.

export const PHONE_INPUT = IS_TIZEN || PHONE_SERVER;

const LOCAL = "http://127.0.0.1:8097/tv";
const SERVICE = "LumioIPTV1.phone";
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export type PhoneField = {
  name: string; label: string; value?: string; placeholder?: string; secret?: boolean; url?: boolean;
  /** Fields with a group are shown under a tab of that name, one group at a time. */
  group?: string;
};
export type PhoneRequest = {
  title: string; fields: PhoneField[];
  /** Send while typing (search) instead of with a button. */
  live?: boolean;
};

/** The session in use; a new one, on whichever screen, takes over from the one before. */
let active = 0;

async function post(path: string, data: unknown = {}): Promise<any> {
  if (PHONE_SERVER) return phoneServer(path, data);
  const res = await fetch(`${LOCAL}/${path}`, { method: "POST", body: JSON.stringify(data) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function launchService() {
  if (!IS_TIZEN) return;
  const t = (window as any).tizen;
  try {
    t?.application.launchAppControl(new t.ApplicationControl("http://tizen.org/appcontrol/operation/pick"), SERVICE, () => {}, () => {});
  } catch {}
}

function newCode() {
  return Array.from(Crypto.getRandomBytes(6), (b) => LETTERS[b % LETTERS.length]).join("");
}

/**
 * `start` makes the address for the phone (null while it is being made, "" if it can't be).
 * Values come in through `onValues`. It returns what went wrong, if anything: the phone shows
 * it and can send again. The session ends once it went well (a live one when the screen closes).
 */
export function usePhoneInput(request: PhoneRequest, onValues: (values: Record<string, string>) => void | Promise<string | void>) {
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState<string | null>(null);
  const run = useRef(0);
  /** The TV is trying the values: the screen may close itself before the phone is told. */
  const settling = useRef(false);
  const latest = useRef({ request, onValues });
  latest.current = { request, onValues };

  const stop = useCallback(() => {
    const own = !!run.current && active === run.current && !settling.current;
    run.current = 0;
    setOpen(false);
    if (!own) return;
    active = 0;
    post("close").catch(() => {});
  }, []);
  useEffect(() => stop, [stop]);

  const start = useCallback(async () => {
    const id = (run.current = active = Date.now());
    settling.current = false;
    const mine = () => run.current === id && active === id;
    const { request: r } = latest.current;
    const code = newCode();
    setAddress(null);
    setOpen(true);
    let at: { address: string | null; port: number } | null = null;
    for (let i = 0; i < 24 && mine() && !at; i++) {
      // Now and then again: the service of an earlier session may just have been closing.
      if (i % 8 === 0) launchService();
      at = await post("open", { code, ...r }).catch(() => null);
      if (!at) await wait(400);
    }
    if (!mine()) return;
    setAddress(at?.address ? `http://${at.address}:${at.port}/${code}` : "");
    if (!at?.address) return;
    let failed = 0;
    while (mine() && failed < 5) {
      const got = await post("next").catch(() => null);
      if (!mine()) return;
      if (!got) {
        failed++;
        await wait(500);
        continue;
      }
      failed = 0;
      if (!got.values) continue;
      setOpen(false);
      settling.current = !r.live;
      const result = latest.current.onValues(got.values);
      if (r.live) continue;
      // Not awaited here: the service must keep hearing from the app while the TV tries.
      Promise.resolve(result).catch(() => "Olmadı. Tekrar dene.").then(async (wrong) => {
        settling.current = false;
        if (active !== id) return;
        await post("status", wrong ? { state: "error", text: wrong } : { state: "ok", text: "Tamam, TV'ye eklendi." }).catch(() => {});
        if (!wrong && active === id) {
          run.current = active = 0;
          post("close").catch(() => {});
        }
      });
    }
    if (mine()) setAddress("");
  }, [stop]);

  return { open, address, start, stop };
}

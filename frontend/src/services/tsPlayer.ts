// Desktop/web playback of a live MPEG-TS stream (Settings > Canlı yayın formatı: TS).
// Browsers can't play raw TS, so mpegts.js remuxes it into MSE. A TS stream is one long
// HTTP response; providers drop it now and then, so the stream is reopened on errors and
// on end-of-stream, and only a run of failures is reported.

type Handle = { destroy: () => void };

type Options = {
  media: HTMLVideoElement;
  src: string;
  /** Seconds of video to collect before playback starts (0 = start at once). */
  reserveSec: number;
  autoPlay: boolean;
  onStarted?: () => void;
  onFatal: (message: string) => void;
};

const MAX_FAILURES = 6;
const FAILURE_WINDOW_MS = 60_000;

function bufferedAhead(media: HTMLVideoElement) {
  const b = media.buffered;
  for (let i = 0; i < b.length; i++) {
    if (b.start(i) <= media.currentTime + 0.5 && b.end(i) >= media.currentTime) return b.end(i) - media.currentTime;
  }
  return b.length ? b.end(b.length - 1) - b.start(b.length - 1) : 0;
}

export async function createTsPlayer({ media, src, reserveSec, autoPlay, onStarted, onFatal }: Options): Promise<Handle> {
  const mod: any = await import("mpegts.js");
  const mpegts = mod.default || mod;
  if (!mpegts.getFeatureList().mseLivePlayback) {
    throw new Error("Bu cihaz TS canlı yayınını oynatamıyor; Ayarlar'dan HLS'yi seç.");
  }

  let player: any = null;
  let destroyed = false;
  let failures: number[] = [];
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let reserveTimer: ReturnType<typeof setInterval> | null = null;
  let drainTimer: ReturnType<typeof setInterval> | null = null;

  const stopReserveWait = () => {
    if (reserveTimer) clearInterval(reserveTimer);
    reserveTimer = null;
  };

  // Hold playback until `reserveSec` of video is in hand, so a provider pause of that
  // length doesn't empty the buffer. Gives up waiting after reserve + 15 s.
  // After a reconnect only a short reserve is collected: the picture is already frozen,
  // and waiting the full reserve again would freeze it that much longer.
  let reconnecting = false;
  const startWhenReserved = () => {
    stopReserveWait();
    if (!autoPlay) return;
    const want = reconnecting ? Math.min(reserveSec, 3) : reserveSec;
    const deadline = Date.now() + (want + 15) * 1000;
    const tryStart = () => {
      if (destroyed) return stopReserveWait();
      if (want <= 0 || bufferedAhead(media) >= want || Date.now() > deadline) {
        stopReserveWait();
        media.play().then(() => onStarted?.()).catch(() => {});
      }
    };
    reserveTimer = setInterval(tryStart, 250);
    tryStart();
  };

  const teardown = () => {
    stopReserveWait();
    if (drainTimer) clearInterval(drainTimer);
    drainTimer = null;
    if (!player) return;
    try { player.pause(); } catch {}
    try { player.unload(); } catch {}
    try { player.detachMediaElement(); } catch {}
    try { player.destroy(); } catch {}
    player = null;
  };

  const reopen = (reason: string) => {
    if (destroyed) return;
    const now = Date.now();
    failures = failures.filter((t) => now - t < FAILURE_WINDOW_MS);
    failures.push(now);
    if (failures.length > MAX_FAILURES) {
      teardown();
      onFatal(`TS yayını sürekli kesiliyor (${reason}). Ayarlar'dan HLS formatını deneyebilirsin.`);
      return;
    }
    teardown();
    reconnecting = true;
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = setTimeout(open, 1000);
  };

  function open() {
    if (destroyed) return;
    player = mpegts.createPlayer(
      { type: "mpegts", isLive: true, url: src },
      {
        // mpegts.js builds its worker from a webpack bundle, which Metro doesn't produce.
        enableWorker: false,
        enableStashBuffer: true,
        stashInitialSize: 512 * 1024,
        lazyLoad: false,
        liveBufferLatencyChasing: false,
        autoCleanupSourceBuffer: true,
        autoCleanupMaxBackwardDuration: 60,
        autoCleanupMinBackwardDuration: 30,
      },
    );
    player.on(mpegts.Events.ERROR, (type: string, detail: string) => reopen(`${type}: ${detail}`));
    // The provider closed the stream. Play out what is already buffered, then reconnect.
    player.on(mpegts.Events.LOADING_COMPLETE, () => {
      if (drainTimer) clearInterval(drainTimer);
      drainTimer = setInterval(() => {
        if (destroyed) return;
        if (bufferedAhead(media) < 1.5 || media.ended) reopen("yayın bitti");
      }, 500);
    });
    player.attachMediaElement(media);
    player.load();
    startWhenReserved();
  }

  open();

  return {
    destroy: () => {
      destroyed = true;
      if (retryTimer) clearTimeout(retryTimer);
      teardown();
    },
  };
}

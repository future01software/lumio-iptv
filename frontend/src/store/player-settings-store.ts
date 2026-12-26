import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useIPTV } from "@/src/store/iptv-store";

export type BufferSize = "small" | "normal" | "large" | "custom";
/** Live stream container asked from Xtream panels: HLS playlist or one MPEG-TS stream. */
export type LiveFormat = "hls" | "ts";
/** Android: which engine plays video ("auto" = ExoPlayer, LibVLC on codec errors). */
export type PlayerEngine = "auto" | "exo" | "vlc";
/** Android LibVLC decoding: hardware when possible, hardware only, or CPU only. */
export type DecoderMode = "auto" | "hw" | "sw";
export const BUFFER_SECONDS_MIN = 5;
export const BUFFER_SECONDS_MAX = 120;
/** Player picture fit on open (same values as the in-player toggle). */
export type AspectMode = "contain" | "zoom" | "cover" | "fill";
/** How dark the gradient behind the player's top/bottom bars is. */
export type OsdShade = "light" | "normal" | "dark";
/** Screen the app opens on once a playlist is loaded. */
export type StartScreen = "home" | "live" | "last";

export type VodSort = "default" | "new" | "rating" | "name";

const STORAGE_KEY = "iptv.settings";

type State = {
  autoplay: boolean;
  resume: boolean;
  hwAccel: boolean;
  bufferSize: BufferSize;
  hideAdult: boolean;
  epgShift: number;
  /** Desktop/web player volume 0..1 and mute, remembered across sessions. */
  volume: number;
  muted: boolean;
  /** Show the wall clock in a corner of the player while watching. */
  showClock: boolean;
  /** Times as 22:36; off shows 10:36 PM. */
  clock24: boolean;
  /** Small channel + playlist name label while the controls are hidden. */
  showInfoLabel: boolean;
  defaultAspect: AspectMode;
  osdShade: OsdShade;
  startScreen: StartScreen;
  /** Live TV guide: hide channels without a schedule (remembered). */
  hideNoGuide: boolean;
  /** Full-screen player: stream info panel (resolution, bitrate, buffer). */
  showStreamStats: boolean;
  /** Seconds of video kept in reserve when bufferSize is "custom". */
  bufferSeconds: number;
  liveFormat: LiveFormat;
  playerEngine: PlayerEngine;
  decoder: DecoderMode;
  /** Android TV: switch the TV's refresh rate to the video's frame rate while playing. */
  autoFrameRate: boolean;
  /** Order of the films and series. */
  vodSort: VodSort;

  setAutoplay: (v: boolean) => void;
  setResume: (v: boolean) => void;
  setHwAccel: (v: boolean) => void;
  setBufferSize: (v: BufferSize) => void;
  setHideAdult: (v: boolean) => void;
  setEpgShift: (v: number) => void;
  setVolume: (v: number) => void;
  setMuted: (v: boolean) => void;
  setShowClock: (v: boolean) => void;
  setClock24: (v: boolean) => void;
  setShowInfoLabel: (v: boolean) => void;
  setDefaultAspect: (v: AspectMode) => void;
  setOsdShade: (v: OsdShade) => void;
  setStartScreen: (v: StartScreen) => void;
  setHideNoGuide: (v: boolean) => void;
  setShowStreamStats: (v: boolean) => void;
  setBufferSeconds: (v: number) => void;
  setLiveFormat: (v: LiveFormat) => void;
  setPlayerEngine: (v: PlayerEngine) => void;
  setDecoder: (v: DecoderMode) => void;
  setAutoFrameRate: (v: boolean) => void;
  setVodSort: (v: VodSort) => void;
  init: () => Promise<void>;
};

function persist(state: State) {
  const { autoplay, resume, hwAccel, bufferSize, hideAdult, epgShift, volume, muted, showClock, clock24, showInfoLabel, defaultAspect, osdShade, startScreen, hideNoGuide, showStreamStats, bufferSeconds, liveFormat, playerEngine, decoder, autoFrameRate, vodSort } = state;
  AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ autoplay, resume, hwAccel, bufferSize, hideAdult, epgShift, volume, muted, showClock, clock24, showInfoLabel, defaultAspect, osdShade, startScreen, hideNoGuide, showStreamStats, bufferSeconds, liveFormat, playerEngine, decoder, autoFrameRate, vodSort }),
  ).catch(() => {});
}

export const usePlayerSettings = create<State>((set, get) => ({
  autoplay: true,
  resume: true,
  hwAccel: true,
  bufferSize: "normal",
  hideAdult: false,
  epgShift: 0,
  volume: 1,
  muted: false,
  showClock: false,
  clock24: true,
  showInfoLabel: false,
  defaultAspect: "contain",
  osdShade: "normal",
  startScreen: "home",
  hideNoGuide: false,
  showStreamStats: false,
  bufferSeconds: 30,
  liveFormat: "hls",
  playerEngine: "auto",
  decoder: "auto",
  autoFrameRate: false,
  vodSort: "default",

  setAutoplay: (v) => { set({ autoplay: v }); persist(get()); },
  setResume: (v) => { set({ resume: v }); persist(get()); },
  // hwAccel is the older on/off form of `decoder`; keep both in step.
  setHwAccel: (v) => { set({ hwAccel: v, decoder: v ? (get().decoder === "sw" ? "auto" : get().decoder) : "sw" }); persist(get()); },
  setBufferSize: (v) => { set({ bufferSize: v }); persist(get()); },
  setHideAdult: (v) => {
    set({ hideAdult: v });
    persist(get());
    useIPTV.getState().applyAdultFilter(v);
  },
  setEpgShift: (v) => { set({ epgShift: v }); persist(get()); },
  // Raising the volume also unmutes, like every desktop player.
  setVolume: (v) => {
    const volume = Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
    set({ volume, muted: volume > 0 ? false : get().muted });
    persist(get());
  },
  setMuted: (v) => { set({ muted: v }); persist(get()); },
  setShowClock: (v) => { set({ showClock: v }); persist(get()); },
  setClock24: (v) => { set({ clock24: v }); persist(get()); },
  setShowInfoLabel: (v) => { set({ showInfoLabel: v }); persist(get()); },
  setDefaultAspect: (v) => { set({ defaultAspect: v }); persist(get()); },
  setOsdShade: (v) => { set({ osdShade: v }); persist(get()); },
  setStartScreen: (v) => { set({ startScreen: v }); persist(get()); },
  setHideNoGuide: (v) => { set({ hideNoGuide: v }); persist(get()); },
  setShowStreamStats: (v) => { set({ showStreamStats: v }); persist(get()); },
  setBufferSeconds: (v) => {
    set({ bufferSeconds: Math.round(Math.min(BUFFER_SECONDS_MAX, Math.max(BUFFER_SECONDS_MIN, v))) });
    persist(get());
  },
  setLiveFormat: (v) => { set({ liveFormat: v }); persist(get()); },
  setPlayerEngine: (v) => { set({ playerEngine: v }); persist(get()); },
  setDecoder: (v) => { set({ decoder: v, hwAccel: v !== "sw" }); persist(get()); },
  setAutoFrameRate: (v) => { set({ autoFrameRate: v }); persist(get()); },
  setVodSort: (v) => {
    set({ vodSort: v });
    persist(get());
    // Lists saved by an older version have no dates yet: fetch them once.
    const { playlist, config, loadVodsAndSeries } = useIPTV.getState();
    if (v === "new" && config?.type === "xtream" && playlist?.movies.length && !playlist.movies.some((m) => m.added)) loadVodsAndSeries();
  },

  init: async () => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      set({
        autoplay: s.autoplay ?? true,
        resume: s.resume ?? true,
        hwAccel: s.hwAccel ?? true,
        bufferSize: s.bufferSize ?? "normal",
        hideAdult: s.hideAdult ?? false,
        epgShift: s.epgShift ?? 0,
        volume: typeof s.volume === "number" ? s.volume : 1,
        muted: s.muted ?? false,
        showClock: s.showClock ?? false,
        clock24: s.clock24 ?? true,
        showInfoLabel: s.showInfoLabel ?? false,
        defaultAspect: s.defaultAspect ?? "contain",
        osdShade: s.osdShade ?? "normal",
        startScreen: s.startScreen ?? "home",
        hideNoGuide: s.hideNoGuide ?? false,
        showStreamStats: s.showStreamStats ?? false,
        bufferSeconds: typeof s.bufferSeconds === "number" ? s.bufferSeconds : 30,
        liveFormat: s.liveFormat === "ts" ? "ts" : "hls",
        playerEngine: s.playerEngine ?? "auto",
        // Settings saved before `decoder` existed only had the hwAccel switch.
        decoder: s.decoder ?? (s.hwAccel === false ? "sw" : "auto"),
        autoFrameRate: s.autoFrameRate ?? false,
        vodSort: s.vodSort ?? "default",
      });
    } catch {}
  },
}));

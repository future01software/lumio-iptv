import { usePlayerSettings } from "@/src/store/player-settings-store";

const two = (n: number) => (n < 10 ? "0" : "") + n;

/**
 * Time of day as chosen in the settings: "22:36" or "10:36 PM". Built by hand because
 * toLocaleTimeString follows the device's language and costs about a millisecond per call
 * on a TV. Components that keep the text on screen should also read `clock24` from the
 * settings store, so they redraw when it changes.
 */
export function clockText(time: number | string | Date): string {
  const d = new Date(time);
  if (isNaN(d.getTime())) return "";
  const h = d.getHours();
  if (usePlayerSettings.getState().clock24) return `${two(h)}:${two(d.getMinutes())}`;
  return `${h % 12 || 12}:${two(d.getMinutes())} ${h < 12 ? "AM" : "PM"}`;
}

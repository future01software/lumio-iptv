// Auto frame rate on Android TV (modules/lumio-display). A no-op everywhere else, and on
// builds made before the native module existed.

import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";

type LumioDisplay = { setFrameRate: (fps: number) => number; reset: () => void };

const native: LumioDisplay | null =
  Platform.OS === "android" ? requireOptionalNativeModule<LumioDisplay>("LumioDisplay") : null;

/** True when this device can switch its refresh rate (Android TV builds with the module). */
export const AUTO_FRAME_RATE_SUPPORTED = !!native && !!Platform.isTV;

/** Switch the TV to a refresh rate matching `fps`. Returns the rate used, or 0. */
export function setDisplayFrameRate(fps: number): number {
  if (!native || !(fps > 0)) return 0;
  try { return native.setFrameRate(fps); } catch { return 0; }
}

export function resetDisplayFrameRate() {
  try { native?.reset(); } catch {}
}

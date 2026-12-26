/**
 * True only in the Samsung TV package (`npm run build:tizen` sets EXPO_PUBLIC_TIZEN).
 * It is a build flag, so every other build drops the TV branches.
 */
export const IS_TIZEN = process.env.EXPO_PUBLIC_TIZEN === "1";

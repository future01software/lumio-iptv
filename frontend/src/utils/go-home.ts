import type { Router } from "expo-router";

/**
 * To the main screen after a source or profile was chosen. Replacing alone only swaps the top
 * screen: the old tabs (and a player that was open) stayed mounted underneath, kept playing
 * with sound and confused the remote. Close those first.
 */
export function goHome(router: Router) {
  if (router.canDismiss()) router.dismissAll();
  router.replace("/(tabs)");
}

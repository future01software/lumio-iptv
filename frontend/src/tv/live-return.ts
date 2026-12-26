import { create } from "zustand";

/** The channel the full-screen player was left on: Live TV opens its guide there. */
export const useLiveReturn = create<{ id: string | null; visit: number }>(() => ({ id: null, visit: 0 }));

export function returnToGuide(id: string) {
  useLiveReturn.setState((s) => ({ id, visit: s.visit + 1 }));
}

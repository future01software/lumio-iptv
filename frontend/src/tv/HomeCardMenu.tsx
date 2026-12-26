import React, { useState } from "react";
import { Platform } from "react-native";
import { useIPTV } from "@/src/store/iptv-store";
import { IS_TIZEN } from "@/src/tv/is-tizen";
import { TvMenu, type TvMenuItem } from "@/src/tv/TvMenu";
import { tvToast } from "@/src/tv/setup";

/** The card is gone after removing it: go on from the one now nearest to its place. */
function focusNear(card: Element | null, prefix: string) {
  const from = IS_TIZEN ? card?.getBoundingClientRect() : null;
  if (!from) return;
  setTimeout(() => {
    const near = (selector: string) =>
      Array.from(document.querySelectorAll<HTMLElement>(selector))
        .map((el) => ({ el, r: el.getBoundingClientRect() }))
        .filter((c) => c.r.width > 0)
        .sort((a, b) => Math.hypot(a.r.x - from.x, a.r.y - from.y) - Math.hypot(b.r.x - from.x, b.r.y - from.y))[0]?.el;
    (near(`[data-testid^="${prefix}"]`) ?? near('[data-tvsection] [tabindex="0"]'))?.focus();
  }, 150);
}

/**
 * Holding a home card down. A channel is taken off the recent list at once;
 * "Continue watching" also holds the resume points, so there the first choice is to keep it.
 */
export function HomeCardMenu({ kind, id, name, series, onClose }: { kind: "recent" | "history"; id: string; name: string; series?: boolean; onClose: () => void }) {
  const [card] = useState(() => Platform.OS === "web" ? document.activeElement : null);
  const [sure, setSure] = useState(false);
  const recent = kind === "recent";
  const prefix = recent ? "channel-mini-" : "continue-card-";
  const s = useIPTV.getState();
  const keep: TvMenuItem = { icon: "arrow-undo-outline", label: "Vazgeç", onPress: () => {} };
  const remove: TvMenuItem = {
    icon: "trash-outline",
    label: "Kaldır",
    onPress: () => {
      focusNear(card, prefix);
      if (recent) s.removeRecent(id);
      else s.removeHistory(id);
    },
  };
  const removeAll: TvMenuItem = {
    icon: "trash-bin-outline",
    label: sure ? "Emin misin? Hepsini sil" : recent ? "Bütün son kanalları temizle" : "Bütün geçmişi temizle",
    stay: !sure,
    onPress: () => {
      if (!sure) return setSure(true);
      focusNear(card, prefix);
      if (recent) s.clearRecents();
      else s.clearHistory();
      tvToast("Temizlendi");
    },
  };
  return (
    <TvMenu
      title={name}
      note={recent ? undefined : series ? "Kaldırırsan bu dizinin bütün bölümlerinde kaldığın yer silinir." : "Kaldırırsan kaldığın yer silinir."}
      items={recent ? [remove, removeAll, keep] : [keep, remove, removeAll]}
      onClose={onClose}
    />
  );
}

import React from "react";
import { TvMenu, type TvMenuItem } from "@/src/tv/TvMenu";
import { arrangeGroups, useListPrefs, type ListKind } from "@/src/store/list-prefs-store";
import type { Channel } from "@/src/types/iptv";

/** Hide or move a category. `names` are the source's categories in their usual order. */
export function CategoryMenu({ kind, name, names, label, onHidden, onClose }: {
  kind: ListKind; name: string; names: string[]; label: string; onHidden: () => void; onClose: () => void;
}) {
  const prefs = useListPrefs();
  const shown = arrangeGroups(kind, names);
  const at = shown.indexOf(name);
  const moveTo = (to: number) => {
    const next = shown.filter((n) => n !== name);
    next.splice(Math.max(0, Math.min(to, next.length)), 0, name);
    // Hidden ones keep a place at the end, for when they are brought back.
    prefs.setGroupOrder(kind, next);
  };
  const items: TvMenuItem[] = [
    { icon: "eye-off-outline", label: "Kategoriyi gizle", onPress: () => { onHidden(); prefs.hideGroup(kind, name); } },
    { icon: "arrow-up", label: "Yukarı taşı", stay: true, onPress: () => moveTo(at - 1) },
    { icon: "arrow-down", label: "Aşağı taşı", stay: true, onPress: () => moveTo(at + 1) },
    { icon: "push-outline", label: "En başa taşı", onPress: () => moveTo(0) },
  ];
  if (prefs.groupOrder[kind].length) {
    items.push({ icon: "refresh", label: "Sıralamayı sıfırla", onPress: () => prefs.setGroupOrder(kind, []) });
  }
  return <TvMenu title={label} note={`Sıra: ${at + 1} / ${shown.length}`} items={items} onClose={onClose} />;
}

export function ChannelMenu({ channel, label, favorite, onFavorite, onClose }: {
  channel: Channel; label: string; favorite: boolean; onFavorite: () => void; onClose: () => void;
}) {
  const prefs = useListPrefs();
  const top = prefs.topChannels.includes(channel.id);
  return (
    <TvMenu
      title={label}
      onClose={onClose}
      items={[
        { icon: favorite ? "heart-dislike-outline" : "heart-outline", label: favorite ? "Favorilerden çıkar" : "Favorilere ekle", onPress: onFavorite },
        { icon: "push-outline", label: top ? "Baştan kaldır" : "Listenin başına al", onPress: () => prefs.toggleTopChannel(channel.id) },
        { icon: "eye-off-outline", label: "Kanalı gizle", onPress: () => prefs.hideChannel({ id: channel.id, name: label }) },
      ]}
    />
  );
}

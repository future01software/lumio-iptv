import { useEntered } from "@/src/tv/enter-content";
import React, { useState } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { FocusPressable } from "@/src/components/FocusPressable";
import { CARD_GUTTER, FocusFrame, POSTER_GROW, PosterArt } from "@/src/components/PosterArt";
import { rightClick } from "@/src/components/SideItem";
import { useResponsive } from "@/src/hooks/use-responsive";
import { tvText } from "@/src/tv/tv-size";

type Card = { id: string; name: string; logo?: string | null; kind: string };

/** Poster grid of the library pages. The Samsung build draws its own: TvPosterGrid. */
export function LibraryGrid<T extends Card>({ items, accentColor, note, progress, onOpen, onHold }: {
  items: T[]; accentColor: string; note: (i: T) => string; progress: (i: T) => number; onOpen: (i: T) => void; onHold: (i: T) => void;
}) {
  const { isPhone } = useResponsive();
  const [width, setWidth] = useState(0);
  const entered = useEntered("library", true);
  const gutter = isPhone ? 6 : CARD_GUTTER;
  const cols = isPhone ? 3 : Math.max(3, Math.min(6, Math.floor(width / 170)));
  return (
    <View style={{ flex: 1 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && (
        <FlatList
          key={cols}
          data={items}
          numColumns={cols}
          keyExtractor={(i) => `${i.kind}:${i.id}`}
          contentContainerStyle={{ paddingHorizontal: 20 - gutter, paddingTop: 8, paddingBottom: 60 }}
          extraData={entered}
          renderItem={({ item, index }) => (
            <View style={{ width: `${100 / cols}%`, paddingHorizontal: gutter, marginBottom: 18 }} {...rightClick(() => onHold(item))}>
              <FocusPressable
                hasTVPreferredFocus={entered && index === 0}
                onPress={() => onOpen(item)}
                onLongPress={() => onHold(item)}
                style={({ focused }: any) => [{ width: "100%", aspectRatio: 2 / 3 }, focused && { transform: [{ scale: POSTER_GROW }] }]}
                testID={`fav-item-${item.id}`}
              >
                {({ focused }: any) => (
                  <>
                    <PosterArt uri={item.logo} title={item.name} contentFit={item.kind === "live" ? "contain" : "cover"} recyclingKey={item.id} />
                    <FocusFrame visible={focused} />
                    {progress(item) > 0 && (
                      <View style={styles.track}><View style={{ width: `${progress(item) * 100}%`, height: "100%", backgroundColor: accentColor }} /></View>
                    )}
                  </>
                )}
              </FocusPressable>
              <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
              <Text style={styles.note} numberOfLines={1}>{note(item)}</Text>
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { position: "absolute", left: 0, right: 0, bottom: 0, height: 5, borderBottomLeftRadius: 10, borderBottomRightRadius: 10, overflow: "hidden" },
  name: { color: "#D4D4D4", fontSize: tvText(15, 13), fontWeight: "600", marginTop: 8 },
  note: { color: "#9CA3AF", fontSize: tvText(13, 12), marginTop: 2 },
});

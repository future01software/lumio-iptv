import { useTheme } from "@/src/store/theme-store";
import { useArtworkAllowed } from "@/src/tv/nav-activity";
import React, { useMemo, useState } from "react";
import { View, Text, StyleSheet, type ImageStyle, type StyleProp } from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";

import { colors, font } from "@/src/theme/tokens";
import { posterUri, imageTransition } from "@/src/utils/perf";
import { IS_ANDROID_TV } from "@/src/tv/tv-size";

export const POSTER_RADIUS = 10;
/**
 * Horizontal space on each side of a card in a row. List cells are separate views (a
 * later cell draws over an earlier one), so a focused card's scale + ring must fit in
 * this gutter or the neighbour covers it: ~2.5% of a ~200dp card (5dp) + ring (6dp).
 */
export const CARD_GUTTER = 12;

/** How much a chosen poster grows. */
export const POSTER_GROW = 1.08;

/**
 * Around the chosen poster or picture: a line in the accent colour, the picture itself keeps
 * its colours. The card also grows (POSTER_GROW). Render it above the picture.
 */
export function FocusFrame({ visible, round = POSTER_RADIUS }: { visible: boolean; round?: number }) {
  const { accentColor } = useTheme();
  if (!visible) return null;
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderWidth: 4, borderColor: accentColor, borderRadius: round }]} />;
}

/**
 * Poster image that falls back to an icon + title when there is no artwork or it fails
 * to load (instead of an empty dark tile).
 */
export const PosterArt = React.memo(function PosterArt({
  uri,
  title,
  contentFit = "cover",
  recyclingKey,
  style,
}: {
  uri?: string | null;
  title?: string;
  contentFit?: "cover" | "contain";
  recyclingKey?: string;
  style?: StyleProp<ImageStyle>;
}) {
  const [failed, setFailed] = useState(false);
  const [lastUri, setLastUri] = useState(uri);
  if (uri !== lastUri) {
    // Recycled list cell got a new item: give its artwork a fresh chance.
    setLastUri(uri);
    setFailed(false);
  }
  const showImage = !!posterUri(uri) && !failed;
  const allowed = useArtworkAllowed();
  const source = useMemo(() => ({ uri: posterUri(uri) as string }), [uri]);
  if (IS_ANDROID_TV && showImage) {
    // One view less per card: the picture carries the rounded tile itself.
    return (
      <Image
        cachePolicy="memory-disk"
        source={source}
        style={[styles.art, style]}
        contentFit={contentFit}
        transition={imageTransition(200)}
        recyclingKey={recyclingKey}
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <View style={[styles.art, style]}>
      {showImage && !allowed ? null : showImage ? (
        <Image
          cachePolicy="memory-disk"
          source={source}
          style={StyleSheet.absoluteFillObject}
          contentFit={contentFit}
          transition={imageTransition(200)}
          recyclingKey={recyclingKey}
          onError={() => setFailed(true)}
        />
      ) : (
        <View style={styles.fallback}>
          <Ionicons name="film-outline" size={30} color={colors.textMuted} />
          {!!title && (
            <Text style={styles.fallbackTitle} numberOfLines={3}>
              {title}
            </Text>
          )}
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  art: {
    width: "100%",
    height: "100%",
    borderRadius: POSTER_RADIUS,
    overflow: "hidden",
    backgroundColor: colors.surfaceSecondary,
  },
  fallback: { flex: 1, alignItems: "center", justifyContent: "center", padding: 10, gap: 8 },
  fallbackTitle: { color: colors.onSurfaceSecondary, fontSize: font.sm, fontWeight: "600", textAlign: "center" },
});

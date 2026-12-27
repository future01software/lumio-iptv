import { IS_TIZEN } from "@/src/tv/is-tizen";
import { useArtworkAllowed } from "@/src/tv/nav-activity";
import React, { useState } from "react";
import { View, Text, StyleSheet, StyleProp, ViewStyle, TextStyle, ImageStyle } from "react-native";
import { Image } from "expo-image";
import { cleanChannelName } from "@/src/utils/clean-name";
import { useTheme } from "@/src/store/theme-store";
import { ownLogo } from "@/src/utils/generic-logos";
import { upper } from "@/src/utils/upper";
import { buildLogoProxyUrl } from "@/src/utils/logo-proxy";

/** Behind the letters of a channel without a logo: one quiet tone, so that real logos stand out. */
export const TILE = "#262626";

export function channelInitials(name: string) {
  const clean = cleanChannelName(name || "").trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return upper(words[0].slice(0, 2));
  return upper(words[0][0] + words[1][0]);
}

export function ChannelAvatar({
  name,
  logo: given,
  style,
  imageStyle,
  textStyle,
}: {
  name: string;
  logo?: string | null;
  style?: StyleProp<ViewStyle>;
  imageStyle?: StyleProp<ImageStyle>;
  textStyle?: StyleProp<TextStyle>;
}) {
  const allowed = useArtworkAllowed();
  const accent = useTheme((s) => s.accentColor);
  const logo = ownLogo(given);
  const [failed, setFailed] = useState<string | null>(null);
  if (logo && failed !== logo) {
    if (!allowed) return <View style={imageStyle as StyleProp<ViewStyle>} />;
    const uri = buildLogoProxyUrl(logo) || logo;
    return (
      <Image cachePolicy="memory-disk"
        source={{ uri }}
        style={imageStyle}
        contentFit="contain"
        transition={IS_TIZEN ? 0 : 250}
        // FlashList/FlatList recycle rows for perf - without a key tied to this
        // exact image, a failed/slow load on a recycled row can leave the
        // *previous* row's logo visible, looking like the wrong channel's logo.
        recyclingKey={uri}
        onError={() => setFailed(logo)}
      />
    );
  }
  return (
    <View style={[styles.badge, style]}>
      <Text style={[styles.badgeText, textStyle]} numberOfLines={1}>
        {channelInitials(name)}
        <Text style={{ color: accent }}>.</Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignItems: "center", justifyContent: "center", width: "100%", height: "100%", backgroundColor: TILE },
  badgeText: { color: "#E8E8EC", fontWeight: "800" },
});

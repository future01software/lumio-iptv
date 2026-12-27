import { focusGrow } from "@/src/theme/focus";
import React, { useState } from "react";
import { Pressable, Text, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { radius, font } from "@/src/theme/tokens";
import { fillTone } from "@/src/utils/color";
import { tvSize, tvText } from "@/src/tv/tv-size";

const TILE_ROUND = 12;

type Props = {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  size?: number;
  label?: string;
  active?: boolean;
  disabled?: boolean;
  color?: string;
  bg?: string;
  accentColor: string;
  onPress?: (e?: any) => void;
  onInteract?: () => void;
  hasTVPreferredFocus?: boolean;
  testID?: string;
};

/**
 * The player's buttons. With a label it is a tile like the ones under live TV
 * (LiveInfoBar.tsx, .tvl-bar-row in src/tv/list-engine.ts); without one a round icon.
 */
export function PlayerIconButton({
  icon,
  size = 24,
  label,
  active,
  disabled,
  color,
  bg,
  accentColor,
  onPress,
  onInteract,
  hasTVPreferredFocus,
  testID,
}: Props) {
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const iconColor = disabled ? "rgba(255,255,255,0.35)" : color || (active ? accentColor : "#fff");

  if (label) {
    const lit = focused || hovered;
    return (
      <Pressable
        style={[styles.tile, lit && [styles.tileOn, { backgroundColor: fillTone(accentColor) }]]}
        onPress={disabled ? undefined : (e) => { onInteract?.(); onPress?.(e); }}
        onFocus={() => { setFocused(true); onInteract?.(); }}
        onBlur={() => setFocused(false)}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        testID={testID}
        focusable={!disabled}
        hasTVPreferredFocus={hasTVPreferredFocus}
        {...({ dataSet: { tvself: "1", ...(hasTVPreferredFocus ? { tvfocus: "1" } : null) } } as any)}
      >
        <Ionicons name={icon} size={tvSize(34, 22)} color={lit && !disabled ? "#fff" : iconColor} />
        <Text style={[styles.labelText, { color: disabled ? iconColor : lit ? "#fff" : "#D4D4D4" }]} numberOfLines={1}>{label}</Text>
      </Pressable>
    );
  }

  const boxSize = bg ? size + 36 : size + 20;
  return (
    <Pressable
      onFocus={() => { setFocused(true); onInteract?.(); }}
      onBlur={() => setFocused(false)}
      onPress={disabled ? undefined : (e) => { onInteract?.(); onPress?.(e); }}
      hitSlop={10}
      testID={testID}
      focusable={!disabled}
      hasTVPreferredFocus={hasTVPreferredFocus}
      {...(hasTVPreferredFocus ? ({ dataSet: { tvfocus: "1" } } as any) : null)}
      style={[
        styles.square,
        { width: boxSize, height: boxSize },
        bg && { backgroundColor: fillTone(bg) },
        focused && focusGrow(!!bg),
      ]}
    >
      <Ionicons name={icon} size={size} color={iconColor} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  square: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: "transparent",
  },
  tile: {
    flexShrink: 1,
    width: tvSize(124, 92),
    height: tvSize(108, 66),
    alignItems: "center",
    justifyContent: "center",
    gap: tvSize(12, 6),
    paddingHorizontal: 6,
    borderRadius: TILE_ROUND,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.10)",
  },
  tileOn: { transform: [{ scale: 1.06 }] },
  labelText: { fontSize: tvText(15, font.sm), fontWeight: "600" },
});

import { endReturn, enterFrom, returnToOpen, useReturned } from "@/src/tv/enter-content";
import React from "react";
import { DeviceEventEmitter, FlatList, Platform, StyleSheet, Text, View, findNodeHandle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { FocusPressable } from "@/src/components/FocusPressable";
import { RowLight } from "@/src/components/RowLight";
import { LightText, LightView } from "@/src/tv/light";
import { IS_ANDROID_TV, tvSize, tvText } from "@/src/tv/tv-size";

/** Long press; on a computer also the right mouse button. Spread on a View around the item. */
export function rightClick(onHold?: () => void): any {
  if (Platform.OS !== "web" || !onHold) return null;
  return {
    onContextMenu: (e: any) => {
      e.preventDefault();
      onHold();
    },
  };
}

// Android TV: the content follows the cursor once it rests, as on the Samsung TV. Only when it
// moves within the column: coming back into it lands on whichever item is nearest.
let leftAt = 0;
let pending: ReturnType<typeof setTimeout> | null = null;
const FOLLOW_MS = 500;
const WITHIN_MS = 120;

// Right goes to the list, wherever the item is; Android would pick what is level with it, which
// for the first categories is the preview picture.
let onRight: (() => void) | null = null;
if (IS_ANDROID_TV) {
  DeviceEventEmitter.addListener("onHWKeyEvent", (e: { eventType?: string; eventKeyAction?: number }) => {
    if (e?.eventType === "right" && e.eventKeyAction === 0) onRight?.();
  });
}

/** One line of the left column: the open one has a bar in the accent colour. */
export const SideItem = React.memo(function SideItem({ label, icon, count, active, accentColor, onSelect, onHold, onCursor, scope, last, testID }: {
  label: string; icon?: React.ComponentProps<typeof Ionicons>["name"]; count?: number; active: boolean; accentColor: string;
  onSelect: () => void; onHold?: () => void; testID?: string;
  /** The last one of its column: Down stays on it. */
  last?: boolean;
  /** Android TV: the remote is on it. */
  onCursor?: () => void;
  /** The screen whose content OK moves into. */
  scope?: string;
}) {
  const returned = useReturned(scope, active);
  const self = React.useRef<View>(null);
  const [tag, setTag] = React.useState<number | null>(null);
  const latest = React.useRef(() => {});
  latest.current = () => {
    if (pending) {
      clearTimeout(pending);
      pending = null;
      onSelect();
      enterFrom(scope);
    } else enterFrom(scope, 20);
  };
  const goRight = React.useRef(() => latest.current()).current;
  const row = (
      <FocusPressable
        ref={self}
        {...(tag && scope ? ({ nextFocusRight: tag, nextFocusDown: last ? tag : undefined } as any) : null)}
        onPress={() => {
          if (pending) clearTimeout(pending);
          onSelect();
          enterFrom(scope);
        }}
        onLongPress={onHold}
        hasTVPreferredFocus={returned}
        onFocus={() => {
          if (!IS_ANDROID_TV) return;
          onRight = goRight;
          onCursor?.();
          if (!tag) setTag(findNodeHandle(self.current));
          if (pending) clearTimeout(pending);
          const within = Date.now() - leftAt < WITHIN_MS;
          pending = within ? setTimeout(() => { pending = null; onSelect(); }, FOLLOW_MS) : null;
          if (active) endReturn();
          else if (!within) returnToOpen(scope);
        }}
        onBlur={() => {
          leftAt = Date.now();
          if (onRight === goRight) onRight = null;
        }}
        style={({ focused, hovered }: any) => [styles.item, !icon && styles.plain, hovered && styles.hover,]}
        testID={testID}
      >
        {({ focused }: any) => (
          <>
            {focused && <RowLight color={accentColor} />}
            <LightView style={[styles.bar, active && { backgroundColor: accentColor }]} />
            {icon && <Ionicons name={icon} size={tvSize(24, 19)} color={active ? accentColor : "#9CA3AF"} />}
            <LightText style={[styles.label, (active || focused) && styles.labelOn]} numberOfLines={1} ellipsizeMode="tail">{label}</LightText>
            {count != null && <Text style={styles.count}>{count}</Text>}
          </>
        )}
      </FocusPressable>
  );
  // The box around it is for the right mouse button only.
  return IS_ANDROID_TV ? row : <View {...rightClick(onHold)}>{row}</View>;
});

/** Category column (Live TV, Movies, Series). The Samsung build draws its own: TvCategories. */
export function SideCategories({ items, active, label, accentColor, onSelect, onHold, scope }: {
  items: string[]; active: string; label: (item: string) => string; accentColor: string; onSelect: (item: string) => void;
  onHold?: (item: string) => void;
  scope?: string;
}) {
  // The rows get the same handlers for good; otherwise each new category redrew all of them.
  const latest = React.useRef({ onSelect, onHold });
  latest.current = { onSelect, onHold };
  const holds = !!onHold;
  // The cursor stays in the middle and the list glides under it, as on the Samsung TV. Left to
  // itself Android jumped half a page once the cursor reached the edge.
  const list = React.useRef<FlatList<string>>(null);
  const height = React.useRef(0);
  const order = React.useRef(items);
  order.current = items;
  const onCursor = React.useCallback((name: string) => {
    const at = order.current.indexOf(name);
    if (at < 0 || !height.current) return;
    list.current?.scrollToOffset({ offset: Math.max(0, at * TV_ROW_H - (height.current - TV_ROW_H) / 2), animated: true });
  }, []);
  return (
    <FlatList
      ref={list}
      onLayout={(e) => { height.current = e.nativeEvent.layout.height; }}
      {...(IS_ANDROID_TV ? TV_LIST : null)}
      data={items}
      extraData={active}
      keyExtractor={(g) => g}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingBottom: 40 }}
      renderItem={({ item: g, index }) => (
        <CategoryRow name={g} last={index === items.length - 1} scope={scope} label={label(g)} active={active === g} accentColor={accentColor} holds={holds} latest={latest} onCursor={onCursor} />
      )}
    />
  );
}

const TV_ROW_H = 56;
const TV_LIST = {
  windowSize: 5,
  initialNumToRender: 13,
  getItemLayout: (_: unknown, index: number) => ({ length: TV_ROW_H, offset: TV_ROW_H * index, index }),
};

type CategoryHandlers = { onSelect: (item: string) => void; onHold?: (item: string) => void };
const CategoryRow = React.memo(function CategoryRow({ name, last, scope, label, active, accentColor, holds, latest, onCursor }: {
  name: string; last: boolean; scope?: string; label: string; active: boolean; accentColor: string; holds: boolean;
  latest: React.RefObject<CategoryHandlers>;
  onCursor: (item: string) => void;
}) {
  const select = React.useCallback(() => latest.current.onSelect(name), [latest, name]);
  const hold = React.useCallback(() => latest.current.onHold?.(name), [latest, name]);
  const cursor = React.useCallback(() => onCursor(name), [onCursor, name]);
  return <SideItem last={last} onCursor={cursor} scope={scope} label={label} active={active} accentColor={accentColor} onSelect={select} onHold={holds ? hold : undefined} testID={`category-${name}`} />;
});

const styles = StyleSheet.create({
  item: { flexDirection: "row", alignItems: "center", gap: tvSize(16, 12), height: tvSize(62, 44), paddingRight: tvSize(14, 10), borderRadius: 10, overflow: "hidden" },
  plain: { height: tvSize(56, 40) },
  hover: { backgroundColor: "rgba(255,255,255,0.06)" },
  bar: { width: 4, height: tvSize(28, 20), borderRadius: 2 },
  label: { flex: 1, color: "#9CA3AF", fontSize: tvText(20, 15), fontWeight: "600" },
  labelOn: { color: "#fff", fontWeight: "700" },
  count: { color: "#6B7280", fontSize: tvText(17, 13), fontWeight: "600" },
});

import React, { forwardRef, useState } from "react";
import { useOkHold } from "@/src/tv/android-keys";
import { Pressable, type PressableProps, type View } from "react-native";

/**
 * Pressable whose style/children callbacks also receive `focused`.
 *
 * React Native only passes `focused` to those callbacks on web and tvOS; on Android TV
 * it is always undefined, so `({ focused }) => ...` focus rings never show up under a
 * remote. This tracks focus itself and hands it to the callbacks on every platform.
 */
export const FocusPressable = forwardRef<View, PressableProps>(function FocusPressable(
  { style, children, onFocus, onBlur, onPress, onLongPress, ...props },
  ref,
) {
  const [focused, setFocused] = useState(false);
  const hold = useOkHold(onLongPress ? () => onLongPress({} as any) : undefined);
  return (
    <Pressable
      ref={ref}
      focusable
      {...props}
      onLongPress={onLongPress}
      onPress={(e) => {
        if (!hold.used()) onPress?.(e);
      }}
      onFocus={(e) => {
        hold.focus();
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        hold.blur();
        setFocused(false);
        onBlur?.(e);
      }}
      style={typeof style === "function" ? (state) => style({ ...state, focused } as any) : style}
    >
      {typeof children === "function" ? (state) => children({ ...state, focused } as any) : children}
    </Pressable>
  );
});

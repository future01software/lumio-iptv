import React, { forwardRef, useRef, useState } from "react";
import { useOkHold } from "@/src/tv/android-keys";
import { Pressable, type PressableProps, type View } from "react-native";
import { LightView } from "@/src/tv/light";
import { IS_ANDROID_TV } from "@/src/tv/tv-size";

/**
 * Pressable whose style/children callbacks also receive `focused`.
 *
 * React Native only passes `focused` to those callbacks on web and tvOS; on Android TV
 * it is always undefined, so `({ focused }) => ...` focus rings never show up under a
 * remote. This tracks focus itself and hands it to the callbacks on every platform.
 */
const Standard = forwardRef<View, PressableProps>(function FocusPressable(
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

/** An air mouse or a finger held this long is a long press. */
const TOUCH_HOLD_MS = 500;
const yes = () => true;

/**
 * The same on Android TV without React Native's Pressable, whose touch handling (hover,
 * ripple, press-in delays) is most of what a row costs to create there and does nothing for a
 * remote: OK arrives as the native view's click. A pointer still works through the responder.
 */
const Remote = forwardRef<View, PressableProps>(function RemotePressable(
  { style, children, onFocus, onBlur, onPress, onLongPress, disabled, onPressIn, onPressOut, onHoverIn, onHoverOut, hitSlop, delayLongPress, ...props },
  ref,
) {
  const [focused, setFocused] = useState(false);
  const hold = useOkHold(onLongPress && !disabled ? () => onLongPress({} as any) : undefined);
  const touch = useRef<{ timer: ReturnType<typeof setTimeout> | null; held: boolean }>({ timer: null, held: false }).current;
  const endTouch = () => {
    if (touch.timer) clearTimeout(touch.timer);
    touch.timer = null;
  };
  const state: any = { pressed: false, hovered: false, focused };
  return (
    <LightView
      ref={ref}
      focusable
      accessible
      {...(props as any)}
      onClick={(e: any) => {
        if (!disabled && !hold.used()) onPress?.(e);
      }}
      onStartShouldSetResponder={yes}
      onResponderGrant={() => {
        touch.held = false;
        if (onLongPress && !disabled) touch.timer = setTimeout(() => { touch.held = true; onLongPress({} as any); }, TOUCH_HOLD_MS);
      }}
      onResponderTerminate={endTouch}
      onResponderRelease={(e: any) => {
        endTouch();
        if (!disabled && !touch.held) onPress?.(e);
      }}
      onFocus={(e: any) => {
        hold.focus();
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={(e: any) => {
        hold.blur();
        setFocused(false);
        onBlur?.(e);
      }}
      style={typeof style === "function" ? style(state) : style}
    >
      {typeof children === "function" ? children(state) : children}
    </LightView>
  );
});

export const FocusPressable = IS_ANDROID_TV ? Remote : Standard;

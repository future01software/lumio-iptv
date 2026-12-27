import { focusGrow } from "@/src/theme/focus";
import React from "react";
import { Ionicons } from "@expo/vector-icons";
import { FocusPressable } from "@/src/components/FocusPressable";

export function BackButton({ router, testID }: { router: { back: () => void }; testID?: string }) {
  return (
    <FocusPressable
      onPress={() => router.back()}
      hitSlop={10}
      accessibilityLabel="Geri"
      style={({ focused, hovered }: any) => [{ padding: 6, borderRadius: 20 }, (focused || hovered) && focusGrow()]}
      testID={testID}
    >
      <Ionicons name="chevron-back" size={24} color="#fff" />
    </FocusPressable>
  );
}

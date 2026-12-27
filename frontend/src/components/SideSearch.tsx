import { focusWash } from "@/src/theme/focus";
import React, { useRef, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { FocusPressable } from "@/src/components/FocusPressable";
import { colors } from "@/src/theme/tokens";
import { tvSide } from "@/src/tv/side";
import { IS_ANDROID_TV } from "@/src/tv/tv-size";

/** Search box of the left column. On Android TV a text field opens the keyboard as soon as the
 *  remote passes over it, so there it is a button until OK is pressed. */
export function SideSearch({ value, onChange, placeholder, testID }: { value: string; onChange: (v: string) => void; placeholder: string; testID?: string }) {
  const [editing, setEditing] = useState(false);
  const wasEditing = useRef(false);
  if (IS_ANDROID_TV && !editing) {
    return (
      <FocusPressable
        onPress={() => { wasEditing.current = true; setEditing(true); }}
        hasTVPreferredFocus={wasEditing.current}
        style={({ focused }: any) => [tvSide.search, tvSide.button, focused && focusWash()]}
        testID={testID}
      >
        <Ionicons name="search" size={16} color={colors.textMuted} />
        <Text style={[styles.text, tvSide.searchText, !value && { color: colors.textMuted }]} numberOfLines={1}>{value || placeholder}</Text>
      </FocusPressable>
    );
  }
  return (
    <View style={[tvSide.search, tvSide.button]}>
      <Ionicons name="search" size={16} color={colors.textMuted} />
      <TextInput
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        value={value}
        onChangeText={onChange}
        autoFocus={IS_ANDROID_TV}
        onSubmitEditing={() => setEditing(false)}
        onBlur={() => { wasEditing.current = false; setEditing(false); }}
        style={[styles.text, tvSide.searchText, { outlineStyle: "none" } as any]}
        testID={testID}
      />
    </View>
  );
}

const styles = StyleSheet.create({ text: { flex: 1, color: colors.onSurface, padding: 0 } });

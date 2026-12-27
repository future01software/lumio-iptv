import { Text, View } from "react-native";
// @ts-ignore no types: the views React Native's own View and Text wrap
import NativeView from "react-native/Libraries/Components/View/ViewNativeComponent";
// @ts-ignore
import { NativeText } from "react-native/Libraries/Text/TextNativeComponent";
import { IS_ANDROID_TV } from "@/src/tv/tv-size";

// A TV box spends most of its time creating views, ~0.7 ms for each piece of a card or row.
// React Native's View and Text put a component around every native view, for web-style names
// and nested text that these lists don't use. Pass `ellipsizeMode` to LightText yourself.
export const LightView: typeof View = IS_ANDROID_TV ? NativeView : View;
export const LightText: typeof Text = IS_ANDROID_TV ? NativeText : Text;

import React from "react";
import { useLocalSearchParams } from "expo-router";
import { TvLibrary } from "@/src/tv/TvLibrary";

export default function Favorites() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  return <TvLibrary initial={tab === "history" || tab === "watchlist" ? tab : "favorites"} />;
}

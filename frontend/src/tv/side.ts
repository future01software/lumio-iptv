import { tvSize, tvText } from "@/src/tv/tv-size";

// The column on the left of Live TV, Movies, Series, Library, Settings and the profile editor.

export const TV_SIDE_W = tvSize(340, 264);

export const tvSide = {
  column: { width: TV_SIDE_W, backgroundColor: "#050505", borderRightWidth: 0, paddingTop: tvSize(44, 24), paddingLeft: tvSize(28, 14), paddingRight: tvSize(20, 12) },
  title: { color: "#fff", fontSize: tvText(34, 24), fontWeight: "800", marginBottom: tvSize(20, 14), marginLeft: tvSize(16, 12) },
  search: { height: tvSize(52, 40), margin: 0, marginBottom: tvSize(12, 8), paddingHorizontal: tvSize(18, 14), paddingVertical: 0, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.07)" },
  searchText: { fontSize: tvText(18, 14) },
  /** A button in the column, like the sort order. */
  button: { flexDirection: "row", alignItems: "center", gap: 8 },
  buttonText: { color: "#fff", fontSize: tvText(18, 14), fontWeight: "600" },
} as const;

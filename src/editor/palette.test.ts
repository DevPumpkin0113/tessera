import { describe, expect, it } from "vitest";
import { BLACK, rgba, WHITE } from "../core";
import { MAX_PALETTE_COLORS, Palette } from "./palette";

describe("Palette", () => {
  it("adds new colors and selects existing ones instead of duplicating", () => {
    const palette = new Palette([BLACK]);
    expect(palette.add(WHITE)).toEqual({ kind: "added", index: 1 });
    expect(palette.colors).toEqual([BLACK, WHITE]);
    expect(palette.selected).toBe(1);
    expect(palette.add(BLACK)).toEqual({ kind: "exists", index: 0 });
    expect(palette.colors).toHaveLength(2);
    expect(palette.selected).toBe(0);
  });

  it("refuses new colors when full", () => {
    const palette = new Palette(
      Array.from({ length: MAX_PALETTE_COLORS }, (_, i) => rgba(i, 0, 0)),
    );
    expect(palette.add(rgba(0, 1, 0))).toEqual({ kind: "full" });
    expect(palette.colors).toHaveLength(MAX_PALETTE_COLORS);
  });

  it("replaces and removes the selected color", () => {
    const palette = new Palette([BLACK, WHITE]);
    palette.select(1);
    palette.replaceSelected(rgba(1, 2, 3));
    expect(palette.colors[1]).toEqual(rgba(1, 2, 3));
    palette.removeSelected();
    expect(palette.colors).toEqual([BLACK]);
    expect(palette.selected).toBe(0);
    palette.removeSelected();
    expect(palette.selected).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { BLACK, rgba, WHITE } from "../core";
import { Palette } from "./palette";

describe("Palette", () => {
  it("adds new colors and selects existing ones instead of duplicating", () => {
    const palette = new Palette([BLACK]);
    expect(palette.add(WHITE)).toBe(true);
    expect(palette.colors).toEqual([BLACK, WHITE]);
    expect(palette.selected).toBe(1);
    palette.add(BLACK);
    expect(palette.colors).toHaveLength(2);
    expect(palette.selected).toBe(0);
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

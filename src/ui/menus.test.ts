import { describe, expect, it } from "vitest";
import {
  type MenuEntry,
  type MenuItem,
  placeMenu,
  stepHighlight,
} from "./menus";

const VIEW = { width: 800, height: 600 };
const SIZE = { width: 200, height: 150 };

describe("placeMenu", () => {
  it("opens at the pointer when it fits", () => {
    expect(placeMenu({ x: 100, y: 100 }, SIZE, VIEW)).toEqual({
      x: 100,
      y: 100,
    });
  });

  it("flips to the other side near the right and bottom edges", () => {
    expect(placeMenu({ x: 700, y: 550 }, SIZE, VIEW)).toEqual({
      x: 500,
      y: 400,
    });
  });

  it("keeps a menu taller than the space on both sides inside the window", () => {
    expect(
      placeMenu({ x: 10, y: 100 }, { width: 200, height: 580 }, VIEW),
    ).toEqual({ x: 10, y: 16 });
  });
});

describe("stepHighlight", () => {
  const item = (key: MenuItem["key"], dimmed = false): MenuItem => ({
    key,
    label: key,
    shortcut: "",
    checked: false,
    dimmed,
    run: () => {},
  });
  const entries: MenuEntry[] = [
    item("file.new"),
    "separator",
    item("file.open", true),
    item("file.save"),
  ];

  it("skips separators and dimmed items and wraps around", () => {
    expect(stepHighlight(entries, null, 1)).toBe(0);
    expect(stepHighlight(entries, 0, 1)).toBe(3);
    expect(stepHighlight(entries, 3, 1)).toBe(0);
    expect(stepHighlight(entries, null, -1)).toBe(3);
  });

  it("returns null when nothing can be picked", () => {
    expect(
      stepHighlight([item("file.new", true), "separator"], null, 1),
    ).toBeNull();
  });
});

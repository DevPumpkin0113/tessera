import { describe, expect, it } from "vitest";
import { placeMenu } from "./menus";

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

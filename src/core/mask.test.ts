import { describe, expect, it } from "vitest";
import { Mask } from "./mask";

describe("Mask", () => {
  it("clips rectangles to the canvas and reports bounds", () => {
    const mask = Mask.rect(4, 4, { x: -1, y: 2, width: 3, height: 5 });
    expect(mask.bounds()).toEqual({ x: 0, y: 2, width: 2, height: 2 });
    expect(mask.has(1, 3)).toBe(true);
    expect(mask.has(2, 3)).toBe(false);
    expect(Mask.rect(4, 4, { x: 5, y: 5, width: 1, height: 1 }).isEmpty()).toBe(
      true,
    );
  });

  it("adds and subtracts", () => {
    const a = Mask.rect(4, 1, { x: 0, y: 0, width: 2, height: 1 });
    const b = Mask.rect(4, 1, { x: 1, y: 0, width: 2, height: 1 });
    expect(a.combine(b, "add").bounds()).toEqual({
      x: 0,
      y: 0,
      width: 3,
      height: 1,
    });
    expect(a.combine(b, "subtract").bounds()).toEqual({
      x: 0,
      y: 0,
      width: 1,
      height: 1,
    });
    expect(a.combine(b, "replace")).toBe(b);
  });

  it("fills polygons including their outline", () => {
    const square = Mask.polygon(8, 8, [
      { x: 1, y: 1 },
      { x: 5, y: 1 },
      { x: 5, y: 5 },
      { x: 1, y: 5 },
    ]);
    expect(square.bounds()).toEqual({ x: 1, y: 1, width: 5, height: 5 });
    expect(square.has(3, 3)).toBe(true);
    const line = Mask.polygon(8, 8, [
      { x: 0, y: 0 },
      { x: 3, y: 0 },
    ]);
    expect(line.bounds()).toEqual({ x: 0, y: 0, width: 4, height: 1 });
  });

  it("moves and outlines a selection", () => {
    const mask = Mask.rect(4, 4, {
      x: 0,
      y: 0,
      width: 2,
      height: 1,
    }).translated(1, 2);
    expect(mask.bounds()).toEqual({ x: 1, y: 2, width: 2, height: 1 });
    expect(mask.edges()).toEqual([
      { x1: 1, y1: 2, x2: 3, y2: 2 },
      { x1: 1, y1: 3, x2: 3, y2: 3 },
      { x1: 1, y1: 2, x2: 1, y2: 3 },
      { x1: 3, y1: 2, x2: 3, y2: 3 },
    ]);
  });
});

import { describe, expect, it } from "vitest";
import { BLACK } from "./color";
import { PixelImage } from "./image";
import {
  constrainLine,
  constrainSquare,
  ellipsePoints,
  rectanglePoints,
  sameColorRegion,
} from "./raster";

const keys = (points: { x: number; y: number }[]) =>
  new Set(points.map(({ x, y }) => `${x},${y}`));

describe("shapes", () => {
  it("draws rectangle outlines and fills", () => {
    expect(rectanglePoints({ x: 2, y: 2 }, { x: 0, y: 0 }, false)).toHaveLength(
      8,
    );
    expect(rectanglePoints({ x: 0, y: 0 }, { x: 2, y: 2 }, true)).toHaveLength(
      9,
    );
  });

  it("draws symmetric ellipses inside the corners", () => {
    for (const [w, h] of [
      [7, 5],
      [8, 8],
      [1, 6],
      [0, 0],
    ]) {
      const points = ellipsePoints({ x: 0, y: 0 }, { x: w, y: h }, false);
      const set = keys(points);
      expect(Math.min(...points.map((p) => p.x))).toBe(0);
      expect(Math.max(...points.map((p) => p.x))).toBe(w);
      expect(Math.min(...points.map((p) => p.y))).toBe(0);
      expect(Math.max(...points.map((p) => p.y))).toBe(h);
      for (const { x, y } of points) {
        expect(set.has(`${w - x},${y}`)).toBe(true);
        expect(set.has(`${x},${h - y}`)).toBe(true);
      }
    }
  });

  it("fills ellipses row by row", () => {
    const filled = keys(ellipsePoints({ x: 0, y: 0 }, { x: 6, y: 6 }, true));
    expect(filled.has("3,3")).toBe(true);
    expect(filled.has("0,0")).toBe(false);
  });

  it("constrains lines and squares", () => {
    expect(constrainLine({ x: 0, y: 0 }, { x: 10, y: 2 })).toEqual({
      x: 10,
      y: 0,
    });
    expect(constrainLine({ x: 0, y: 0 }, { x: 5, y: -4 })).toEqual({
      x: 5,
      y: -5,
    });
    expect(constrainSquare({ x: 0, y: 0 }, { x: -3, y: 7 })).toEqual({
      x: -7,
      y: 7,
    });
  });
});

describe("sameColorRegion", () => {
  const image = new PixelImage(4, 1);
  image.setAt(1, BLACK);

  it("stops at different colors when contiguous", () => {
    const mask = sameColorRegion(image, 4, 1, { x: 0, y: 0 }, true);
    expect(mask.bounds()).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });

  it("selects every match otherwise", () => {
    const mask = sameColorRegion(image, 4, 1, { x: 0, y: 0 }, false);
    expect([0, 1, 2, 3].map((x) => mask.has(x, 0))).toEqual([
      true,
      false,
      true,
      true,
    ]);
  });

  it("treats a missing cel as transparent", () => {
    expect(sameColorRegion(null, 3, 3, { x: 1, y: 1 }, true).bounds()).toEqual({
      x: 0,
      y: 0,
      width: 3,
      height: 3,
    });
  });
});

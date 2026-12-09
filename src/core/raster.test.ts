import { describe, expect, it } from "vitest";
import { BLACK, rgba } from "./color";
import { PixelImage } from "./image";
import {
  constrainLine,
  constrainSquare,
  ellipsePoints,
  linePoints,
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

  it("snaps lines to 2:1 and 1:2 as well", () => {
    expect(constrainLine({ x: 0, y: 0 }, { x: 9, y: 5 })).toEqual({
      x: 10,
      y: 5,
    });
    expect(constrainLine({ x: 0, y: 0 }, { x: -3, y: -7 })).toEqual({
      x: -4,
      y: -8,
    });
  });

  it("draws exact-ratio lines in even runs from the start", () => {
    const at = (points: { x: number; y: number }[]) =>
      points.map(({ x, y }) => `${x},${y}`).join(" ");
    expect(at(linePoints({ x: 0, y: 0 }, { x: 8, y: 4 }))).toBe(
      "0,0 1,0 2,1 3,1 4,2 5,2 6,3 7,3 8,4",
    );
    expect(at(linePoints({ x: 0, y: 0 }, { x: -2, y: 4 }))).toBe(
      "0,0 0,1 -1,2 -1,3 -2,4",
    );
    // 정수 비율이 아니면 브레젠험 그대로.
    expect(linePoints({ x: 0, y: 0 }, { x: 5, y: 2 })).toHaveLength(6);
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
    const mask = sameColorRegion(
      image,
      4,
      1,
      { x: 0, y: 0 },
      { contiguous: true },
    );
    expect(mask.bounds()).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });

  it("selects every match otherwise", () => {
    const mask = sameColorRegion(
      image,
      4,
      1,
      { x: 0, y: 0 },
      { contiguous: false },
    );
    expect([0, 1, 2, 3].map((x) => mask.has(x, 0))).toEqual([
      true,
      false,
      true,
      true,
    ]);
  });

  it("accepts colors within the tolerance", () => {
    const shades = new PixelImage(3, 1);
    shades.setAt(0, rgba(100, 100, 100));
    shades.setAt(1, rgba(110, 95, 100));
    shades.setAt(2, rgba(130, 100, 100));
    const pick = (tolerance: number) => {
      const mask = sameColorRegion(
        shades,
        3,
        1,
        { x: 0, y: 0 },
        {
          contiguous: true,
          tolerance,
        },
      );
      return [0, 1, 2].map((x) => mask.has(x, 0));
    };
    expect(pick(0)).toEqual([true, false, false]);
    expect(pick(10)).toEqual([true, true, false]);
    expect(pick(30)).toEqual([true, true, true]);
  });

  it("follows diagonals with 8-connectivity", () => {
    // 대각선으로만 붙은 두 검은 픽셀.
    const image = new PixelImage(2, 2);
    image.setAt(0, BLACK);
    image.setAt(3, BLACK);
    const count = (connectivity: 4 | 8) =>
      [0, 1, 2, 3].filter((i) =>
        sameColorRegion(
          image,
          2,
          2,
          { x: 0, y: 0 },
          {
            contiguous: true,
            connectivity,
          },
        ).has(i % 2, Math.floor(i / 2)),
      ).length;
    expect(count(4)).toBe(1);
    expect(count(8)).toBe(2);
  });

  it("treats a missing cel as transparent", () => {
    expect(
      sameColorRegion(
        null,
        3,
        3,
        { x: 1, y: 1 },
        { contiguous: true },
      ).bounds(),
    ).toEqual({
      x: 0,
      y: 0,
      width: 3,
      height: 3,
    });
  });
});

import { describe, expect, it } from "vitest";
import { PixelImage } from "./image";
import { Mask } from "./mask";
import {
  cropMask,
  flipShaped,
  placeMask,
  rotateShaped,
  resizeRect,
  normalizeAngle,
  rotateFreeShaped,
  rotatePoint,
  rotateRect,
  scaleShaped,
  type Shaped,
} from "./transform";

/** 픽셀마다 빨강 채널에 번호(1부터)를 넣은 그림. 모양은 전부 선택. */
function numbered(width: number, height: number): Shaped {
  const image = new PixelImage(width, height);
  for (let i = 0; i < width * height; i++) {
    image.setAt(i, { r: i + 1, g: 0, b: 0, a: 255 });
  }
  const shape = new Mask(width, height, new Uint8Array(width * height).fill(1));
  return { image, shape };
}

function reds(shaped: Shaped): number[][] {
  const { image } = shaped;
  return Array.from({ length: image.height }, (_, y) =>
    Array.from(
      { length: image.width },
      (_, x) => image.at(y * image.width + x).r,
    ),
  );
}

describe("transform", () => {
  // 1 2 3
  // 4 5 6
  const source = numbered(3, 2);

  it("flips", () => {
    expect(reds(flipShaped(source, "horizontal"))).toEqual([
      [3, 2, 1],
      [6, 5, 4],
    ]);
    expect(reds(flipShaped(source, "vertical"))).toEqual([
      [4, 5, 6],
      [1, 2, 3],
    ]);
  });

  it("rotates clockwise and back", () => {
    const cw = rotateShaped(source, 1);
    expect(reds(cw)).toEqual([
      [4, 1],
      [5, 2],
      [6, 3],
    ]);
    expect(reds(rotateShaped(cw, 3))).toEqual(reds(source));
    expect(reds(rotateShaped(source, 2))).toEqual([
      [6, 5, 4],
      [3, 2, 1],
    ]);
  });

  it("moves the shape with the pixels", () => {
    const shape = new Mask(3, 2, Uint8Array.from([1, 0, 0, 0, 0, 0]));
    const turned = rotateShaped({ image: source.image, shape }, 1);
    expect(Array.from(turned.shape.bits)).toEqual([0, 1, 0, 0, 0, 0]);
  });

  it("scales by nearest pixel", () => {
    expect(reds(scaleShaped(numbered(2, 1), 4, 2))).toEqual([
      [1, 1, 2, 2],
      [1, 1, 2, 2],
    ]);
    expect(reds(scaleShaped(numbered(4, 1), 2, 1))).toEqual([[2, 4]]);
  });

  it("rotates a rect around its center and back exactly", () => {
    const rect = { x: 10, y: 10, width: 5, height: 2 };
    const once = rotateRect(rect, 1);
    expect(once).toEqual({ x: 11, y: 9, width: 2, height: 5 });
    expect(rotateRect(once, 1)).toEqual(rect);
  });

  it("crops and places masks", () => {
    const mask = Mask.rect(8, 8, { x: 2, y: 3, width: 2, height: 1 });
    const local = cropMask(mask, { x: 2, y: 3, width: 3, height: 1 });
    expect(Array.from(local.bits)).toEqual([1, 1, 0]);
    const placed = placeMask(local, 8, 8, 7, 0);
    expect(placed.has(7, 0)).toBe(true);
    expect(placed.bounds()).toEqual({ x: 7, y: 0, width: 1, height: 1 });
  });
});

describe("resizeRect", () => {
  const start = { x: 2, y: 2, width: 4, height: 2 };

  it("moves only the dragged edges", () => {
    expect(resizeRect(start, { sx: 1, sy: 0 }, 10, 99, false)).toEqual({
      x: 2,
      y: 2,
      width: 8,
      height: 2,
    });
    expect(resizeRect(start, { sx: -1, sy: -1 }, 0, 1, false)).toEqual({
      x: 0,
      y: 1,
      width: 6,
      height: 3,
    });
  });

  it("keeps at least one pixel instead of flipping", () => {
    expect(resizeRect(start, { sx: -1, sy: 0 }, 20, 0, false)).toEqual({
      x: 5,
      y: 2,
      width: 1,
      height: 2,
    });
  });

  it("keeps the ratio on corners", () => {
    expect(resizeRect(start, { sx: 1, sy: 1 }, 14, 5, true)).toEqual({
      x: 2,
      y: 2,
      width: 12,
      height: 6,
    });
  });
});

describe("rotateFreeShaped", () => {
  it("uses lossless turns for multiples of 90", () => {
    const source = numbered(3, 2);
    expect(reds(rotateFreeShaped(source, 90))).toEqual(
      reds(rotateShaped(source, 1)),
    );
    expect(reds(rotateFreeShaped(source, -90))).toEqual(
      reds(rotateShaped(source, 3)),
    );
    expect(rotateFreeShaped(source, 360)).toBe(source);
  });

  it("grows to fit and keeps the size parity", () => {
    const turned = rotateFreeShaped(numbered(4, 4), 45);
    expect(turned.image.width % 2).toBe(0);
    expect(turned.image.width).toBeGreaterThanOrEqual(6);
    expect(turned.image.height).toBe(turned.image.width);
    // 가운데 픽셀은 원본 가운데 근처에서 온다.
    const mid = turned.image.width / 2;
    const center = turned.image.at(mid * turned.image.width + mid).r;
    expect([6, 7, 10, 11]).toContain(center);
  });

  it("keeps unselected and outside pixels empty", () => {
    const turned = rotateFreeShaped(numbered(4, 4), 30);
    expect(turned.shape.has(0, 0)).toBe(false);
    expect(turned.image.at(0).a).toBe(0);
  });
});

describe("rotatePoint", () => {
  it("turns clockwise on screen", () => {
    const p = rotatePoint({ x: 1, y: 0 }, { x: 0, y: 0 }, 90);
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(1);
  });

  it("normalizes angles", () => {
    expect(normalizeAngle(270)).toBe(-90);
    expect(normalizeAngle(-180)).toBe(180);
  });
});

describe("rotsprite rotation", () => {
  function line(length: number): Shaped {
    const image = new PixelImage(length, 1);
    for (let i = 0; i < length; i++)
      image.setAt(i, { r: 0, g: 0, b: 0, a: 255 });
    const shape = new Mask(length, 1, new Uint8Array(length).fill(1));
    return { image, shape };
  }

  function opaque(shaped: Shaped): { x: number; y: number }[] {
    const points = [];
    const { image } = shaped;
    for (let y = 0; y < image.height; y++) {
      for (let x = 0; x < image.width; x++) {
        if (image.at(y * image.width + x).a > 0) points.push({ x, y });
      }
    }
    return points;
  }

  it("keeps a thin line connected and about as long", () => {
    const points = opaque(rotateFreeShaped(line(11), 45, "rotsprite"));
    expect(points.length).toBeGreaterThanOrEqual(7);
    expect(points.length).toBeLessThanOrEqual(11);
    // 모든 점이 다른 점과 8방향으로 이어진다.
    for (const p of points) {
      const linked = points.some(
        (q) => q !== p && Math.abs(q.x - p.x) <= 1 && Math.abs(q.y - p.y) <= 1,
      );
      expect(linked).toBe(true);
    }
  });

  it("uses only colors from the source", () => {
    const source = numbered(5, 4);
    const turned = rotateFreeShaped(source, 30, "rotsprite");
    const colors = new Set(reds(source).flat());
    for (let i = 0; i < turned.image.width * turned.image.height; i++) {
      const pixel = turned.image.at(i);
      if (pixel.a > 0) expect(colors.has(pixel.r)).toBe(true);
    }
  });

  it("matches the fast size and lossless quarter turns", () => {
    const source = numbered(5, 4);
    const fast = rotateFreeShaped(source, 30);
    const smooth = rotateFreeShaped(source, 30, "rotsprite");
    expect([smooth.image.width, smooth.image.height]).toEqual([
      fast.image.width,
      fast.image.height,
    ]);
    expect(reds(rotateFreeShaped(source, 90, "rotsprite"))).toEqual(
      reds(rotateShaped(source, 1)),
    );
  });
});

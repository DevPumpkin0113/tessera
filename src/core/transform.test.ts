import { describe, expect, it } from "vitest";
import { PixelImage } from "./image";
import { Mask } from "./mask";
import {
  cropMask,
  flipShaped,
  placeMask,
  rotateShaped,
  resizeRect,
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

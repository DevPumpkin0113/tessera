import { describe, expect, it } from "vitest";
import { BLACK } from "./color";
import { isValidSize, MAX_IMAGE_SIDE, PixelImage } from "./image";

describe("PixelImage", () => {
  it("sets and gets inside bounds", () => {
    const image = new PixelImage(4, 3);
    const index = image.indexOf({ x: 3, y: 2 });
    image.setAt(index, BLACK);
    expect(image.get({ x: 3, y: 2 })).toEqual(BLACK);
    expect(image.positionOf(index)).toEqual({ x: 3, y: 2 });
  });

  it("resizes from the top-left corner", () => {
    const image = new PixelImage(2, 2);
    image.setAt(image.indexOf({ x: 1, y: 1 }), BLACK);
    const larger = image.resized(3, 4);
    expect([larger.width, larger.height]).toEqual([3, 4]);
    expect(larger.get({ x: 1, y: 1 })).toEqual(BLACK);
    expect(larger.get({ x: 2, y: 3 })?.a).toBe(0);
    const smaller = larger.resized(1, 1);
    expect(smaller.isEmpty()).toBe(true);
  });

  it("keeps given rgba bytes", () => {
    const bytes = new Uint8ClampedArray(2 * 3 * 4).map((_, i) => i);
    const image = new PixelImage(2, 3, bytes);
    expect(image.get({ x: 1, y: 0 })).toEqual({ r: 4, g: 5, b: 6, a: 7 });
  });

  it("rejects bad sizes and outside positions", () => {
    expect(() => new PixelImage(2, 2, new Uint8ClampedArray(15))).toThrow(
      RangeError,
    );
    expect(() => new PixelImage(0, 2)).toThrow(RangeError);
    expect(isValidSize(MAX_IMAGE_SIDE + 1, 1)).toBe(false);
    expect(isValidSize(MAX_IMAGE_SIDE, 1)).toBe(true);
    expect(isValidSize(1.5, 1)).toBe(false);
    const image = new PixelImage(2, 2);
    expect(image.get({ x: -1, y: 0 })).toBeNull();
    expect(image.get({ x: 2, y: 0 })).toBeNull();
  });
});

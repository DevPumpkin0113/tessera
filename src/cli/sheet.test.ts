import { describe, expect, it } from "vitest";
import { applyOps, Document } from "../core";
import { buildSheet } from "./sheet";

const RED = { r: 255, g: 0, b: 0, a: 255 };
const BLUE = { r: 0, g: 0, b: 255, a: 255 };

/** 2x2 프레임 세 장. 프레임마다 (0,0)에 다른 색을 찍는다. */
function animation(): Document {
  const document = Document.blank(2, 2);
  applyOps({ document, palette: [RED, BLUE] }, [
    { op: "pixels", points: [[0, 0]], color: 0 },
    { op: "addFrame", duration: 80 },
    { op: "pixels", points: [[0, 0]], color: 1 },
    { op: "addFrame", duration: 120 },
    { op: "pixels", points: [[1, 1]], color: 0 },
  ]);
  return document;
}

describe("buildSheet", () => {
  it("packs frames in one row with no gaps", () => {
    const { image, data } = buildSheet(animation(), "walk", "walk.png");
    expect([image.width, image.height]).toEqual([6, 2]);
    expect(image.get({ x: 0, y: 0 })).toEqual(RED);
    expect(image.get({ x: 2, y: 0 })).toEqual(BLUE);
    expect(image.get({ x: 5, y: 1 })).toEqual(RED);
    expect(data.frames.map((f) => [f.frame.x, f.frame.y])).toEqual([
      [0, 0],
      [2, 0],
      [4, 0],
    ]);
    expect(data.frames.map((f) => f.duration)).toEqual([100, 80, 120]);
    expect(data.meta.frameTags).toEqual([
      { name: "walk", from: 0, to: 2, direction: "forward" },
    ]);
    expect(data.meta.image).toBe("walk.png");
  });

  it("wraps into rows with columns", () => {
    const { image, data } = buildSheet(animation(), "walk", "walk.png", 2);
    expect([image.width, image.height]).toEqual([4, 4]);
    expect(data.frames[2]!.frame).toEqual({ x: 0, y: 2, w: 2, h: 2 });
    expect(data.meta.columns).toBe(2);
  });
});

import { describe, expect, it } from "vitest";
import { BLACK, rgba, TRANSPARENT } from "./color";

const RED = rgba(255, 0, 0);
import { Document } from "./document";
import { line } from "./geometry";
import { Stroke } from "./stroke";

describe("line", () => {
  it("includes both ends without gaps", () => {
    const points = line({ x: 0, y: 0 }, { x: 5, y: 2 });
    expect(points[0]).toEqual({ x: 0, y: 0 });
    expect(points.at(-1)).toEqual({ x: 5, y: 2 });
    expect(points).toHaveLength(6);
    for (let i = 1; i < points.length; i++) {
      expect(Math.abs(points[i].x - points[i - 1].x)).toBeLessThanOrEqual(1);
      expect(Math.abs(points[i].y - points[i - 1].y)).toBeLessThanOrEqual(1);
    }
  });

  it("is a single point when both ends match", () => {
    expect(line({ x: 3, y: 3 }, { x: 3, y: 3 })).toEqual([{ x: 3, y: 3 }]);
  });
});

describe("Stroke", () => {
  const row = (document: Document, y: number, from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) =>
      document.activeCel()?.get({ x: from + i, y }),
    );

  it("fills gaps between events", () => {
    const document = Document.blank(8, 8);
    const stroke = Stroke.begin(document, "pencil", BLACK, { x: 0, y: 0 });
    stroke.moveTo({ x: 7, y: 0 });
    stroke.finish();
    expect(row(document, 0, 0, 7).every((c) => c?.a === 255)).toBe(true);
  });

  it("stamps the brush along the stroke", () => {
    const document = Document.blank(8, 8);
    const stroke = Stroke.begin(
      document,
      "pencil",
      BLACK,
      { x: 2, y: 2 },
      { brush: { size: 3, shape: "square" } },
    );
    stroke.moveTo({ x: 5, y: 2 });
    stroke.finish();
    for (const y of [1, 2, 3]) {
      expect(row(document, y, 1, 6).every((c) => c?.a === 255)).toBe(true);
    }
    expect(row(document, 0, 0, 7).every((c) => c?.a === 0)).toBe(true);
    expect(row(document, 4, 0, 7).every((c) => c?.a === 0)).toBe(true);
  });

  it("removes L-shaped corners with pixel-perfect", () => {
    const draw = (pixelPerfect: boolean) => {
      const document = Document.blank(6, 6);
      const stroke = Stroke.begin(
        document,
        "pencil",
        BLACK,
        { x: 0, y: 0 },
        { pixelPerfect },
      );
      // 계단: 오른쪽, 아래, 오른쪽, 아래 — 마우스 이벤트가 칸마다 온 경우.
      for (const pos of [
        { x: 1, y: 0 },
        { x: 1, y: 1 },
        { x: 2, y: 1 },
        { x: 2, y: 2 },
      ]) {
        stroke.moveTo(pos);
      }
      stroke.finish();
      return document;
    };
    const painted = (document: Document) =>
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [2, 1],
        [2, 2],
      ].map(([x, y]) => document.activeCel()!.get({ x, y })!.a > 0);
    expect(painted(draw(false))).toEqual([true, true, true, true, true]);
    expect(painted(draw(true))).toEqual([true, false, true, false, true]);
  });

  it("keeps pre-existing pixels when pixel-perfect removes a corner", () => {
    const document = Document.blank(4, 4);
    Stroke.begin(document, "pencil", RED, { x: 1, y: 0 }).finish();
    const stroke = Stroke.begin(
      document,
      "pencil",
      BLACK,
      { x: 0, y: 0 },
      { pixelPerfect: true },
    );
    stroke.moveTo({ x: 1, y: 0 });
    stroke.moveTo({ x: 1, y: 1 });
    stroke.finish();
    expect(document.activeCel()!.get({ x: 1, y: 0 })).toEqual(RED);
  });

  it("does not build up a translucent ink within one stroke", () => {
    const document = Document.blank(4, 1);
    const stroke = Stroke.begin(
      document,
      "pencil",
      BLACK,
      { x: 0, y: 0 },
      {
        ink: { mode: "blend", opacity: 128 },
      },
    );
    stroke.moveTo({ x: 2, y: 0 });
    stroke.moveTo({ x: 0, y: 0 });
    stroke.finish();
    expect(row(document, 0, 0, 2).map((c) => c?.a)).toEqual([128, 128, 128]);
  });

  it("clears pixels with the eraser", () => {
    const document = Document.blank(4, 4);
    Stroke.begin(document, "pencil", BLACK, { x: 1, y: 1 }).finish();
    Stroke.begin(document, "eraser", BLACK, { x: 1, y: 1 }).finish();
    expect(document.activeCel()?.get({ x: 1, y: 1 })).toEqual(TRANSPARENT);
  });

  it("clips strokes outside the canvas", () => {
    const document = Document.blank(4, 4);
    const stroke = Stroke.begin(document, "pencil", BLACK, { x: -3, y: 1 });
    stroke.moveTo({ x: 6, y: 1 });
    stroke.finish();
    expect(row(document, 1, 0, 3).every((c) => c?.a === 255)).toBe(true);
  });

  it("records the whole stroke as one undo step", () => {
    const document = Document.blank(8, 8);
    const stroke = Stroke.begin(document, "pencil", BLACK, { x: 0, y: 0 });
    stroke.moveTo({ x: 3, y: 0 });
    stroke.moveTo({ x: 3, y: 3 });
    expect(stroke.finish()).toBe(true);
    expect(document.undo()).toBe(true);
    expect(document.activeCel()).toBeNull();
    expect(document.canUndo()).toBe(false);
  });

  it("connects a line stroke from the previous point", () => {
    const document = Document.blank(8, 8);
    const stroke = Stroke.beginLine(
      document,
      "pencil",
      BLACK,
      { x: 0, y: 2 },
      { x: 5, y: 2 },
    );
    expect(stroke.last).toEqual({ x: 5, y: 2 });
    stroke.finish();
    expect(row(document, 2, 0, 5).every((c) => c?.a === 255)).toBe(true);
  });
});

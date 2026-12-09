import { describe, expect, it } from "vitest";
import { applyOps, Document } from "../core";
import { autoScale, dumpImage, renderSheet } from "./preview";

const RED = { r: 255, g: 0, b: 0, a: 255 };

function sample(): Document {
  const document = Document.blank(3, 2);
  applyOps({ document, palette: [RED] }, [
    { op: "pixels", points: [[0, 0]], color: 0 },
    { op: "pixels", points: [[2, 1]], color: "#00ff00" },
  ]);
  return document;
}

describe("dumpImage", () => {
  it("uses palette symbols, then spare symbols for other colors", () => {
    const document = sample();
    const dump = dumpImage(document.cel(0, 0)!, [RED]);
    expect(dump.rows).toEqual(["0..", "..1"]);
    expect(dump.legend).toEqual({ "0": "#ff0000", "1": "#00ff00" });
  });

  it("round-trips through the grid op", () => {
    const document = sample();
    const dump = dumpImage(document.cel(0, 0)!, []);
    const copy = Document.blank(3, 2);
    applyOps({ document: copy, palette: [] }, [
      { op: "grid", rows: dump.rows, legend: dump.legend },
    ]);
    expect(copy.cel(0, 0)!.data).toEqual(document.cel(0, 0)!.data);
  });
});

describe("renderSheet", () => {
  it("scales frames and lays them out left to right with a gap", () => {
    const document = sample();
    document.addFrame();
    const sheet = renderSheet(document, [0, 1], { scale: 4, checker: false });
    const gap = 2;
    expect(sheet.width).toBe(3 * 4 * 2 + gap);
    expect(sheet.height).toBe(2 * 4);
    expect(sheet.get({ x: 3, y: 3 })).toEqual(RED);
    expect(sheet.get({ x: 4, y: 0 })?.a).toBe(0);
  });

  it("picks a scale that makes the long side about 1536px", () => {
    expect(autoScale(32, 16)).toBe(32);
    expect(autoScale(256, 32)).toBe(6);
    expect(autoScale(4096, 10)).toBe(1);
  });

  it("shrinks a wide sheet to the image size limit or refuses it", () => {
    const wide = (width: number) => {
      const document = Document.blank(width, 10);
      for (let i = 0; i < 7; i++) document.addFrame();
      return () =>
        renderSheet(
          document,
          document.frames.map((_, i) => i),
          {
            checker: false,
          },
        );
    };
    expect(wide(500)().width).toBeLessThanOrEqual(4096);
    expect(wide(600)).toThrow(/too large/);
  });
});

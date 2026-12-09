import { describe, expect, it } from "vitest";
import { brushMask, brushOffsets, pointsMask, stampPoints } from "./brush";

function grid(size: number, shape: "circle" | "square"): string[] {
  const { mask } = brushMask({ size, shape });
  const rows: string[] = [];
  for (let y = 0; y < mask.height; y++) {
    let row = "";
    for (let x = 0; x < mask.width; x++) row += mask.has(x, y) ? "#" : ".";
    rows.push(row);
  }
  return rows;
}

describe("brush", () => {
  it("is a single pixel at size 1", () => {
    expect(brushOffsets({ size: 1, shape: "circle" })).toEqual([
      { x: 0, y: 0 },
    ]);
  });

  it("makes small circles round", () => {
    expect(grid(2, "circle")).toEqual(["##", "##"]);
    expect(grid(3, "circle")).toEqual([".#.", "###", ".#."]);
    expect(grid(4, "circle")).toEqual([".##.", "####", "####", ".##."]);
    expect(grid(5, "circle")).toEqual([
      ".###.",
      "#####",
      "#####",
      "#####",
      ".###.",
    ]);
  });

  it("fills squares and centers odd sizes on the point", () => {
    expect(grid(3, "square")).toEqual(["###", "###", "###"]);
    const offsets = brushOffsets({ size: 3, shape: "square" });
    expect(offsets[0]).toEqual({ x: -1, y: -1 });
    expect(offsets.at(-1)).toEqual({ x: 1, y: 1 });
  });

  it("stamps each point once", () => {
    const points = stampPoints(
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ],
      { size: 2, shape: "square" },
    );
    expect(points).toHaveLength(6);
  });
});

describe("pointsMask", () => {
  it("covers the points with the smallest mask", () => {
    const { mask, origin } = pointsMask([
      { x: 3, y: 5 },
      { x: 4, y: 6 },
    ]);
    expect(origin).toEqual({ x: 3, y: 5 });
    expect([mask.width, mask.height]).toEqual([2, 2]);
    expect(Array.from(mask.bits)).toEqual([1, 0, 0, 1]);
  });
});

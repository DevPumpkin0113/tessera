import { describe, expect, it } from "vitest";
import { type PixelPos } from "./geometry";
import { isoBoxFaces, isoTilePoints } from "./iso";

const key = (p: PixelPos) => `${p.x},${p.y}`;

/** 행마다 칠한 x 범위의 개수. */
function rowWidths(points: PixelPos[], height: number): number[] {
  const widths = new Array<number>(height).fill(0);
  for (const p of points) widths[p.y]! += 1;
  return widths;
}

describe("isoTilePoints", () => {
  it("fills a 2:1 diamond in 2-pixel steps", () => {
    const tile = isoTilePoints({ x: 0, y: 0 }, { width: 16, height: 8 }, true);
    expect(rowWidths(tile, 8)).toEqual([2, 6, 10, 14, 14, 10, 6, 2]);
    expect(tile.map(key)).toContain("7,0");
    expect(tile.map(key)).toContain("8,0");
    expect(tile.map(key)).not.toContain("6,0");
  });

  it("tiles neighbours without overlap or gaps", () => {
    const size = { width: 8, height: 4 };
    const seen = new Map<string, number>();
    // 가운데 칸과 네 이웃. 가운데 칸의 상자 안 픽셀은 정확히 한 번씩 칠해져야 한다.
    for (const [x, y] of [
      [0, 0],
      [4, 2],
      [-4, 2],
      [4, -2],
      [-4, -2],
    ] as const) {
      for (const p of isoTilePoints({ x, y }, size, true)) {
        seen.set(key(p), (seen.get(key(p)) ?? 0) + 1);
      }
    }
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 8; x++) expect(seen.get(`${x},${y}`)).toBe(1);
    }
  });

  it("draws only the outline when not filled", () => {
    const outline = isoTilePoints(
      { x: 0, y: 0 },
      { width: 16, height: 8 },
      false,
    );
    expect(rowWidths(outline, 8)).toEqual([2, 4, 4, 4, 4, 4, 4, 2]);
  });
});

describe("isoBoxFaces", () => {
  it("splits a box into top, left and right faces", () => {
    const faces = isoBoxFaces(
      { x: 10, y: 20 },
      { width: 8, height: 4 },
      3,
      false,
    );
    const top = faces.get("top")!;
    const left = faces.get("left")!;
    const right = faces.get("right")!;
    expect(top).toHaveLength(2 + 6 + 6 + 2);
    expect(left.every((p) => p.x < 14)).toBe(true);
    expect(right.every((p) => p.x >= 14)).toBe(true);
    expect(left).toHaveLength(right.length);
    // 옆면은 위 마름모 아래쪽 절반을 3픽셀 끌어내린 만큼이다.
    expect(Math.max(...left.map((p) => p.y))).toBe(20 + 4 + 3 - 1);
    expect(faces.get("outline")).toHaveLength(0);
  });

  it("moves border pixels to the outline", () => {
    const faces = isoBoxFaces({ x: 0, y: 0 }, { width: 8, height: 4 }, 2, true);
    const outline = new Set(faces.get("outline")!.map(key));
    expect(outline.has("3,0")).toBe(true);
    expect(outline.has("0,2")).toBe(true);
    expect(outline.has("3,5")).toBe(true);
    // 위 마름모 가운데는 안쪽이라 위 면에 남는다.
    expect(faces.get("top")!.map(key)).toContain("3,2");
  });
});

import { describe, expect, it } from "vitest";
import {
  DEFAULT_GRID,
  gridLines,
  type GridSettings,
  type Segment,
} from "./grid";

function onSegment(segment: Segment, x: number, y: number): boolean {
  const { x1, y1, x2, y2 } = segment;
  const cross = (x2 - x1) * (y - y1) - (y2 - y1) * (x - x1);
  const within =
    x >= Math.min(x1, x2) - 1e-9 &&
    x <= Math.max(x1, x2) + 1e-9 &&
    y >= Math.min(y1, y2) - 1e-9 &&
    y <= Math.max(y1, y2) + 1e-9;
  return Math.abs(cross) < 1e-9 && within;
}

const onAny = (lines: Segment[], x: number, y: number) =>
  lines.some((line) => onSegment(line, x, y));

describe("gridLines", () => {
  it("사각형 격자는 시작 위치부터 칸 크기마다 선을 긋는다", () => {
    const grid: GridSettings = { ...DEFAULT_GRID, width: 8, height: 4, x: 3 };
    const lines = gridLines(grid, { x: 0, y: 0, width: 20, height: 9 });
    const vertical = lines.filter((l) => l.x1 === l.x2).map((l) => l.x1);
    const horizontal = lines.filter((l) => l.y1 === l.y2).map((l) => l.y1);
    expect(vertical).toEqual([3, 11, 19]);
    expect(horizontal).toEqual([0, 4, 8]);
  });

  it("아이소 격자는 칸 상자에 꼭 맞는 마름모를 그린다", () => {
    const grid: GridSettings = {
      mode: "iso",
      width: 32,
      height: 16,
      x: 0,
      y: 0,
    };
    const lines = gridLines(grid, { x: 0, y: 0, width: 64, height: 32 });
    // 첫 마름모의 꼭짓점과 변의 가운데.
    for (const [x, y] of [
      [16, 0],
      [0, 8],
      [32, 8],
      [16, 16],
      [8, 4],
      [24, 12],
    ]) {
      expect(onAny(lines, x!, y!)).toBe(true);
    }
    // 마름모 안쪽에는 선이 없다.
    expect(onAny(lines, 16, 8)).toBe(false);
    expect(onAny(lines, 12, 8)).toBe(false);
  });

  it("아이소 선은 보이는 영역 안으로 잘린다", () => {
    const grid: GridSettings = {
      mode: "iso",
      width: 32,
      height: 16,
      x: 5,
      y: 3,
    };
    const area = { x: 10, y: 20, width: 50, height: 30 };
    const lines = gridLines(grid, area);
    expect(lines.length).toBeGreaterThan(0);
    for (const { x1, y1, x2, y2 } of lines) {
      for (const [x, y] of [
        [x1, y1],
        [x2, y2],
      ]) {
        expect(x).toBeGreaterThanOrEqual(area.x - 1e-9);
        expect(x).toBeLessThanOrEqual(area.x + area.width + 1e-9);
        expect(y).toBeGreaterThanOrEqual(area.y - 1e-9);
        expect(y).toBeLessThanOrEqual(area.y + area.height + 1e-9);
      }
      // 기울기는 ±h/w.
      expect(Math.abs((y2 - y1) / (x2 - x1))).toBeCloseTo(0.5);
    }
  });
});

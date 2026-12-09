/**
 * 칸 격자. 픽셀 격자와 별개로 칸 크기마다 선을 긋는다.
 * 아이소 모드는 쿼터뷰 타일용 마름모 격자다. 칸 크기가 2:1(예: 32×16)이면 선이 2픽셀마다 픽셀 모서리를 지난다.
 */

import { MAX_IMAGE_SIDE, type PixelRect } from "../core";

export const GRID_MODES = ["rect", "iso"] as const;
export type GridMode = (typeof GRID_MODES)[number];

export interface GridSettings {
  mode: GridMode;
  /** 칸 너비·높이(캔버스 픽셀). 아이소 모드에서는 마름모를 감싸는 상자의 크기다. */
  width: number;
  height: number;
  /** 첫 칸의 왼쪽 위 모서리. */
  x: number;
  y: number;
}

export const MIN_GRID_CELL = 2;
export const MAX_GRID_CELL = MAX_IMAGE_SIDE;
export const MAX_GRID_OFFSET = MAX_IMAGE_SIDE;

export const DEFAULT_GRID: GridSettings = {
  mode: "rect",
  width: 16,
  height: 16,
  x: 0,
  y: 0,
};

/** 캔버스 좌표(픽셀 모서리 기준, 실수)의 선분. */
export interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** `area` 안에 보이는 격자선. `area` 바깥은 잘라 낸다. */
export function gridLines(grid: GridSettings, area: PixelRect): Segment[] {
  return grid.mode === "rect" ? rectLines(grid, area) : isoLines(grid, area);
}

function rectLines(grid: GridSettings, area: PixelRect): Segment[] {
  const left = area.x;
  const top = area.y;
  const right = area.x + area.width;
  const bottom = area.y + area.height;
  const lines: Segment[] = [];
  for (const x of steps(grid.x, grid.width, left, right)) {
    lines.push({ x1: x, y1: top, x2: x, y2: bottom });
  }
  for (const y of steps(grid.y, grid.height, top, bottom)) {
    lines.push({ x1: left, y1: y, x2: right, y2: y });
  }
  return lines;
}

/** `origin + k * size` 중 `[from, to]`에 드는 값. */
function steps(
  origin: number,
  size: number,
  from: number,
  to: number,
): number[] {
  const values: number[] = [];
  const first = origin + Math.ceil((from - origin) / size) * size;
  for (let value = first; value <= to; value += size) values.push(value);
  return values;
}

/**
 * 첫 마름모는 (x, y)에서 시작하는 칸 상자에 꼭 맞는다. 칸 단위 좌표 u = dx/w + dy/h, v = dx/w - dy/h에서
 * 마름모의 변은 u, v가 정수 + 0.5인 직선이다.
 */
function isoLines(grid: GridSettings, area: PixelRect): Segment[] {
  const { width: w, height: h } = grid;
  const left = area.x;
  const top = area.y;
  const right = area.x + area.width;
  const bottom = area.y + area.height;
  const corners = [
    [left, top],
    [right, top],
    [left, bottom],
    [right, bottom],
  ].map(([x, y]) => ({ dx: (x! - grid.x) / w, dy: (y! - grid.y) / h }));
  const lines: Segment[] = [];
  for (const sign of [1, -1]) {
    const values = corners.map(({ dx, dy }) => dx + sign * dy);
    const min = Math.min(...values);
    const max = Math.max(...values);
    for (let c = Math.ceil(min - 0.5) + 0.5; c <= max; c++) {
      // dx/w + sign*dy/h = c 를 y에 대해 푼 x(y).
      const xAt = (y: number) => grid.x + w * (c - (sign * (y - grid.y)) / h);
      const segment = clipToBox(
        { x1: xAt(top), y1: top, x2: xAt(bottom), y2: bottom },
        left,
        right,
      );
      if (segment) lines.push(segment);
    }
  }
  return lines;
}

/** 위아래 변에서 끝나는 선분을 `[left, right]` 안으로 자른다. */
function clipToBox(
  segment: Segment,
  left: number,
  right: number,
): Segment | null {
  const { x1, y1, x2, y2 } = segment;
  const at = (x: number) => y1 + ((y2 - y1) * (x - x1)) / (x2 - x1);
  const low = Math.min(x1, x2);
  const high = Math.max(x1, x2);
  if (high < left || low > right) return null;
  const clipX = (x: number) => Math.min(right, Math.max(left, x));
  const a = { x: clipX(x1), y: x1 < left || x1 > right ? at(clipX(x1)) : y1 };
  const b = { x: clipX(x2), y: x2 < left || x2 > right ? at(clipX(x2)) : y2 };
  if (a.x === b.x && a.y === b.y) return null;
  return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
}

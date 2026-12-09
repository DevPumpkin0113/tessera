/** 도형과 채우기 영역 계산. 모두 캔버스 픽셀 좌표 목록이나 `Mask`를 돌려준다. */

import { packColor } from "./color";
import { line, type PixelPos } from "./geometry";
import { type PixelImage } from "./image";
import { Mask } from "./mask";

/** Shift를 누른 직선: 가로·세로·45도 중 가까운 방향으로 맞춘다. */
export function constrainLine(from: PixelPos, to: PixelPos): PixelPos {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) > 2 * Math.abs(dy)) return { x: to.x, y: from.y };
  if (Math.abs(dy) > 2 * Math.abs(dx)) return { x: from.x, y: to.y };
  const length = Math.max(Math.abs(dx), Math.abs(dy));
  return {
    x: from.x + Math.sign(dx) * length,
    y: from.y + Math.sign(dy) * length,
  };
}

/** Shift를 누른 사각형·타원: 정사각형 범위로 맞춘다. */
export function constrainSquare(from: PixelPos, to: PixelPos): PixelPos {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const size = Math.max(Math.abs(dx), Math.abs(dy));
  return {
    x: from.x + (Math.sign(dx) || 1) * size,
    y: from.y + (Math.sign(dy) || 1) * size,
  };
}

export function linePoints(from: PixelPos, to: PixelPos): PixelPos[] {
  return line(from, to);
}

/** 두 모서리 픽셀(포함)로 정한 사각형. */
export function rectanglePoints(
  a: PixelPos,
  b: PixelPos,
  filled: boolean,
): PixelPos[] {
  const left = Math.min(a.x, b.x);
  const right = Math.max(a.x, b.x);
  const top = Math.min(a.y, b.y);
  const bottom = Math.max(a.y, b.y);
  const points: PixelPos[] = [];
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      if (filled || y === top || y === bottom || x === left || x === right) {
        points.push({ x, y });
      }
    }
  }
  return points;
}

/**
 * 두 모서리 픽셀(포함)로 정한 사각형에 내접하는 타원. 정수 연산 래스터화(오차 누적 방식)로
 * 짝수 크기에서도 좌우·상하가 대칭이 되게 한다.
 */
export function ellipsePoints(
  a: PixelPos,
  b: PixelPos,
  filled: boolean,
): PixelPos[] {
  let x0 = Math.min(a.x, b.x);
  let x1 = Math.max(a.x, b.x);
  let y0 = Math.min(a.y, b.y);
  let y1 = Math.max(a.y, b.y);
  const width = x1 - x0;
  const height = y1 - y0;
  const outline: PixelPos[] = [];
  const plot = (x: number, y: number) => outline.push({ x, y });

  let b1 = height & 1;
  let dx = 4 * (1 - width) * height * height;
  let dy = 4 * (b1 + 1) * width * width;
  let err = dx + dy + b1 * width * width;
  y0 += (height + 1) >> 1;
  y1 = y0 - b1;
  const aStep = 8 * width * width;
  b1 = 8 * height * height;
  do {
    plot(x1, y0);
    plot(x0, y0);
    plot(x0, y1);
    plot(x1, y1);
    const e2 = 2 * err;
    if (e2 <= dy) {
      y0++;
      y1--;
      dy += aStep;
      err += dy;
    }
    if (e2 >= dx || 2 * err > dy) {
      x0++;
      x1--;
      dx += b1;
      err += dx;
    }
  } while (x0 <= x1);
  // 아주 납작한 타원은 위 반복이 일찍 끝나므로 양 끝을 채운다.
  while (y0 - y1 <= height) {
    plot(x0 - 1, y0);
    plot(x1 + 1, y0++);
    plot(x0 - 1, y1);
    plot(x1 + 1, y1--);
  }
  return filled ? fillRows(outline) : unique(outline);
}

/** 줄마다 가장 왼쪽과 오른쪽 사이를 채운다. 볼록한 도형에만 맞다. */
function fillRows(points: readonly PixelPos[]): PixelPos[] {
  const rows = new Map<number, { min: number; max: number }>();
  for (const { x, y } of points) {
    const row = rows.get(y);
    if (row) {
      row.min = Math.min(row.min, x);
      row.max = Math.max(row.max, x);
    } else {
      rows.set(y, { min: x, max: x });
    }
  }
  const filled: PixelPos[] = [];
  for (const [y, { min, max }] of rows) {
    for (let x = min; x <= max; x++) filled.push({ x, y });
  }
  return filled;
}

function unique(points: readonly PixelPos[]): PixelPos[] {
  const seen = new Set<string>();
  return points.filter(({ x, y }) => {
    const key = `${x},${y}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * `start`와 색이 같은 픽셀 영역. `contiguous`면 상하좌우로 이어진 부분만, 아니면 캔버스 전체에서 고른다.
 * `image`가 `null`이면 빈(투명) 이미지로 본다. 채우기와 자동 선택이 쓴다.
 */
export function sameColorRegion(
  image: PixelImage | null,
  width: number,
  height: number,
  start: PixelPos,
  contiguous: boolean,
): Mask {
  const mask = new Mask(width, height);
  if (start.x < 0 || start.y < 0 || start.x >= width || start.y >= height) {
    return mask;
  }
  const colorAt = (index: number) => (image ? packColor(image.at(index)) : 0);
  const target = colorAt(start.y * width + start.x);
  if (!contiguous) {
    for (let i = 0; i < width * height; i++) {
      if (colorAt(i) === target) mask.bits[i] = 1;
    }
    return mask;
  }
  const stack = [start.y * width + start.x];
  mask.bits[stack[0]] = 1;
  while (stack.length > 0) {
    const index = stack.pop()!;
    const x = index % width;
    const neighbors = [
      x > 0 ? index - 1 : -1,
      x < width - 1 ? index + 1 : -1,
      index - width,
      index + width,
    ];
    for (const next of neighbors) {
      if (
        next >= 0 &&
        next < width * height &&
        !mask.bits[next] &&
        colorAt(next) === target
      ) {
        mask.bits[next] = 1;
        stack.push(next);
      }
    }
  }
  return mask;
}

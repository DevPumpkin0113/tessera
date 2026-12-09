/**
 * 쿼터뷰(아이소) 도형. 칸 격자의 아이소 모드(`src/editor/grid.ts`)와 같은 마름모를 쓴다:
 * 너비 w·높이 h 상자(왼쪽 위 `at`)에 꼭 맞는 마름모이고, 옆 칸은 (±w/2, ±h/2)만큼 떨어져 있다.
 *
 * 픽셀 중심이 마름모 안에 있으면 칠한다. 너비가 짝수면 경계선이 픽셀 중심을 지나지 않아서,
 * 옆 칸에 같은 마름모를 그려도 겹치거나 빈 픽셀이 없다. 2:1(예: 32×16)이면 변이 2픽셀 계단이 된다.
 */

import { type PixelPos } from "./geometry";

export interface IsoSize {
  width: number;
  height: number;
}

/** 상자의 면. 위·왼쪽 옆·오른쪽 옆·외곽선. */
export type IsoFace = "top" | "left" | "right" | "outline";

/**
 * 픽셀이 상자 안 어디에 있는지 판정한다. 마름모 중심 기준 좌표를 두 배로 해서 정수로만 계산한다.
 * `depth`는 마름모를 아래로 끌어내린 옆면 높이(0이면 마름모만).
 */
function classify(
  x: number,
  y: number,
  size: IsoSize,
  depth: number,
): "top" | "left" | "right" | null {
  const { width: w, height: h } = size;
  const offsetX = 2 * x + 1 - w;
  const offsetY = 2 * y + 1 - h;
  // 마름모 조건 |X|·h + |Y|·w < w·h에서 이 열이 세로로 차지하는 반폭(·w).
  const reach = w * h - Math.abs(offsetX) * h;
  if (reach <= 0) return null;
  const scaledY = offsetY * w;
  if (Math.abs(scaledY) < reach) return "top";
  if (scaledY > -reach && scaledY < reach + 2 * depth * w) {
    return offsetX < 0 ? "left" : "right";
  }
  return null;
}

/**
 * 아이소 상자를 면별 픽셀로 나눈다. `at`은 위 마름모 상자의 왼쪽 위, 전체 높이는 `height + depth`다.
 * `outline`이면 바깥 테두리 픽셀(상하좌우 이웃 중 하나가 밖)을 따로 떼어 낸다.
 */
export function isoBoxFaces(
  at: PixelPos,
  size: IsoSize,
  depth: number,
  outline: boolean,
): Map<IsoFace, PixelPos[]> {
  const faces = new Map<IsoFace, PixelPos[]>([
    ["top", []],
    ["left", []],
    ["right", []],
    ["outline", []],
  ]);
  const inside = (x: number, y: number) => classify(x, y, size, depth) !== null;
  for (let y = 0; y < size.height + depth; y++) {
    for (let x = 0; x < size.width; x++) {
      const face = classify(x, y, size, depth);
      if (!face) continue;
      const edge =
        outline &&
        !(
          inside(x - 1, y) &&
          inside(x + 1, y) &&
          inside(x, y - 1) &&
          inside(x, y + 1)
        );
      faces.get(edge ? "outline" : face)!.push({ x: at.x + x, y: at.y + y });
    }
  }
  return faces;
}

/** 아이소 마름모 한 칸. `filled`가 아니면 테두리만. */
export function isoTilePoints(
  at: PixelPos,
  size: IsoSize,
  filled: boolean,
): PixelPos[] {
  const faces = isoBoxFaces(at, size, 0, !filled);
  return faces.get(filled ? "top" : "outline")!;
}

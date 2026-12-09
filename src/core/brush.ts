/** 붓: 연필·지우개·직선·도형이 점 하나를 찍을 때 칠하는 모양. */

import { type PixelPos } from "./geometry";
import { Mask } from "./mask";

export const BRUSH_SHAPES = ["circle", "square"] as const;
export type BrushShape = (typeof BRUSH_SHAPES)[number];

export const MIN_BRUSH_SIZE = 1;
export const MAX_BRUSH_SIZE = 64;

export interface Brush {
  /** 한 변의 픽셀 수. */
  readonly size: number;
  readonly shape: BrushShape;
}

export const PIXEL_BRUSH: Brush = { size: 1, shape: "circle" };

/**
 * 원 모양에서 칸 가운데가 이 반지름 안에 들어야 칠한다. 크기/2보다 조금 작게 잡아
 * 크기 3이 꽉 찬 사각형이 아니라 십자 모양이 되게 한다(작은 붓이 둥글게 보이도록).
 */
const CIRCLE_INSET = 0.25;

/**
 * 붓이 칠하는 칸의 상대 위치. 찍는 점이 가운데가 되고, 짝수 크기면 가운데가 오른쪽·아래로 반 칸 치우친다.
 * 같은 붓은 같은 배열을 돌려준다(캐시).
 */
export function brushOffsets(brush: Brush): readonly PixelPos[] {
  const key = `${brush.shape}:${brush.size}`;
  let offsets = cache.get(key);
  if (!offsets) {
    offsets = computeOffsets(brush);
    cache.set(key, offsets);
  }
  return offsets;
}

const cache = new Map<string, readonly PixelPos[]>();

function computeOffsets({ size, shape }: Brush): PixelPos[] {
  const n = clampBrushSize(size);
  const start = -Math.floor((n - 1) / 2);
  const center = n / 2;
  const radius = Math.max(center - CIRCLE_INSET, 0.5);
  const offsets: PixelPos[] = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = x + 0.5 - center;
      const dy = y + 0.5 - center;
      if (shape === "square" || dx * dx + dy * dy <= radius * radius) {
        offsets.push({ x: start + x, y: start + y });
      }
    }
  }
  return offsets;
}

export function clampBrushSize(size: number): number {
  return Math.min(
    MAX_BRUSH_SIZE,
    Math.max(MIN_BRUSH_SIZE, Math.round(size) || MIN_BRUSH_SIZE),
  );
}

/** `points`마다 붓을 찍은 칸. 같은 칸은 한 번만 돌려준다. */
export function stampPoints(
  points: readonly PixelPos[],
  brush: Brush,
): PixelPos[] {
  const offsets = brushOffsets(brush);
  if (offsets.length === 1 && offsets[0].x === 0 && offsets[0].y === 0) {
    return [...points];
  }
  const seen = new Set<number>();
  const out: PixelPos[] = [];
  for (const point of points) {
    for (const offset of offsets) {
      const x = point.x + offset.x;
      const y = point.y + offset.y;
      // 캔버스 최대 크기(4096)보다 넉넉한 범위로 한 숫자에 묶는다.
      const key = (y + 0x8000) * 0x10000 + (x + 0x8000);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ x, y });
    }
  }
  return out;
}

/** 붓 모양을 마스크로. 미리보기 외곽선을 그릴 때 쓴다. `origin`은 마스크 (0,0)의 상대 위치. */
export function brushMask(brush: Brush): { mask: Mask; origin: PixelPos } {
  const n = clampBrushSize(brush.size);
  const start = -Math.floor((n - 1) / 2);
  const mask = new Mask(n, n);
  for (const { x, y } of brushOffsets(brush)) {
    mask.bits[(y - start) * n + (x - start)] = 1;
  }
  return { mask, origin: { x: start, y: start } };
}

/** 점들을 담는 가장 작은 마스크. 직선 미리보기 외곽선에 쓴다. `origin`은 마스크 (0,0)의 캔버스 위치. */
export function pointsMask(points: readonly PixelPos[]): {
  mask: Mask;
  origin: PixelPos;
} {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const width = Math.max(...xs) - left + 1;
  const mask = new Mask(width, Math.max(...ys) - top + 1);
  for (const { x, y } of points) {
    mask.bits[(y - top) * width + (x - left)] = 1;
  }
  return { mask, origin: { x: left, y: top } };
}

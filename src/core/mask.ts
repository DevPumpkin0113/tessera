import { line, type PixelPos, type PixelRect } from "./geometry";

/** 선택 영역을 합치는 방법. */
export type MaskMode = "replace" | "add" | "subtract";

/** 선택 영역 외곽선의 한 변. 픽셀 모서리 좌표다. */
export interface Segment {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

/**
 * 캔버스 크기의 선택 영역. 픽셀마다 선택됨(1)·안 됨(0)을 갖는다.
 * 만든 뒤에는 바꾸지 않는다. 합치기·옮기기는 새 `Mask`를 돌려준다.
 */
export class Mask {
  private cachedBounds: PixelRect | null | undefined;
  private cachedEdges: Segment[] | undefined;

  constructor(
    readonly width: number,
    readonly height: number,
    readonly bits: Uint8Array = new Uint8Array(width * height),
  ) {}

  static rect(width: number, height: number, rect: PixelRect): Mask {
    const mask = new Mask(width, height);
    const clipped = clipRect(rect, width, height);
    if (clipped) {
      for (let y = clipped.y; y < clipped.y + clipped.height; y++) {
        mask.bits.fill(
          1,
          y * width + clipped.x,
          y * width + clipped.x + clipped.width,
        );
      }
    }
    return mask;
  }

  /** 다각형 안쪽(픽셀 가운데 기준, 짝홀 규칙)과 변이 지나는 픽셀을 고른다. 올가미가 쓴다. */
  static polygon(
    width: number,
    height: number,
    points: readonly PixelPos[],
  ): Mask {
    const mask = new Mask(width, height);
    if (points.length === 0) {
      return mask;
    }
    const minY = Math.max(0, Math.min(...points.map((p) => p.y)));
    const maxY = Math.min(height - 1, Math.max(...points.map((p) => p.y)));
    for (let y = minY; y <= maxY; y++) {
      const sampleY = y + 0.5;
      const crossings: number[] = [];
      for (let i = 0; i < points.length; i++) {
        const a = points[i];
        const b = points[(i + 1) % points.length];
        const ay = a.y + 0.5;
        const by = b.y + 0.5;
        if (ay <= sampleY !== by <= sampleY) {
          crossings.push(
            a.x + 0.5 + ((sampleY - ay) / (by - ay)) * (b.x - a.x),
          );
        }
      }
      crossings.sort((p, q) => p - q);
      for (let i = 0; i + 1 < crossings.length; i += 2) {
        const from = Math.max(0, Math.ceil(crossings[i] - 0.5));
        const to = Math.min(width - 1, Math.floor(crossings[i + 1] - 0.5));
        if (from <= to) {
          mask.bits.fill(1, y * width + from, y * width + to + 1);
        }
      }
    }
    for (let i = 0; i < points.length; i++) {
      for (const p of line(points[i], points[(i + 1) % points.length])) {
        mask.set(p.x, p.y);
      }
    }
    return mask;
  }

  has(x: number, y: number): boolean {
    return (
      x >= 0 &&
      y >= 0 &&
      x < this.width &&
      y < this.height &&
      this.bits[y * this.width + x] === 1
    );
  }

  /** 선택된 픽셀을 모두 담는 가장 작은 사각형. 비어 있으면 `null`. */
  bounds(): PixelRect | null {
    if (this.cachedBounds === undefined) {
      this.cachedBounds = computeBounds(this);
    }
    return this.cachedBounds;
  }

  isEmpty(): boolean {
    return this.bounds() === null;
  }

  combine(other: Mask, mode: MaskMode): Mask {
    if (mode === "replace") {
      return other;
    }
    const bits = this.bits.slice();
    for (let i = 0; i < bits.length; i++) {
      if (other.bits[i]) {
        bits[i] = mode === "add" ? 1 : 0;
      }
    }
    return new Mask(this.width, this.height, bits);
  }

  translated(dx: number, dy: number): Mask {
    const mask = new Mask(this.width, this.height);
    const bounds = this.bounds();
    if (!bounds) {
      return mask;
    }
    for (let y = bounds.y; y < bounds.y + bounds.height; y++) {
      for (let x = bounds.x; x < bounds.x + bounds.width; x++) {
        if (this.bits[y * this.width + x]) {
          mask.set(x + dx, y + dy);
        }
      }
    }
    return mask;
  }

  /** 외곽선. 같은 줄로 이어지는 변은 하나로 합친다. 선택이 바뀔 때만 계산하도록 저장해 둔다. */
  edges(): readonly Segment[] {
    if (this.cachedEdges === undefined) {
      this.cachedEdges = computeEdges(this);
    }
    return this.cachedEdges;
  }

  private set(x: number, y: number): void {
    if (x >= 0 && y >= 0 && x < this.width && y < this.height) {
      this.bits[y * this.width + x] = 1;
    }
  }
}

function clipRect(
  rect: PixelRect,
  width: number,
  height: number,
): PixelRect | null {
  const x = Math.max(rect.x, 0);
  const y = Math.max(rect.y, 0);
  const right = Math.min(rect.x + rect.width, width);
  const bottom = Math.min(rect.y + rect.height, height);
  return x < right && y < bottom
    ? { x, y, width: right - x, height: bottom - y }
    : null;
}

function computeBounds(mask: Mask): PixelRect | null {
  let left = mask.width;
  let top = mask.height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < mask.height; y++) {
    const row = y * mask.width;
    for (let x = 0; x < mask.width; x++) {
      if (mask.bits[row + x]) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        bottom = y;
      }
    }
  }
  return right < 0
    ? null
    : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

function computeEdges(mask: Mask): Segment[] {
  const bounds = mask.bounds();
  if (!bounds) {
    return [];
  }
  const segments: Segment[] = [];
  const { x: bx, y: by, width: bw, height: bh } = bounds;
  // 가로 변: 각 경계선(y)마다 위·아래 픽셀이 다른 구간을 잇는다.
  for (let y = by; y <= by + bh; y++) {
    let start = -1;
    for (let x = bx; x <= bx + bw; x++) {
      const edge = x < bx + bw && mask.has(x, y - 1) !== mask.has(x, y);
      if (edge && start < 0) start = x;
      if (!edge && start >= 0) {
        segments.push({ x1: start, y1: y, x2: x, y2: y });
        start = -1;
      }
    }
  }
  for (let x = bx; x <= bx + bw; x++) {
    let start = -1;
    for (let y = by; y <= by + bh; y++) {
      const edge = y < by + bh && mask.has(x - 1, y) !== mask.has(x, y);
      if (edge && start < 0) start = y;
      if (!edge && start >= 0) {
        segments.push({ x1: x, y1: start, x2: x, y2: y });
        start = -1;
      }
    }
  }
  return segments;
}

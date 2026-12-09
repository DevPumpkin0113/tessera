/** 캔버스 픽셀 좌표. 캔버스 밖을 가리킬 수 있어 음수도 된다. */
export interface PixelPos {
  readonly x: number;
  readonly y: number;
}

/** 캔버스 픽셀 단위의 사각형. 비어 있지 않은 영역만 표현한다. */
export interface PixelRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export function samePos(a: PixelPos, b: PixelPos): boolean {
  return a.x === b.x && a.y === b.y;
}

export function unionRect(a: PixelRect, b: PixelRect): PixelRect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

/** 두 점을 잇는 브레젠험 직선. 양 끝점을 포함한다. */
export function line(from: PixelPos, to: PixelPos): PixelPos[] {
  const dx = Math.abs(to.x - from.x);
  const dy = -Math.abs(to.y - from.y);
  const stepX = from.x < to.x ? 1 : -1;
  const stepY = from.y < to.y ? 1 : -1;
  let error = dx + dy;
  let { x, y } = from;
  const points: PixelPos[] = [];
  for (;;) {
    points.push({ x, y });
    if (x === to.x && y === to.y) {
      return points;
    }
    const doubled = 2 * error;
    if (doubled >= dy) {
      error += dy;
      x += stepX;
    }
    if (doubled <= dx) {
      error += dx;
      y += stepY;
    }
  }
}

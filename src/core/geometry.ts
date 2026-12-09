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

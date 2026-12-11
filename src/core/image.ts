import { type Rgba } from "./color";
import { type PixelPos } from "./geometry";

/** 캔버스 한 변의 최대 픽셀 수. Rust 쪽 `MAX_IMAGE_SIDE`와 같아야 한다. */
export const MAX_IMAGE_SIDE = 4096;

export function isValidSize(width: number, height: number): boolean {
  const valid = (side: number) =>
    Number.isInteger(side) && side >= 1 && side <= MAX_IMAGE_SIDE;
  return valid(width) && valid(height);
}

/** 행 우선 RGBA8(straight alpha) 픽셀 버퍼. `data`는 Canvas `ImageData`에 그대로 쓴다. */
export class PixelImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray<ArrayBuffer>;

  constructor(
    width: number,
    height: number,
    data?: Uint8ClampedArray<ArrayBuffer>,
  ) {
    if (!isValidSize(width, height)) {
      throw new RangeError(
        `image size ${width}x${height} is out of range (1..=${MAX_IMAGE_SIDE})`,
      );
    }
    const expected = width * height * 4;
    if (data && data.length !== expected) {
      throw new RangeError(
        `expected ${expected} bytes of RGBA data, got ${data.length}`,
      );
    }
    this.width = width;
    this.height = height;
    this.data = data ?? new Uint8ClampedArray(expected);
  }

  contains(pos: PixelPos): boolean {
    return (
      pos.x >= 0 && pos.y >= 0 && pos.x < this.width && pos.y < this.height
    );
  }

  /** 픽셀 위치를 버퍼의 픽셀 번호로 바꾼다. 캔버스 밖이면 `-1`. */
  indexOf(pos: PixelPos): number {
    return this.contains(pos) ? pos.y * this.width + pos.x : -1;
  }

  positionOf(index: number): PixelPos {
    return { x: index % this.width, y: Math.floor(index / this.width) };
  }

  get(pos: PixelPos): Rgba | null {
    const index = this.indexOf(pos);
    return index < 0 ? null : this.at(index);
  }

  at(index: number): Rgba {
    const offset = index * 4;
    const data = this.data;
    return {
      r: data[offset],
      g: data[offset + 1],
      b: data[offset + 2],
      a: data[offset + 3],
    };
  }

  setAt(index: number, color: Rgba): void {
    const offset = index * 4;
    const data = this.data;
    data[offset] = color.r;
    data[offset + 1] = color.g;
    data[offset + 2] = color.b;
    data[offset + 3] = color.a;
  }

  clone(): PixelImage {
    return new PixelImage(this.width, this.height, this.data.slice());
  }

  /** 왼쪽 위를 맞춰 크기를 바꾼 사본. 늘어난 곳은 투명하고 넘치는 곳은 잘린다. */
  resized(width: number, height: number): PixelImage {
    const result = new PixelImage(width, height);
    const rowBytes = Math.min(width, this.width) * 4;
    for (let y = 0; y < Math.min(height, this.height); y++) {
      const from = y * this.width * 4;
      result.data.set(this.data.subarray(from, from + rowBytes), y * width * 4);
    }
    return result;
  }

  /** 모든 픽셀이 투명한지. */
  isEmpty(): boolean {
    for (let offset = 3; offset < this.data.length; offset += 4) {
      if (this.data[offset] !== 0) {
        return false;
      }
    }
    return true;
  }
}

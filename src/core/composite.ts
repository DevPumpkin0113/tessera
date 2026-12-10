/** 레이어를 합쳐 한 장의 그림을 만든다. 화면 표시, PNG 저장, 스포이트, 썸네일이 쓴다. */

import { type Rgba, rgba } from "./color";
import { type Document } from "./document";
import { type PixelPos, type PixelRect } from "./geometry";
import { PixelImage } from "./image";

/**
 * 선택 영역을 옮기거나 붙여 넣는 동안 아직 셀에 내려놓지 않은 픽셀.
 * 지금 레이어 위치에 끼워 합친다. 투명한 픽셀은 아래 셀을 그대로 보인다.
 */
export interface FloatingPixels {
  readonly image: PixelImage;
  readonly x: number;
  readonly y: number;
}

export interface CompositeOptions {
  /** 지금 프레임에 끼워 그릴 떠 있는 픽셀. */
  readonly floating?: FloatingPixels | null;
  /** 앞뒤 프레임을 이 불투명도(0~1)로 아래에 비쳐 그린다. 0이면 그리지 않는다. */
  readonly onionOpacity?: number;
}

/**
 * `frame`의 보이는 레이어를 합쳐 `out`(캔버스 크기 RGBA 버퍼)의 `rect` 부분에 쓴다.
 * 색은 straight alpha로 합친다.
 */
export function compositeRect(
  document: Document,
  frame: number,
  out: Uint8ClampedArray,
  rect: PixelRect,
  options: CompositeOptions = {},
): void {
  const width = document.width;
  const onion = options.onionOpacity ?? 0;
  const onionFrames =
    onion > 0
      ? [frame - 1, frame + 1].filter(
          (f) => f >= 0 && f < document.frames.length,
        )
      : [];
  const pixel: number[] = [0, 0, 0, 0];
  for (let y = rect.y; y < rect.y + rect.height; y++) {
    for (let x = rect.x; x < rect.x + rect.width; x++) {
      pixel[0] = pixel[1] = pixel[2] = pixel[3] = 0;
      const index = y * width + x;
      for (const other of onionFrames) {
        blendFrame(document, other, index, x, y, pixel, onion, null);
      }
      blendFrame(
        document,
        frame,
        index,
        x,
        y,
        pixel,
        1,
        options.floating ?? null,
      );
      const offset = index * 4;
      out[offset] = pixel[0];
      out[offset + 1] = pixel[1];
      out[offset + 2] = pixel[2];
      out[offset + 3] = pixel[3];
    }
  }
}

/**
 * 레이어 하나(`upper`, 불투명도 0~255)를 아래 셀 위에 덮은 새 그림. 아래와 합치기가 쓴다.
 * 둘 다 비었거나 결과가 모두 투명하면 `null`.
 */
export function mergeCels(
  lower: PixelImage | null,
  upper: PixelImage | null,
  upperOpacity: number,
  width: number,
  height: number,
): PixelImage | null {
  if (!upper || upperOpacity <= 0) return lower?.clone() ?? null;
  const image = lower?.clone() ?? new PixelImage(width, height);
  const pixel: number[] = [0, 0, 0, 0];
  const data = image.data;
  for (let offset = 0; offset < data.length; offset += 4) {
    pixel[0] = data[offset];
    pixel[1] = data[offset + 1];
    pixel[2] = data[offset + 2];
    pixel[3] = data[offset + 3];
    blendOver(pixel, upper.data, offset, upperOpacity / 255);
    data[offset] = pixel[0];
    data[offset + 1] = pixel[1];
    data[offset + 2] = pixel[2];
    data[offset + 3] = pixel[3];
  }
  return image.isEmpty() ? null : image;
}

/** 한 프레임 전체를 합친 그림. */
export function compositeFrame(
  document: Document,
  frame: number,
  options: CompositeOptions = {},
): PixelImage {
  const image = new PixelImage(document.width, document.height);
  compositeRect(
    document,
    frame,
    image.data,
    { x: 0, y: 0, width: document.width, height: document.height },
    options,
  );
  return image;
}

/** 화면에 보이는 색(보이는 레이어를 합친 색). 캔버스 밖이면 `null`. */
export function compositePixel(
  document: Document,
  frame: number,
  pos: PixelPos,
): Rgba | null {
  if (!document.contains(pos)) {
    return null;
  }
  const pixel = [0, 0, 0, 0];
  blendFrame(
    document,
    frame,
    pos.y * document.width + pos.x,
    pos.x,
    pos.y,
    pixel,
    1,
    null,
  );
  return rgba(pixel[0], pixel[1], pixel[2], pixel[3]);
}

function blendFrame(
  document: Document,
  frame: number,
  index: number,
  x: number,
  y: number,
  pixel: number[],
  opacity: number,
  floating: FloatingPixels | null,
): void {
  const layers = document.layers;
  for (let l = 0; l < layers.length; l++) {
    const layer = layers[l];
    if (!layer.visible) {
      continue;
    }
    let data: Uint8ClampedArray | null = layer.cels[frame]?.data ?? null;
    let offset = index * 4;
    if (
      floating &&
      l === document.activeLayer &&
      frame === document.activeFrame
    ) {
      const fx = x - floating.x;
      const fy = y - floating.y;
      if (
        fx >= 0 &&
        fy >= 0 &&
        fx < floating.image.width &&
        fy < floating.image.height
      ) {
        const floatingOffset = (fy * floating.image.width + fx) * 4;
        if (floating.image.data[floatingOffset + 3] > 0) {
          data = floating.image.data;
          offset = floatingOffset;
        }
      }
    }
    if (data) {
      blendOver(pixel, data, offset, (opacity * layer.opacity) / 255);
    }
  }
}

/** `pixel` 위에 `data[offset..]` 색을 덮는다(straight alpha의 over 연산). */
function blendOver(
  pixel: number[],
  data: Uint8ClampedArray,
  offset: number,
  opacity: number,
): void {
  const sourceAlpha = (data[offset + 3] / 255) * opacity;
  if (sourceAlpha <= 0) {
    return;
  }
  const destAlpha = pixel[3] / 255;
  const outAlpha = sourceAlpha + destAlpha * (1 - sourceAlpha);
  const destWeight = destAlpha * (1 - sourceAlpha);
  for (let c = 0; c < 3; c++) {
    pixel[c] = Math.round(
      (data[offset + c] * sourceAlpha + pixel[c] * destWeight) / outAlpha,
    );
  }
  pixel[3] = Math.round(outAlpha * 255);
}

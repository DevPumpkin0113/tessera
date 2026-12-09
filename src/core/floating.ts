/** 선택 영역 픽셀을 떼어 내고(옮기기·복사) 다시 내려놓기. */

import { TRANSPARENT } from "./color";
import { type FloatingPixels } from "./composite";
import { type Document } from "./document";
import { PixelImage } from "./image";
import { type Mask } from "./mask";

/** 지금 셀에서 `mask` 안의 픽셀을 복사한다. 선택이 비었거나 고른 픽셀이 모두 투명하면 `null`. */
export function copyPixels(
  document: Document,
  mask: Mask,
): FloatingPixels | null {
  const bounds = mask.bounds();
  const cel = document.activeCel();
  if (!bounds || !cel) {
    return null;
  }
  const image = new PixelImage(bounds.width, bounds.height);
  for (let y = 0; y < bounds.height; y++) {
    for (let x = 0; x < bounds.width; x++) {
      const cx = bounds.x + x;
      const cy = bounds.y + y;
      if (mask.has(cx, cy)) {
        image.setAt(y * bounds.width + x, cel.at(cy * document.width + cx));
      }
    }
  }
  return image.isEmpty() ? null : { image, x: bounds.x, y: bounds.y };
}

/** 편집 묶음 안에서 `mask` 안의 픽셀을 지운다(투명으로). */
export function clearPixels(document: Document, mask: Mask): void {
  const bounds = mask.bounds();
  if (!bounds) {
    return;
  }
  for (let y = bounds.y; y < bounds.y + bounds.height; y++) {
    for (let x = bounds.x; x < bounds.x + bounds.width; x++) {
      if (mask.has(x, y)) {
        document.setPixel({ x, y }, TRANSPARENT, false);
      }
    }
  }
}

/** 편집 묶음 안에서 떠 있는 픽셀을 지금 셀에 내려놓는다. 투명한 픽셀은 아래를 그대로 둔다. */
export function stampPixels(
  document: Document,
  floating: FloatingPixels,
): void {
  const { image, x: left, y: top } = floating;
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const color = image.at(y * image.width + x);
      if (color.a > 0) {
        document.setPixel({ x: left + x, y: top + y }, color, false);
      }
    }
  }
}

/** 텍스트 도구: 글자를 흐림 없는 픽셀 그림으로 만든다. */

import { MAX_IMAGE_SIDE, PixelImage, type Rgba } from "../core";

/** 이 알파 이상인 칸만 칠한다. 브라우저 글꼴 렌더링은 끌 수 없는 안티에일리어싱이 있어 문턱값으로 자른다. */
const ALPHA_THRESHOLD = 128;
export const MIN_TEXT_SIZE = 4;
export const MAX_TEXT_SIZE = 256;

export interface TextStyle {
  readonly font: string;
  /** 글자 크기(캔버스 픽셀). */
  readonly size: number;
}

/** 글자를 그린 그림. 빈 글자나 공백만 있으면 `null`. */
export function renderText(
  text: string,
  style: TextStyle,
  color: Rgba,
): PixelImage | null {
  const lines = text.split("\n");
  if (lines.every((line) => line.trim() === "")) {
    return null;
  }
  const size = Math.min(
    Math.max(Math.round(style.size), MIN_TEXT_SIZE),
    MAX_TEXT_SIZE,
  );
  const font = `${size}px ${style.font}`;
  const measure = new OffscreenCanvas(1, 1).getContext("2d")!;
  measure.font = font;
  const lineHeight = Math.ceil(size * 1.25);
  const width = Math.min(
    MAX_IMAGE_SIDE,
    Math.max(
      1,
      Math.ceil(
        Math.max(...lines.map((line) => measure.measureText(line).width)),
      ),
    ),
  );
  const height = Math.min(MAX_IMAGE_SIDE, lineHeight * lines.length);

  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d")!;
  context.font = font;
  context.textBaseline = "top";
  context.fillStyle = "#000";
  lines.forEach((line, i) => context.fillText(line, 0, i * lineHeight));
  const source = context.getImageData(0, 0, width, height).data;

  const image = new PixelImage(width, height);
  for (let i = 0; i < width * height; i++) {
    if (source[i * 4 + 3] >= ALPHA_THRESHOLD) {
      image.setAt(i, color);
    }
  }
  return image.isEmpty() ? null : image;
}

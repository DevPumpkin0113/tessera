/**
 * 엔진에 넣을 스프라이트 시트: 1배, 간격 없이 프레임을 왼쪽 → 오른쪽, 위 → 아래로 붙인 PNG와
 * Aseprite가 `--sheet --data`로 쓰는 JSON 배열 형식의 설명 파일. pixel-fx도 같은 형식을 써서
 * 엔진 쪽 가져오기 코드를 하나로 쓸 수 있다.
 */

import { compositeFrame, type Document, PixelImage } from "../core";

/** 저장할 수 있는 그림 한 변의 최대 크기. Rust 쪽 `MAX_IMAGE_SIDE`와 같다. */
const MAX_SHEET_SIDE = 4096;

export interface SheetFrame {
  filename: string;
  frame: { x: number; y: number; w: number; h: number };
  rotated: false;
  trimmed: false;
  spriteSourceSize: { x: number; y: number; w: number; h: number };
  sourceSize: { w: number; h: number };
  duration: number;
}

export interface SheetData {
  frames: SheetFrame[];
  meta: {
    app: string;
    version: string;
    image: string;
    format: "RGBA8888";
    size: { w: number; h: number };
    scale: "1";
    frameTags: {
      name: string;
      from: number;
      to: number;
      direction: "forward";
    }[];
    columns: number;
  };
}

/**
 * 시트 그림과 설명을 만든다. `columns`가 없으면 한 줄로 늘어놓는다.
 * `name`은 프레임 이름과 태그에, `image`는 설명 파일이 가리킬 PNG 파일 이름에 쓴다.
 */
export function buildSheet(
  document: Document,
  name: string,
  image: string,
  columns?: number,
): { image: PixelImage; data: SheetData } {
  const count = document.frames.length;
  const cols = Math.max(1, Math.min(columns ?? count, count));
  const rows = Math.ceil(count / cols);
  const { width: w, height: h } = document;
  const sheetWidth = cols * w;
  const sheetHeight = rows * h;
  if (sheetWidth > MAX_SHEET_SIDE || sheetHeight > MAX_SHEET_SIDE) {
    throw new Error(
      `sheet would be ${sheetWidth}x${sheetHeight}; the limit is ${MAX_SHEET_SIDE} per side (try --columns)`,
    );
  }
  const sheet = new PixelImage(sheetWidth, sheetHeight);
  const frames: SheetFrame[] = [];
  for (let n = 0; n < count; n++) {
    const x = (n % cols) * w;
    const y = Math.floor(n / cols) * h;
    const picture = compositeFrame(document, n);
    for (let py = 0; py < h; py++) {
      for (let px = 0; px < w; px++) {
        sheet.setAt((y + py) * sheetWidth + x + px, picture.at(py * w + px));
      }
    }
    frames.push({
      filename: `${name} ${n}`,
      frame: { x, y, w, h },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w, h },
      sourceSize: { w, h },
      duration: document.frames[n]!.duration,
    });
  }
  return {
    image: sheet,
    data: {
      frames,
      meta: {
        app: "tessera",
        version: "1",
        image,
        format: "RGBA8888",
        size: { w: sheetWidth, h: sheetHeight },
        scale: "1",
        frameTags: [{ name, from: 0, to: count - 1, direction: "forward" }],
        columns: cols,
      },
    },
  };
}

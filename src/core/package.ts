/**
 * Rust 쪽 파일 코드와 주고받는 스프라이트 묶음: `[머리말 길이 u32][머리말 JSON][셀 RGBA 바이트...]`.
 * 구조는 `src-tauri/src/sprite.rs`와 같다. 앱(Tauri 호출)과 CLI(`tessera-io`)가 함께 쓴다.
 */

import { type Rgba } from "./color";
import { PixelImage } from "./image";
import { type SpriteData } from "./sprite";

const LENGTH_BYTES = 4;
const RGBA_BYTES = 4;

interface PackageHeader {
  path?: string;
  width: number;
  height: number;
  /** `opacity`가 없으면(이전 도우미) 불투명으로, `locked`가 없으면 잠기지 않은 것으로 본다. */
  layers: {
    name: string;
    visible: boolean;
    opacity?: number;
    locked?: boolean;
  }[];
  durations: number[];
  cels: [number, number][];
  palette: [number, number, number, number][];
  warnings?: string[];
}

export interface LoadedSprite {
  sprite: SpriteData;
  /** tessera에 없는 기능이라 바꾸거나 뺀 내용. 다시 저장하면 파일에서 빠진다. */
  warnings: string[];
}

/** 읽기 응답 묶음을 푼다. */
export function decodeSpritePackage(bytes: ArrayBuffer): LoadedSprite {
  const jsonLength = new DataView(bytes).getUint32(0, true);
  const jsonEnd = LENGTH_BYTES + jsonLength;
  const header = JSON.parse(
    new TextDecoder().decode(bytes.slice(LENGTH_BYTES, jsonEnd)),
  ) as PackageHeader;
  const celBytes = header.width * header.height * RGBA_BYTES;
  const cels = header.cels.map(([layer, frame], index) => {
    const start = jsonEnd + index * celBytes;
    const data = new Uint8ClampedArray(bytes.slice(start, start + celBytes));
    return {
      layer,
      frame,
      image: new PixelImage(header.width, header.height, data),
    };
  });
  return {
    sprite: {
      width: header.width,
      height: header.height,
      layers: header.layers.map(({ name, visible, opacity, locked }) => ({
        name,
        visible,
        opacity: opacity ?? 255,
        locked: locked ?? false,
      })),
      durations: header.durations,
      cels,
      palette: header.palette.map(([r, g, b, a]): Rgba => ({ r, g, b, a })),
    },
    warnings: header.warnings ?? [],
  };
}

/** 저장 요청 묶음을 만든다. 저장 경로는 머리말에 넣는다. */
export function encodeSpritePackage(
  sprite: SpriteData,
  path: string,
): Uint8Array<ArrayBuffer> {
  const header: PackageHeader = {
    path,
    width: sprite.width,
    height: sprite.height,
    layers: sprite.layers.map(({ name, visible, opacity, locked }) => ({
      name,
      visible,
      opacity,
      locked: locked ?? false,
    })),
    durations: [...sprite.durations],
    cels: sprite.cels.map((cel) => [cel.layer, cel.frame]),
    palette: sprite.palette.map(({ r, g, b, a }) => [r, g, b, a]),
  };
  const json = new TextEncoder().encode(JSON.stringify(header));
  const celBytes = sprite.width * sprite.height * RGBA_BYTES;
  const body = new Uint8Array(
    LENGTH_BYTES + json.length + celBytes * sprite.cels.length,
  );
  new DataView(body.buffer).setUint32(0, json.length, true);
  body.set(json, LENGTH_BYTES);
  sprite.cels.forEach((cel, index) => {
    body.set(cel.image.data, LENGTH_BYTES + json.length + index * celBytes);
  });
  return body;
}

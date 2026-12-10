/**
 * 파일에 저장할 그림 내용(스프라이트)과 문서 사이의 변환.
 * 파일 형식(.aseprite)으로 바꾸는 일은 Rust 쪽이 하고, 여기서는 레이어·프레임·셀·팔레트만 맞춘다.
 */

import { type Rgba } from "./color";
import { Document } from "./document";
import { type PixelImage } from "./image";

export interface SpriteLayer {
  readonly name: string;
  readonly visible: boolean;
  /** 0~255. */
  readonly opacity: number;
  /** 없으면 잠기지 않은 레이어(이전 도우미가 쓴 머리말). */
  readonly locked?: boolean;
}

/** 한 레이어·프레임의 그림. 그림은 캔버스 크기다. */
export interface SpriteCel {
  readonly layer: number;
  readonly frame: number;
  readonly image: PixelImage;
}

export interface SpriteData {
  readonly width: number;
  readonly height: number;
  /** 아래에서 위 순서. */
  readonly layers: readonly SpriteLayer[];
  /** 프레임마다 길이(ms). */
  readonly durations: readonly number[];
  readonly cels: readonly SpriteCel[];
  readonly palette: readonly Rgba[];
}

export function spriteFromDocument(
  document: Document,
  palette: readonly Rgba[],
): SpriteData {
  const cels: SpriteCel[] = [];
  document.layers.forEach((layer, layerIndex) => {
    layer.cels.forEach((image, frame) => {
      if (image) cels.push({ layer: layerIndex, frame, image });
    });
  });
  return {
    width: document.width,
    height: document.height,
    layers: document.layers.map(({ name, visible, opacity, locked }) => ({
      name,
      visible,
      opacity,
      locked,
    })),
    durations: document.frames.map((frame) => frame.duration),
    cels,
    palette: [...palette],
  };
}

export function documentFromSprite(sprite: SpriteData): Document {
  const layers = sprite.layers.map(({ name, visible, opacity, locked }) => ({
    name,
    visible,
    opacity,
    locked,
    cels: sprite.durations.map((): PixelImage | null => null),
  }));
  for (const cel of sprite.cels) {
    const layer = layers[cel.layer];
    if (!layer || cel.frame < 0 || cel.frame >= sprite.durations.length) {
      throw new Error("A cel refers to a missing layer or frame.");
    }
    layer.cels[cel.frame] = cel.image;
  }
  return Document.fromLayers(
    sprite.width,
    sprite.height,
    layers,
    sprite.durations,
  );
}

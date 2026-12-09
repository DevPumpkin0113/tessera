import { type Document } from "../core";
import { type CanvasLayout } from "./viewport";

/** 이 배율 이상에서만 픽셀 격자를 그린다. 더 작으면 격자가 그림을 덮는다. */
const GRID_MIN_ZOOM = 4;
const GRID_COLOR = "rgba(26, 26, 26, 0.35)";
const BACKDROP_COLOR = "#18191b";
/** 투명 배경 체크무늬 한 칸의 캔버스 픽셀 수. 1이면 격자선과 겹쳐 격자가 안 보인다. */
const CHECKER_CANVAS_PX = 4;
const CHECKER_LIGHT = "#c8c8c8";
const CHECKER_DARK = "#989898";

/**
 * Canvas 2D 캔버스 렌더러.
 *
 * 문서 픽셀을 스프라이트 크기의 작은 캔버스에 두고(바뀐 영역만 갱신), 화면 캔버스에
 * `imageSmoothingEnabled = false`로 확대해 그린다. 느려지면 이 모듈만 WebGL로 바꾼다.
 */
export class CanvasRenderer {
  private sprite: HTMLCanvasElement | null = null;
  private spriteContext: CanvasRenderingContext2D | null = null;
  private checker: HTMLCanvasElement | null = null;
  private pixels: ImageData | null = null;
  private document: Document | null = null;

  /** 그린 영역의 픽셀 수(작업량). 측정용. */
  paint(
    context: CanvasRenderingContext2D,
    document: Document,
    layout: CanvasLayout,
    showGrid: boolean,
  ): number {
    const uploaded = this.syncSprite(document);
    const { originX, originY, zoom } = layout;
    const width = document.width * zoom;
    const height = document.height * zoom;
    const canvas = context.canvas;

    context.imageSmoothingEnabled = false;
    context.fillStyle = BACKDROP_COLOR;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(this.checker!, originX, originY, width, height);
    context.drawImage(this.sprite!, originX, originY, width, height);
    if (showGrid && zoom >= GRID_MIN_ZOOM) {
      paintGrid(context, layout);
    }
    return uploaded;
  }

  /** 문서가 바뀌었으면 스프라이트 캔버스를 새로 만들고, 아니면 바뀐 영역만 올린다. */
  private syncSprite(document: Document): number {
    if (document !== this.document) {
      this.document = document;
      this.sprite = createCanvas(document.width, document.height);
      this.spriteContext = this.sprite.getContext("2d")!;
      // 문서 버퍼를 그대로 감싼다. 복사하지 않으므로 편집 결과가 바로 보인다.
      this.pixels = new ImageData(
        document.image.data,
        document.width,
        document.height,
      );
      this.checker = checkerCanvas(document.width, document.height);
      document.takeDirty();
      this.spriteContext.putImageData(this.pixels, 0, 0);
      return document.width * document.height;
    }
    const dirty = document.takeDirty();
    if (!dirty) {
      return 0;
    }
    this.spriteContext!.putImageData(
      this.pixels!,
      0,
      0,
      dirty.x,
      dirty.y,
      dirty.width,
      dirty.height,
    );
    return dirty.width * dirty.height;
  }
}

/** 보이는 범위의 픽셀 경계마다 장치 픽셀 1개 두께의 선을 그린다. */
function paintGrid(
  context: CanvasRenderingContext2D,
  layout: CanvasLayout,
): void {
  const visible = layout.visiblePixels();
  if (!visible) {
    return;
  }
  const { originX, originY, zoom } = layout;
  const top = originY + visible.y * zoom;
  const left = originX + visible.x * zoom;
  const height = visible.height * zoom;
  const width = visible.width * zoom;
  context.fillStyle = GRID_COLOR;
  for (let x = visible.x; x <= visible.x + visible.width; x++) {
    context.fillRect(originX + x * zoom, top, 1, height);
  }
  for (let y = visible.y; y <= visible.y + visible.height; y++) {
    context.fillRect(left, originY + y * zoom, width, 1);
  }
}

function checkerCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = createCanvas(width, height);
  const context = canvas.getContext("2d")!;
  context.fillStyle = CHECKER_LIGHT;
  context.fillRect(0, 0, width, height);
  context.fillStyle = CHECKER_DARK;
  for (let y = 0; y < height; y += CHECKER_CANVAS_PX) {
    for (let x = 0; x < width; x += CHECKER_CANVAS_PX) {
      if ((x / CHECKER_CANVAS_PX + y / CHECKER_CANVAS_PX) % 2 === 1) {
        context.fillRect(x, y, CHECKER_CANVAS_PX, CHECKER_CANVAS_PX);
      }
    }
  }
  return canvas;
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = window.document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

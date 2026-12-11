import {
  compositeRect,
  type Document,
  type FloatingPixels,
  type Mask,
  type PixelPos,
  type PixelRect,
} from "../core";
import { gridLines, type GridSettings } from "./grid";
import { type CanvasLayout } from "./viewport";

/** 이 배율 이상에서만 픽셀 격자를 그린다. 더 작으면 격자가 그림을 덮는다. */
const GRID_MIN_ZOOM = 4;
const GRID_COLOR = "rgba(26, 26, 26, 0.35)";
/** 칸 격자 한 칸이 이 장치 픽셀보다 작으면 그리지 않는다. 선이 그림을 덮는다. */
const TILE_GRID_MIN_CELL_PX = 4;
const TILE_GRID_COLOR = "rgb(64, 150, 255)";
const BACKDROP_COLOR = "#18191b";
/** 투명 배경 체크무늬 한 칸의 캔버스 픽셀 수. 1이면 격자선과 겹쳐 격자가 안 보인다. */
const CHECKER_CANVAS_PX = 4;
const CHECKER_LIGHT = "#c8c8c8";
const CHECKER_DARK = "#989898";
/** 축소(배율 1 미만)일 때 체크무늬 한 칸의 장치 픽셀 수. 캔버스 픽셀 기준 무늬는 줄이면 깨진다. */
const CHECKER_SCREEN_PX = 4;
/** 선택 외곽선 점선 한 토막(장치 픽셀). */
const DASH = 4;
/** 크기 조절 핸들 한 변(CSS 픽셀). */
const HANDLE_SIZE = 7;

/** 마우스로 끄는 동안 그림 위에 겹쳐 보이는 모양. */
export type Overlay =
  | { kind: "rect"; rect: PixelRect }
  | { kind: "path"; points: readonly PixelPos[] }
  /** 붓 미리보기처럼 마스크 외곽선을 `dx`, `dy`만큼 옮겨 그린다. */
  | { kind: "mask"; mask: Mask; dx: number; dy: number };

export interface PaintOptions {
  showGrid: boolean;
  /** 켜져 있으면 칸 격자 설정. */
  tileGrid: GridSettings | null;
  /** 0이면 어니언 스킨을 그리지 않는다. */
  onionOpacity: number;
  floating: FloatingPixels | null;
  /** 선택 외곽선. 떠 있는 픽셀을 옮기는 중이면 `dx`, `dy`만큼 옮겨 그린다. */
  selection: { mask: Mask; dx: number; dy: number } | null;
  overlay: Overlay | null;
  /** 변형 핸들의 캔버스 좌표(픽셀 모서리 기준, 실수). 틀을 돌리면 함께 돈다. */
  handles: readonly { x: number; y: number }[] | null;
}

/**
 * Canvas 2D 캔버스 렌더러.
 *
 * 레이어를 합친 그림을 스프라이트 크기의 작은 캔버스에 두고(바뀐 영역만 다시 합쳐 올림), 화면 캔버스에
 * `imageSmoothingEnabled = false`로 확대해 그린다. 느려지면 이 모듈만 WebGL로 바꾼다.
 */
export class CanvasRenderer {
  private sprite: HTMLCanvasElement | null = null;
  private spriteContext: CanvasRenderingContext2D | null = null;
  private checker: HTMLCanvasElement | null = null;
  private pixels: ImageData | null = null;
  private document: Document | null = null;
  private frame = -1;

  /** 그린 영역의 픽셀 수(작업량). 측정용. */
  paint(
    context: CanvasRenderingContext2D,
    document: Document,
    layout: CanvasLayout,
    options: PaintOptions,
  ): number {
    const uploaded = this.syncSprite(document, options);
    const { originX, originY, zoom } = layout;
    const width = Math.max(Math.round(document.width * zoom), 1);
    const height = Math.max(Math.round(document.height * zoom), 1);
    const canvas = context.canvas;

    context.imageSmoothingEnabled = false;
    context.fillStyle = BACKDROP_COLOR;
    context.fillRect(0, 0, canvas.width, canvas.height);
    if (zoom >= 1) {
      context.drawImage(this.checker!, originX, originY, width, height);
    } else {
      context.fillStyle = this.screenChecker(context);
      context.fillRect(originX, originY, width, height);
    }
    context.drawImage(this.sprite!, originX, originY, width, height);
    if (options.showGrid && zoom >= GRID_MIN_ZOOM) {
      paintGrid(context, layout);
    }
    if (options.tileGrid) {
      paintTileGrid(context, layout, options.tileGrid);
    }
    if (options.selection) {
      const { mask, dx, dy } = options.selection;
      paintSegments(context, layout, mask.edges(), dx, dy);
    }
    if (options.overlay) {
      paintOverlay(context, layout, options.overlay);
    }
    if (options.handles) {
      paintHandles(context, layout, options.handles);
    }
    return uploaded;
  }

  private screenCheckerPattern: CanvasPattern | null = null;

  /** 화면 기준 체크무늬 채우기. 한 번 만들어 둔다. */
  private screenChecker(context: CanvasRenderingContext2D): CanvasPattern {
    if (!this.screenCheckerPattern) {
      const tile = createCanvas(CHECKER_SCREEN_PX * 2, CHECKER_SCREEN_PX * 2);
      const tileContext = tile.getContext("2d")!;
      tileContext.fillStyle = CHECKER_LIGHT;
      tileContext.fillRect(0, 0, tile.width, tile.height);
      tileContext.fillStyle = CHECKER_DARK;
      tileContext.fillRect(
        CHECKER_SCREEN_PX,
        0,
        CHECKER_SCREEN_PX,
        CHECKER_SCREEN_PX,
      );
      tileContext.fillRect(
        0,
        CHECKER_SCREEN_PX,
        CHECKER_SCREEN_PX,
        CHECKER_SCREEN_PX,
      );
      this.screenCheckerPattern = context.createPattern(tile, "repeat")!;
    }
    return this.screenCheckerPattern;
  }

  /** 문서가 바뀌었으면 합성 캔버스를 새로 만들고, 아니면 바뀐 영역만 다시 합쳐 올린다. */
  private syncSprite(document: Document, options: PaintOptions): number {
    let dirty = document.takeDirty();
    if (
      document !== this.document ||
      this.sprite?.width !== document.width ||
      this.sprite.height !== document.height
    ) {
      this.document = document;
      this.sprite = createCanvas(document.width, document.height);
      this.spriteContext = this.sprite.getContext("2d")!;
      this.pixels = new ImageData(document.width, document.height);
      this.checker = checkerCanvas(document.width, document.height);
      dirty = { x: 0, y: 0, width: document.width, height: document.height };
    }
    if (document.activeFrame !== this.frame) {
      this.frame = document.activeFrame;
      dirty = { x: 0, y: 0, width: document.width, height: document.height };
    }
    if (!dirty) {
      return 0;
    }
    const rect = clip(dirty, document.width, document.height);
    if (!rect) {
      return 0;
    }
    compositeRect(document, document.activeFrame, this.pixels!.data, rect, {
      floating: options.floating,
      onionOpacity: options.onionOpacity,
    });
    this.spriteContext!.putImageData(
      this.pixels!,
      0,
      0,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
    );
    return rect.width * rect.height;
  }
}

function clip(
  rect: PixelRect,
  width: number,
  height: number,
): PixelRect | null {
  const x = Math.max(rect.x, 0);
  const y = Math.max(rect.y, 0);
  const right = Math.min(rect.x + rect.width, width);
  const bottom = Math.min(rect.y + rect.height, height);
  return x < right && y < bottom
    ? { x, y, width: right - x, height: bottom - y }
    : null;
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

/** 칸 격자. 사각형 선은 장치 픽셀에 맞춰 선명하게, 아이소 선은 기울어진 선으로 그린다. */
function paintTileGrid(
  context: CanvasRenderingContext2D,
  layout: CanvasLayout,
  grid: GridSettings,
): void {
  const { originX, originY, zoom } = layout;
  if (Math.min(grid.width, grid.height) * zoom < TILE_GRID_MIN_CELL_PX) return;
  const visible = layout.visiblePixels();
  if (!visible) return;
  // 픽셀 격자 위에 겹치지 않게 반 장치 픽셀 옮겨 1픽셀 두께로 긋는다.
  const half = grid.mode === "rect" ? 0.5 : 0;
  context.beginPath();
  for (const s of gridLines(grid, visible)) {
    context.moveTo(originX + s.x1 * zoom + half, originY + s.y1 * zoom + half);
    context.lineTo(originX + s.x2 * zoom + half, originY + s.y2 * zoom + half);
  }
  context.lineWidth = 1;
  context.strokeStyle = TILE_GRID_COLOR;
  context.stroke();
}

/** 픽셀 모서리 좌표의 변들을 흰색·검은색 점선으로 그린다. 어느 배경에서도 보이게. */
function paintSegments(
  context: CanvasRenderingContext2D,
  layout: CanvasLayout,
  segments: readonly { x1: number; y1: number; x2: number; y2: number }[],
  dx: number,
  dy: number,
): void {
  const { originX, originY, zoom } = layout;
  context.beginPath();
  for (const s of segments) {
    context.moveTo(
      originX + (s.x1 + dx) * zoom + 0.5,
      originY + (s.y1 + dy) * zoom + 0.5,
    );
    context.lineTo(
      originX + (s.x2 + dx) * zoom + 0.5,
      originY + (s.y2 + dy) * zoom + 0.5,
    );
  }
  strokeDashed(context);
}

function paintOverlay(
  context: CanvasRenderingContext2D,
  layout: CanvasLayout,
  overlay: Overlay,
): void {
  if (overlay.kind === "mask") {
    paintSegments(
      context,
      layout,
      overlay.mask.edges(),
      overlay.dx,
      overlay.dy,
    );
    return;
  }
  const { originX, originY, zoom } = layout;
  context.beginPath();
  if (overlay.kind === "rect") {
    const { x, y, width, height } = overlay.rect;
    context.rect(
      originX + x * zoom + 0.5,
      originY + y * zoom + 0.5,
      width * zoom,
      height * zoom,
    );
  } else {
    overlay.points.forEach((point, i) => {
      const px = originX + (point.x + 0.5) * zoom;
      const py = originY + (point.y + 0.5) * zoom;
      if (i === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    });
  }
  strokeDashed(context);
}

/** 모서리와 변 가운데에 작은 흰 사각형(검은 테두리)을 그린다. */
function paintHandles(
  context: CanvasRenderingContext2D,
  layout: CanvasLayout,
  points: readonly { x: number; y: number }[],
): void {
  const { originX, originY, zoom } = layout;
  const size = Math.round(HANDLE_SIZE * layout.area.scale);
  const half = Math.floor(size / 2);
  context.lineWidth = 1;
  for (const point of points) {
    const x = Math.round(originX + point.x * zoom);
    const y = Math.round(originY + point.y * zoom);
    context.fillStyle = "#ffffff";
    context.fillRect(x - half, y - half, size, size);
    context.strokeStyle = "#000000";
    context.strokeRect(x - half + 0.5, y - half + 0.5, size - 1, size - 1);
  }
}

function strokeDashed(context: CanvasRenderingContext2D): void {
  context.lineWidth = 1;
  context.setLineDash([DASH, DASH]);
  context.strokeStyle = "#ffffff";
  context.lineDashOffset = 0;
  context.stroke();
  context.strokeStyle = "#000000";
  context.lineDashOffset = DASH;
  context.stroke();
  context.setLineDash([]);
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

import { type PixelPos, type PixelRect } from "../core";

/**
 * 확대 단계. 값은 캔버스 픽셀 하나가 차지하는 **장치 픽셀** 수다.
 * CSS 픽셀 기준으로 잡으면 화면 배율이 125%·150%일 때 픽셀 크기가 정수가 아니게 된다.
 * 1보다 작은 단계는 큰 그림을 한눈에 보기 위한 축소로, 픽셀을 건너뛰어 그린다(가장 가까운 픽셀).
 */
export const ZOOM_LEVELS = [
  0.125, 0.25, 0.5, 1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32, 40, 48, 64,
] as const;

/** 화면 위 점. 캔버스 요소 왼쪽 위 기준 CSS 픽셀. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** 캔버스 요소 크기(CSS 픽셀)와 화면 배율(`devicePixelRatio`). */
export interface ViewArea {
  readonly width: number;
  readonly height: number;
  readonly scale: number;
}

/** 한 프레임의 캔버스 배치. 원점과 픽셀 크기를 장치 픽셀 정수로 맞춰 둔다. */
export class CanvasLayout {
  constructor(
    readonly area: ViewArea,
    /** 캔버스 왼쪽 위 모서리의 장치 픽셀 좌표. */
    readonly originX: number,
    readonly originY: number,
    readonly zoom: number,
    readonly canvasWidth: number,
    readonly canvasHeight: number,
  ) {}

  /** 화면 점(CSS 픽셀)이 가리키는 캔버스 픽셀. 캔버스 밖이면 범위를 벗어난 값이 나온다. */
  pixelAt(point: Point): PixelPos {
    const scale = this.area.scale;
    return {
      x: Math.floor((point.x * scale - this.originX) / this.zoom),
      y: Math.floor((point.y * scale - this.originY) / this.zoom),
    };
  }

  /** 영역 안에 보이는 캔버스 픽셀 범위. 하나도 안 보이면 `null`. */
  visiblePixels(): PixelRect | null {
    const topLeft = this.pixelAt({ x: 0, y: 0 });
    const bottomRight = this.pixelAt({
      x: this.area.width,
      y: this.area.height,
    });
    const left = Math.max(topLeft.x, 0);
    const top = Math.max(topLeft.y, 0);
    const right = Math.min(bottomRight.x + 1, this.canvasWidth);
    const bottom = Math.min(bottomRight.y + 1, this.canvasHeight);
    return left < right && top < bottom
      ? { x: left, y: top, width: right - left, height: bottom - top }
      : null;
  }

  center(): Point {
    return { x: this.area.width / 2, y: this.area.height / 2 };
  }
}

/** 사용자가 조작하는 보기 상태(확대 단계, 이동량). */
export class Viewport {
  private zoomIndex: number;
  /** 캔버스가 영역 가운데 놓인 위치에서 옮긴 양. 장치 픽셀 단위. */
  private panX = 0;
  private panY = 0;

  constructor(zoom: number) {
    this.zoomIndex = closestZoomIndex(zoom);
  }

  get zoom(): number {
    return ZOOM_LEVELS[this.zoomIndex];
  }

  /** CSS 픽셀만큼 옮긴다. */
  panBy(dx: number, dy: number, scale: number): void {
    this.panX += dx * scale;
    this.panY += dy * scale;
  }

  /** 한 단계 확대·축소한다. `anchor` 아래의 캔버스 지점이 그대로 있도록 이동량을 맞춘다. */
  stepZoom(steps: number, anchor: Point, layout: CanvasLayout): void {
    const next = Math.min(
      Math.max(this.zoomIndex + steps, 0),
      ZOOM_LEVELS.length - 1,
    );
    this.zoomToIndex(next, anchor, layout);
  }

  /** 정해진 확대 단계(가장 가까운 단계)로 바꾼다. 기준점은 `stepZoom`과 같다. */
  setZoom(zoom: number, anchor: Point, layout: CanvasLayout): void {
    this.zoomToIndex(closestZoomIndex(zoom), anchor, layout);
  }

  /** 캔버스 전체가 영역 안에 들어가는 가장 큰 확대 단계로 바꾸고 가운데에 놓는다. */
  /**
   * 캔버스가 다 보이는 가장 큰 단계로 맞춘다.
   * `bottomInset`(CSS 픽셀)은 아래쪽에 떠 있는 막대 자리로, 그만큼 비운 영역 가운데에 놓는다.
   */
  fit(
    area: ViewArea,
    canvasWidth: number,
    canvasHeight: number,
    bottomInset = 0,
  ): void {
    const inset = Math.min(Math.max(bottomInset, 0), area.height / 2);
    const areaWidth = area.width * area.scale;
    const areaHeight = (area.height - inset) * area.scale;
    let index = 0;
    ZOOM_LEVELS.forEach((zoom, i) => {
      if (
        canvasWidth * zoom <= areaWidth &&
        canvasHeight * zoom <= areaHeight
      ) {
        index = i;
      }
    });
    this.zoomIndex = index;
    this.panX = 0;
    this.panY = (-inset / 2) * area.scale;
  }

  /** 캔버스 영역으로 이번 프레임의 배치를 계산한다. */
  layout(
    area: ViewArea,
    canvasWidth: number,
    canvasHeight: number,
  ): CanvasLayout {
    const zoom = this.zoom;
    const centerX = (area.width / 2) * area.scale;
    const centerY = (area.height / 2) * area.scale;
    const originX = centerX - (canvasWidth * zoom) / 2 + this.panX;
    const originY = centerY - (canvasHeight * zoom) / 2 + this.panY;
    return new CanvasLayout(
      area,
      Math.round(originX),
      Math.round(originY),
      zoom,
      canvasWidth,
      canvasHeight,
    );
  }

  private zoomToIndex(next: number, anchor: Point, layout: CanvasLayout): void {
    if (next === this.zoomIndex) {
      return;
    }
    const scale = layout.area.scale;
    const anchorX = anchor.x * scale;
    const anchorY = anchor.y * scale;
    const ratio = ZOOM_LEVELS[next] / ZOOM_LEVELS[this.zoomIndex];
    // 새 원점 = 기준점 - (기준점 - 옛 원점) × 배율 비. 가운데 정렬 기준은 크기에 따라 바뀌므로 그 차이도 더한다.
    const newOriginX = anchorX - (anchorX - layout.originX) * ratio;
    const newOriginY = anchorY - (anchorY - layout.originY) * ratio;
    const oldWidth = layout.canvasWidth * layout.zoom;
    const oldHeight = layout.canvasHeight * layout.zoom;
    this.panX +=
      newOriginX - layout.originX + (oldWidth * ratio - oldWidth) / 2;
    this.panY +=
      newOriginY - layout.originY + (oldHeight * ratio - oldHeight) / 2;
    this.zoomIndex = next;
  }
}

function closestZoomIndex(zoom: number): number {
  let best = 0;
  ZOOM_LEVELS.forEach((level, i) => {
    if (Math.abs(level - zoom) < Math.abs(ZOOM_LEVELS[best] - zoom)) {
      best = i;
    }
  });
  return best;
}

import { ZOOM_LEVELS } from "./viewport";

/**
 * 미리보기 창의 확대·이동 계산. 값은 모두 장치 픽셀이라 확대해도 픽셀 크기가 정수로 맞는다.
 * `panX`·`panY`는 그림 가운데가 창 가운데에서 떨어진 거리다.
 */
export interface PreviewView {
  readonly zoom: number;
  readonly panX: number;
  readonly panY: number;
  /** 창 크기가 바뀌면 다시 맞춘다. 사용자가 확대하거나 옮기면 꺼진다. */
  readonly fit: boolean;
}

/** 그림 전체가 창 안에 들어가는 가장 큰 확대 단계. */
export function fitZoom(
  imageWidth: number,
  imageHeight: number,
  areaWidth: number,
  areaHeight: number,
): number {
  let best: number = ZOOM_LEVELS[0];
  for (const zoom of ZOOM_LEVELS) {
    if (imageWidth * zoom <= areaWidth && imageHeight * zoom <= areaHeight) {
      best = zoom;
    }
  }
  return best;
}

export function fittedView(
  imageWidth: number,
  imageHeight: number,
  areaWidth: number,
  areaHeight: number,
): PreviewView {
  return {
    zoom: fitZoom(imageWidth, imageHeight, areaWidth, areaHeight),
    panX: 0,
    panY: 0,
    fit: true,
  };
}

/** 원본 크기: 그림 픽셀 하나가 장치 픽셀 하나(메인 편집기의 100%와 같다). */
export function actualSizeView(): PreviewView {
  return { zoom: 1, panX: 0, panY: 0, fit: false };
}

/**
 * 한 단계 확대·축소한다. `pointX`·`pointY`(창 가운데 기준)에 있던 그림 자리가 그대로 남는다.
 */
export function zoomViewAt(
  view: PreviewView,
  direction: 1 | -1,
  pointX: number,
  pointY: number,
): PreviewView {
  const index = ZOOM_LEVELS.indexOf(view.zoom as (typeof ZOOM_LEVELS)[number]);
  const nextIndex = Math.min(
    ZOOM_LEVELS.length - 1,
    Math.max(0, (index < 0 ? nearestIndex(view.zoom) : index) + direction),
  );
  const zoom = ZOOM_LEVELS[nextIndex];
  const ratio = zoom / view.zoom;
  return {
    zoom,
    panX: Math.round(pointX - (pointX - view.panX) * ratio),
    panY: Math.round(pointY - (pointY - view.panY) * ratio),
    fit: false,
  };
}

export function panView(
  view: PreviewView,
  dx: number,
  dy: number,
): PreviewView {
  return { ...view, panX: view.panX + dx, panY: view.panY + dy, fit: false };
}

/** 그림 왼쪽 위 모서리의 자리(장치 픽셀 정수). */
export function imageOrigin(
  view: PreviewView,
  imageWidth: number,
  imageHeight: number,
  areaWidth: number,
  areaHeight: number,
): { x: number; y: number } {
  return {
    x: Math.round((areaWidth - imageWidth * view.zoom) / 2 + view.panX),
    y: Math.round((areaHeight - imageHeight * view.zoom) / 2 + view.panY),
  };
}

function nearestIndex(zoom: number): number {
  let best = 0;
  ZOOM_LEVELS.forEach((level, index) => {
    if (Math.abs(level - zoom) < Math.abs(ZOOM_LEVELS[best] - zoom))
      best = index;
  });
  return best;
}

/** 재생 중 `elapsed`(ms)일 때 보일 프레임. 프레임 길이를 돌아가며 반복한다. */
export function frameAt(durations: readonly number[], elapsed: number): number {
  const total = durations.reduce((sum, duration) => sum + duration, 0);
  if (total <= 0) return 0;
  let time = elapsed % total;
  for (let index = 0; index < durations.length; index++) {
    if (time < durations[index]) return index;
    time -= durations[index];
  }
  return durations.length - 1;
}

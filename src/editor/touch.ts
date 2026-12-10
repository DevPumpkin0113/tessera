import type { Point } from "./viewport";

/**
 * 두 손가락 사이 거리가 이 배율만큼 벌어지거나 좁아질 때마다 확대 단계를 하나 옮긴다.
 * 확대 단계 사이 배율(대개 1.2~1.33배)과 비슷하게 잡아 손가락 간격과 화면 크기가 대략 맞게 한다.
 */
const PINCH_STEP_RATIO = 1.25;

/** 두 손가락 몸짓 한 번의 결과. */
export interface TouchChange {
  /** 화면을 옮길 양(CSS 픽셀). 두 손가락 가운데점이 움직인 만큼이다. */
  readonly dx: number;
  readonly dy: number;
  /** 확대(+)·축소(-) 단계 수. */
  readonly zoomSteps: number;
  /** 확대 기준점. 지금 두 손가락의 가운데. */
  readonly anchor: Point;
}

/**
 * 캔버스 위 손가락 입력을 화면 이동·확대로 바꾼다. 한 손가락은 아무것도 하지 않는다(그리는 손의 손바닥이
 * 닿아도 그림이 바뀌지 않게). 그리기는 펜과 마우스만 한다.
 */
export class TouchGesture {
  private readonly points = new Map<number, Point>();
  /** 확대 단계를 마지막으로 옮겼을 때의 손가락 거리. */
  private baseDistance = 0;

  get active(): boolean {
    return this.points.size >= 2;
  }

  down(id: number, point: Point): void {
    this.points.set(id, point);
    this.resetBase();
  }

  /** 두 손가락 이상일 때만 결과가 있다. 세 번째 손가락부터는 처음 두 손가락만 본다. */
  move(id: number, point: Point): TouchChange | null {
    if (!this.points.has(id)) return null;
    const before = this.pair();
    this.points.set(id, point);
    const after = this.pair();
    if (!before || !after) return null;
    const from = middle(before);
    const to = middle(after);
    let zoomSteps = 0;
    const distance = spread(after);
    if (this.baseDistance > 0 && distance > 0) {
      const steps = Math.trunc(
        Math.log(distance / this.baseDistance) / Math.log(PINCH_STEP_RATIO),
      );
      if (steps !== 0) {
        zoomSteps = steps;
        this.baseDistance = distance;
      }
    }
    return { dx: to.x - from.x, dy: to.y - from.y, zoomSteps, anchor: to };
  }

  up(id: number): void {
    this.points.delete(id);
    this.resetBase();
  }

  private resetBase(): void {
    const pair = this.pair();
    this.baseDistance = pair ? spread(pair) : 0;
  }

  private pair(): readonly [Point, Point] | null {
    const [a, b] = this.points.values();
    return a && b ? [a, b] : null;
  }
}

function middle([a, b]: readonly [Point, Point]): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function spread([a, b]: readonly [Point, Point]): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

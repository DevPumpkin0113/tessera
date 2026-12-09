/** 드래그로 그리는 상황을 흉내 내는 자동 획. 매 프레임 한 구간씩 그린다. */

import { type Document, type Rgba, Stroke } from "../core";

/** 한 프레임에 곡선 위를 나아가는 양(라디안). 256 캔버스에서 프레임당 약 8픽셀, 빠른 드래그 정도다. */
const STEP_PER_FRAME = 0.02;
/** 색을 바꾸는 간격(프레임). 같은 자리를 덧칠해도 픽셀이 실제로 바뀌게 한다. */
const FRAMES_PER_COLOR = 90;

export class StressDriver {
  private t = 0;
  private frame = 0;
  private stroke: Stroke | null = null;

  constructor(private readonly colors: readonly Rgba[]) {}

  step(document: Document): void {
    const { width, height } = document;
    // 리사주 곡선: 캔버스 전체를 고르게 지나간다.
    const x = width / 2 + (width / 2 - 1) * Math.sin(3 * this.t);
    const y = height / 2 + (height / 2 - 1) * Math.sin(4 * this.t + 0.7);
    const pos = { x: Math.trunc(x), y: Math.trunc(y) };

    if (this.frame % FRAMES_PER_COLOR === 0) {
      const color =
        this.colors[
          Math.floor(this.frame / FRAMES_PER_COLOR) % this.colors.length
        ];
      this.finish();
      this.stroke = Stroke.begin(document, "pencil", color, pos);
    } else {
      this.stroke?.moveTo(pos);
    }
    this.t += STEP_PER_FRAME;
    this.frame += 1;
  }

  /** 진행 중인 획을 끝내 실행 취소 기록에 남긴다. 멈추거나 문서를 바꾸기 전에 부른다. */
  finish(): void {
    this.stroke?.finish();
    this.stroke = null;
  }
}

/** 이웃 픽셀 색이 모두 다른 노이즈로 채운다. 최악의 경우를 만든다. */
export function fillNoise(document: Document, colors: readonly Rgba[]): void {
  let state = 0x9e3779b9;
  for (let y = 0; y < document.height; y++) {
    for (let x = 0; x < document.width; x++) {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      state >>>= 0;
      document.setPixel({ x, y }, colors[state % colors.length]);
    }
  }
  document.takeDirty();
}

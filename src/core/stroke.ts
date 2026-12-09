import { type Brush, PIXEL_BRUSH, stampPoints } from "./brush";
import { type Rgba, TRANSPARENT } from "./color";
import { type Document } from "./document";
import { line, type PixelPos, samePos } from "./geometry";

export type PaintTool = "pencil" | "eraser";

function paintColor(tool: PaintTool, color: Rgba): Rgba {
  return tool === "eraser" ? TRANSPARENT : color;
}

/**
 * 누르고 끌다가 떼기까지의 한 획. 획 하나가 실행 취소 한 단계다.
 *
 * 마우스 이벤트는 띄엄띄엄 오므로 직전 위치와 새 위치 사이를 직선으로 이어 칠한다.
 * 직선 위 점마다 붓 모양을 찍는다.
 * 끝나면 `finish`를 불러 기록을 닫는다.
 */
export class Stroke {
  private lastPos: PixelPos;

  private constructor(
    private readonly document: Document,
    private readonly tool: PaintTool,
    private readonly color: Rgba,
    private readonly brush: Brush,
    last: PixelPos,
  ) {
    this.lastPos = last;
  }

  /** 획을 시작하고 첫 픽셀을 칠한다. */
  static begin(
    document: Document,
    tool: PaintTool,
    color: Rgba,
    pos: PixelPos,
    brush: Brush = PIXEL_BRUSH,
  ): Stroke {
    return Stroke.beginLine(document, tool, color, pos, pos, brush);
  }

  /** `from`에서 `to`까지 직선을 칠하며 획을 시작한다. Shift+클릭으로 직전 점과 이을 때 쓴다. */
  static beginLine(
    document: Document,
    tool: PaintTool,
    color: Rgba,
    from: PixelPos,
    to: PixelPos,
    brush: Brush = PIXEL_BRUSH,
  ): Stroke {
    document.beginEdit();
    const paint = paintColor(tool, color);
    for (const point of stampPoints(line(from, to), brush)) {
      document.setPixel(point, paint);
    }
    return new Stroke(document, tool, color, brush, to);
  }

  /** 직전 위치에서 `pos`까지 칠한다. */
  moveTo(pos: PixelPos): void {
    if (samePos(pos, this.lastPos)) {
      return;
    }
    const paint = paintColor(this.tool, this.color);
    // 시작점은 앞 호출에서 이미 칠했으므로 건너뛴다.
    const points = stampPoints(line(this.lastPos, pos).slice(1), this.brush);
    for (const point of points) {
      this.document.setPixel(point, paint);
    }
    this.lastPos = pos;
  }

  /** 마지막으로 칠한 위치. 다음 Shift+클릭 직선의 시작점이 된다. */
  get last(): PixelPos {
    return this.lastPos;
  }

  /** 획을 끝내고 실행 취소 기록에 남긴다. 바뀐 픽셀이 있었으면 `true`. */
  finish(): boolean {
    return this.document.endEdit();
  }
}

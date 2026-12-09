import { type Brush, PIXEL_BRUSH, stampPoints } from "./brush";
import { type Rgba, TRANSPARENT } from "./color";
import { type Document } from "./document";
import { type Ink, SIMPLE_INK } from "./ink";
import { line, type PixelPos, samePos } from "./geometry";
import { linePoints } from "./raster";

export type PaintTool = "pencil" | "eraser";

export interface StrokeOptions {
  brush?: Brush;
  /** ㄴ자 모서리를 뺀다. 1픽셀 붓에서만 쓰인다. */
  pixelPerfect?: boolean;
  /** 연필의 잉크. 지우개는 늘 투명하게 바꾼다. */
  ink?: Ink;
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
  /** Pixel-perfect: 최근에 칠한 점들. 모서리 판단에 마지막 세 점만 쓴다. */
  private readonly trail: PixelPos[];
  private readonly brush: Brush;
  private readonly pixelPerfect: boolean;
  private readonly ink: Ink;

  private constructor(
    private readonly document: Document,
    private readonly tool: PaintTool,
    private readonly color: Rgba,
    options: StrokeOptions,
    last: PixelPos,
  ) {
    this.brush = options.brush ?? PIXEL_BRUSH;
    // Pixel-perfect는 1픽셀 붓에서만 뜻이 있다(두꺼운 붓은 모서리가 겹쳐 없어지지 않는다).
    this.pixelPerfect =
      (options.pixelPerfect ?? false) && this.brush.size === 1;
    this.ink = options.ink ?? SIMPLE_INK;
    this.lastPos = last;
    this.trail = [last];
  }

  /** 획을 시작하고 첫 픽셀을 칠한다. */
  static begin(
    document: Document,
    tool: PaintTool,
    color: Rgba,
    pos: PixelPos,
    options: StrokeOptions = {},
  ): Stroke {
    return Stroke.beginLine(document, tool, color, pos, pos, options);
  }

  /** `from`에서 `to`까지 직선을 칠하며 획을 시작한다. Shift+클릭으로 직전 점과 이을 때 쓴다. */
  static beginLine(
    document: Document,
    tool: PaintTool,
    color: Rgba,
    from: PixelPos,
    to: PixelPos,
    options: StrokeOptions = {},
  ): Stroke {
    document.beginEdit();
    const stroke = new Stroke(document, tool, color, options, to);
    for (const point of stampPoints(linePoints(from, to), stroke.brush)) {
      stroke.paint(point);
    }
    return stroke;
  }

  /** 직전 위치에서 `pos`까지 칠한다. */
  moveTo(pos: PixelPos): void {
    if (samePos(pos, this.lastPos)) {
      return;
    }
    // 시작점은 앞 호출에서 이미 칠했으므로 건너뛴다.
    const path = line(this.lastPos, pos).slice(1);
    if (this.pixelPerfect) {
      for (const point of path) {
        this.paint(point);
        this.trimCorner(point);
      }
    } else {
      for (const point of stampPoints(path, this.brush)) {
        this.paint(point);
      }
    }
    this.lastPos = pos;
  }

  private paint(point: PixelPos): void {
    if (this.tool === "eraser") {
      this.document.setPixel(point, TRANSPARENT);
    } else {
      this.document.inkPixel(point, this.color, this.ink);
    }
  }

  /**
   * 새 점으로 ㄴ자 모서리가 생기면 가운데 점을 칠하기 전 값으로 되돌린다.
   * 세 점 a → b → c에서 a와 c가 대각선으로 붙어 있으면 b는 없어도 선이 이어진다.
   */
  private trimCorner(point: PixelPos): void {
    const trail = this.trail;
    trail.push(point);
    if (trail.length < 3) return;
    const a = trail[trail.length - 3];
    const b = trail[trail.length - 2];
    if (Math.abs(a.x - point.x) === 1 && Math.abs(a.y - point.y) === 1) {
      this.document.revertPixel(b);
      trail.splice(trail.length - 2, 1);
    }
    if (trail.length > 3) trail.splice(0, trail.length - 3);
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

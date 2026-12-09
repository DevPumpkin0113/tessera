/** 편집기 상태와 조작. 화면(React)은 이 상태를 읽고, 입력은 여기 메서드로 넘긴다. */

import {
  BLACK,
  colorsEqual,
  Document,
  fromRgbHex,
  isValidSize,
  type PaintTool,
  type PixelPos,
  type Rgba,
  samePos,
  Stroke,
  WHITE,
} from "../core";
import { type Command, commandForKey, type KeyInput } from "./keys";
import * as platform from "./platform";
import { CanvasRenderer } from "./renderer";
import { FrameStats } from "./stats";
import { fillNoise, StressDriver } from "./stress";
import {
  type CanvasLayout,
  type Point,
  type ViewArea,
  Viewport,
} from "./viewport";

/** 임시 팔레트. 팔레트 편집은 이후 단계에서 한다. */
export const PALETTE = [
  0x000000, 0x1d2b53, 0x7e2553, 0x008751, 0xab5236, 0x5f574f, 0xc2c3c7,
  0xfff1e8, 0xff004d, 0xffa300, 0xffec27, 0x00e436, 0x29adff, 0x83769c,
  0xff77a8, 0xffccaa,
].map(fromRgbHex);

const DEFAULT_CANVAS_SIZE = 32;
const DEFAULT_ZOOM = 16;
const DEFAULT_FOREGROUND = BLACK;
const DEFAULT_BACKGROUND = WHITE;
/** `--bench`에서 자동 획을 그리며 재는 시간. */
const BENCH_DURATION_MS = 5000;
const APP_TITLE = import.meta.env.DEV ? "tessera (dev)" : "tessera";

export type EditorTool = PaintTool | "eyedropper";
export type ColorSlot = "foreground" | "background";

export const TOOL_LABELS: Record<EditorTool, string> = {
  pencil: "Pencil",
  eraser: "Eraser",
  eyedropper: "Eyedropper",
};

/** `PointerEvent.button` 값. */
export const MouseButton = { Left: 0, Middle: 1, Right: 2 } as const;

export interface PointerInput {
  readonly point: Point;
  readonly button: number;
  readonly shift: boolean;
  readonly alt: boolean;
}

/** 마우스를 누른 채 진행 중인 조작. */
type Drag =
  | { kind: "paint"; stroke: Stroke; button: number }
  | { kind: "pick"; slot: ColorSlot; button: number }
  | { kind: "pan"; last: Point; button: number };

export class Editor {
  document: Document;
  /** 문서 파일 위치. 아직 저장하지 않았으면 `null`. */
  path: string | null = null;
  readonly viewport: Viewport;
  tool: EditorTool = "pencil";
  foreground: Rgba = DEFAULT_FOREGROUND;
  background: Rgba = DEFAULT_BACKGROUND;
  showGrid = true;
  hover: PixelPos | null = null;
  /** Space를 누르고 있으면 왼쪽 드래그가 화면 이동이 된다. */
  spaceHeld = false;
  newSpriteOpen = false;
  readonly stats = new FrameStats();
  stress: StressDriver | null = null;

  private drag: Drag | null = null;
  /** 마지막 획이 끝난 점. Shift+클릭 직선의 시작점이다. */
  private lastPoint: PixelPos | null = null;
  /** 파일 대화상자처럼 끝날 때까지 다른 파일 명령을 받지 않는 작업. */
  private busy = false;
  private area: ViewArea | null = null;
  private context: CanvasRenderingContext2D | null = null;
  private readonly renderer = new CanvasRenderer();
  private frameRequested = false;
  private benchStarted: number | null = null;
  private bench = false;
  private title = "";
  private version = 0;
  private readonly listeners = new Set<() => void>();

  constructor(options: platform.StartupOptions) {
    const size = options.canvasSize ?? DEFAULT_CANVAS_SIZE;
    this.document = Document.blank(size, size);
    this.viewport = new Viewport(options.zoom ?? DEFAULT_ZOOM);
    if (options.noise) {
      fillNoise(this.document, PALETTE);
    }
    if (options.bench) {
      this.bench = true;
      this.stress = new StressDriver(PALETTE);
    }
  }

  // ---- React 연결 ----

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getVersion = (): number => this.version;

  /** 화면 상태가 바뀌었음을 알리고 캔버스를 다시 그린다. */
  notify(): void {
    this.version += 1;
    this.listeners.forEach((listener) => listener());
    this.updateTitle();
    this.requestFrame();
  }

  // ---- 캔버스 ----

  attachCanvas(context: CanvasRenderingContext2D | null): void {
    this.context = context;
    this.requestFrame();
  }

  /** 캔버스 요소 크기가 바뀌었다. */
  setArea(area: ViewArea): void {
    this.area = area;
    this.notify();
  }

  currentLayout(): CanvasLayout {
    const area = this.area ?? { width: 0, height: 0, scale: 1 };
    return this.viewport.layout(
      area,
      this.document.width,
      this.document.height,
    );
  }

  requestFrame(): void {
    if (this.frameRequested) {
      return;
    }
    this.frameRequested = true;
    requestAnimationFrame(() => {
      this.frameRequested = false;
      this.paint();
    });
  }

  private paint(): void {
    const context = this.context;
    if (!context || !this.area) {
      return;
    }
    if (this.stress) {
      this.stress.step(this.document);
    }
    const started = performance.now();
    const work = this.renderer.paint(
      context,
      this.document,
      this.currentLayout(),
      this.showGrid,
    );
    this.stats.record(started, performance.now(), work);
    if (this.stress) {
      this.advanceBench(started);
      this.requestFrame();
    }
  }

  private advanceBench(now: number): void {
    if (!this.bench) {
      return;
    }
    this.benchStarted ??= now;
    if (now - this.benchStarted < BENCH_DURATION_MS) {
      return;
    }
    const s = this.stats.summary();
    const report =
      `bench canvas=${this.document.width}x${this.document.height} zoom=${this.viewport.zoom} ` +
      `scale=${this.area?.scale} fps=${s.fps.toFixed(1)} worst_interval=${s.worstIntervalMs.toFixed(1)}ms ` +
      `paint_avg=${s.avgPaintMs.toFixed(2)}ms paint_worst=${s.worstPaintMs.toFixed(2)}ms ` +
      `work_avg=${s.avgWork.toFixed(1)}px`;
    this.bench = false;
    this.stopStress();
    void platform.finishBench(report);
  }

  toggleStress(): void {
    if (this.stress) {
      this.stopStress();
    } else {
      this.stress = new StressDriver(PALETTE);
      this.stats.reset();
    }
    this.notify();
  }

  private stopStress(): void {
    this.stress?.finish();
    this.stress = null;
  }

  // ---- 색과 도구 ----

  color(slot: ColorSlot): Rgba {
    return slot === "foreground" ? this.foreground : this.background;
  }

  setColor(slot: ColorSlot, color: Rgba): void {
    if (slot === "foreground") {
      this.foreground = color;
    } else {
      this.background = color;
    }
    this.notify();
  }

  setTool(tool: EditorTool): void {
    this.tool = tool;
    this.notify();
  }

  toggleGrid(): void {
    this.showGrid = !this.showGrid;
    this.notify();
  }

  // ---- 확대·이동 ----

  zoomAtCenter(steps: number): void {
    const layout = this.currentLayout();
    this.viewport.stepZoom(steps, layout.center(), layout);
    this.notify();
  }

  fitToArea(): void {
    if (this.area) {
      this.viewport.fit(this.area, this.document.width, this.document.height);
      this.notify();
    }
  }

  wheel(point: Point, deltaY: number): void {
    if (deltaY === 0) {
      return;
    }
    const layout = this.currentLayout();
    this.viewport.stepZoom(deltaY < 0 ? 1 : -1, point, layout);
    this.notify();
  }

  // ---- 실행 취소 ----

  undo(): void {
    if (this.document.undo()) {
      this.notify();
    }
  }

  redo(): void {
    if (this.document.redo()) {
      this.notify();
    }
  }

  // ---- 마우스 ----

  pointerDown(input: PointerInput): void {
    if (this.drag) {
      return;
    }
    const layout = this.currentLayout();
    const pos = layout.pixelAt(input.point);
    const { button } = input;

    if (
      button === MouseButton.Middle ||
      (button === MouseButton.Left && this.spaceHeld)
    ) {
      this.drag = { kind: "pan", last: input.point, button };
    } else if (button === MouseButton.Left || button === MouseButton.Right) {
      const slot: ColorSlot =
        button === MouseButton.Left ? "foreground" : "background";
      // Aseprite처럼 Alt를 누르고 있는 동안은 스포이트.
      if (this.tool === "eyedropper" || input.alt) {
        this.pick(pos, slot);
        this.drag = { kind: "pick", slot, button };
      } else {
        const color = this.color(slot);
        const from = input.shift ? this.lastPoint : null;
        const stroke = from
          ? Stroke.beginLine(this.document, this.tool, color, from, pos)
          : Stroke.begin(this.document, this.tool, color, pos);
        this.drag = { kind: "paint", stroke, button };
      }
    } else {
      return;
    }
    this.notify();
  }

  /** `buttons`는 `PointerEvent.buttons`(누르고 있는 버튼들의 비트). */
  pointerMove(point: Point, buttons: number): void {
    const layout = this.currentLayout();
    const pos = layout.pixelAt(point);
    const drag = this.drag;

    // 버튼을 뗀 이벤트를 놓쳤으면 여기서 끝낸다.
    if (drag && (buttons & buttonBit(drag.button)) === 0) {
      this.finishDrag();
      this.notify();
    } else if (drag?.kind === "pan") {
      this.viewport.panBy(
        point.x - drag.last.x,
        point.y - drag.last.y,
        layout.area.scale,
      );
      drag.last = point;
      this.notify();
    } else if (drag?.kind === "paint") {
      drag.stroke.moveTo(pos);
      this.requestFrame();
    } else if (drag?.kind === "pick") {
      this.pick(pos, drag.slot);
    }

    const hover = this.document.image.contains(pos) ? pos : null;
    if (!sameHover(hover, this.hover)) {
      this.hover = hover;
      this.notify();
    }
  }

  pointerUp(button: number): void {
    if (this.drag?.button === button) {
      this.finishDrag();
      this.notify();
    }
  }

  pointerLeave(): void {
    if (this.hover) {
      this.hover = null;
      this.notify();
    }
  }

  /** 진행 중인 조작을 끝낸다. 획이면 실행 취소 기록에 남긴다. */
  private finishDrag(): void {
    const drag = this.drag;
    this.drag = null;
    if (drag?.kind === "paint") {
      this.lastPoint = drag.stroke.last;
      drag.stroke.finish();
    }
  }

  /** 캔버스 픽셀의 색을 집는다. 투명한 픽셀은 건너뛴다. */
  private pick(pos: PixelPos, slot: ColorSlot): void {
    const picked = this.document.image.get(pos);
    if (picked && picked.a > 0 && !colorsEqual(picked, this.color(slot))) {
      this.setColor(slot, picked);
    }
  }

  get panning(): boolean {
    return this.drag?.kind === "pan";
  }

  get canUndo(): boolean {
    return this.document.canUndo();
  }

  get canRedo(): boolean {
    return this.document.canRedo();
  }

  // ---- 키보드 ----

  /** 처리했으면 `true`. 호출한 쪽이 브라우저 기본 동작을 막는다. */
  keyDown(key: KeyInput): boolean {
    if (key.code === "Space" && !key.ctrl && !key.alt) {
      if (!this.spaceHeld) {
        this.spaceHeld = true;
        this.notify();
      }
      return true;
    }
    const command = commandForKey(key);
    if (!command) {
      return false;
    }
    this.run(command);
    return true;
  }

  keyUp(code: string): void {
    if (code === "Space" && this.spaceHeld) {
      this.spaceHeld = false;
      this.notify();
    }
  }

  run(command: Command): void {
    switch (command.kind) {
      case "undo":
        return this.undo();
      case "redo":
        return this.redo();
      case "zoomStep":
        return this.zoomAtCenter(command.steps);
      case "zoomTo": {
        const layout = this.currentLayout();
        this.viewport.setZoom(command.zoom, layout.center(), layout);
        return this.notify();
      }
      case "fit":
        return this.fitToArea();
      case "toggleGrid":
        return this.toggleGrid();
      case "tool":
        return this.setTool(command.tool);
    }
    // 파일 명령은 획 도중이나 다른 파일 작업 중에는 받지 않는다.
    if (this.drag || this.busy) {
      return;
    }
    switch (command.kind) {
      case "newSprite":
        return this.openNewSprite();
      case "open":
        return void this.open();
      case "save":
        return void this.save(false);
      case "saveAs":
        return void this.save(true);
    }
  }

  // ---- 파일 ----

  get displayName(): string {
    return this.path ? platform.fileName(this.path) : "Untitled";
  }

  get modified(): boolean {
    return this.document.isModified();
  }

  openNewSprite(): void {
    this.newSpriteOpen = true;
    this.notify();
  }

  closeNewSprite(): void {
    this.newSpriteOpen = false;
    this.notify();
  }

  /** New Sprite 확인. 크기가 틀리면 `false`를 돌려주고 창을 그대로 둔다. */
  async createSprite(width: number, height: number): Promise<boolean> {
    if (!isValidSize(width, height)) {
      return false;
    }
    this.closeNewSprite();
    await this.withBusy(async () => {
      if (await this.confirmDiscard()) {
        this.replaceDocument(Document.blank(width, height), null);
      }
    });
    return true;
  }

  async open(): Promise<void> {
    await this.withBusy(async () => {
      if (!(await this.confirmDiscard())) {
        return;
      }
      const path = await platform.chooseOpenPath();
      if (!path) {
        return;
      }
      try {
        const image = await platform.loadImage(path);
        this.replaceDocument(new Document(image), path);
      } catch (error) {
        await platform.showError("Could not open", `${path}\n${error}`);
      }
    });
  }

  /** 저장한다. 경로가 없거나 `askPath`면 위치를 묻는다. 저장했으면 `true`. */
  save(askPath: boolean): Promise<boolean> {
    return this.withBusy(() => this.saveNow(askPath));
  }

  /** 창 닫기 요청. 저장하지 않은 변경이 있으면 먼저 묻는다. */
  async shouldClose(): Promise<boolean> {
    if (this.busy) {
      return false;
    }
    return this.withBusy(() => this.confirmDiscard());
  }

  private async saveNow(askPath: boolean): Promise<boolean> {
    const path =
      !askPath && this.path
        ? this.path
        : await platform.chooseSavePath(this.path);
    if (!path) {
      return false;
    }
    try {
      await platform.savePng(path, this.document.image);
    } catch (error) {
      await platform.showError("Could not save", `${path}\n${error}`);
      return false;
    }
    this.document.markSaved();
    this.path = path;
    this.notify();
    return true;
  }

  /** 저장하지 않은 변경이 있으면 저장할지 묻는다. 계속해도 되면 `true`. */
  private async confirmDiscard(): Promise<boolean> {
    if (!this.document.isModified()) {
      return true;
    }
    switch (await platform.askSaveChanges(this.displayName)) {
      case "save":
        return this.saveNow(false);
      case "discard":
        return true;
      case "cancel":
        return false;
    }
  }

  private async withBusy<T>(task: () => Promise<T>): Promise<T> {
    this.busy = true;
    try {
      return await task();
    } finally {
      this.busy = false;
    }
  }

  /** 문서를 통째로 바꾼다. 새로 만들기와 열기가 쓴다. */
  private replaceDocument(document: Document, path: string | null): void {
    this.stopStress();
    this.drag = null;
    this.lastPoint = null;
    this.hover = null;
    this.document = document;
    this.path = path;
    this.stats.reset();
    this.fitToArea();
    this.notify();
  }

  private updateTitle(): void {
    const title = `${this.displayName}${this.modified ? "*" : ""} - ${APP_TITLE}`;
    if (title !== this.title) {
      this.title = title;
      void platform.setWindowTitle(title);
    }
  }
}

function buttonBit(button: number): number {
  // `button`(0 왼쪽, 1 가운데, 2 오른쪽)과 `buttons` 비트(1 왼쪽, 2 오른쪽, 4 가운데)는 순서가 다르다.
  return button === MouseButton.Left ? 1 : button === MouseButton.Right ? 2 : 4;
}

function sameHover(a: PixelPos | null, b: PixelPos | null): boolean {
  return a === b || (a !== null && b !== null && samePos(a, b));
}

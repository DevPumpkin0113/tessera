/** 편집기 상태와 조작. 화면(React)은 이 상태를 읽고, 입력은 여기 메서드로 넘긴다. */

import {
  BLACK,
  type Brush,
  brushMask,
  clampBrushSize,
  clearPixels,
  colorsEqual,
  compositeFrame,
  compositePixel,
  constrainLine,
  constrainSquare,
  copyPixels,
  Document,
  documentFromSprite,
  ellipsePoints,
  type FloatingPixels,
  isValidSize,
  linePoints,
  Mask,
  type MaskMode,
  type PixelPos,
  type PixelRect,
  rectanglePoints,
  type Rgba,
  sameColorRegion,
  stampPoints,
  samePos,
  spriteFromDocument,
  stampPixels,
  Stroke,
  WHITE,
  toHex,
  TRANSPARENT,
} from "../core";
import { type CommandId, COMMANDS, ZOOM_PRESETS } from "./commands";
import { DEFAULT_BINDINGS, type KeyInput, Keymap } from "./keymap";
import { MAX_PALETTE_COLORS, Palette } from "./palette";
import * as platform from "./platform";
import { CanvasRenderer, type Overlay } from "./renderer";
import {
  type AppSettings,
  defaultSettings,
  parseSettings,
  type RegionSettings,
  RIGHT_CLICK_MODES,
  type RightClickMode,
  serializeSettings,
  type ToolSettings,
} from "./settings";
import { FrameStats } from "./stats";
import { noiseImage, StressDriver } from "./stress";
import { renderText } from "./text";
import {
  isBrushTool,
  isSelectionTool,
  type ShapeToolId,
  TOOL_IDS,
  type ToolId,
} from "./tools";
import {
  type CanvasLayout,
  type Point,
  type ViewArea,
  Viewport,
} from "./viewport";

const DEFAULT_CANVAS_SIZE = 32;
const DEFAULT_ZOOM = 16;
/** `--bench`에서 자동 획을 그리며 재는 시간. */
const BENCH_DURATION_MS = 5000;
/** 어니언 스킨으로 앞뒤 프레임을 비쳐 그리는 불투명도. */
const ONION_OPACITY = 0.3;
/** 상태 막대 알림이 떠 있는 시간. */
const NOTICE_DURATION_MS = 2500;
/** 설정을 바꾼 뒤 저장할 때까지 기다리는 시간. */
const SETTINGS_SAVE_DELAY_MS = 300;
const APP_TITLE = import.meta.env.DEV ? "tessera (dev)" : "tessera";

export interface Notice {
  id: number;
  text: string;
  /** 함께 반짝일 팔레트 칸. */
  paletteIndex: number | null;
  /** 바라던 일이 일어나지 않았음을 알리는 알림(중복, 가득 참). */
  warning: boolean;
}

export type ColorSlot = "foreground" | "background";

/** `PointerEvent.button` 값. */
export const MouseButton = { Left: 0, Middle: 1, Right: 2 } as const;

export interface PointerInput {
  readonly point: Point;
  readonly button: number;
  readonly shift: boolean;
  readonly alt: boolean;
}

/** 선택 영역을 옮기거나 붙여 넣는 중인 픽셀. 내려놓기 전까지 문서의 편집 묶음이 열려 있다. */
interface Floating {
  pixels: FloatingPixels;
  /** 처음 위치의 선택 영역. */
  readonly baseMask: Mask;
  readonly originX: number;
  readonly originY: number;
  /** 놓기를 취소하면 돌아갈 선택 영역. */
  readonly previousSelection: Mask | null;
}

/** 마우스를 누른 채 진행 중인 조작. */
type Drag =
  | { kind: "paint"; stroke: Stroke; button: number }
  | { kind: "pick"; slot: ColorSlot; button: number }
  | { kind: "pan"; last: Point; button: number }
  | {
      kind: "shape";
      tool: ShapeToolId;
      start: PixelPos;
      color: Rgba;
      button: number;
    }
  | {
      kind: "selectRect";
      start: PixelPos;
      end: PixelPos;
      mode: MaskMode;
      button: number;
    }
  | { kind: "lasso"; points: PixelPos[]; mode: MaskMode; button: number }
  | { kind: "move"; start: PixelPos; button: number };

export class Editor {
  document: Document;
  /** 문서 파일 위치. 아직 저장하지 않았으면 `null`. */
  path: string | null = null;
  readonly viewport: Viewport;
  tool: ToolId = "pencil";
  foreground: Rgba = BLACK;
  background: Rgba = WHITE;
  /** 색 선택기가 바꾸는 색. */
  editingSlot: ColorSlot = "foreground";
  readonly palette = new Palette();
  keymap = new Keymap(DEFAULT_BINDINGS);
  showGrid = true;
  onionSkin = false;
  playing = false;
  hover: PixelPos | null = null;
  /** Space를 누르고 있으면 왼쪽 드래그가 화면 이동이 된다. */
  spaceHeld = false;
  newSpriteOpen = false;
  readonly stats = new FrameStats();
  stress: StressDriver | null = null;

  private floating: Floating | null = null;
  private clipboard: FloatingPixels | null = null;
  private drag: Drag | null = null;
  /** 마지막 획이 끝난 점. Shift+클릭 직선의 시작점이다. */
  private lastPoint: PixelPos | null = null;
  /** 파일 대화상자처럼 끝날 때까지 다른 파일 명령을 받지 않는 작업. */
  private busy = false;
  /** 잠깐 보여 줄 알림. `id`가 바뀌면 같은 문구라도 다시 보인다(반짝임을 다시 튼다). */
  notice: Notice | null = null;
  /** 저장한 뒤 팔레트를 바꿨는지. */
  private paletteChanged = false;
  private area: ViewArea | null = null;
  private context: CanvasRenderingContext2D | null = null;
  private readonly renderer = new CanvasRenderer();
  private frameRequested = false;
  private playTimer: ReturnType<typeof setTimeout> | null = null;
  private noticeTimer: ReturnType<typeof setTimeout> | null = null;
  private settingsSaveTimer: ReturnType<typeof setTimeout> | null = null;
  private benchStarted: number | null = null;
  private bench = false;
  private title = "";
  private version = 0;
  private readonly listeners = new Set<() => void>();

  constructor(options: platform.StartupOptions) {
    const size = options.canvasSize ?? DEFAULT_CANVAS_SIZE;
    this.document = options.noise
      ? Document.fromImage(noiseImage(size, size, this.palette.colors))
      : Document.blank(size, size);
    this.viewport = new Viewport(options.zoom ?? DEFAULT_ZOOM);
    if (options.bench) {
      this.bench = true;
      this.stress = new StressDriver(this.palette.colors);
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

  // ---- 단축키 설정 ----

  /** 사용자 단축키 파일을 읽어 기본값에 덮어쓴다. 문제가 있으면 오류 창으로 알린다. */
  async loadKeymap(): Promise<void> {
    let file: platform.ConfigFile;
    try {
      file = await platform.readConfigFile("keymap.json");
    } catch (error) {
      await platform.showError("Could not read keymap", String(error));
      return;
    }
    this.keymapPath = file.path;
    if (file.contents === null) {
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(file.contents);
    } catch (error) {
      await platform.showError(
        "Could not read keymap",
        `${file.path}\n${error}`,
      );
      return;
    }
    const { keymap, problems } = Keymap.withOverrides(DEFAULT_BINDINGS, parsed);
    this.keymap = keymap;
    this.notify();
    if (problems.length > 0) {
      await platform.showError(
        "Some keymap entries were skipped",
        `${file.path}\n\n${problems.join("\n")}`,
      );
    }
  }

  /** 단축키 설정 파일 위치. 읽기 전이면 `null`. */
  keymapPath: string | null = null;

  // ---- 사용자 설정 ----

  /** 화면에서 바꾸는 설정. 바꾸면 바로 `settings.json`에 저장한다. */
  readonly appSettings: AppSettings = defaultSettings();

  /** 설정 파일을 읽는다. 없으면 기본값을 쓰고, 문제가 있으면 오류 창으로 알린다. */
  async loadSettings(): Promise<void> {
    let file: platform.ConfigFile;
    try {
      file = await platform.readConfigFile("settings.json");
    } catch (error) {
      await platform.showError("Could not read settings", String(error));
      return;
    }
    if (file.contents === null) {
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(file.contents);
    } catch (error) {
      await platform.showError(
        "Could not read settings",
        `${file.path}\n${error}`,
      );
      return;
    }
    const { settings, problems } = parseSettings(parsed);
    Object.assign(this.appSettings, settings);
    this.notify();
    if (problems.length > 0) {
      await platform.showError(
        "Some settings were skipped",
        `${file.path}\n\n${problems.join("\n")}`,
      );
    }
  }

  setRightClickMode(mode: RightClickMode): void {
    if (this.appSettings.rightClick === mode) return;
    this.appSettings.rightClick = mode;
    this.notify();
    this.scheduleSettingsSave();
  }

  /** 글자 입력처럼 연달아 바뀌는 값은 잠깐 모았다가 한 번에 저장한다. */
  private scheduleSettingsSave(): void {
    if (this.settingsSaveTimer !== null) clearTimeout(this.settingsSaveTimer);
    this.settingsSaveTimer = setTimeout(() => {
      this.settingsSaveTimer = null;
      void this.saveSettings();
    }, SETTINGS_SAVE_DELAY_MS);
  }

  private async saveSettings(): Promise<void> {
    try {
      await platform.writeConfigFile(
        "settings.json",
        serializeSettings(this.appSettings),
      );
    } catch (error) {
      await platform.showError("Could not save settings", String(error));
    }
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
      {
        showGrid: this.showGrid,
        onionOpacity: this.onionSkin && !this.playing ? ONION_OPACITY : 0,
        floating: this.floating?.pixels ?? null,
        selection: this.selectionOverlay(),
        overlay: this.dragOverlay(),
      },
    );
    this.stats.record(started, performance.now(), work);
    if (this.stress) {
      this.advanceBench(started);
      this.requestFrame();
    }
  }

  private selectionOverlay(): { mask: Mask; dx: number; dy: number } | null {
    const floating = this.floating;
    if (floating) {
      return {
        mask: floating.baseMask,
        dx: floating.pixels.x - floating.originX,
        dy: floating.pixels.y - floating.originY,
      };
    }
    return this.document.selection
      ? { mask: this.document.selection, dx: 0, dy: 0 }
      : null;
  }

  private dragOverlay(): Overlay | null {
    const drag = this.drag;
    if (drag?.kind === "selectRect") {
      return { kind: "rect", rect: rectBetween(drag.start, drag.end) };
    }
    if (drag?.kind === "lasso") {
      return { kind: "path", points: drag.points };
    }
    return this.brushOverlay();
  }

  /** 마우스 아래에 붓 모양 외곽선. 1픽셀 붓은 십자선 커서로 충분해서 그리지 않는다. */
  private brushOverlay(): Overlay | null {
    const hover = this.hover;
    const tool = this.tool;
    if (!hover || this.spaceHeld || this.drag?.kind === "pan") return null;
    if (!isBrushTool(tool)) return null;
    const brush = this.brushFor(tool);
    if (brush.size <= 1) return null;
    const { mask, origin } = brushMask(brush);
    return {
      kind: "mask",
      mask,
      dx: hover.x + origin.x,
      dy: hover.y + origin.y,
    };
  }

  // ---- 붓 ----

  /** 도구가 쓰는 붓. 지우개만 따로 갖고, 나머지 붓 도구는 같은 붓을 쓴다. */
  brushFor(tool: ToolId): Brush {
    return tool === "eraser" ? this.settings.eraserBrush : this.settings.brush;
  }

  setBrush(tool: ToolId, change: Partial<Brush>): void {
    const key = tool === "eraser" ? "eraserBrush" : "brush";
    const current = this.settings[key];
    const next: Brush = {
      size: clampBrushSize(change.size ?? current.size),
      shape: change.shape ?? current.shape,
    };
    this.updateSettings({ [key]: next });
  }

  /** 지금 도구의 붓 크기를 한 단계 키우거나 줄인다. 붓을 쓰지 않는 도구면 아무 일도 하지 않는다. */
  stepBrushSize(direction: 1 | -1): void {
    if (!isBrushTool(this.tool)) return;
    const size = this.brushFor(this.tool).size;
    this.setBrush(this.tool, { size: size + direction });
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
      this.prepareEdit();
      this.stress = new StressDriver(this.palette.colors);
      this.stats.reset();
    }
    this.notify();
  }

  private stopStress(): void {
    this.stress?.finish();
    this.stress = null;
  }

  // ---- 색 ----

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

  setEditingSlot(slot: ColorSlot): void {
    this.editingSlot = slot;
    this.notify();
  }

  swapColors(): void {
    [this.foreground, this.background] = [this.background, this.foreground];
    this.notify();
  }

  /** 팔레트 칸을 눌렀다. 그 칸을 고르고 색을 가져온다. */
  pickPaletteColor(index: number, slot: ColorSlot): void {
    const color = this.palette.colors[index];
    if (!color) {
      return;
    }
    this.palette.select(index);
    this.setColor(slot, color);
  }

  /** 지금 색을 팔레트에 넣는다. 이미 있거나 꽉 찼으면 넣지 않고 알림으로 알린다. */
  addColorToPalette(): void {
    const color = this.color(this.editingSlot);
    const result = this.palette.add(color);
    switch (result.kind) {
      case "added":
        this.paletteChanged = true;
        this.showNotice(`Added ${toHex(color)} to palette #${result.index}`, {
          paletteIndex: result.index,
        });
        break;
      case "exists":
        this.showNotice(
          `${toHex(color)} is already in the palette (#${result.index})`,
          { paletteIndex: result.index, warning: true },
        );
        break;
      case "full":
        this.showNotice(`Palette is full (${MAX_PALETTE_COLORS} colors)`, {
          warning: true,
        });
        break;
    }
  }

  /** 상태 막대에 잠깐 알림을 띄운다. 팔레트 칸을 주면 그 칸도 반짝인다. */
  showNotice(
    text: string,
    options: { paletteIndex?: number; warning?: boolean } = {},
  ): void {
    if (this.noticeTimer !== null) clearTimeout(this.noticeTimer);
    this.notice = {
      id: (this.notice?.id ?? 0) + 1,
      text,
      paletteIndex: options.paletteIndex ?? null,
      warning: options.warning ?? false,
    };
    this.noticeTimer = setTimeout(() => {
      this.notice = null;
      this.noticeTimer = null;
      this.notify();
    }, NOTICE_DURATION_MS);
    this.notify();
  }

  removePaletteColor(): void {
    this.paletteChanged ||= this.palette.selected !== null;
    this.palette.removeSelected();
    this.notify();
  }

  /** 고른 팔레트 칸을 지금 색으로 바꾼다. */
  replacePaletteColor(): void {
    this.paletteChanged ||= this.palette.selected !== null;
    this.palette.replaceSelected(this.color(this.editingSlot));
    this.notify();
  }

  // ---- 도구 ----

  setTool(tool: ToolId): void {
    if (!isSelectionTool(tool)) {
      this.commitFloating();
    }
    this.tool = tool;
    this.notify();
  }

  /** 도구 옵션. 사용자 설정의 일부라 바꾸면 저장된다. */
  get settings(): ToolSettings {
    return this.appSettings.tools;
  }

  updateSettings(change: Partial<ToolSettings>): void {
    Object.assign(this.appSettings.tools, change);
    this.notify();
    this.scheduleSettingsSave();
  }

  toggleGrid(): void {
    this.showGrid = !this.showGrid;
    this.notify();
  }

  toggleOnionSkin(): void {
    this.onionSkin = !this.onionSkin;
    this.document.markAllDirty();
    this.notify();
  }

  // ---- 확대·이동 ----

  zoomAtCenter(steps: number): void {
    const layout = this.currentLayout();
    this.viewport.stepZoom(steps, layout.center(), layout);
    this.notify();
  }

  zoomTo(zoom: number): void {
    const layout = this.currentLayout();
    this.viewport.setZoom(zoom, layout.center(), layout);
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
    this.prepareEdit();
    if (this.document.undo()) {
      this.notify();
    }
  }

  redo(): void {
    this.prepareEdit();
    if (this.document.redo()) {
      this.notify();
    }
  }

  get canUndo(): boolean {
    return this.floating !== null || this.document.canUndo();
  }

  get canRedo(): boolean {
    return this.floating === null && this.document.canRedo();
  }

  // ---- 선택 영역·클립보드 ----

  get hasSelection(): boolean {
    return this.floating !== null || this.document.selection !== null;
  }

  get hasFloating(): boolean {
    return this.floating !== null;
  }

  selectAll(): void {
    this.prepareEdit();
    this.document.selection = Mask.rect(
      this.document.width,
      this.document.height,
      {
        x: 0,
        y: 0,
        width: this.document.width,
        height: this.document.height,
      },
    );
    this.notify();
  }

  deselect(): void {
    this.prepareEdit();
    this.document.selection = null;
    this.notify();
  }

  copy(): void {
    if (this.floating) {
      this.clipboard = {
        ...this.floating.pixels,
        image: this.floating.pixels.image.clone(),
      };
      return;
    }
    this.clipboard =
      copyPixels(this.document, this.selectionOrAll()) ?? this.clipboard;
  }

  cut(): void {
    this.copy();
    this.deleteSelection();
  }

  /** 클립보드 그림을 원래 자리에 떠 있는 픽셀로 붙여 넣는다. 사각형 선택 도구로 바꿔 바로 옮길 수 있게 한다. */
  paste(): void {
    const clipboard = this.clipboard;
    if (!clipboard) {
      return;
    }
    this.prepareEdit();
    this.startFloating({ ...clipboard, image: clipboard.image.clone() });
    this.tool = "select";
    this.notify();
  }

  /** 선택 영역(없으면 셀 전체)을 지운다. 떠 있는 픽셀은 버린다. */
  deleteSelection(): void {
    if (this.floating) {
      // 옮기던 픽셀은 원래 자리에서 이미 지웠으므로 묶음을 닫기만 하면 버려진다.
      this.document.selection = null;
      this.floating = null;
      this.document.endEdit();
      this.document.markAllDirty();
      this.notify();
      return;
    }
    this.prepareEdit();
    this.document.beginEdit();
    clearPixels(this.document, this.selectionOrAll());
    this.document.endEdit();
    this.notify();
  }

  /** 떠 있는 픽셀을 지금 자리에 내려놓는다. */
  commitFloating(): void {
    const floating = this.floating;
    if (!floating) {
      return;
    }
    this.floating = null;
    stampPixels(this.document, floating.pixels);
    this.document.endEdit();
    this.document.selection = floating.baseMask.translated(
      floating.pixels.x - floating.originX,
      floating.pixels.y - floating.originY,
    );
    this.document.markAllDirty();
    this.notify();
  }

  /** 떠 있는 픽셀을 버리고 원래대로 돌린다. */
  cancelFloating(): void {
    const floating = this.floating;
    if (!floating) {
      return;
    }
    this.floating = null;
    this.document.revertPending();
    this.document.endEdit();
    this.document.selection = floating.previousSelection;
    this.document.markAllDirty();
    this.notify();
  }

  private selectionOrAll(): Mask {
    return (
      this.document.selection ??
      Mask.rect(this.document.width, this.document.height, {
        x: 0,
        y: 0,
        width: this.document.width,
        height: this.document.height,
      })
    );
  }

  /** 선택 영역의 픽셀을 떼어 내 떠 있게 한다. 옮길 것이 없으면 `false`. */
  private liftSelection(): boolean {
    const selection = this.document.selection;
    if (!selection) {
      return false;
    }
    const pixels = copyPixels(this.document, selection);
    if (!pixels) {
      return false;
    }
    this.document.beginEdit();
    clearPixels(this.document, selection);
    this.floating = {
      pixels,
      baseMask: selection,
      originX: pixels.x,
      originY: pixels.y,
      previousSelection: selection,
    };
    return true;
  }

  /** 붙여 넣기·텍스트처럼 새 픽셀을 떠 있게 한다. */
  private startFloating(pixels: FloatingPixels): void {
    const previousSelection = this.document.selection;
    const baseMask = Mask.rect(this.document.width, this.document.height, {
      x: pixels.x,
      y: pixels.y,
      width: pixels.image.width,
      height: pixels.image.height,
    });
    this.document.beginEdit();
    this.document.selection = baseMask;
    this.floating = {
      pixels,
      baseMask,
      originX: pixels.x,
      originY: pixels.y,
      previousSelection,
    };
    this.document.markAllDirty();
  }

  private moveFloating(dx: number, dy: number): void {
    const floating = this.floating;
    if (!floating) {
      return;
    }
    floating.pixels = {
      ...floating.pixels,
      x: floating.originX + dx,
      y: floating.originY + dy,
    };
    this.document.markAllDirty();
  }

  private isInsideSelection(pos: PixelPos): boolean {
    const floating = this.floating;
    if (floating) {
      return floating.baseMask.has(
        pos.x - (floating.pixels.x - floating.originX),
        pos.y - (floating.pixels.y - floating.originY),
      );
    }
    return this.document.selection?.has(pos.x, pos.y) ?? false;
  }

  // ---- 레이어 ----

  selectLayer(index: number): void {
    this.prepareEdit();
    this.document.selectLayer(index);
    this.notify();
  }

  addLayer(): void {
    this.prepareEdit();
    this.document.addLayer();
    this.notify();
  }

  duplicateLayer(): void {
    this.prepareEdit();
    this.document.duplicateLayer();
    this.notify();
  }

  deleteLayer(): void {
    this.prepareEdit();
    this.document.deleteLayer();
    this.notify();
  }

  moveLayer(delta: number): void {
    this.prepareEdit();
    this.document.moveLayer(delta);
    this.notify();
  }

  renameLayer(index: number, name: string): void {
    this.prepareEdit();
    this.document.renameLayer(index, name);
    this.notify();
  }

  setLayerVisible(index: number, visible: boolean): void {
    this.document.setLayerVisible(index, visible);
    this.notify();
  }

  // ---- 프레임 ----

  selectFrame(index: number): void {
    this.prepareEdit();
    this.document.selectFrame(index);
    this.notify();
  }

  addFrame(): void {
    this.prepareEdit();
    this.document.addFrame();
    this.notify();
  }

  duplicateFrame(): void {
    this.prepareEdit();
    this.document.duplicateFrame();
    this.notify();
  }

  deleteFrame(): void {
    this.prepareEdit();
    this.document.deleteFrame();
    this.notify();
  }

  setFrameDuration(index: number, duration: number): void {
    this.prepareEdit();
    this.document.setFrameDuration(index, duration);
    this.notify();
  }

  /** 재생과 멈춤을 바꾼다. 프레임이 하나면 재생하지 않는다. */
  togglePlay(): void {
    if (this.playing) {
      this.stopPlayback();
      return;
    }
    if (this.document.frames.length < 2) {
      return;
    }
    this.prepareEdit();
    this.playing = true;
    this.scheduleNextFrame();
    this.document.markAllDirty();
    this.notify();
  }

  private scheduleNextFrame(): void {
    const duration = this.document.frames[this.document.activeFrame].duration;
    this.playTimer = setTimeout(() => {
      if (!this.playing) {
        return;
      }
      const next =
        (this.document.activeFrame + 1) % this.document.frames.length;
      this.document.selectFrame(next);
      this.notify();
      this.scheduleNextFrame();
    }, duration);
  }

  private stopPlayback(): void {
    if (!this.playing) {
      return;
    }
    this.playing = false;
    if (this.playTimer !== null) {
      clearTimeout(this.playTimer);
      this.playTimer = null;
    }
    this.document.markAllDirty();
    this.notify();
  }

  /** 문서를 바꾸는 조작 전에 부른다. 재생을 멈추고 떠 있는 픽셀을 내려놓는다. */
  private prepareEdit(): void {
    this.stopPlayback();
    this.commitFloating();
  }

  // ---- 마우스 ----

  pointerDown(input: PointerInput): void {
    if (this.drag) {
      return;
    }
    this.stopPlayback();
    const layout = this.currentLayout();
    const pos = layout.pixelAt(input.point);
    const { button } = input;
    const panning =
      button === MouseButton.Middle ||
      (button === MouseButton.Left &&
        (this.spaceHeld || this.tool === "hand")) ||
      (button === MouseButton.Right && this.appSettings.rightClick === "pan");
    if (panning) {
      this.drag = { kind: "pan", last: input.point, button };
    } else if (button === MouseButton.Left || button === MouseButton.Right) {
      this.drag = this.startToolDrag(pos, input);
    }
    this.notify();
  }

  private startToolDrag(pos: PixelPos, input: PointerInput): Drag | null {
    const { button } = input;
    const slot: ColorSlot =
      button === MouseButton.Left ? "foreground" : "background";
    const tool = this.tool;

    if (isSelectionTool(tool)) {
      return this.startSelectionDrag(tool, pos, input);
    }
    this.commitFloating();
    // 그리는 도구에서 Alt를 누르고 있는 동안은 스포이트.
    if (tool === "eyedropper" || input.alt) {
      this.pick(pos, slot);
      return { kind: "pick", slot, button };
    }
    const color = this.color(slot);
    // 설정이 "지우기"면 그리는 도구의 오른쪽 버튼은 어느 도구든 지우개 획이다.
    if (
      button === MouseButton.Right &&
      this.appSettings.rightClick === "erase" &&
      tool !== "hand"
    ) {
      return this.beginPaint("eraser", color, pos, input);
    }
    switch (tool) {
      case "pencil":
      case "eraser":
        return this.beginPaint(tool, color, pos, input);
      case "fill":
        this.fill(pos, color);
        return null;
      case "text":
        this.placeText(pos, color);
        return null;
      case "line":
      case "rectangle":
      case "ellipse":
        this.document.beginEdit();
        this.drawShape(tool, pos, pos, color, input.shift);
        return { kind: "shape", tool, start: pos, color, button };
      case "hand":
        return null;
    }
  }

  /** 연필·지우개 획을 시작한다. Shift면 마지막 점에서 직선으로 잇는다. */
  private beginPaint(
    tool: "pencil" | "eraser",
    color: Rgba,
    pos: PixelPos,
    input: PointerInput,
  ): Drag {
    const brush = this.brushFor(tool);
    const { ink } = this.settings;
    const from = input.shift ? this.lastPoint : null;
    const stroke = from
      ? Stroke.beginLine(this.document, tool, color, from, pos, { brush, ink })
      : Stroke.begin(this.document, tool, color, pos, {
          brush,
          ink,
          pixelPerfect: this.settings.pixelPerfect,
        });
    return { kind: "paint", stroke, button: input.button };
  }

  private startSelectionDrag(
    tool: "select" | "lasso" | "magicWand",
    pos: PixelPos,
    input: PointerInput,
  ): Drag | null {
    const { button } = input;
    const mode: MaskMode = input.shift
      ? "add"
      : input.alt
        ? "subtract"
        : "replace";
    // 선택 영역 안을 끌면 픽셀을 옮긴다.
    if (
      button === MouseButton.Left &&
      mode === "replace" &&
      this.isInsideSelection(pos)
    ) {
      if (this.floating || this.liftSelection()) {
        return { kind: "move", start: pos, button };
      }
    }
    this.commitFloating();
    if (button !== MouseButton.Left) {
      return null;
    }
    switch (tool) {
      case "select":
        return { kind: "selectRect", start: pos, end: pos, mode, button };
      case "lasso":
        return { kind: "lasso", points: [pos], mode, button };
      case "magicWand": {
        const region = this.regionAt(pos, this.settings.wand);
        this.applySelection(region, mode);
        return null;
      }
    }
  }

  /** `buttons`는 `PointerEvent.buttons`(누르고 있는 버튼들의 비트). */
  pointerMove(point: Point, buttons: number, shift: boolean): void {
    const layout = this.currentLayout();
    const pos = layout.pixelAt(point);
    const drag = this.drag;

    // 버튼을 뗀 이벤트를 놓쳤으면 여기서 끝낸다.
    if (drag && (buttons & buttonBit(drag.button)) === 0) {
      this.finishDrag();
      this.notify();
    } else if (drag) {
      this.continueDrag(drag, point, pos, shift, layout);
    }

    const hover = this.document.contains(pos) ? pos : null;
    if (!sameHover(hover, this.hover)) {
      this.hover = hover;
      this.notify();
    }
  }

  private continueDrag(
    drag: Drag,
    point: Point,
    pos: PixelPos,
    shift: boolean,
    layout: CanvasLayout,
  ): void {
    switch (drag.kind) {
      case "pan":
        this.viewport.panBy(
          point.x - drag.last.x,
          point.y - drag.last.y,
          layout.area.scale,
        );
        drag.last = point;
        return this.notify();
      case "paint":
        drag.stroke.moveTo(pos);
        return this.requestFrame();
      case "pick":
        return this.pick(pos, drag.slot);
      case "shape":
        this.document.revertPending();
        this.drawShape(drag.tool, drag.start, pos, drag.color, shift);
        return this.requestFrame();
      case "selectRect":
        if (!samePos(drag.end, pos)) {
          drag.end = pos;
          this.requestFrame();
        }
        return;
      case "lasso":
        if (!samePos(drag.points.at(-1)!, pos)) {
          drag.points.push(pos);
          this.requestFrame();
        }
        return;
      case "move":
        this.moveFloating(pos.x - drag.start.x, pos.y - drag.start.y);
        return this.notify();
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

  /** 진행 중인 조작을 끝낸다. 그리기면 실행 취소 기록에 남긴다. */
  private finishDrag(): void {
    const drag = this.drag;
    this.drag = null;
    switch (drag?.kind) {
      case "paint":
        this.lastPoint = drag.stroke.last;
        drag.stroke.finish();
        return;
      case "shape":
        this.document.endEdit();
        return;
      case "selectRect":
        // 끌지 않고 누르기만 했으면 선택을 푼다.
        if (samePos(drag.start, drag.end) && drag.mode === "replace") {
          this.document.selection = null;
        } else {
          this.applySelection(
            Mask.rect(
              this.document.width,
              this.document.height,
              rectBetween(drag.start, drag.end),
            ),
            drag.mode,
          );
        }
        return;
      case "lasso":
        if (drag.points.length < 2 && drag.mode === "replace") {
          this.document.selection = null;
        } else {
          this.applySelection(
            Mask.polygon(
              this.document.width,
              this.document.height,
              drag.points,
            ),
            drag.mode,
          );
        }
        return;
    }
  }

  /** 진행 중인 마우스 조작을 취소한다. 그리던 것은 되돌린다. */
  private cancelDrag(): boolean {
    const drag = this.drag;
    if (!drag) {
      return false;
    }
    this.drag = null;
    if (drag.kind === "paint" || drag.kind === "shape") {
      this.document.revertPending();
      this.document.endEdit();
    }
    return true;
  }

  private applySelection(mask: Mask, mode: MaskMode): void {
    const current = this.document.selection;
    const combined = current
      ? current.combine(mask, mode)
      : mode === "subtract"
        ? null
        : mask;
    this.document.selection = combined && !combined.isEmpty() ? combined : null;
  }

  private drawShape(
    tool: ShapeToolId,
    start: PixelPos,
    end: PixelPos,
    color: Rgba,
    constrain: boolean,
  ): void {
    const filled = this.settings.shapeFilled;
    const outline =
      tool === "line"
        ? linePoints(start, constrain ? constrainLine(start, end) : end)
        : (tool === "rectangle" ? rectanglePoints : ellipsePoints)(
            start,
            constrain ? constrainSquare(start, end) : end,
            filled,
          );
    // 채운 도형의 안쪽은 붓이 필요 없지만, 가장자리 두께를 맞추려면 붓을 찍어야 한다.
    // 안쪽에 찍어도 결과가 같으므로 점 전체에 찍는다.
    const points = stampPoints(outline, this.settings.brush);
    for (const point of points) {
      this.document.inkPixel(point, color, this.settings.ink);
    }
  }

  /** 채우기·자동 선택이 고르는 영역. 결과는 현재 레이어에 쓰지만 색은 설정에 따라 합친 그림에서 읽을 수 있다. */
  private regionAt(pos: PixelPos, options: RegionSettings): Mask {
    const document = this.document;
    const image =
      options.sample === "merged"
        ? compositeFrame(document, document.activeFrame)
        : document.activeCel();
    return sameColorRegion(image, document.width, document.height, pos, {
      contiguous: options.contiguous,
      tolerance: options.tolerance,
      connectivity: options.diagonal ? 8 : 4,
    });
  }

  private fill(pos: PixelPos, color: Rgba): void {
    if (!this.document.contains(pos)) {
      return;
    }
    const region = this.regionAt(pos, this.settings.fill);
    const bounds = region.bounds();
    if (!bounds) {
      return;
    }
    this.document.beginEdit();
    for (let y = bounds.y; y < bounds.y + bounds.height; y++) {
      for (let x = bounds.x; x < bounds.x + bounds.width; x++) {
        if (region.has(x, y)) {
          this.document.inkPixel({ x, y }, color, this.settings.ink);
        }
      }
    }
    this.document.endEdit();
  }

  /** 글자를 그림으로 만들어 누른 자리에 떠 있게 놓는다. 끌어서 옮긴 뒤 Enter로 내려놓는다. */
  private placeText(pos: PixelPos, color: Rgba): void {
    const image = renderText(
      this.settings.text,
      this.settings.textStyle,
      color,
    );
    if (!image) {
      return;
    }
    this.startFloating({ image, x: pos.x, y: pos.y });
    this.tool = "select";
  }

  /** 색을 집는다. 설정에 따라 보이는 그림이나 현재 레이어에서 읽고, 투명한 픽셀을 건너뛴다. */
  private pick(pos: PixelPos, slot: ColorSlot): void {
    const document = this.document;
    if (!document.contains(pos)) return;
    const { sample, pickTransparent } = this.settings.eyedropper;
    const picked =
      sample === "merged"
        ? compositePixel(document, document.activeFrame, pos)
        : (document.activeCel()?.get(pos) ?? TRANSPARENT);
    if (!picked || (picked.a === 0 && !pickTransparent)) return;
    if (!colorsEqual(picked, this.color(slot))) {
      this.setColor(slot, picked);
    }
  }

  get panning(): boolean {
    return this.drag?.kind === "pan";
  }

  get moving(): boolean {
    return this.drag?.kind === "move";
  }

  // ---- 키보드·명령 ----

  /** 처리했으면 `true`. 호출한 쪽이 브라우저 기본 동작을 막는다. */
  keyDown(key: KeyInput): boolean {
    if (key.code === "Space" && !key.ctrl && !key.alt) {
      if (!this.spaceHeld) {
        this.spaceHeld = true;
        this.notify();
      }
      return true;
    }
    const command = this.keymap.commandFor(key);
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

  /** 메뉴에 보일 상태. 켜고 끄는 명령은 `checked`, 지금 할 수 없는 명령은 `enabled: false`. */
  commandState(id: CommandId): { checked?: boolean; enabled: boolean } {
    const document = this.document;
    switch (id) {
      case "edit.undo":
        return { enabled: this.canUndo };
      case "edit.redo":
        return { enabled: this.canRedo };
      case "edit.paste":
        return { enabled: this.clipboard !== null };
      case "edit.deselect":
        return { enabled: this.hasSelection };
      case "edit.apply":
      case "edit.cancel":
        return { enabled: this.hasFloating };
      case "view.grid":
        return { checked: this.showGrid, enabled: true };
      case "view.onionSkin":
        return { checked: this.onionSkin, enabled: true };
      case "view.stress":
        return { checked: this.stress !== null, enabled: true };
      case "frame.play":
        return { checked: this.playing, enabled: document.frames.length > 1 };
      case "layer.delete":
        return { enabled: document.layers.length > 1 };
      case "layer.moveUp":
      case "layer.next":
        return { enabled: document.activeLayer < document.layers.length - 1 };
      case "layer.moveDown":
      case "layer.previous":
        return { enabled: document.activeLayer > 0 };
      case "frame.delete":
        return { enabled: document.frames.length > 1 };
      case "color.addToPalette":
        return { enabled: true };
      case "brush.bigger":
      case "brush.smaller":
        return { enabled: isBrushTool(this.tool) };
    }
    if (id.startsWith("tool.")) {
      return { checked: this.tool === id.slice("tool.".length), enabled: true };
    }
    if (id.startsWith("rightClick.")) {
      return {
        checked: this.appSettings.rightClick === id.slice("rightClick.".length),
        enabled: true,
      };
    }
    return { enabled: true };
  }

  run(id: CommandId): void {
    if (id.startsWith("tool.")) {
      const tool = id.slice("tool.".length) as ToolId;
      if (TOOL_IDS.includes(tool)) {
        this.setTool(tool);
      }
      return;
    }
    const zoom = ZOOM_PRESETS.find((z) => id === `view.zoom${z}`);
    if (zoom) {
      return this.zoomTo(zoom);
    }
    const rightClick = RIGHT_CLICK_MODES.find((m) => id === `rightClick.${m}`);
    if (rightClick) {
      return this.setRightClickMode(rightClick);
    }
    // 파일 명령은 획 도중이나 다른 파일 작업 중에는 받지 않는다.
    if (id.startsWith("file.") && (this.drag || this.busy)) {
      return;
    }
    // 마우스로 그리는 도중에는 문서를 바꾸는 다른 명령을 받지 않는다.
    if (
      this.drag &&
      !id.startsWith("view.") &&
      id !== "edit.cancel" &&
      !id.startsWith("color.")
    ) {
      return;
    }
    const handlers: Partial<Record<CommandId, () => void>> = {
      "file.new": () => this.openNewSprite(),
      "file.open": () => void this.open(),
      "file.save": () => void this.save(false),
      "file.saveAs": () => void this.save(true),
      "file.exportPng": () => void this.exportPng(),
      "file.exit": () => void platform.controlWindow("close"),
      "edit.undo": () => this.undo(),
      "edit.redo": () => this.redo(),
      "edit.cut": () => this.cut(),
      "edit.copy": () => this.copy(),
      "edit.paste": () => this.paste(),
      "edit.delete": () => this.deleteSelection(),
      "edit.selectAll": () => this.selectAll(),
      "edit.deselect": () => this.deselect(),
      "edit.apply": () => this.commitFloating(),
      "edit.cancel": () => {
        if (this.cancelDrag()) this.notify();
        else if (this.floating) this.cancelFloating();
        else this.stopPlayback();
      },
      "view.grid": () => this.toggleGrid(),
      "view.onionSkin": () => this.toggleOnionSkin(),
      "view.zoomIn": () => this.zoomAtCenter(1),
      "view.zoomOut": () => this.zoomAtCenter(-1),
      "view.fit": () => this.fitToArea(),
      "view.stress": () => this.toggleStress(),
      "color.swap": () => this.swapColors(),
      "color.addToPalette": () => this.addColorToPalette(),
      "brush.bigger": () => this.stepBrushSize(1),
      "brush.smaller": () => this.stepBrushSize(-1),
      "layer.new": () => this.addLayer(),
      "layer.duplicate": () => this.duplicateLayer(),
      "layer.delete": () => this.deleteLayer(),
      "layer.moveUp": () => this.moveLayer(1),
      "layer.moveDown": () => this.moveLayer(-1),
      "layer.toggleVisible": () =>
        this.setLayerVisible(
          this.document.activeLayer,
          !this.document.layer.visible,
        ),
      "layer.previous": () => this.selectLayer(this.document.activeLayer - 1),
      "layer.next": () => this.selectLayer(this.document.activeLayer + 1),
      "frame.new": () => this.addFrame(),
      "frame.duplicate": () => this.duplicateFrame(),
      "frame.delete": () => this.deleteFrame(),
      "frame.previous": () =>
        this.selectFrame(
          (this.document.activeFrame - 1 + this.document.frames.length) %
            this.document.frames.length,
        ),
      "frame.next": () =>
        this.selectFrame(
          (this.document.activeFrame + 1) % this.document.frames.length,
        ),
      "frame.play": () => this.togglePlay(),
    };
    const handler = handlers[id];
    if (handler) {
      handler();
    } else {
      console.warn(`No handler for command ${id} (${COMMANDS[id].label})`);
    }
  }

  // ---- 파일 ----

  get displayName(): string {
    return this.path ? platform.fileName(this.path) : "Untitled";
  }

  /** 문서나 팔레트를 저장한 뒤 바꿨는지. 팔레트 편집은 실행 취소 기록에 없어 따로 센다. */
  get modified(): boolean {
    return this.document.isModified() || this.paletteChanged;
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
      let warnings: string[] = [];
      try {
        if (platform.isSpritePath(path)) {
          const loaded = await platform.loadSprite(path);
          this.replaceDocument(documentFromSprite(loaded.sprite), path);
          if (loaded.sprite.palette.length > 0) {
            this.palette.replaceAll(loaded.sprite.palette);
          }
          warnings = loaded.warnings;
        } else {
          const image = await platform.loadImage(path);
          this.replaceDocument(Document.fromImage(image), path);
        }
      } catch (error) {
        await platform.showError("Could not open", `${path}\n${error}`);
        return;
      }
      this.notify();
      if (warnings.length > 0) {
        await platform.showInfo(
          "Some features were not kept",
          `${platform.fileName(path)} uses features tessera does not have yet. Saving over it will remove them.\n\n${warnings.join("\n")}`,
        );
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

  /**
   * 저장한다. 경로가 .aseprite면 레이어·프레임·팔레트를 모두 저장하고,
   * PNG면 지금 프레임을 합쳐 저장한다(레이어·프레임이 여럿이면 먼저 묻는다).
   */
  private async saveNow(askPath: boolean): Promise<boolean> {
    this.prepareEdit();
    const document = this.document;
    const path =
      !askPath && this.path
        ? this.path
        : await platform.chooseSavePath(this.path);
    if (!path) {
      return false;
    }
    const sprite = platform.isSpritePath(path);
    const flattened = document.layers.length > 1 || document.frames.length > 1;
    if (!sprite && flattened && !(await platform.confirmFlattenedPng())) {
      return false;
    }
    try {
      if (sprite) {
        await platform.saveSprite(
          path,
          spriteFromDocument(document, this.palette.colors),
        );
      } else {
        await platform.savePng(
          path,
          compositeFrame(document, document.activeFrame),
        );
      }
    } catch (error) {
      await platform.showError("Could not save", `${path}\n${error}`);
      return false;
    }
    document.markSaved();
    this.paletteChanged = false;
    this.path = path;
    this.notify();
    return true;
  }

  /** 지금 프레임의 보이는 레이어를 합쳐 PNG로 내보낸다. 문서 경로와 저장 상태는 그대로 둔다. */
  exportPng(): Promise<void> {
    return this.withBusy(async () => {
      this.prepareEdit();
      const path = await platform.chooseExportPath(this.path);
      if (!path) {
        return;
      }
      const document = this.document;
      try {
        await platform.savePng(
          path,
          compositeFrame(document, document.activeFrame),
        );
      } catch (error) {
        await platform.showError("Could not export", `${path}\n${error}`);
      }
    });
  }

  /** 저장하지 않은 변경이 있으면 저장할지 묻는다. 계속해도 되면 `true`. */
  private async confirmDiscard(): Promise<boolean> {
    this.prepareEdit();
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
    this.stopPlayback();
    this.drag = null;
    this.floating = null;
    this.lastPoint = null;
    this.hover = null;
    this.document = document;
    this.path = path;
    this.paletteChanged = false;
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

/** 두 모서리 픽셀(포함)을 잇는 사각형. */
function rectBetween(a: PixelPos, b: PixelPos): PixelRect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.abs(a.x - b.x) + 1,
    height: Math.abs(a.y - b.y) + 1,
  };
}

function buttonBit(button: number): number {
  // `button`(0 왼쪽, 1 가운데, 2 오른쪽)과 `buttons` 비트(1 왼쪽, 2 오른쪽, 4 가운데)는 순서가 다르다.
  return button === MouseButton.Left ? 1 : button === MouseButton.Right ? 2 : 4;
}

function sameHover(a: PixelPos | null, b: PixelPos | null): boolean {
  return a === b || (a !== null && b !== null && samePos(a, b));
}

/** 편집기 상태와 조작. 화면(React)은 이 상태를 읽고, 입력은 여기 메서드로 넘긴다. */

import {
  applyOps,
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
  cropMask,
  Document,
  documentFromSprite,
  encodeSpritePackage,
  ellipsePoints,
  type FlipAxis,
  flipShaped,
  type Handle,
  handleEdge,
  HANDLES,
  normalizeAngle,
  type FloatingPixels,
  isValidSize,
  linePoints,
  PixelImage,
  Mask,
  placeMask,
  pointsMask,
  type QuarterTurns,
  type MaskMode,
  type PixelPos,
  type PixelRect,
  rectanglePoints,
  resizeRect,
  rotateFreeShaped,
  rotatePoint,
  rotateRect,
  rotateShaped,
  type Rgba,
  sameColorRegion,
  scaleShaped,
  type Shaped,
  stampPoints,
  samePos,
  spriteFromDocument,
  stampPixels,
  Stroke,
  WHITE,
  toHex,
  TRANSPARENT,
} from "../core";
import {
  getLocale,
  LANGUAGES,
  type Language,
  resolveLanguage,
  setLocale,
  t,
} from "../i18n";
import { type CommandId, ZOOM_PRESETS } from "./commands";
import { type GridSettings } from "./grid";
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
  isTransformTool,
  type ShapeToolId,
  TOOL_IDS,
  type ToolId,
} from "./tools";
import { crosshairCursor, ROTATE_CURSOR, toolBadge } from "./cursors";
import type { PreviewDoc, WindowBounds } from "./previewLink";
import {
  childPath,
  entryNameProblem,
  movedPath,
  samePathKey,
  siblingPath,
} from "./projectFiles";
import {
  type CanvasLayout,
  type Point,
  type ViewArea,
  Viewport,
} from "./viewport";
import { TouchGesture } from "./touch";

const DEFAULT_CANVAS_SIZE = 32;
const DEFAULT_ZOOM = 16;
/** 화면 맞춤에서 캔버스 아래 떠 있는 도구 막대(`.tool-strip`) 자리로 비우는 높이(CSS 픽셀). */
const TOOL_BAR_INSET = 56;
/** 바깥에서 바뀐 파일을 다시 읽기 전, 그리던 획이 끝났는지 보는 간격. */
const RELOAD_POLL_MS = 50;
/** `--bench`에서 자동 획을 그리며 재는 시간. */
const BENCH_DURATION_MS = 5000;
/** 어니언 스킨으로 앞뒤 프레임을 비쳐 그리는 불투명도. */
const ONION_OPACITY = 0.3;
/** 상태 막대 알림이 떠 있는 시간. */
const NOTICE_DURATION_MS = 2500;
/** 설정을 바꾼 뒤 저장할 때까지 기다리는 시간. */
const SETTINGS_SAVE_DELAY_MS = 300;
/** 크기 조절 핸들을 잡는 거리(CSS 픽셀). 핸들 가운데에서 이만큼까지 잡힌다. */
const HANDLE_HIT_RADIUS = 6;
/** 도구 키를 이보다 오래 누르고 있다 떼면 캔버스를 쓰지 않았어도 원래 도구로 돌아간다. */
const TOOL_KEY_HOLD_MS = 500;
/** 틀 바깥에서 모서리 핸들로부터 이 거리(CSS 픽셀)까지 끌면 회전한다. */
const ROTATE_REACH = 24;
/** 회전 중 Shift로 맞추는 각도 단위. */
const ROTATE_SNAP_DEGREES = 15;
/** 화살표 키에 Shift를 더하면 옮기는 픽셀 수. */
export const NUDGE_FAR = 8;
const APP_TITLE = import.meta.env.DEV ? "tessera (dev)" : "tessera";

export interface Notice {
  id: number;
  text: string;
  /** 함께 반짝일 팔레트 칸. */
  paletteIndex: number | null;
  /** 바라던 일이 일어나지 않았음을 알리는 알림(중복, 가득 참). */
  warning: boolean;
}

/** GitHub Releases와 비교한 업데이트 상태. `unknown`은 아직 확인하지 않음. */
export type UpdateState =
  | { readonly kind: "unknown" | "checking" | "latest" }
  | { readonly kind: "available" | "installing"; readonly version: string }
  | {
      readonly kind: "downloading";
      readonly version: string;
      /** 0–1. 전체 크기를 모르면 `null`. */
      readonly progress: number | null;
    }
  | { readonly kind: "failed"; readonly message: string };

export type ColorSlot = "foreground" | "background";

/** `PointerEvent.button` 값. */
export const MouseButton = { Left: 0, Middle: 1, Right: 2 } as const;

export interface PointerInput {
  readonly point: Point;
  readonly button: number;
  readonly shift: boolean;
  readonly alt: boolean;
  /** 누르고 있는 동안 이동 도구가 된다. */
  readonly ctrl: boolean;
}

/** 마우스를 움직이는 동안 누르고 있는 보조 키. */
export interface PointerModifiers {
  readonly shift: boolean;
  readonly ctrl: boolean;
  readonly alt: boolean;
}

/** 선택 영역을 옮기거나 붙여 넣는 중인 픽셀. 내려놓기 전까지 문서의 편집 묶음이 열려 있다. */
interface Floating {
  /** 뒤집기·회전까지 마친, 크기를 바꾸기 전의 그림과 선택 모양. */
  source: Shaped;
  /** 캔버스 위 자리와 크기. 캔버스 밖으로 나가도 된다. */
  rect: PixelRect;
  /** 시계 방향 회전 각도. `rect` 가운데를 축으로 크기를 바꾼 뒤에 돌린다. */
  angle: number;
  /** `source`를 `rect` 크기로 바꾼 것. 같은 객체를 다시 써야 RotSprite가 키운 그림을 재사용한다. */
  scaled: Shaped;
  /** `source`를 `rect` 크기로 바꾸고 `angle`만큼 돌린 것. 화면과 내려놓기에 쓴다. */
  current: Shaped;
  /** 놓기를 취소하면 돌아갈 선택 영역. */
  readonly previousSelection: Mask | null;
  /** 선택 없이 이동 도구로 셀 전체를 끄는 중. 놓으면 선택을 남기지 않는다. */
  readonly wholeCel: boolean;
  /**
   * 붙여 넣으려고 바로 앞에서 캔버스를 키웠다. 내려놓으면 키우기와 한 단계로 합치고,
   * 취소하면 키우기도 되돌린다(Ctrl+Z 한 번에 붙이기 전으로 돌아가게).
   */
  readonly enlargedCanvas?: boolean;
  /** 떠 있는 동안의 변형(옮기기·크기·회전·뒤집기) 기록. Ctrl+Z·Ctrl+Y가 먼저 이것을 오간다. */
  readonly undoSteps: FloatingState[];
  redoSteps: FloatingState[];
}

/** 떠 있는 픽셀의 변형 상태. 바꿀 때마다 새 객체를 넣으므로 얕은 복사로 기록한다. */
type FloatingState = Pick<
  Floating,
  "source" | "rect" | "angle" | "scaled" | "current"
>;

function floatingState(floating: Floating): FloatingState {
  const { source, rect, angle, scaled, current } = floating;
  return { source, rect, angle, scaled, current };
}

function sameFloatingState(a: FloatingState, b: FloatingState): boolean {
  return (
    a.source === b.source &&
    a.angle === b.angle &&
    a.rect.x === b.rect.x &&
    a.rect.y === b.rect.y &&
    a.rect.width === b.rect.width &&
    a.rect.height === b.rect.height
  );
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
  | { kind: "move"; start: PixelPos; origin: PixelPos; button: number }
  | {
      kind: "resize";
      handle: Handle;
      start: PixelRect;
      angle: number;
      button: number;
    }
  | {
      kind: "rotate";
      center: { x: number; y: number };
      startPointer: number;
      startAngle: number;
      button: number;
    };

/** 마우스 아래의 변형 핸들. */
type HandleHit = { kind: "resize"; handle: Handle } | { kind: "rotate" };

/**
 * 열린 문서 하나(탭). 실행 취소 기록은 문서가, 팔레트·확대 상태는 탭이 따로 갖는다.
 * 지금 탭의 값은 `Editor`의 `document`·`path`·`palette`·`viewport`로 읽는다.
 */
export interface DocumentTab {
  readonly id: number;
  document: Document;
  /** 문서 파일 위치. 아직 저장하지 않았으면 `null`. */
  path: string | null;
  palette: Palette;
  /** 저장한 뒤 팔레트를 바꿨는지. 팔레트 편집은 실행 취소 기록에 없어 따로 센다. */
  paletteChanged: boolean;
  viewport: Viewport;
  /** 마지막으로 읽거나 저장했을 때의 파일 표시(`platform.fileStamp`). 바깥 변경을 앱 저장과 가린다. */
  diskStamp: string | null;
  /**
   * 미리보기 탭(VS Code 방식). 파일 패널에서 한 번 누르면 이렇게 열리고, 다음 파일을 한 번 누르면 이 탭을 바꿔 쓴다.
   * 고치거나, 탭·파일을 두 번 누르면 고정된다.
   */
  preview: boolean;
}

/** 열린 프로젝트(폴더)와 그 안의 파일 목록. */
export interface Project {
  root: string;
  listing: platform.FolderListing;
}

export class Editor {
  /** 열린 문서들. 늘 하나 이상이다. */
  tabs: DocumentTab[] = [];
  private tab!: DocumentTab;
  private nextTabId = 1;
  tool: ToolId = "pencil";
  foreground: Rgba = BLACK;
  background: Rgba = WHITE;
  /** 색 선택기가 바꾸는 색. */
  editingSlot: ColorSlot = "foreground";
  keymap = new Keymap(DEFAULT_BINDINGS);
  showGrid = true;
  /** 칸 격자. 칸 크기와 모양은 `appSettings.grid`. */
  showTileGrid = false;
  onionSkin = false;
  playing = false;
  hover: PixelPos | null = null;
  /** Space를 누르고 있으면 왼쪽 드래그가 화면 이동이 된다. */
  spaceHeld = false;
  /** Ctrl을 누르고 있으면 이동 도구가 된다(연필·지우개에서 Shift와 함께면 직선 각도 맞춤). */
  ctrlHeld = false;
  /**
   * Ctrl+휠로 붓 크기를 바꾸는 중. Ctrl을 떼거나 누를 때까지 이동 도구로 바꾸지 않고 원래 도구의 커서와
   * 붓 외곽선을 보여 준다(크기가 얼마나 바뀌는지 보이게).
   */
  private sizingBrush = false;
  /** Alt를 누르고 있으면 그리는 도구는 스포이트, 선택 도구는 빼기 선택이 된다. 커서 모양에 쓴다. */
  altHeld = false;
  /** Shift를 누르고 있으면 연필·지우개가 마지막 점에서 잇는 직선을 미리 보여 준다. */
  shiftHeld = false;
  /**
   * 도구 키를 누르고 있는 동안의 기록. 누른 채 캔버스를 쓰거나 오래 누르고 있다 떼면 원래 도구로 돌아간다.
   * 펜 버튼을 도구 키로 매핑해 "누르는 동안만 지우개"처럼 쓰기 위해서다.
   */
  private heldToolKey: {
    readonly code: string;
    readonly previous: ToolId;
    readonly since: number;
    used: boolean;
  } | null = null;
  /** 도구 키를 그리는 도중에 뗐으면 그리기가 끝난 뒤 돌아갈 도구. */
  private toolAfterDrag: ToolId | null = null;
  private readonly touch = new TouchGesture();
  /** 마우스 아래의 크기 조절 핸들. 커서 모양에 쓴다. */
  private hoverHandle: HandleHit | null = null;
  newSpriteOpen = false;
  settingsOpen = false;
  gridSettingsOpen = false;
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
    this.applyLanguage();
    const size = options.canvasSize ?? DEFAULT_CANVAS_SIZE;
    const palette = new Palette();
    this.addTab(
      options.noise
        ? Document.fromImage(noiseImage(size, size, palette.colors))
        : Document.blank(size, size),
      null,
      palette,
      new Viewport(options.zoom ?? DEFAULT_ZOOM),
    );
    if (options.bench) {
      this.bench = true;
      this.stress = new StressDriver(this.palette.colors);
    }
  }

  // ---- 탭 ----

  get document(): Document {
    return this.tab.document;
  }

  get path(): string | null {
    return this.tab.path;
  }

  get palette(): Palette {
    return this.tab.palette;
  }

  get viewport(): Viewport {
    return this.tab.viewport;
  }

  private get paletteChanged(): boolean {
    return this.tab.paletteChanged;
  }

  private set paletteChanged(changed: boolean) {
    this.tab.paletteChanged = changed;
  }

  get activeTabId(): number {
    return this.tab.id;
  }

  /** 탭 이름: 파일 이름, 저장한 적 없으면 "제목 없음". */
  tabName(tab: DocumentTab): string {
    return tab.path ? platform.fileName(tab.path) : t("window.untitled");
  }

  tabModified(tab: DocumentTab): boolean {
    return tab.document.isModified() || tab.paletteChanged;
  }

  /** 지금 탭 바로 뒤에 탭을 만들고 연다. */
  private addTab(
    document: Document,
    path: string | null,
    palette: Palette,
    viewport = new Viewport(
      this.tabs.length > 0 ? this.viewport.zoom : DEFAULT_ZOOM,
    ),
    preview = false,
  ): void {
    const tab: DocumentTab = {
      id: this.nextTabId++,
      document,
      path,
      palette,
      paletteChanged: false,
      viewport,
      diskStamp: null,
      preview,
    };
    const index = this.tabs.indexOf(this.tab);
    this.tabs.splice(index + 1, 0, tab);
    if (this.tabs.length === 1) {
      this.tab = tab;
      return;
    }
    this.activateTab(tab);
    this.fitToArea();
  }

  /**
   * 새로 만들거나 연 문서를 탭으로 띄운다.
   * 지금 탭이 손대지 않은 "제목 없음"이면 그 자리를 쓴다(시작할 때 뜨는 빈 문서가 쌓이지 않게).
   */
  private openDocument(
    document: Document,
    path: string | null,
    palette: Palette,
    preview = false,
  ): void {
    const replaceable =
      this.tab.path === null &&
      !this.modified &&
      !this.document.canUndo() &&
      this.floating === null;
    const previous = this.tab;
    this.addTab(document, path, palette, undefined, preview);
    if (replaceable) {
      this.tabs.splice(this.tabs.indexOf(previous), 1);
    }
    this.notify();
  }

  /** 미리보기 탭을 고정한다(탭을 두 번 누를 때). */
  pinTab(id: number): void {
    const tab = this.tabs.find((candidate) => candidate.id === id);
    if (!tab?.preview) return;
    tab.preview = false;
    this.notify();
  }

  selectTab(id: number): void {
    const tab = this.tabs.find((candidate) => candidate.id === id);
    if (!tab || tab === this.tab) return;
    this.activateTab(tab);
    this.notify();
  }

  /** 옆 탭으로. 끝에서는 반대쪽 끝으로 돈다. */
  stepTab(delta: number): void {
    const count = this.tabs.length;
    const index = this.tabs.indexOf(this.tab);
    this.selectTab(this.tabs[(index + delta + count) % count].id);
  }

  /** 탭을 닫는다. 저장하지 않은 변경이 있으면 먼저 묻는다. 마지막 탭을 닫으면 빈 문서가 남는다. */
  closeTab(id: number = this.tab.id): Promise<void> {
    return this.withBusy(async () => {
      const tab = this.tabs.find((candidate) => candidate.id === id);
      if (!tab) return;
      // 어느 문서를 묻는지 보이게 그 탭으로 옮긴 뒤 묻는다.
      this.selectTab(tab.id);
      if (!(await this.confirmDiscard())) return;
      this.dropTab(tab);
      this.notify();
    });
  }

  /** 탭을 바꾼다. 옮기던 픽셀은 내려놓고, 끌기·재생처럼 그 문서에 묶인 동작은 끝낸다. */
  private activateTab(tab: DocumentTab): void {
    if (this.tab) {
      this.stopStress();
      this.stopPlayback();
      this.commitFloating();
    }
    this.drag = null;
    this.floating = null;
    this.lastPoint = null;
    this.hover = null;
    this.hoverHandle = null;
    this.tab = tab;
    this.stats.reset();
    tab.document.markAllDirty();
  }

  // ---- React 연결 ----

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getVersion = (): number => this.version;

  /** 화면 상태가 바뀌었음을 알리고 캔버스를 다시 그린다. */
  notify(): void {
    // 미리보기 탭은 고치는 순간 고정된다. 되돌려도 다시 미리보기가 되지 않는다(VS Code와 같다).
    if (
      this.tab.preview &&
      (this.tabModified(this.tab) || this.document.canUndo())
    ) {
      this.tab.preview = false;
    }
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
      await platform.showError(t("error.readKeymap"), String(error));
      return;
    }
    this.keymapPath = file.path;
    this.keymapExists = file.contents !== null;
    if (file.contents === null) {
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(file.contents);
    } catch (error) {
      await platform.showError(t("error.readKeymap"), `${file.path}\n${error}`);
      return;
    }
    const { keymap, problems } = Keymap.withOverrides(DEFAULT_BINDINGS, parsed);
    this.keymap = keymap;
    this.notify();
    if (problems.length > 0) {
      await platform.showError(
        t("error.keymapSkipped"),
        `${file.path}\n\n${problems.join("\n")}`,
      );
    }
  }

  /** 단축키 설정 파일 위치. 읽기 전이면 `null`. */
  keymapPath: string | null = null;
  /** 단축키 설정 파일이 있다. 없으면 탐색기에서 그 폴더를 보인다. */
  private keymapExists = false;

  /** 설정 화면에서 단축키 파일(없으면 그 폴더)을 탐색기로 보인다. */
  revealKeymap(): void {
    const path = this.keymapPath;
    if (!path) return;
    this.revealPath(this.keymapExists ? path : platform.parentFolder(path));
  }

  // ---- 사용자 설정 ----

  /** 화면에서 바꾸는 설정. 바꾸면 바로 `settings.json`에 저장한다. */
  readonly appSettings: AppSettings = defaultSettings();

  /** 설정 파일을 읽는다. 없으면 기본값을 쓰고, 문제가 있으면 오류 창으로 알린다. */
  async loadSettings(): Promise<void> {
    let file: platform.ConfigFile;
    try {
      file = await platform.readConfigFile("settings.json");
    } catch (error) {
      await platform.showError(t("error.readSettings"), String(error));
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
        t("error.readSettings"),
        `${file.path}\n${error}`,
      );
      return;
    }
    const { settings, problems } = parseSettings(parsed);
    Object.assign(this.appSettings, settings);
    this.applyLanguage();
    this.notify();
    if (problems.length > 0) {
      await platform.showError(
        t("error.settingsSkipped"),
        `${file.path}\n\n${problems.join("\n")}`,
      );
    }
  }

  setLanguage(language: Language): void {
    if (this.appSettings.language === language) return;
    this.appSettings.language = language;
    this.applyLanguage();
    this.notify();
    this.scheduleSettingsSave();
  }

  private applyLanguage(): void {
    setLocale(resolveLanguage(this.appSettings.language));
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
      await platform.showError(t("error.saveSettings"), String(error));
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
        tileGrid: this.showTileGrid ? this.appSettings.grid : null,
        onionOpacity: this.onionSkin && !this.playing ? ONION_OPACITY : 0,
        floating: this.floating ? floatingPixels(this.floating) : null,
        selection: this.selectionOverlay(),
        overlay: this.dragOverlay(),
        handles: this.handlePoints(),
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
      const { x, y } = floatingPixels(floating);
      return { mask: floating.current.shape, dx: x, dy: y };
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
    const tool = this.activeTool;
    if (!hover || this.spaceHeld || this.drag?.kind === "pan") return null;
    if (!isBrushTool(tool)) return null;
    const brush = this.brushFor(tool);
    const from = this.lastPoint;
    if (this.joiningLine && !this.drag && from) {
      const points = stampPoints(
        linePoints(from, this.lineEnd(from, hover)),
        brush,
      );
      const { mask, origin } = pointsMask(points);
      return { kind: "mask", mask, dx: origin.x, dy: origin.y };
    }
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
        this.showNotice(
          t("notice.paletteAdded", {
            color: toHex(color),
            index: result.index,
          }),
          { paletteIndex: result.index },
        );
        break;
      case "exists":
        this.showNotice(
          t("notice.paletteExists", {
            color: toHex(color),
            index: result.index,
          }),
          { paletteIndex: result.index, warning: true },
        );
        break;
      case "full":
        this.showNotice(t("notice.paletteFull", { max: MAX_PALETTE_COLORS }), {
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
    if (!isTransformTool(tool)) {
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
    if (change.rotation && this.floating) this.redrawFloating();
    this.notify();
    this.scheduleSettingsSave();
  }

  toggleGrid(): void {
    this.showGrid = !this.showGrid;
    this.notify();
  }

  get toolsExpanded(): boolean {
    return this.appSettings.toolsExpanded;
  }

  toggleToolsExpanded(): void {
    this.appSettings.toolsExpanded = !this.appSettings.toolsExpanded;
    this.notify();
    this.scheduleSettingsSave();
  }

  /** 마우스로 그리거나 끄는 중이다. 캔버스 위 막대를 흐리게 해 아래 그림이 보이게 한다. */
  get dragging(): boolean {
    return this.drag !== null;
  }

  toggleTileGrid(): void {
    this.showTileGrid = !this.showTileGrid;
    this.notify();
  }

  get grid(): GridSettings {
    return this.appSettings.grid;
  }

  /** 칸 격자를 바꾼다. 바꾸는 것을 볼 수 있게 격자를 켠다. */
  setGrid(change: Partial<GridSettings>): void {
    this.appSettings.grid = { ...this.appSettings.grid, ...change };
    this.showTileGrid = true;
    this.notify();
    this.scheduleSettingsSave();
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
      this.viewport.fit(
        this.area,
        this.document.width,
        this.document.height,
        TOOL_BAR_INSET,
      );
      this.notify();
    }
  }

  /**
   * 휠은 확대·축소, Ctrl+휠은 붓 크기(Aseprite 기본). 붓 크기는 위로 굴리면 커진다(확대와 같은 방향.
   * Aseprite는 반대지만 2026-12-10 사용자 요청으로 바꿨다).
   */
  wheel(point: Point, deltaY: number, ctrl = false): void {
    if (deltaY === 0) {
      return;
    }
    if (ctrl) {
      this.sizingBrush = isBrushTool(this.tool);
      this.stepBrushSize(deltaY < 0 ? 1 : -1);
      return;
    }
    const layout = this.currentLayout();
    this.viewport.stepZoom(deltaY < 0 ? 1 : -1, point, layout);
    this.notify();
  }

  /** 손가락이 캔버스에 닿았다. 펜·마우스로 그리는 중에는 손바닥이 닿은 것으로 보고 무시한다. */
  touchDown(id: number, point: Point): void {
    if (this.drag) return;
    this.touch.down(id, point);
  }

  /** 두 손가락으로 끌면 화면 이동, 벌리거나 좁히면 확대·축소. */
  touchMove(id: number, point: Point): void {
    const change = this.touch.move(id, point);
    if (!change) return;
    const layout = this.currentLayout();
    this.viewport.panBy(change.dx, change.dy, layout.area.scale);
    if (change.zoomSteps !== 0) {
      this.viewport.stepZoom(
        change.zoomSteps,
        change.anchor,
        this.currentLayout(),
      );
    }
    this.notify();
  }

  touchUp(id: number): void {
    this.touch.up(id);
  }

  // ---- 실행 취소 ----

  /**
   * 떠 있는 픽셀이 있으면 그 변형을 한 단계 되돌리고, 처음 상태면 떠 있는 것을 취소한다
   * (붙여넣기는 없던 일이 되고, 떼어 낸 픽셀은 제자리로 돌아간다).
   */
  undo(): void {
    const floating = this.floating;
    if (floating) {
      const previous = floating.undoSteps.pop();
      if (!previous) {
        this.cancelFloating();
        return;
      }
      floating.redoSteps.push(floatingState(floating));
      Object.assign(floating, previous);
      this.document.markAllDirty();
      this.notify();
      return;
    }
    this.prepareEdit();
    if (this.document.undo()) {
      this.notify();
    }
  }

  redo(): void {
    const floating = this.floating;
    if (floating) {
      const next = floating.redoSteps.pop();
      if (!next) return;
      floating.undoSteps.push(floatingState(floating));
      Object.assign(floating, next);
      this.document.markAllDirty();
      this.notify();
      return;
    }
    this.prepareEdit();
    if (this.document.redo()) {
      this.notify();
    }
  }

  get canUndo(): boolean {
    return this.floating !== null || this.document.canUndo();
  }

  get canRedo(): boolean {
    return this.floating
      ? this.floating.redoSteps.length > 0
      : this.document.canRedo();
  }

  /** 떠 있는 픽셀을 바꾸기 전 상태를 기록한다. 떠 있는 것이 없으면(이제 떼어 낼 차례) 하지 않는다. */
  private rememberFloating(): void {
    const floating = this.floating;
    if (!floating) return;
    floating.undoSteps.push(floatingState(floating));
    floating.redoSteps = [];
  }

  /** 끌기가 아무것도 바꾸지 않았으면 끌기 시작 때 남긴 기록을 지운다. */
  private forgetUnchangedFloatingStep(): void {
    const floating = this.floating;
    const top = floating?.undoSteps.at(-1);
    if (floating && top && sameFloatingState(top, floating)) {
      floating.undoSteps.pop();
    }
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

  /** 고른 픽셀을 tessera 클립보드에 담고, 다른 프로그램에서도 붙여 넣게 시스템 클립보드에도 올린다. */
  copy(): void {
    const copied = this.floating
      ? {
          ...floatingPixels(this.floating),
          image: this.floating.current.image.clone(),
        }
      : copyPixels(this.document, this.selectionOrAll());
    if (!copied) return;
    this.clipboard = copied;
    platform.writeClipboardImage(copied.image).catch(() => {
      this.showNotice(t("notice.clipboardWriteFailed"), { warning: true });
    });
  }

  cut(): void {
    this.copy();
    this.deleteSelection();
  }

  /**
   * 클립보드 그림을 떠 있는 픽셀로 붙여 넣는다. 사각형 선택 도구로 바꿔 바로 옮길 수 있게 한다.
   * 다른 프로그램에서 복사한 그림이면 보이는 곳 가운데에, tessera에서 복사한 그림이면 원래 자리에 놓는다.
   */
  async paste(): Promise<void> {
    if (this.refuseLocked()) return;
    const tab = this.tab;
    const external = await this.readExternalImage();
    if (tab !== this.tab) return;
    if (external) {
      await this.pasteImage(external, null);
      return;
    }
    const clipboard = this.clipboard;
    if (!clipboard) {
      this.showNotice(t("notice.clipboardEmpty"));
      return;
    }
    this.prepareEdit();
    this.startFloating({ ...clipboard, image: clipboard.image.clone() });
    this.tool = "select";
    this.notify();
  }

  /** 클립보드 그림으로 새 문서 탭을 만든다. */
  async pasteAsNewSprite(): Promise<void> {
    const image =
      (await this.readExternalImage()) ?? this.clipboard?.image.clone();
    if (!image) {
      this.showNotice(t("notice.clipboardEmpty"));
      return;
    }
    this.prepareEdit();
    this.openDocument(
      Document.fromImage(image),
      null,
      new Palette(this.palette.colors),
    );
  }

  /**
   * 시스템 클립보드의 그림. tessera에서 복사해 올린 그림과 같으면 `null`이다.
   * 그때는 원래 자리를 아는 tessera 클립보드를 쓴다.
   */
  private async readExternalImage(): Promise<PixelImage | null> {
    let image: PixelImage | null;
    try {
      image = await platform.readClipboardImage();
    } catch {
      this.showNotice(t("notice.clipboardReadFailed"), { warning: true });
      return null;
    }
    const own = this.clipboard?.image;
    return image && !(own && sameImage(own, image)) ? image : null;
  }

  /**
   * 바깥 그림을 떠 있는 픽셀로 놓는다. 캔버스보다 크면 캔버스를 키울지 묻는다.
   * `at`이 있으면 그 픽셀을 가운데로, 없으면 보이는 곳 가운데에 놓는다.
   */
  private async pasteImage(
    image: PixelImage,
    at: PixelPos | null,
  ): Promise<void> {
    const tab = this.tab;
    const enlarge =
      (image.width > this.document.width ||
        image.height > this.document.height) &&
      (await platform.askEnlargeCanvas(image.width, image.height));
    if (tab !== this.tab || this.refuseLocked()) return;
    this.prepareEdit();
    const enlargedCanvas =
      enlarge &&
      this.document.resizeCanvas(
        Math.max(image.width, this.document.width),
        Math.max(image.height, this.document.height),
      );
    this.startFloating(
      { image, ...this.pasteOrigin(image, at) },
      enlargedCanvas,
    );
    this.tool = "select";
    this.notify();
  }

  /** 붙여 넣을 그림의 왼쪽 위. 가운데를 `at`(없으면 보이는 곳 가운데)에 맞추고 캔버스 안으로 당긴다. */
  private pasteOrigin(image: PixelImage, at: PixelPos | null): PixelPos {
    const { width, height } = this.document;
    const visible = this.currentLayout().visiblePixels() ?? {
      x: 0,
      y: 0,
      width,
      height,
    };
    const center = at ?? {
      x: visible.x + visible.width / 2,
      y: visible.y + visible.height / 2,
    };
    const place = (middle: number, size: number, canvas: number) =>
      Math.min(
        Math.max(Math.round(middle - size / 2), 0),
        Math.max(canvas - size, 0),
      );
    return {
      x: place(center.x, image.width, width),
      y: place(center.y, image.height, height),
    };
  }

  /**
   * 끌어다 놓은 파일. 그림 파일 하나를 캔버스에 놓으면 지금 문서에 붙여 넣고,
   * 그 밖에는 열 수 있는 파일을 탭으로 연다. `canvasPoint`는 캔버스 요소 안 위치(밖이면 `null`).
   */
  async dropFiles(paths: string[], canvasPoint: Point | null): Promise<void> {
    const openable = paths.filter((path) => platform.isOpenablePath(path));
    const [only] = openable;
    if (canvasPoint && openable.length === 1 && !platform.isSpritePath(only)) {
      let image: PixelImage;
      try {
        image = await platform.loadImage(only);
      } catch (error) {
        await platform.showError(t("error.open"), `${only}\n${error}`);
        return;
      }
      await this.pasteImage(image, this.currentLayout().pixelAt(canvasPoint));
      return;
    }
    for (const path of openable) {
      await this.withBusy(() => this.openPath(path));
    }
  }

  /** 선택 영역(없으면 셀 전체)을 지운다. 떠 있는 픽셀은 버린다. */
  deleteSelection(): void {
    if (!this.floating && this.refuseLocked()) return;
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
    const pixels = floatingPixels(floating);
    stampPixels(this.document, pixels);
    if (this.document.endEdit() && floating.enlargedCanvas) {
      this.document.joinLastEdits(2);
    }
    const { width, height } = this.document;
    this.document.selection = floating.wholeCel
      ? floating.previousSelection
      : placeMask(floating.current.shape, width, height, pixels.x, pixels.y);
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
    if (floating.enlargedCanvas) this.document.discardLastEdit();
    this.document.selection = floating.previousSelection;
    this.document.markAllDirty();
    this.notify();
  }

  // ---- 변형 ----

  /** 선택 영역(없으면 셀 전체)을 뒤집는다. 돌려 둔 각도는 거울처럼 반대가 된다. */
  flip(axis: FlipAxis): void {
    this.transform(
      (source) => flipShaped(source, axis),
      (rect) => rect,
      (angle) => normalizeAngle(-angle),
    );
  }

  /** 선택 영역(없으면 셀 전체)을 시계 방향으로 `turns`번 90도 돌린다. 가운데를 축으로 돈다. */
  rotate(turns: QuarterTurns): void {
    this.transform(
      (source) => rotateShaped(source, turns),
      (rect) => rotateRect(rect, turns),
      (angle) => angle,
    );
  }

  /** 떠 있는 픽셀(없으면 선택 영역)의 회전 각도. 크기를 바꾸기 전 그림을 가운데 축으로 돌린다. */
  get floatingAngle(): number {
    return this.floating?.angle ?? 0;
  }

  /** 떠 있는 픽셀(없으면 선택 영역을 떼어 내)을 `degrees`로 돌린다. 선택이 없으면 아무 일도 하지 않는다. */
  setAngle(degrees: number): void {
    if (!Number.isFinite(degrees)) return;
    this.stopPlayback();
    this.rememberFloating();
    if (!this.floating && !this.liftSelection()) return;
    this.turnFloating(degrees);
    this.notify();
  }

  /** 선택 영역의 픽셀을 떼어 옮긴다. 선택이 없으면 아무 일도 하지 않는다. */
  nudge(dx: number, dy: number): void {
    this.stopPlayback();
    this.rememberFloating();
    if (!this.floating && !this.liftSelection()) {
      return;
    }
    const floating = this.floating!;
    this.placeFloating({
      ...floating.rect,
      x: floating.rect.x + dx,
      y: floating.rect.y + dy,
    });
    this.notify();
  }

  /**
   * 떠 있는 픽셀에 변형을 건다. 선택만 있으면 먼저 떼어 내고, 선택도 없으면 셀 전체를 바꿔 바로
   * 내려놓는다. 뒤집기·회전은 크기를 바꾸기 전 그림에 걸어 여러 번 해도 픽셀이 뭉개지지 않는다.
   */
  private transform(
    change: (source: Shaped) => Shaped,
    changeRect: (rect: PixelRect) => PixelRect,
    changeAngle: (angle: number) => number,
  ): void {
    this.stopPlayback();
    this.rememberFloating();
    const wholeCel =
      !this.floating && !this.document.selection && this.liftWholeCel();
    if (!this.floating && !wholeCel && !this.liftSelection()) {
      return;
    }
    const floating = this.floating!;
    floating.source = change(floating.source);
    floating.angle = changeAngle(floating.angle);
    floating.rect = changeRect(floating.rect);
    // 그림 자체가 바뀌었으니 크기가 같아도 다시 만든다.
    floating.scaled = scaleShaped(
      floating.source,
      floating.rect.width,
      floating.rect.height,
    );
    this.redrawFloating();
    if (wholeCel) {
      this.commitFloating();
    }
    this.notify();
  }

  /** 떠 있는 픽셀의 자리와 크기를 바꾼다. */
  private placeFloating(rect: PixelRect): void {
    const floating = this.floating!;
    const resized =
      rect.width !== floating.rect.width ||
      rect.height !== floating.rect.height;
    floating.rect = rect;
    // 옮기기만 하면 그림은 그대로라 다시 계산하지 않는다(RotSprite는 무겁다).
    if (resized) this.redrawFloating();
    else this.document.markAllDirty();
  }

  private turnFloating(degrees: number): void {
    const floating = this.floating!;
    const angle = normalizeAngle(degrees);
    if (angle === floating.angle) return;
    floating.angle = angle;
    this.redrawFloating();
  }

  /** 크기와 각도로 그림을 다시 만든다. 크기가 그대로면 크기를 바꾼 그림을 다시 쓴다. */
  private redrawFloating(): void {
    const floating = this.floating!;
    const { width, height } = floating.rect;
    const { scaled } = floating;
    if (scaled.image.width !== width || scaled.image.height !== height) {
      floating.scaled = scaleShaped(floating.source, width, height);
    }
    floating.current = rotateFreeShaped(
      floating.scaled,
      floating.angle,
      this.settings.rotation,
    );
    this.document.markAllDirty();
  }

  /** 변형 핸들을 둘 틀(돌리기 전 사각형과 각도). 선택·이동 도구일 때만 보인다. */
  private handleFrame(): { rect: PixelRect; angle: number } | null {
    if (!isTransformTool(this.activeTool) || this.spaceHeld) return null;
    const drag = this.drag;
    if (
      drag &&
      drag.kind !== "resize" &&
      drag.kind !== "rotate" &&
      drag.kind !== "move"
    ) {
      return null;
    }
    const floating = this.floating;
    if (floating) {
      return floating.wholeCel
        ? null
        : { rect: floating.rect, angle: floating.angle };
    }
    const bounds = this.document.selection?.bounds();
    return bounds ? { rect: bounds, angle: 0 } : null;
  }

  /** 핸들 여덟 개의 캔버스 좌표(픽셀 모서리 기준, 실수). 틀을 돌린 만큼 함께 돈다. */
  private handlePoints(): { handle: Handle; x: number; y: number }[] | null {
    const frame = this.handleFrame();
    if (!frame) return null;
    const { rect, angle } = frame;
    const center = rectCenter(rect);
    return HANDLES.map((handle) => ({
      handle,
      ...rotatePoint(
        {
          x: handleEdge(rect.x, rect.width, handle.sx),
          y: handleEdge(rect.y, rect.height, handle.sy),
        },
        center,
        angle,
      ),
    }));
  }

  /** 화면 좌표 `point` 아래의 핸들. 핸들 위면 크기 조절, 틀 바깥의 모서리 근처면 회전. */
  private handleAt(point: Point, layout: CanvasLayout): HandleHit | null {
    const frame = this.handleFrame();
    const points = this.handlePoints();
    if (!frame || !points) return null;
    const { originX, originY, zoom } = layout;
    const scale = layout.area.scale;
    const px = point.x * scale;
    const py = point.y * scale;
    const distance = (p: { x: number; y: number }) =>
      Math.max(
        Math.abs(px - (originX + p.x * zoom)),
        Math.abs(py - (originY + p.y * zoom)),
      );
    const onHandle = points.find(
      (p) => distance(p) <= HANDLE_HIT_RADIUS * scale,
    );
    if (onHandle) return { kind: "resize", handle: onHandle.handle };
    // 틀 바깥이고 모서리 핸들 가까이면 회전.
    const canvasPoint = { x: (px - originX) / zoom, y: (py - originY) / zoom };
    const { rect, angle } = frame;
    const local = rotatePoint(canvasPoint, rectCenter(rect), -angle);
    const inside =
      local.x >= rect.x &&
      local.x <= rect.x + rect.width &&
      local.y >= rect.y &&
      local.y <= rect.y + rect.height;
    const nearCorner = points
      .filter((p) => p.handle.sx !== 0 && p.handle.sy !== 0)
      .some((p) => distance(p) <= ROTATE_REACH * scale);
    return !inside && nearCorner ? { kind: "rotate" } : null;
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
    return selection !== null && this.lift(selection, false);
  }

  /** 선택 없이 셀 전체를 떼어 낸다. 셀이 비었으면 `false`. */
  private liftWholeCel(): boolean {
    return this.lift(this.selectionOrAll(), true);
  }

  private lift(mask: Mask, wholeCel: boolean): boolean {
    if (this.refuseLocked()) return false;
    const pixels = copyPixels(this.document, mask);
    if (!pixels) {
      return false;
    }
    const rect = {
      x: pixels.x,
      y: pixels.y,
      width: pixels.image.width,
      height: pixels.image.height,
    };
    const source = { image: pixels.image, shape: cropMask(mask, rect) };
    this.document.beginEdit();
    clearPixels(this.document, mask);
    this.floating = {
      source,
      rect,
      angle: 0,
      scaled: source,
      current: source,
      previousSelection: this.document.selection,
      wholeCel,
      undoSteps: [],
      redoSteps: [],
    };
    return true;
  }

  /** 붙여 넣기·텍스트처럼 새 픽셀을 떠 있게 한다. */
  private startFloating(pixels: FloatingPixels, enlargedCanvas = false): void {
    const { width, height } = pixels.image;
    const shape = new Mask(
      width,
      height,
      new Uint8Array(width * height).fill(1),
    );
    const source = { image: pixels.image, shape };
    const previousSelection = this.document.selection;
    this.document.beginEdit();
    this.floating = {
      source,
      rect: { x: pixels.x, y: pixels.y, width, height },
      angle: 0,
      scaled: source,
      current: source,
      previousSelection,
      wholeCel: false,
      enlargedCanvas,
      undoSteps: [],
      redoSteps: [],
    };
    this.document.markAllDirty();
  }

  private isInsideSelection(pos: PixelPos): boolean {
    const floating = this.floating;
    if (floating) {
      const { x, y } = floatingPixels(floating);
      return floating.current.shape.has(pos.x - x, pos.y - y);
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

  /** 레이어 목록에서 끌어 옮긴다. */
  moveLayerTo(from: number, to: number): void {
    this.prepareEdit();
    this.document.moveLayerTo(from, to);
    this.notify();
  }

  mergeDown(): void {
    this.prepareEdit();
    this.document.mergeDown();
    this.notify();
  }

  flatten(): void {
    this.prepareEdit();
    this.document.flatten();
    this.notify();
  }

  setLayerLocked(index: number, locked: boolean): void {
    // 옮기던 픽셀은 잠그기 전에 내려놓는다(잠근 뒤에는 내려놓을 수 없다).
    this.prepareEdit();
    this.document.setLayerLocked(index, locked);
    this.notify();
  }

  /** 이 레이어만 보이게, 다시 누르면 모두 보이게(눈 단추 Alt+누르기). */
  soloLayer(index: number): void {
    this.document.soloLayer(index);
    this.notify();
  }

  /** 지금 레이어가 잠겼으면 알리고 `true`. 픽셀을 바꾸는 동작이 시작 전에 묻는다. */
  private refuseLocked(): boolean {
    const layer = this.document.layer;
    if (!layer.locked) return false;
    this.showNotice(t("notice.layerLocked", { name: layer.name }), {
      warning: true,
    });
    return true;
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

  /** 슬라이더를 끄는 동안 불투명도를 바꿔 보여 준다. 놓을 때 `setLayerOpacity`로 기록한다. */
  previewLayerOpacity(index: number, opacity: number): void {
    this.prepareEdit();
    this.document.previewLayerOpacity(index, opacity);
    this.notify();
  }

  setLayerOpacity(index: number, opacity: number): void {
    this.prepareEdit();
    this.document.setLayerOpacity(index, opacity);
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

  // ---- 에이전트 편집(`live.ts`) ----

  /** 사람이 획을 긋거나 파일 대화상자를 연 중이 아니다. 에이전트 명령은 이때만 적용한다. */
  get idleForAgent(): boolean {
    return this.drag === null && !this.document.isEditing() && !this.busy;
  }

  /**
   * 에이전트가 보낸 편집 명령(`core/ops.ts`)을 실행 취소 한 단계로 적용한다.
   * 하나라도 틀리면 아무것도 바꾸지 않고 던진다. 사람이 보던 레이어·프레임은 그대로 둔다.
   */
  applyAgentOps(ops: readonly unknown[]): string[] {
    this.commitFloating();
    const document = this.document;
    const layerId = document.layer.id;
    const frame = document.activeFrame;
    const workspace = { document, palette: [...this.palette.colors] };
    try {
      const warnings = document.group(() => applyOps(workspace, ops));
      if (!samePalette(workspace.palette, this.palette.colors)) {
        this.palette.replaceAll(workspace.palette);
        this.paletteChanged = true;
      }
      this.showNotice(t("notice.agentEdited", { count: ops.length }));
      return warnings;
    } finally {
      const layer = document.layers.findIndex(({ id }) => id === layerId);
      if (layer >= 0) document.selectLayer(layer);
      document.selectFrame(Math.min(frame, document.frames.length - 1));
      this.notify();
    }
  }

  /** 지금 문서를 스프라이트 묶음으로. 옮기는 중인(떠 있는) 픽셀은 아직 문서에 없어 빠진다. */
  agentSnapshot(): Uint8Array<ArrayBuffer> {
    return encodeSpritePackage(
      spriteFromDocument(this.document, this.palette.colors),
      this.path ?? "",
    );
  }

  // ---- 마우스 ----

  pointerDown(input: PointerInput): void {
    if (this.drag) {
      return;
    }
    this.stopPlayback();
    this.sizingBrush = false;
    if (this.heldToolKey) this.heldToolKey.used = true;
    const layout = this.currentLayout();
    const pos = layout.pixelAt(input.point);
    const { button } = input;
    const panning =
      button === MouseButton.Middle ||
      (button === MouseButton.Left &&
        (this.spaceHeld || this.tool === "hand")) ||
      (button === MouseButton.Right && this.appSettings.rightClick === "pan");
    this.ctrlHeld = input.ctrl;
    this.shiftHeld = input.shift;
    this.altHeld = input.alt;
    const handle =
      !panning && button === MouseButton.Left
        ? this.handleAt(input.point, layout)
        : null;
    if (panning) {
      this.drag = { kind: "pan", last: input.point, button };
    } else if (handle) {
      this.drag = this.startHandleDrag(handle, input.point, layout, button);
    } else if (button === MouseButton.Left || button === MouseButton.Right) {
      this.drag = this.startToolDrag(pos, input);
    }
    this.notify();
  }

  /**
   * 이동 도구를 포함해 지금 마우스가 쓰는 도구. Ctrl을 누르고 있으면 이동 도구다.
   * 연필·지우개에서 Shift도 함께 누르면 직선 각도 맞춤이라 도구를 바꾸지 않는다.
   */
  get activeTool(): ToolId {
    return this.ctrlHeld && !this.joiningLine && !this.sizingBrush
      ? "move"
      : this.tool;
  }

  /** Shift를 누른 연필·지우개: 마지막 점에서 직선으로 이을 차례다. */
  private get joiningLine(): boolean {
    return (
      this.shiftHeld &&
      this.lastPoint !== null &&
      (this.tool === "pencil" || this.tool === "eraser")
    );
  }

  /** 마지막 점에서 `pos`까지 이을 직선의 끝. Ctrl을 함께 누르면 가로·2:1·45도·1:2·세로로 맞춘다. */
  private lineEnd(from: PixelPos, pos: PixelPos): PixelPos {
    return this.ctrlHeld ? constrainLine(from, pos) : pos;
  }

  private startHandleDrag(
    hit: HandleHit,
    point: Point,
    layout: CanvasLayout,
    button: number,
  ): Drag | null {
    this.rememberFloating();
    if (!this.floating && !this.liftSelection()) {
      return null;
    }
    const { rect, angle } = this.floating!;
    if (hit.kind === "resize") {
      return { kind: "resize", handle: hit.handle, start: rect, angle, button };
    }
    const center = rectCenter(rect);
    return {
      kind: "rotate",
      center,
      startPointer: pointerAngle(canvasPointOf(point, layout), center),
      startAngle: angle,
      button,
    };
  }

  /** 이동 도구: 선택이 있으면 선택한 픽셀을, 없으면 셀 전체를 옮긴다. */
  private startMoveDrag(pos: PixelPos, button: number): Drag | null {
    if (button !== MouseButton.Left) {
      return null;
    }
    this.rememberFloating();
    const lifted =
      this.floating !== null ||
      this.liftSelection() ||
      (!this.document.selection && this.liftWholeCel());
    if (!lifted) {
      return null;
    }
    const { x, y } = this.floating!.rect;
    return { kind: "move", start: pos, origin: { x, y }, button };
  }

  private startToolDrag(pos: PixelPos, input: PointerInput): Drag | null {
    const { button } = input;
    const slot: ColorSlot =
      button === MouseButton.Left ? "foreground" : "background";
    const tool = this.activeTool;

    if (tool === "move") {
      return this.startMoveDrag(pos, button);
    }
    if (isSelectionTool(tool)) {
      return this.startSelectionDrag(tool, pos, input);
    }
    this.commitFloating();
    // 그리는 도구에서 Alt를 누르고 있는 동안은 스포이트.
    if (tool === "eyedropper" || input.alt) {
      this.pick(pos, slot);
      return { kind: "pick", slot, button };
    }
    if (tool !== "hand" && this.refuseLocked()) return null;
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
      ? Stroke.beginLine(
          this.document,
          tool,
          color,
          from,
          this.lineEnd(from, pos),
          {
            brush,
            ink,
          },
        )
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
    const mode = this.selectionMode(input);
    // 선택 영역 안을 끌면 픽셀을 옮긴다.
    if (
      button === MouseButton.Left &&
      mode === "replace" &&
      this.isInsideSelection(pos)
    ) {
      this.rememberFloating();
      if (this.floating || this.liftSelection()) {
        const { x, y } = this.floating!.rect;
        return { kind: "move", start: pos, origin: { x, y }, button };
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
  pointerMove(
    point: Point,
    buttons: number,
    modifiers: PointerModifiers,
  ): void {
    const layout = this.currentLayout();
    const pos = layout.pixelAt(point);
    const drag = this.drag;
    if (
      !drag &&
      (modifiers.ctrl !== this.ctrlHeld ||
        modifiers.shift !== this.shiftHeld ||
        modifiers.alt !== this.altHeld)
    ) {
      this.ctrlHeld = modifiers.ctrl;
      this.shiftHeld = modifiers.shift;
      this.altHeld = modifiers.alt;
      if (!modifiers.ctrl) this.sizingBrush = false;
      this.notify();
    }

    // 버튼을 뗀 이벤트를 놓쳤으면 여기서 끝낸다.
    if (drag && (buttons & buttonBit(drag.button)) === 0) {
      this.finishDrag();
      this.notify();
    } else if (drag) {
      this.continueDrag(drag, point, pos, modifiers.shift, layout);
    }

    const handle = this.drag ? null : this.handleAt(point, layout);
    if (!sameHit(handle, this.hoverHandle)) {
      this.hoverHandle = handle;
      this.notify();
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
      case "move": {
        const rect = this.floating!.rect;
        const x = drag.origin.x + pos.x - drag.start.x;
        const y = drag.origin.y + pos.y - drag.start.y;
        if (x !== rect.x || y !== rect.y) {
          this.placeFloating({ ...rect, x, y });
          this.notify();
        }
        return;
      }
      case "resize": {
        // 돌려 둔 틀이면 마우스를 틀의 돌리기 전 좌표로 되돌려 크기를 정하고, 끄는 반대쪽 변이
        // 화면에서 제자리에 남도록 새 가운데를 다시 돌려 놓는다.
        const { start, angle } = drag;
        const center = rectCenter(start);
        const local = rotatePoint(canvasPointOf(point, layout), center, -angle);
        const sized = resizeRect(
          start,
          drag.handle,
          Math.round(local.x),
          Math.round(local.y),
          shift,
        );
        const moved = rotatePoint(rectCenter(sized), center, angle);
        const next = {
          ...sized,
          x: Math.round(moved.x - sized.width / 2),
          y: Math.round(moved.y - sized.height / 2),
        };
        if (!sameRect(next, this.floating!.rect)) {
          this.placeFloating(next);
          this.notify();
        }
        return;
      }
      case "rotate": {
        const turned =
          drag.startAngle +
          pointerAngle(canvasPointOf(point, layout), drag.center) -
          drag.startPointer;
        const angle = shift
          ? Math.round(turned / ROTATE_SNAP_DEGREES) * ROTATE_SNAP_DEGREES
          : Math.round(turned);
        if (normalizeAngle(angle) !== this.floating!.angle) {
          this.turnFloating(angle);
          this.notify();
        }
        return;
      }
    }
  }

  pointerUp(button: number): void {
    if (this.drag?.button === button) {
      this.finishDrag();
      this.notify();
    }
  }

  pointerLeave(): void {
    if (this.hover || this.hoverHandle) {
      this.hover = null;
      this.hoverHandle = null;
      this.notify();
    }
  }

  /** 캔버스 위 마우스 커서(CSS `cursor`). */
  get cursor(): string {
    const drag = this.drag;
    if (drag?.kind === "pan" || drag?.kind === "move") return "grabbing";
    const hit: HandleHit | null =
      drag?.kind === "resize"
        ? { kind: "resize", handle: drag.handle }
        : drag?.kind === "rotate"
          ? { kind: "rotate" }
          : this.hoverHandle;
    if (hit?.kind === "rotate") return ROTATE_CURSOR;
    if (hit) return resizeCursor(hit.handle, this.floatingAngle);
    if (this.spaceHeld || this.tool === "hand") return "grab";
    const tool = this.activeTool;
    if (tool === "move") return "move";
    if (isSelectionTool(tool)) {
      const mode = this.selectionMode({
        shift: this.shiftHeld,
        alt: this.altHeld,
      });
      // 선택 영역 안을 끌면 픽셀을 옮긴다(startSelectionDrag).
      if (
        mode === "replace" &&
        !drag &&
        this.hover &&
        this.isInsideSelection(this.hover)
      ) {
        return "move";
      }
      return crosshairCursor(mode === "replace" ? tool : mode);
    }
    // 그리는 도구는 Alt를 누르는 동안 스포이트다(startToolDrag).
    if (this.altHeld && !drag) return crosshairCursor("eyedropper");
    if (tool === "text") return "text";
    return crosshairCursor(toolBadge(tool));
  }

  /** Shift는 더하기, Alt는 빼기 선택. */
  private selectionMode(keys: { shift: boolean; alt: boolean }): MaskMode {
    return keys.shift ? "add" : keys.alt ? "subtract" : "replace";
  }

  /** 진행 중인 조작을 끝낸다. 그리기면 실행 취소 기록에 남긴다. */
  private finishDrag(): void {
    this.endDrag();
    this.restoreToolAfterDrag();
  }

  private endDrag(): void {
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
      case "move":
        this.forgetUnchangedFloatingStep();
        // 선택 없이 옮긴 셀 전체는 놓는 즉시 내려놓는다.
        if (this.floating?.wholeCel) this.commitFloating();
        return;
      case "resize":
      case "rotate":
        this.forgetUnchangedFloatingStep();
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
    } else if (this.floating?.wholeCel) {
      this.cancelFloating();
    } else if (
      this.floating &&
      (drag.kind === "move" || drag.kind === "resize" || drag.kind === "rotate")
    ) {
      // 끌기 전 상태로 돌린다. 끌면서 떼어 낸 것이라 기록이 없으면 그대로 둔다.
      const before = this.floating.undoSteps.pop();
      if (before) Object.assign(this.floating, before);
      this.document.markAllDirty();
    }
    this.restoreToolAfterDrag();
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
    if (key.code === "ControlLeft" || key.code === "ControlRight") {
      this.setModifierHeld("ctrlHeld", true);
      return false;
    }
    if (key.code === "ShiftLeft" || key.code === "ShiftRight") {
      this.setModifierHeld("shiftHeld", true);
      return false;
    }
    if (key.code === "AltLeft" || key.code === "AltRight") {
      this.setModifierHeld("altHeld", true);
      return false;
    }
    const command = this.keymap.commandFor(
      key,
      (id) => this.commandState(id).enabled,
    );
    if (!command) {
      return false;
    }
    const previous = this.tool;
    this.run(command);
    if (command.startsWith("tool.") && this.tool !== previous) {
      this.heldToolKey = {
        code: key.code,
        // 도구 키를 누른 채 다른 도구 키를 눌러도 처음 도구로 돌아간다.
        previous: this.heldToolKey?.previous ?? previous,
        since: Date.now(),
        used: false,
      };
    }
    return true;
  }

  keyUp(code: string): void {
    this.releaseToolKey(code);
    if (code === "Space" && this.spaceHeld) {
      this.spaceHeld = false;
      this.notify();
    }
    if (code === "ControlLeft" || code === "ControlRight") {
      this.setModifierHeld("ctrlHeld", false);
    }
    if (code === "ShiftLeft" || code === "ShiftRight") {
      this.setModifierHeld("shiftHeld", false);
    }
    if (code === "AltLeft" || code === "AltRight") {
      this.setModifierHeld("altHeld", false);
    }
  }

  /** 창이 초점을 잃으면 keyup이 오지 않으므로 누르고 있던 키를 모두 뗀 것으로 본다. */
  releaseHeldKeys(): void {
    if (this.heldToolKey) this.releaseToolKey(this.heldToolKey.code);
    this.keyUp("Space");
    this.setModifierHeld("ctrlHeld", false);
    this.setModifierHeld("shiftHeld", false);
    this.setModifierHeld("altHeld", false);
  }

  /** 누르기만 하고 뗀 도구 키는 그 도구에 머물고, 쓰거나 오래 누른 키는 원래 도구로 돌린다. */
  private releaseToolKey(code: string): void {
    const held = this.heldToolKey;
    if (held?.code !== code) return;
    this.heldToolKey = null;
    const spring = held.used || Date.now() - held.since >= TOOL_KEY_HOLD_MS;
    if (!spring) return;
    if (this.drag) {
      this.toolAfterDrag = held.previous;
    } else {
      this.setTool(held.previous);
    }
  }

  private restoreToolAfterDrag(): void {
    const tool = this.toolAfterDrag;
    if (tool === null || this.drag) return;
    this.toolAfterDrag = null;
    this.setTool(tool);
  }

  private setModifierHeld(
    key: "ctrlHeld" | "shiftHeld" | "altHeld",
    held: boolean,
  ): void {
    // 끄는 도중에 도구가 바뀌지 않게 한다.
    if (this[key] === held || this.drag) return;
    this[key] = held;
    if (key === "ctrlHeld" && !held) this.sizingBrush = false;
    this.notify();
  }

  /** 메뉴에 보일 상태. 켜고 끄는 명령은 `checked`, 지금 할 수 없는 명령은 `enabled: false`. */
  commandState(id: CommandId): { checked?: boolean; enabled: boolean } {
    const document = this.document;
    switch (id) {
      case "edit.undo":
        return { enabled: this.canUndo };
      case "edit.redo":
        return { enabled: this.canRedo };
      case "edit.deselect":
        return { enabled: this.hasSelection };
      case "edit.apply":
      case "edit.cancel":
        return { enabled: this.hasSelection };
      case "edit.nudgeLeft":
      case "edit.nudgeRight":
      case "edit.nudgeUp":
      case "edit.nudgeDown":
      case "edit.nudgeLeftFar":
      case "edit.nudgeRightFar":
      case "edit.nudgeUpFar":
      case "edit.nudgeDownFar":
        return { enabled: this.hasSelection };
      case "view.grid":
        return { checked: this.showGrid, enabled: true };
      case "view.tileGrid":
        return { checked: this.showTileGrid, enabled: true };
      case "view.onionSkin":
        return { checked: this.onionSkin, enabled: true };
      case "view.filePanel":
        return { checked: this.filePanelVisible, enabled: true };
      case "view.preview":
        return { checked: this.previewOpen, enabled: true };
      case "view.stress":
        return { checked: this.stress !== null, enabled: true };
      case "frame.play":
        return { checked: this.playing, enabled: document.frames.length > 1 };
      case "layer.delete":
        return { enabled: document.layers.length > 1 };
      case "layer.mergeDown":
        return { enabled: document.canMergeDown() };
      case "layer.flatten":
        return { enabled: document.canFlatten() };
      case "layer.toggleLock":
        return { checked: document.layer.locked, enabled: true };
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
    if (id.startsWith("language.")) {
      return {
        checked: this.appSettings.language === id.slice("language.".length),
        enabled: true,
      };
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
    const language = LANGUAGES.find((l) => id === `language.${l}`);
    if (language) {
      return this.setLanguage(language);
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
      "file.settings": () => this.openSettings(),
      "file.open": () => void this.open(),
      "file.save": () => void this.save(false),
      "file.saveAs": () => void this.save(true),
      "file.exportPng": () => void this.exportPng(),
      "file.close": () => void this.closeTab(),
      "file.openFolder": () => void this.openFolder(),
      "view.filePanel": () => this.toggleFilePanel(),
      "file.nextTab": () => this.stepTab(1),
      "file.previousTab": () => this.stepTab(-1),
      "file.exit": () => void platform.controlWindow("close"),
      "edit.undo": () => this.undo(),
      "edit.redo": () => this.redo(),
      "edit.cut": () => this.cut(),
      "edit.copy": () => this.copy(),
      "edit.paste": () => void this.paste(),
      "edit.pasteAsNewSprite": () => void this.pasteAsNewSprite(),
      "edit.delete": () => this.deleteSelection(),
      "edit.selectAll": () => this.selectAll(),
      "edit.deselect": () => this.deselect(),
      "edit.apply": () => this.commitFloating(),
      "edit.flipHorizontal": () => this.flip("horizontal"),
      "edit.flipVertical": () => this.flip("vertical"),
      "edit.rotateClockwise": () => this.rotate(1),
      "edit.rotate180": () => this.rotate(2),
      "edit.rotateCounterclockwise": () => this.rotate(3),
      "edit.nudgeLeft": () => this.nudge(-1, 0),
      "edit.nudgeRight": () => this.nudge(1, 0),
      "edit.nudgeUp": () => this.nudge(0, -1),
      "edit.nudgeDown": () => this.nudge(0, 1),
      "edit.nudgeLeftFar": () => this.nudge(-NUDGE_FAR, 0),
      "edit.nudgeRightFar": () => this.nudge(NUDGE_FAR, 0),
      "edit.nudgeUpFar": () => this.nudge(0, -NUDGE_FAR),
      "edit.nudgeDownFar": () => this.nudge(0, NUDGE_FAR),
      "edit.cancel": () => {
        if (this.cancelDrag()) this.notify();
        else if (this.floating) this.cancelFloating();
        // 선택 도구에서는 Esc로 선택을 푼다(다른 도구에서는 선택을 남겨 그 안에만 그린다).
        else if (isSelectionTool(this.activeTool) && this.document.selection)
          this.deselect();
        else this.stopPlayback();
      },
      "view.grid": () => this.toggleGrid(),
      "view.tileGrid": () => this.toggleTileGrid(),
      "view.gridSettings": () => this.openGridSettings(),
      "view.onionSkin": () => this.toggleOnionSkin(),
      "view.preview": () => this.togglePreview(),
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
      "layer.mergeDown": () => this.mergeDown(),
      "layer.flatten": () => this.flatten(),
      "layer.toggleLock": () =>
        this.setLayerLocked(
          this.document.activeLayer,
          !this.document.layer.locked,
        ),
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
      console.warn(`No handler for command ${id}`);
    }
  }

  // ---- 파일 ----

  get displayName(): string {
    return this.tabName(this.tab);
  }

  /** 지금 문서나 팔레트를 저장한 뒤 바꿨는지. */
  get modified(): boolean {
    return this.tabModified(this.tab);
  }

  /** 새 그림 대화상자가 파일 패널의 폴더에서 열렸으면 그 폴더. 이름을 받아 바로 저장한다. */
  newSpriteFolder: string | null = null;

  openNewSprite(folder: string | null = null): void {
    this.newSpriteOpen = true;
    this.newSpriteFolder = folder;
    this.notify();
  }

  closeNewSprite(): void {
    this.newSpriteOpen = false;
    this.newSpriteFolder = null;
    this.notify();
  }

  openSettings(): void {
    this.settingsOpen = true;
    this.notify();
    void this.checkForUpdate();
  }

  // ---- 업데이트 ----

  /** 실행 중인 앱의 버전과 빌드 커밋. 읽기 전이면 `null`. */
  buildInfo: platform.BuildInfo | null = null;
  /** GitHub Releases와 비교한 업데이트 상태. */
  update: UpdateState = { kind: "unknown" };
  /** 개발 빌드는 설치한 앱을 덮어쓰지 않게 확인만 한다. */
  readonly canInstallUpdate = !import.meta.env.DEV;
  private pendingUpdate: platform.AvailableUpdate | null = null;
  private pendingDownloaded = false;

  /** 시작할 때와 설정 화면을 열 때 부른다. 받는 중이거나 설치 중이면 건너뛴다. */
  async checkForUpdate(): Promise<void> {
    if (!this.buildInfo) {
      try {
        this.buildInfo = await platform.buildInfo();
      } catch {
        this.buildInfo = null;
      }
    }
    const kind = this.update.kind;
    if (kind === "checking" || kind === "downloading" || kind === "installing")
      return;
    this.update = { kind: "checking" };
    this.notify();
    try {
      const found = await platform.checkUpdate();
      if (found?.version !== this.pendingUpdate?.version) {
        this.pendingUpdate = found;
        this.pendingDownloaded = false;
      }
      this.update = found
        ? { kind: "available", version: found.version }
        : { kind: "latest" };
    } catch (error) {
      // 오프라인이거나 아직 릴리즈가 없을 수 있다. 설정 화면에만 보인다.
      this.update = { kind: "failed", message: String(error) };
    }
    this.notify();
  }

  /**
   * 새 버전을 받고, 저장 확인을 거쳐 설치한다. 설치 프로그램이 앱을 끝내고 다시 켠다.
   * 저장 확인에서 취소하면 받은 파일은 두고 "업데이트 있음"으로 돌아간다.
   */
  async installUpdate(): Promise<void> {
    const pending = this.pendingUpdate;
    if (!pending || !this.canInstallUpdate) return;
    const version = pending.version;
    try {
      if (!this.pendingDownloaded) {
        this.update = { kind: "downloading", version, progress: null };
        this.notify();
        await pending.download((progress) => {
          this.update = { kind: "downloading", version, progress };
          this.notify();
        });
        this.pendingDownloaded = true;
      }
      if (!(await this.shouldClose())) {
        this.update = { kind: "available", version };
        this.notify();
        return;
      }
      this.update = { kind: "installing", version };
      this.notify();
      await pending.install();
    } catch (error) {
      this.update = { kind: "failed", message: String(error) };
      this.notify();
      await platform.showError(t("error.update"), String(error));
    }
  }

  closeSettings(): void {
    this.settingsOpen = false;
    this.notify();
  }

  openGridSettings(): void {
    this.gridSettingsOpen = true;
    this.notify();
  }

  closeGridSettings(): void {
    this.gridSettingsOpen = false;
    this.notify();
  }

  /** 대화상자가 떠 있으면 단축키를 받지 않는다. */
  get dialogOpen(): boolean {
    return this.newSpriteOpen || this.settingsOpen || this.gridSettingsOpen;
  }

  /** New Sprite 확인. 크기가 틀리면 `false`를 돌려주고 창을 그대로 둔다. */
  /**
   * 새 그림을 만든다. 파일 패널의 폴더에서 열었으면(`newSpriteFolder`) 그 폴더에 `name`.aseprite로
   * 바로 저장하고 연다. 만들지 못했으면 `false`이고 대화상자는 열린 채로 둔다.
   */
  async createSprite(
    width: number,
    height: number,
    name = "",
  ): Promise<boolean> {
    if (!isValidSize(width, height)) {
      return false;
    }
    const folder = this.newSpriteFolder;
    if (folder !== null) {
      return this.withBusy(() =>
        this.createSpriteFile(folder, name, width, height),
      );
    }
    this.closeNewSprite();
    // 새 문서는 지금 쓰던 팔레트로 시작한다.
    this.openDocument(
      Document.blank(width, height),
      null,
      new Palette(this.palette.colors),
    );
    return true;
  }

  private async createSpriteFile(
    folder: string,
    name: string,
    width: number,
    height: number,
  ): Promise<boolean> {
    const trimmed = name.trim();
    const fileName = platform.isSpritePath(trimmed)
      ? trimmed
      : `${trimmed}.aseprite`;
    if (!(await this.checkEntryName(trimmed))) return false;
    const path = childPath(folder, fileName);
    if ((await platform.fileStamp(path)) !== null) {
      await platform.showError(
        t("error.newSprite"),
        t("error.nameTaken", { name: fileName }),
      );
      return false;
    }
    const palette = new Palette(this.palette.colors);
    try {
      await platform.saveSprite(
        path,
        spriteFromDocument(Document.blank(width, height), palette.colors),
      );
    } catch (error) {
      await platform.showError(t("error.newSprite"), `${path}\n${error}`);
      return false;
    }
    this.closeNewSprite();
    await this.openPath(path);
    await this.refreshProject();
    return true;
  }

  async open(): Promise<void> {
    await this.withBusy(async () => {
      const path = await platform.chooseOpenPath();
      if (path) await this.openPath(path);
    });
  }

  /**
   * 파일을 탭으로 연다. 이미 열려 있으면 그 탭으로 옮긴다.
   * `preview`면 미리보기 탭으로 열고, 이미 미리보기 탭이 있으면 그 자리를 바꿔 쓴다.
   * 미리보기가 아니면 이미 열린 미리보기 탭도 고정한다.
   */
  private async openPath(path: string, preview = false): Promise<void> {
    const open = this.tabs.find(
      (tab) => tab.path !== null && samePathKey(tab.path) === samePathKey(path),
    );
    if (open) {
      this.selectTab(open.id);
      if (!preview) this.pinTab(open.id);
      return;
    }
    const loaded = await this.loadFile(path, this.palette.colors);
    if (!loaded) return;
    const replaced = preview
      ? this.tabs.find((tab) => tab.preview && !this.tabModified(tab))
      : undefined;
    if (replaced) this.selectTab(replaced.id);
    this.openDocument(loaded.document, path, loaded.palette, preview);
    if (replaced && this.tabs.includes(replaced)) {
      this.tabs.splice(this.tabs.indexOf(replaced), 1);
      this.notify();
    }
    this.tab.diskStamp = await platform.fileStamp(path);
    await this.reportDroppedFeatures(path, loaded.warnings);
  }

  /**
   * 파일을 읽는다. 팔레트가 없는 파일(PNG 등)은 `fallbackPalette`를 이어 쓴다.
   * 읽지 못하면 오류 창을 띄우고 `null`.
   */
  private async loadFile(
    path: string,
    fallbackPalette: readonly Rgba[],
  ): Promise<{
    document: Document;
    palette: Palette;
    warnings: string[];
  } | null> {
    try {
      if (platform.isSpritePath(path)) {
        const loaded = await platform.loadSprite(path);
        const colors = loaded.sprite.palette;
        return {
          document: documentFromSprite(loaded.sprite),
          palette: new Palette(colors.length > 0 ? colors : fallbackPalette),
          warnings: loaded.warnings,
        };
      }
      return {
        document: Document.fromImage(await platform.loadImage(path)),
        palette: new Palette(fallbackPalette),
        warnings: [],
      };
    } catch (error) {
      await platform.showError(t("error.open"), `${path}\n${error}`);
      return null;
    }
  }

  private async reportDroppedFeatures(
    path: string,
    warnings: string[],
  ): Promise<void> {
    if (warnings.length === 0) return;
    await platform.showInfo(
      t("dialog.featuresDroppedTitle"),
      `${t("dialog.featuresDroppedBody", { name: platform.fileName(path) })}\n\n${warnings.join("\n")}`,
    );
  }

  // ---- 프로젝트(폴더) ----

  /** 연 프로젝트. 열지 않았으면 `null`. */
  project: Project | null = null;

  /** 왼쪽 파일 패널이 보인다. 프로젝트가 없어도 보인다(폴더 열기 단추만 있는 빈 패널). */
  get filePanelVisible(): boolean {
    return this.appSettings.filePanel;
  }

  toggleFilePanel(): void {
    this.appSettings.filePanel = !this.appSettings.filePanel;
    this.notify();
    this.scheduleSettingsSave();
  }

  /** 파일 패널에 스프라이트 파일만 보인다. */
  get spritesOnly(): boolean {
    return this.appSettings.spritesOnly;
  }

  toggleSpritesOnly(): void {
    this.appSettings.spritesOnly = !this.appSettings.spritesOnly;
    this.notify();
    this.scheduleSettingsSave();
  }

  // ---- 미리보기 창 ----

  /** 미리보기 창이 떠 있다. 창이 인사(`hello`)하거나 닫힐 때 바뀐다. */
  previewOpen = false;

  setPreviewOpen(open: boolean): void {
    if (this.previewOpen === open) return;
    this.previewOpen = open;
    this.notify();
  }

  /** 미리보기 창을 열거나 닫는다. 연 창은 지난번 자리에 뜬다. */
  togglePreview(): void {
    if (this.previewOpen) {
      void platform.closePreviewWindow();
      this.setPreviewOpen(false);
      return;
    }
    this.setPreviewOpen(true);
    platform
      .openPreviewWindow(this.appSettings.previewWindow, () =>
        this.setPreviewOpen(false),
      )
      .catch((error: unknown) => {
        this.setPreviewOpen(false);
        void platform.showError(t("preview.title"), String(error));
      });
  }

  setPreviewBounds(bounds: WindowBounds): void {
    this.appSettings.previewWindow = bounds;
    this.scheduleSettingsSave();
  }

  setPreviewBackdrop(opacity: number): void {
    this.appSettings.previewBackdrop = Math.min(
      100,
      Math.max(0, Math.round(opacity)),
    );
    this.scheduleSettingsSave();
  }

  /**
   * 미리보기 창에 보낼 것이 바뀌었는지 가리는 값. 그림(`revision`)·프레임·탭·이름이 같으면 같다.
   * 획을 긋거나 옮기는 중에는 `revision`이 끝날 때 늘어나므로 화면 갱신 횟수(`version`)로 가린다.
   */
  previewKey(allFrames: boolean): string {
    const document = this.document;
    const live = this.drag !== null || this.floating !== null;
    return [
      this.tab.id,
      document.revision,
      document.activeFrame,
      document.frames.length,
      this.displayName,
      getLocale(),
      allFrames,
      live ? this.version : "",
    ].join("|");
  }

  /** 미리보기 창에 보낼 지금 문서. 떠 있는 픽셀(옮기는 중인 선택)도 합쳐 보인다. */
  previewMessage(allFrames: boolean): PreviewDoc {
    const document = this.document;
    const floating = this.floating ? floatingPixels(this.floating) : null;
    const frameImage = (frame: number) =>
      compositeFrame(document, frame, {
        floating: frame === document.activeFrame ? floating : null,
      }).data.buffer;
    return {
      type: "doc",
      locale: getLocale(),
      name: this.displayName,
      width: document.width,
      height: document.height,
      durations: document.frames.map((frame) => frame.duration),
      activeFrame: document.activeFrame,
      frame: frameImage(document.activeFrame),
      backdrop: this.appSettings.previewBackdrop,
      frames: allFrames
        ? document.frames.map((_, index) => frameImage(index))
        : null,
    };
  }

  openFolder(): Promise<void> {
    return this.withBusy(async () => {
      const root = await platform.chooseFolder();
      if (root) await this.openProject(root);
    });
  }

  /** 폴더를 프로젝트로 연다. 다음에 앱을 켤 때 다시 연다. */
  async openProject(root: string): Promise<boolean> {
    let listing: platform.FolderListing;
    try {
      listing = await platform.listFolder(root);
      await platform.watchFolder(root);
    } catch (error) {
      await platform.showError(t("error.openFolder"), `${root}\n${error}`);
      return false;
    }
    this.project = { root, listing };
    this.appSettings.project = root;
    this.appSettings.filePanel = true;
    this.notify();
    this.scheduleSettingsSave();
    return true;
  }

  /** 파일 목록을 새로 읽는다. 감시 알림을 기다리지 않고 앱이 바꾼 것을 바로 보일 때 쓴다. */
  private async refreshProject(): Promise<void> {
    const project = this.project;
    if (!project) return;
    try {
      project.listing = await platform.listFolder(project.root);
    } catch {
      // 감시 알림이 곧 다시 읽는다.
    }
    this.notify();
  }

  /** 파일 패널 새 이름을 검사한다. 쓸 수 없으면 오류 창을 띄우고 `false`. */
  private async checkEntryName(name: string): Promise<boolean> {
    const problem = entryNameProblem(name);
    if (problem === null) return true;
    await platform.showError(
      t("error.badName"),
      problem === "empty" ? t("error.nameEmpty") : t("error.nameInvalid"),
    );
    return false;
  }

  /** 파일 탐색기에서 보여 준다. */
  revealPath(path: string): void {
    platform.revealPath(path).catch((error: unknown) => {
      void platform.showError(t("error.reveal"), `${path}\n${error}`);
    });
  }

  /** 글자(경로)를 클립보드에 넣는다. */
  copyText(text: string): void {
    platform.copyText(text).then(
      () => this.showNotice(t("notice.copied")),
      (error: unknown) =>
        void platform.showError(t("error.copy"), String(error)),
    );
  }

  /**
   * 파일이나 폴더의 이름을 바꾼다. 그 안의 파일을 연 탭은 새 경로를 따라간다.
   * 바꿨으면(이름이 같아 할 일이 없었어도) `true`.
   */
  renameEntry(path: string, name: string): Promise<boolean> {
    return this.withBusy(async () => {
      const trimmed = name.trim();
      const target = siblingPath(path, trimmed);
      if (target === path) return true;
      if (!(await this.checkEntryName(trimmed))) return false;
      try {
        await platform.renamePath(path, target);
      } catch (error) {
        await platform.showError(t("error.rename"), String(error));
        return false;
      }
      for (const tab of this.tabs) {
        const moved = tab.path && movedPath(tab.path, path, target);
        if (moved) tab.path = moved;
      }
      await this.refreshProject();
      return true;
    });
  }

  /** 폴더 안에 새 폴더를 만든다. 만들었으면 `true`. */
  createFolder(parent: string, name: string): Promise<boolean> {
    return this.withBusy(async () => {
      const trimmed = name.trim();
      if (!(await this.checkEntryName(trimmed))) return false;
      try {
        await platform.createFolder(childPath(parent, trimmed));
      } catch (error) {
        await platform.showError(t("error.newFolder"), String(error));
        return false;
      }
      await this.refreshProject();
      return true;
    });
  }

  /**
   * 묻고 나서 휴지통으로 옮긴다. 그 파일(폴더면 그 안 파일)을 연 탭은 닫는다.
   * 저장하지 않은 변경이 있으면 확인 창에서 함께 알린다.
   */
  trashEntry(path: string): Promise<void> {
    return this.withBusy(async () => {
      const affected = this.tabs.filter(
        (tab) => tab.path !== null && movedPath(tab.path, path, path) !== null,
      );
      const discards = affected.some((tab) => this.tabModified(tab));
      if (!(await platform.confirmTrash(platform.fileName(path), discards))) {
        return;
      }
      try {
        await platform.trashPath(path);
      } catch (error) {
        await platform.showError(t("error.trash"), String(error));
        return;
      }
      for (const tab of affected) this.dropTab(tab);
      await this.refreshProject();
    });
  }

  /** 묻지 않고 탭을 닫는다. 마지막 탭이면 빈 문서가 남는다. */
  private dropTab(tab: DocumentTab): void {
    const index = this.tabs.indexOf(tab);
    if (index < 0) return;
    if (this.tabs.length === 1) {
      this.openDocument(
        Document.blank(DEFAULT_CANVAS_SIZE, DEFAULT_CANVAS_SIZE),
        null,
        new Palette(),
      );
      // 손대지 않은 "제목 없음" 탭이면 빈 문서가 이미 그 자리를 대신했다. 아니면 따로 뺀다.
      const left = this.tabs.indexOf(tab);
      if (left >= 0) this.tabs.splice(left, 1);
      if (!this.tabs.includes(this.tab)) this.activateTab(this.tabs[0]);
      return;
    }
    this.tabs.splice(index, 1);
    if (tab === this.tab) {
      this.activateTab(this.tabs[Math.min(index, this.tabs.length - 1)]);
    }
  }

  /** 파일 패널에서 고른 파일을 연다. 한 번 누르면 미리보기 탭, 두 번 누르면 고정 탭. */
  openProjectFile(path: string, preview = false): Promise<void> {
    return this.withBusy(() => this.openPath(path, preview));
  }

  /**
   * 시작할 때 부른다. 실행 인자로 받은 파일·폴더를 열고, 없으면 지난번 프로젝트를 다시 연다.
   * 바깥 변경 알림도 여기서 받기 시작한다.
   */
  async startProject(open: string | null): Promise<void> {
    await platform.onFolderChanged((paths) => void this.filesChanged(paths));
    if (open && platform.isOpenablePath(open)) {
      await this.withBusy(() => this.openPath(open));
    } else if (open) {
      await this.openProject(open);
    } else if (this.appSettings.project) {
      const root = this.appSettings.project;
      // 지난번 폴더가 사라졌으면 조용히 잊는다.
      try {
        await platform.listFolder(root);
      } catch {
        this.appSettings.project = null;
        this.scheduleSettingsSave();
        return;
      }
      await this.openProject(root);
    }
  }

  /** 프로젝트 안 파일이 바뀌었다. 목록을 새로 읽고, 열린 탭은 바깥 변경이면 다시 읽는다. */
  private async filesChanged(paths: string[]): Promise<void> {
    const project = this.project;
    if (project) {
      try {
        project.listing = await platform.listFolder(project.root);
      } catch {
        // 폴더가 잠깐 잠겼거나 지워졌다. 이전 목록을 둔다.
      }
    }
    const changed = new Set(paths.map(samePathKey));
    for (const tab of [...this.tabs]) {
      if (!tab.path || !this.tabs.includes(tab)) continue;
      if (paths.length === 0 || changed.has(samePathKey(tab.path))) {
        await this.checkDisk(tab);
      }
    }
    this.notify();
  }

  /**
   * 탭 파일이 바깥(에이전트 CLI 등)에서 바뀌었으면 다시 읽는다.
   * 앱에서 고친 것이 있으면 먼저 묻고, "내 것 유지"면 같은 변경으로는 다시 묻지 않는다.
   */
  private async checkDisk(tab: DocumentTab): Promise<void> {
    const path = tab.path;
    if (!path) return;
    const stamp = await platform.fileStamp(path);
    if (stamp === null || stamp === tab.diskStamp) return;
    if (this.tabModified(tab)) {
      this.selectTab(tab.id);
      if (!(await platform.askReload(this.tabName(tab)))) {
        tab.diskStamp = stamp;
        return;
      }
    }
    // 그 문서에 획을 긋는 중이면 끝날 때까지 기다린다.
    while (
      tab === this.tab &&
      (this.drag !== null || this.document.isEditing())
    ) {
      await new Promise((resolve) => setTimeout(resolve, RELOAD_POLL_MS));
    }
    const loaded = await this.loadFile(path, tab.palette.colors);
    if (!loaded || !this.tabs.includes(tab)) return;
    if (tab === this.tab) {
      this.stopPlayback();
      this.floating = null;
      this.lastPoint = null;
    }
    tab.document = loaded.document;
    tab.palette = loaded.palette;
    tab.paletteChanged = false;
    tab.diskStamp = stamp;
    tab.document.markAllDirty();
    this.showNotice(t("notice.reloaded", { name: this.tabName(tab) }));
  }

  /** 저장한다. 경로가 없거나 `askPath`면 위치를 묻는다. 저장했으면 `true`. */
  save(askPath: boolean): Promise<boolean> {
    return this.withBusy(() => this.saveNow(askPath));
  }

  /** 창 닫기 요청. 저장하지 않은 탭마다 그 탭을 보여 주며 묻는다. 하나라도 취소하면 닫지 않는다. */
  async shouldClose(): Promise<boolean> {
    if (this.busy) {
      return false;
    }
    return this.withBusy(async () => {
      for (const tab of [...this.tabs]) {
        if (!this.tabModified(tab)) continue;
        this.selectTab(tab.id);
        if (!(await this.confirmDiscard())) return false;
      }
      return true;
    });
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
      await platform.showError(t("error.save"), `${path}\n${error}`);
      return false;
    }
    document.markSaved();
    this.paletteChanged = false;
    this.tab.path = path;
    this.tab.diskStamp = await platform.fileStamp(path);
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
        await platform.showError(t("error.export"), `${path}\n${error}`);
      }
    });
  }

  /** 저장하지 않은 변경이 있으면 저장할지 묻는다. 계속해도 되면 `true`. */
  private async confirmDiscard(): Promise<boolean> {
    this.prepareEdit();
    if (!this.modified) {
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

  private updateTitle(): void {
    const title = `${this.displayName}${this.modified ? "*" : ""} - ${APP_TITLE}`;
    if (title !== this.title) {
      this.title = title;
      void platform.setWindowTitle(title);
    }
  }
}

function samePalette(a: readonly Rgba[], b: readonly Rgba[]): boolean {
  return (
    a.length === b.length && a.every((color, i) => colorsEqual(color, b[i]))
  );
}

/** 두 모서리 픽셀(포함)을 잇는 사각형. */
/** 떠 있는 픽셀을 합성·내려놓기에 쓰는 모양으로. */
/** 크기와 픽셀이 모두 같은지. */
function sameImage(a: PixelImage, b: PixelImage): boolean {
  if (a.width !== b.width || a.height !== b.height) return false;
  return a.data.every((value, index) => value === b.data[index]);
}

function floatingPixels(floating: Floating): FloatingPixels {
  const { rect, current } = floating;
  // 돌리면 그림이 커지므로 가운데를 `rect` 가운데에 맞춘다.
  return {
    image: current.image,
    x: rect.x + Math.floor((rect.width - current.image.width) / 2),
    y: rect.y + Math.floor((rect.height - current.image.height) / 2),
  };
}

function rectCenter(rect: PixelRect): { x: number; y: number } {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

/** 화면 좌표를 캔버스 좌표(픽셀 모서리 기준, 실수)로. */
function canvasPointOf(
  point: Point,
  layout: CanvasLayout,
): { x: number; y: number } {
  const scale = layout.area.scale;
  return {
    x: (point.x * scale - layout.originX) / layout.zoom,
    y: (point.y * scale - layout.originY) / layout.zoom,
  };
}

/** `center`에서 `point`를 보는 각도(도, 화면 기준 시계 방향). */
function pointerAngle(
  point: { x: number; y: number },
  center: { x: number; y: number },
): number {
  return (Math.atan2(point.y - center.y, point.x - center.x) * 180) / Math.PI;
}

function sameHit(a: HandleHit | null, b: HandleHit | null): boolean {
  if (a === null || b === null) return a === b;
  if (a.kind === "rotate" || b.kind === "rotate") return a.kind === b.kind;
  return a.handle.sx === b.handle.sx && a.handle.sy === b.handle.sy;
}

/** 핸들 방향의 크기 조절 커서. 틀을 돌린 만큼 가장 가까운 45도 방향으로 바꾼다. */
function resizeCursor(handle: Handle, angle: number): string {
  const cursors = ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"];
  const direction = (Math.atan2(handle.sy, handle.sx) * 180) / Math.PI + angle;
  const step = Math.round(direction / 45);
  return cursors[((step % 4) + 4) % 4];
}

function sameRect(a: PixelRect, b: PixelRect): boolean {
  return (
    a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
  );
}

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

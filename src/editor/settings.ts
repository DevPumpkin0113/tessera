/**
 * 화면에서 바꾸고 앱이 저장하는 사용자 설정(`settings.json`, 단축키 파일과 같은 폴더).
 * 단축키는 사람이 직접 고치는 `keymap.json`에 따로 둔다.
 */

import {
  type Brush,
  BRUSH_SHAPES,
  clampBrushSize,
  type Ink,
  INK_MODES,
  MAX_OPACITY,
  MAX_TOLERANCE,
  ROTATION_ALGORITHMS,
  type RotationAlgorithm,
  SIMPLE_INK,
} from "../core";
import { type Language, LANGUAGES } from "../i18n";
import {
  DEFAULT_GRID,
  GRID_MODES,
  type GridSettings,
  MAX_GRID_CELL,
  MAX_GRID_OFFSET,
  MIN_GRID_CELL,
} from "./grid";
import { MAX_TEXT_SIZE, MIN_TEXT_SIZE, type TextStyle } from "./text";
import type { WindowBounds } from "./previewLink";

/** 그리는 도구에서 오른쪽 버튼이 하는 일. */
export const RIGHT_CLICK_MODES = ["erase", "background", "pan"] as const;
export type RightClickMode = (typeof RIGHT_CLICK_MODES)[number];

/** 텍스트 도구 글자 길이 제한. 설정 파일이 지나치게 커지지 않게. */
const MAX_TEXT_LENGTH = 1000;

/** 도구 옵션 줄에서 바꾸는 값. 도구를 바꿔도, 앱을 다시 켜도 유지된다. */
export interface ToolSettings {
  /** 연필·직선·사각형·타원의 붓. */
  brush: Brush;
  /** 지우개의 붓. 오른쪽 버튼으로 지울 때도 쓴다. */
  eraserBrush: Brush;
  /** 연필·지우개 자유 획의 ㄴ자 모서리를 빼서 1픽셀 선을 깔끔하게. 1픽셀 붓에서만 쓰인다. */
  pixelPerfect: boolean;
  /** 연필·직선·도형·채우기가 색을 섞는 방법과 불투명도. */
  ink: Ink;
  /** 스포이트가 색을 읽는 곳과 투명 픽셀 처리. */
  eyedropper: EyedropperSettings;
  /** 사각형·타원을 채워서 그린다. */
  shapeFilled: boolean;
  /** 채우기가 칠할 영역을 고르는 방법. */
  fill: RegionSettings;
  /** 자동 선택이 영역을 고르는 방법. */
  wand: RegionSettings;
  /** 선택 영역을 임의 각도로 돌리는 방법. 끄는 동안은 늘 빠른 방법으로 보여 준다. */
  rotation: RotationAlgorithm;
  text: string;
  textStyle: TextStyle;
}

export const REGION_SAMPLES = ["layer", "merged"] as const;
/** 색을 읽을 곳: 현재 레이어, 또는 보이는 레이어를 합친 그림. */
export type RegionSample = (typeof REGION_SAMPLES)[number];

export interface RegionSettings {
  /** 이어진 같은 색만(아니면 캔버스 전체의 같은 색). */
  contiguous: boolean;
  /** 채널마다 허용하는 차이(0~255). */
  tolerance: number;
  /** 대각선으로 붙은 픽셀도 이어진 것으로 본다. */
  diagonal: boolean;
  sample: RegionSample;
}

const DEFAULT_REGION: RegionSettings = {
  contiguous: true,
  tolerance: 0,
  diagonal: false,
  sample: "layer",
};

export interface EyedropperSettings {
  sample: RegionSample;
  /** 투명한 픽셀도 집는다(아니면 건너뛴다). */
  pickTransparent: boolean;
}

export const DEFAULT_TOOL_SETTINGS: ToolSettings = {
  brush: { size: 1, shape: "circle" },
  eraserBrush: { size: 1, shape: "circle" },
  pixelPerfect: false,
  ink: SIMPLE_INK,
  eyedropper: { sample: "merged", pickTransparent: false },
  shapeFilled: false,
  fill: DEFAULT_REGION,
  wand: DEFAULT_REGION,
  rotation: "rotsprite",
  text: "Text",
  textStyle: { font: "monospace", size: 12 },
};

export interface AppSettings {
  /** 화면 언어. `system`은 운영체제 언어를 따른다. */
  language: Language;
  rightClick: RightClickMode;
  /** 칸 격자(보기 → 격자 설정). */
  grid: GridSettings;
  tools: ToolSettings;
  /** 캔버스 위 도구 막대를 펼쳐 모든 도구를 보인다. 접으면 주요 도구만 보인다. */
  toolsExpanded: boolean;
  /** 왼쪽 파일 패널을 보인다. 프로젝트를 열었을 때만 뜬다. */
  filePanel: boolean;
  /** 파일 패널에 스프라이트 파일(.aseprite·.ase)만 보인다. */
  spritesOnly: boolean;
  /** 마지막으로 연 프로젝트 폴더. 시작할 때 다시 연다. */
  project: string | null;
  /** 미리보기 창을 마지막에 둔 자리(논리 픽셀). 다음에 열 때 같은 자리에 연다. */
  previewWindow: WindowBounds | null;
  /** 미리보기 창 배경의 불투명도(%). 0이면 칠한 픽셀만 보이고 창 뒤가 비친다. */
  previewBackdrop: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  language: "system",
  rightClick: "erase",
  grid: DEFAULT_GRID,
  tools: DEFAULT_TOOL_SETTINGS,
  toolsExpanded: false,
  filePanel: true,
  spritesOnly: false,
  project: null,
  previewWindow: null,
  previewBackdrop: 100,
};

export function defaultSettings(): AppSettings {
  return structuredClone(DEFAULT_SETTINGS);
}

/** 값 하나를 읽는다. 맞지 않으면 `undefined`. */
type Reader<T> = (value: unknown) => T | undefined;

const bool: Reader<boolean> = (value) =>
  typeof value === "boolean" ? value : undefined;

function oneOf<T extends string>(options: readonly T[]): Reader<T> {
  return (value) => (options.includes(value as T) ? (value as T) : undefined);
}

function text(maxLength: number): Reader<string> {
  return (value) =>
    typeof value === "string" && value.length <= maxLength ? value : undefined;
}

/** 범위 밖 숫자는 범위 안으로 맞춰 읽는다. 숫자가 아니면 `undefined`. */
function clamped(min: number, max: number): Reader<number> {
  return (value) =>
    typeof value === "number" && Number.isFinite(value)
      ? Math.min(max, Math.max(min, Math.round(value)))
      : undefined;
}

/** 창 크기 한도(논리 픽셀). 모니터 배치가 바뀌어도 터무니없는 값은 받지 않는다. */
const WINDOW_COORD_LIMIT = 100_000;
const WINDOW_MIN_SIZE = 100;

const windowBounds: Reader<WindowBounds> = (value) => {
  if (!isObject(value)) return undefined;
  const coord = clamped(-WINDOW_COORD_LIMIT, WINDOW_COORD_LIMIT);
  const size = clamped(WINDOW_MIN_SIZE, WINDOW_COORD_LIMIT);
  const read = {
    x: coord(value.x),
    y: coord(value.y),
    width: size(value.width),
    height: size(value.height),
  };
  return read.x !== undefined &&
    read.y !== undefined &&
    read.width !== undefined &&
    read.height !== undefined
    ? (read as WindowBounds)
    : undefined;
};

const textStyle: Reader<TextStyle> = (value) => {
  if (!isObject(value)) return undefined;
  const readFont = text(200)(value.font);
  const readSize = clamped(MIN_TEXT_SIZE, MAX_TEXT_SIZE)(value.size);
  return readFont !== undefined && readFont !== "" && readSize !== undefined
    ? { font: readFont, size: readSize }
    : undefined;
};

const brush: Reader<Brush> = (value) => {
  if (!isObject(value)) return undefined;
  const shape = oneOf(BRUSH_SHAPES)(value.shape);
  const size =
    typeof value.size === "number" && Number.isFinite(value.size)
      ? clampBrushSize(value.size)
      : undefined;
  return shape && size !== undefined ? { size, shape } : undefined;
};

/** 빠진 항목은 기본값으로 채우고, 틀린 항목이 하나라도 있으면 통째로 버린다. */
const region: Reader<RegionSettings> = (value) => {
  if (!isObject(value)) return undefined;
  const read = {
    contiguous: bool(value.contiguous ?? DEFAULT_REGION.contiguous),
    tolerance: clamped(
      0,
      MAX_TOLERANCE,
    )(value.tolerance ?? DEFAULT_REGION.tolerance),
    diagonal: bool(value.diagonal ?? DEFAULT_REGION.diagonal),
    sample: oneOf(REGION_SAMPLES)(value.sample ?? DEFAULT_REGION.sample),
  };
  return Object.values(read).every((v) => v !== undefined)
    ? (read as RegionSettings)
    : undefined;
};

const ink: Reader<Ink> = (value) => {
  if (!isObject(value)) return undefined;
  const mode = oneOf(INK_MODES)(value.mode ?? SIMPLE_INK.mode);
  const opacity = clamped(0, MAX_OPACITY)(value.opacity ?? SIMPLE_INK.opacity);
  return mode && opacity !== undefined ? { mode, opacity } : undefined;
};

const eyedropper: Reader<EyedropperSettings> = (value) => {
  if (!isObject(value)) return undefined;
  const defaults = DEFAULT_TOOL_SETTINGS.eyedropper;
  const sample = oneOf(REGION_SAMPLES)(value.sample ?? defaults.sample);
  const pickTransparent = bool(
    value.pickTransparent ?? defaults.pickTransparent,
  );
  return sample && pickTransparent !== undefined
    ? { sample, pickTransparent }
    : undefined;
};

/** 빠진 항목은 기본값으로 채우고, 틀린 항목이 하나라도 있으면 통째로 버린다. */
const grid: Reader<GridSettings> = (value) => {
  if (!isObject(value)) return undefined;
  const cell = clamped(MIN_GRID_CELL, MAX_GRID_CELL);
  const offset = clamped(0, MAX_GRID_OFFSET);
  const read = {
    mode: oneOf(GRID_MODES)(value.mode ?? DEFAULT_GRID.mode),
    width: cell(value.width ?? DEFAULT_GRID.width),
    height: cell(value.height ?? DEFAULT_GRID.height),
    x: offset(value.x ?? DEFAULT_GRID.x),
    y: offset(value.y ?? DEFAULT_GRID.y),
  };
  return Object.values(read).every((v) => v !== undefined)
    ? (read as GridSettings)
    : undefined;
};

/** 도구 옵션 항목마다 읽는 방법. 새 옵션은 `ToolSettings`, 기본값, 여기에 함께 더한다. */
const TOOL_READERS: { [K in keyof ToolSettings]: Reader<ToolSettings[K]> } = {
  brush,
  eraserBrush: brush,
  pixelPerfect: bool,
  ink,
  eyedropper,
  shapeFilled: bool,
  fill: region,
  wand: region,
  rotation: oneOf(ROTATION_ALGORITHMS),
  text: text(MAX_TEXT_LENGTH),
  textStyle,
};

/** 파일 내용을 읽는다. 맞지 않거나 모르는 값은 기본값으로 두고 문제 목록에 적는다. */
export function parseSettings(value: unknown): {
  settings: AppSettings;
  problems: string[];
} {
  const settings = defaultSettings();
  const problems: string[] = [];
  if (!isObject(value)) {
    return { settings, problems: ["settings must be a JSON object"] };
  }
  for (const [key, entry] of Object.entries(value)) {
    if (key === "language") {
      const language = oneOf(LANGUAGES)(entry);
      if (language) settings.language = language;
      else problems.push(`language must be one of ${LANGUAGES.join(", ")}`);
    } else if (key === "rightClick") {
      const mode = oneOf(RIGHT_CLICK_MODES)(entry);
      if (mode) settings.rightClick = mode;
      else
        problems.push(
          `rightClick must be one of ${RIGHT_CLICK_MODES.join(", ")}`,
        );
    } else if (key === "grid") {
      const read = grid(entry);
      if (read) settings.grid = read;
      else problems.push("invalid grid setting");
    } else if (key === "tools") {
      problems.push(...readTools(entry, settings.tools));
    } else if (key === "filePanel") {
      const visible = bool(entry);
      if (visible !== undefined) settings.filePanel = visible;
      else problems.push("filePanel must be true or false");
    } else if (key === "spritesOnly") {
      const only = bool(entry);
      if (only !== undefined) settings.spritesOnly = only;
      else problems.push("spritesOnly must be true or false");
    } else if (key === "project") {
      if (entry === null || typeof entry === "string") settings.project = entry;
      else problems.push("project must be a folder path or null");
    } else if (key === "previewWindow") {
      const bounds = entry === null ? null : windowBounds(entry);
      if (bounds !== undefined) settings.previewWindow = bounds;
      else problems.push("previewWindow must be {x, y, width, height} or null");
    } else if (key === "previewBackdrop") {
      const opacity = clamped(0, 100)(entry);
      if (opacity !== undefined) settings.previewBackdrop = opacity;
      else problems.push("previewBackdrop must be a number from 0 to 100");
    } else if (key === "toolsExpanded") {
      const expanded = bool(entry);
      if (expanded !== undefined) settings.toolsExpanded = expanded;
      else problems.push("toolsExpanded must be true or false");
    } else {
      problems.push(`unknown setting: ${key}`);
    }
  }
  return { settings, problems };
}

function readTools(value: unknown, into: ToolSettings): string[] {
  if (!isObject(value)) return ["tools must be a JSON object"];
  const problems: string[] = [];
  for (const [key, entry] of Object.entries(value)) {
    if (!Object.hasOwn(TOOL_READERS, key)) {
      problems.push(`unknown tool setting: ${key}`);
      continue;
    }
    const name = key as keyof ToolSettings;
    const read = TOOL_READERS[name](entry);
    if (read === undefined) problems.push(`invalid tool setting: ${key}`);
    else (into as unknown as Record<string, unknown>)[name] = read;
  }
  return problems;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function serializeSettings(settings: AppSettings): string {
  return `${JSON.stringify(settings, null, 2)}\n`;
}

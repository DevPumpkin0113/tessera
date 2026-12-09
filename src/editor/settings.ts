/**
 * 화면에서 바꾸고 앱이 저장하는 사용자 설정(`settings.json`, 단축키 파일과 같은 폴더).
 * 단축키는 사람이 직접 고치는 `keymap.json`에 따로 둔다.
 */

import { type Brush, BRUSH_SHAPES, clampBrushSize } from "../core";
import { MAX_TEXT_SIZE, MIN_TEXT_SIZE, type TextStyle } from "./text";

/** 그리는 도구에서 오른쪽 버튼이 하는 일. */
export const RIGHT_CLICK_MODES = ["erase", "background", "pan"] as const;
export type RightClickMode = (typeof RIGHT_CLICK_MODES)[number];

export const RIGHT_CLICK_LABELS: Record<RightClickMode, string> = {
  erase: "Erase",
  background: "Background color",
  pan: "Scroll",
};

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
  /** 사각형·타원을 채워서 그린다. */
  shapeFilled: boolean;
  /** 채우기: 이어진 같은 색만(아니면 캔버스 전체의 같은 색). */
  fillContiguous: boolean;
  /** 자동 선택: 이어진 같은 색만. */
  wandContiguous: boolean;
  text: string;
  textStyle: TextStyle;
}

export const DEFAULT_TOOL_SETTINGS: ToolSettings = {
  brush: { size: 1, shape: "circle" },
  eraserBrush: { size: 1, shape: "circle" },
  pixelPerfect: false,
  shapeFilled: false,
  fillContiguous: true,
  wandContiguous: true,
  text: "Text",
  textStyle: { font: "monospace", size: 12 },
};

export interface AppSettings {
  rightClick: RightClickMode;
  tools: ToolSettings;
}

export const DEFAULT_SETTINGS: AppSettings = {
  rightClick: "erase",
  tools: DEFAULT_TOOL_SETTINGS,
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

/** 도구 옵션 항목마다 읽는 방법. 새 옵션은 `ToolSettings`, 기본값, 여기에 함께 더한다. */
const TOOL_READERS: { [K in keyof ToolSettings]: Reader<ToolSettings[K]> } = {
  brush,
  eraserBrush: brush,
  pixelPerfect: bool,
  shapeFilled: bool,
  fillContiguous: bool,
  wandContiguous: bool,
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
    if (key === "rightClick") {
      const mode = oneOf(RIGHT_CLICK_MODES)(entry);
      if (mode) settings.rightClick = mode;
      else
        problems.push(
          `rightClick must be one of ${RIGHT_CLICK_MODES.join(", ")}`,
        );
    } else if (key === "tools") {
      problems.push(...readTools(entry, settings.tools));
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

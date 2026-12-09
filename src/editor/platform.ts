/** Tauri 쪽 기능: 파일 대화상자, 파일 읽기·쓰기(.aseprite, PNG), 실행 인자, 창. 화면 쪽 나머지는 이 모듈만 거친다. */

import { invoke } from "@tauri-apps/api/core";
import { homeDir, join } from "@tauri-apps/api/path";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ask, message, open, save } from "@tauri-apps/plugin-dialog";
import { PixelImage, type Rgba, type SpriteData } from "../core";

const SPRITE_EXTENSIONS = ["aseprite", "ase"];
const IMAGE_EXTENSIONS = ["png", "gif", "bmp", "jpg", "jpeg"];
const SPRITE_FILTER = { name: "Aseprite", extensions: SPRITE_EXTENSIONS };
const PNG_FILTER = { name: "PNG", extensions: ["png"] };
const OPEN_FILTERS = [
  {
    name: "All supported",
    extensions: [...SPRITE_EXTENSIONS, ...IMAGE_EXTENSIONS],
  },
  SPRITE_FILTER,
  { name: "Images", extensions: IMAGE_EXTENSIONS },
];
const UNTITLED_NAME = "untitled";
/** 스프라이트 묶음 앞의 머리말 길이(u32). 묶음 구조는 `src-tauri/src/sprite.rs`. */
const PACKAGE_LENGTH_BYTES = 4;
const RGBA_BYTES = 4;
/** `load_image` 응답 앞의 너비·높이(u32 두 개). */
const IMAGE_HEADER_BYTES = 8;
/** `save_png` 요청 앞의 경로 길이·너비·높이(u32 세 개). */
const SAVE_HEADER_BYTES = 12;

export interface StartupOptions {
  canvasSize: number | null;
  zoom: number | null;
  bench: boolean;
  noise: boolean;
}

export function startupOptions(): Promise<StartupOptions> {
  return invoke<StartupOptions>("startup_options");
}

export function finishBench(report: string): Promise<void> {
  return invoke("finish_bench", { report });
}

/** 열 파일을 고른다. 취소하면 `null`. */
export async function chooseOpenPath(): Promise<string | null> {
  const path = await open({
    multiple: false,
    directory: false,
    filters: OPEN_FILTERS,
  });
  return typeof path === "string" ? path : null;
}

/** .aseprite로 저장할 경로인지. 아니면 PNG로 저장한다. */
export function isSpritePath(path: string): boolean {
  return SPRITE_EXTENSIONS.includes(extensionOf(path));
}

/**
 * 저장할 위치를 고른다. 기본은 .aseprite이고, `.png`로 고르면 PNG로 저장한다.
 * 확장자가 없거나 모르는 것이면 `.aseprite`를 붙인다. 취소하면 `null`.
 */
export async function chooseSavePath(
  currentPath: string | null,
): Promise<string | null> {
  const defaultPath = isSavablePath(currentPath)
    ? currentPath
    : await defaultPathFor(currentPath, SPRITE_EXTENSIONS[0]);
  const path = await save({
    defaultPath,
    filters: [SPRITE_FILTER, PNG_FILTER],
  });
  if (!path) return null;
  return isSavablePath(path) ? path : `${path}.${SPRITE_EXTENSIONS[0]}`;
}

/** PNG로 내보낼 위치를 고른다. 문서 파일 이름에 `.png`를 붙여 제안한다. 취소하면 `null`. */
export async function chooseExportPath(
  currentPath: string | null,
): Promise<string | null> {
  const path = await save({
    defaultPath: await defaultPathFor(currentPath, "png"),
    filters: [PNG_FILTER],
  });
  if (!path) return null;
  return extensionOf(path) === "png" ? path : `${path}.png`;
}

function isSavablePath(path: string | null): path is string {
  return path !== null && (isSpritePath(path) || extensionOf(path) === "png");
}

function extensionOf(path: string): string {
  const name = fileName(path);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/** 지금 파일과 같은 폴더·이름에 확장자만 바꾼 경로. 파일이 없으면 홈 폴더의 `untitled`. */
async function defaultPathFor(
  currentPath: string | null,
  extension: string,
): Promise<string> {
  if (currentPath === null) {
    return join(await homeDir(), `${UNTITLED_NAME}.${extension}`);
  }
  const ext = extensionOf(currentPath);
  const base = ext ? currentPath.slice(0, -(ext.length + 1)) : currentPath;
  return `${base}.${extension}`;
}

export function fileName(path: string): string {
  return path.split(/[/\\]/).pop() ?? path;
}

export async function loadImage(path: string): Promise<PixelImage> {
  const bytes = await invoke<ArrayBuffer>("load_image", { path });
  const view = new DataView(bytes);
  const width = view.getUint32(0, true);
  const height = view.getUint32(4, true);
  return new PixelImage(
    width,
    height,
    new Uint8ClampedArray(bytes.slice(IMAGE_HEADER_BYTES)),
  );
}

export async function savePng(path: string, image: PixelImage): Promise<void> {
  const pathBytes = new TextEncoder().encode(path);
  const body = new Uint8Array(
    SAVE_HEADER_BYTES + pathBytes.length + image.data.length,
  );
  const view = new DataView(body.buffer);
  view.setUint32(0, pathBytes.length, true);
  view.setUint32(4, image.width, true);
  view.setUint32(8, image.height, true);
  body.set(pathBytes, SAVE_HEADER_BYTES);
  body.set(image.data, SAVE_HEADER_BYTES + pathBytes.length);
  await invoke("save_png", body);
}

export interface LoadedSprite {
  sprite: SpriteData;
  /** tessera에 없는 기능이라 바꾸거나 뺀 내용. 다시 저장하면 파일에서 빠진다. */
  warnings: string[];
}

interface PackageHeader {
  path?: string;
  width: number;
  height: number;
  layers: { name: string; visible: boolean }[];
  durations: number[];
  cels: [number, number][];
  palette: [number, number, number, number][];
  warnings?: string[];
}

/** .aseprite 파일을 읽는다. 셀은 캔버스 크기로 펼쳐서 온다. */
export async function loadSprite(path: string): Promise<LoadedSprite> {
  const bytes = await invoke<ArrayBuffer>("load_sprite", { path });
  const jsonLength = new DataView(bytes).getUint32(0, true);
  const jsonEnd = PACKAGE_LENGTH_BYTES + jsonLength;
  const header = JSON.parse(
    new TextDecoder().decode(bytes.slice(PACKAGE_LENGTH_BYTES, jsonEnd)),
  ) as PackageHeader;
  const celBytes = header.width * header.height * RGBA_BYTES;
  const cels = header.cels.map(([layer, frame], index) => {
    const start = jsonEnd + index * celBytes;
    const data = new Uint8ClampedArray(bytes.slice(start, start + celBytes));
    return {
      layer,
      frame,
      image: new PixelImage(header.width, header.height, data),
    };
  });
  return {
    sprite: {
      width: header.width,
      height: header.height,
      layers: header.layers,
      durations: header.durations,
      cels,
      palette: header.palette.map(([r, g, b, a]): Rgba => ({ r, g, b, a })),
    },
    warnings: header.warnings ?? [],
  };
}

/** .aseprite로 저장한다. */
export async function saveSprite(
  path: string,
  sprite: SpriteData,
): Promise<void> {
  const header: PackageHeader = {
    path,
    width: sprite.width,
    height: sprite.height,
    layers: sprite.layers.map(({ name, visible }) => ({ name, visible })),
    durations: [...sprite.durations],
    cels: sprite.cels.map((cel) => [cel.layer, cel.frame]),
    palette: sprite.palette.map(({ r, g, b, a }) => [r, g, b, a]),
  };
  const json = new TextEncoder().encode(JSON.stringify(header));
  const celBytes = sprite.width * sprite.height * RGBA_BYTES;
  const body = new Uint8Array(
    PACKAGE_LENGTH_BYTES + json.length + celBytes * sprite.cels.length,
  );
  new DataView(body.buffer).setUint32(0, json.length, true);
  body.set(json, PACKAGE_LENGTH_BYTES);
  sprite.cels.forEach((cel, index) => {
    body.set(
      cel.image.data,
      PACKAGE_LENGTH_BYTES + json.length + index * celBytes,
    );
  });
  await invoke("save_sprite", body);
}

export interface KeymapFile {
  /** 설정 파일 위치. 파일이 없어도 만들 위치를 알려 준다. */
  path: string;
  /** 파일 내용. 파일이 없으면 `null`. */
  contents: string | null;
}

export function readKeymapFile(): Promise<KeymapFile> {
  return invoke<KeymapFile>("read_keymap");
}

/** PNG로 저장하면 레이어·프레임이 남지 않는다고 알리고 계속할지 묻는다. */
export function confirmFlattenedPng(): Promise<boolean> {
  return ask(
    "PNG keeps only the current frame with visible layers merged. Other layers and frames are not saved.",
    {
      title: "Save as PNG?",
      kind: "warning",
      okLabel: "Save",
      cancelLabel: "Cancel",
    },
  );
}

export type DiscardAnswer = "save" | "discard" | "cancel";

const SAVE_LABEL = "Save";
const DISCARD_LABEL = "Don't Save";

export async function askSaveChanges(name: string): Promise<DiscardAnswer> {
  const answer = await message(
    "Your changes will be lost if you don't save them.",
    {
      title: `Save changes to ${name}?`,
      kind: "warning",
      buttons: { yes: SAVE_LABEL, no: DISCARD_LABEL, cancel: "Cancel" },
    },
  );
  // 사용자 지정 버튼이면 글자가, 아니면 기본 이름이 온다.
  if (answer === SAVE_LABEL || answer === "Yes") return "save";
  if (answer === DISCARD_LABEL || answer === "No") return "discard";
  return "cancel";
}

export async function showInfo(title: string, detail: string): Promise<void> {
  await message(detail, { title, kind: "info" });
}

export async function showError(title: string, detail: string): Promise<void> {
  await message(detail, { title, kind: "error" });
}

export function setWindowTitle(title: string): Promise<void> {
  window.document.title = title;
  return getCurrentWindow().setTitle(title);
}

export type WindowAction = "minimize" | "toggleMaximize" | "close";

/** 커스텀 타이틀바의 창 버튼. `close`는 닫기 요청을 거치므로 저장 확인이 뜬다. */
export function controlWindow(action: WindowAction): Promise<void> {
  return getCurrentWindow()[action]();
}

/** 최대화 여부가 바뀔 때마다 알린다. 해제 함수를 돌려준다. */
export function watchMaximized(
  onChange: (maximized: boolean) => void,
): () => void {
  const appWindow = getCurrentWindow();
  let disposed = false;
  let stop: (() => void) | undefined;
  const update = () => {
    void appWindow.isMaximized().then((value) => {
      if (!disposed) onChange(value);
    });
  };
  update();
  void appWindow.onResized(update).then((unlisten) => {
    if (disposed) unlisten();
    else stop = unlisten;
  });
  return () => {
    disposed = true;
    stop?.();
  };
}

/** 창 닫기 요청을 가로챈다. `shouldClose`가 `false`면 닫지 않는다. */
export function onCloseRequested(
  shouldClose: () => Promise<boolean>,
): Promise<() => void> {
  const appWindow = getCurrentWindow();
  return appWindow.onCloseRequested(async (event) => {
    event.preventDefault();
    if (await shouldClose()) {
      await appWindow.destroy();
    }
  });
}

/** Tauri 쪽 기능: 파일 대화상자, 파일 읽기·쓰기(.aseprite, PNG), 실행 인자, 창. 화면 쪽 나머지는 이 모듈만 거친다. */

import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { homeDir, join } from "@tauri-apps/api/path";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ask, message, open, save } from "@tauri-apps/plugin-dialog";
import { check } from "@tauri-apps/plugin-updater";
import { t } from "../i18n";
import type { WindowBounds } from "./previewLink";
import {
  decodeSpritePackage,
  encodeSpritePackage,
  type LoadedSprite,
  PixelImage,
  type SpriteData,
} from "../core";

const SPRITE_EXTENSIONS = ["aseprite", "ase"];
const IMAGE_EXTENSIONS = ["png", "gif", "bmp", "jpg", "jpeg"];
const SPRITE_FILTER = { name: "Aseprite", extensions: SPRITE_EXTENSIONS };
const PNG_FILTER = { name: "PNG", extensions: ["png"] };
/** 열기 대화상자의 파일 종류. 이름이 지금 언어를 따라야 해서 열 때마다 만든다. */
const openFilters = () => [
  {
    name: t("filter.allSupported"),
    extensions: [...SPRITE_EXTENSIONS, ...IMAGE_EXTENSIONS],
  },
  SPRITE_FILTER,
  { name: t("filter.images"), extensions: IMAGE_EXTENSIONS },
];
const UNTITLED_NAME = "untitled";

/** `load_image` 응답 앞의 너비·높이(u32 두 개). */
const IMAGE_HEADER_BYTES = 8;
/** `save_png` 요청 앞의 경로 길이·너비·높이(u32 세 개). */
const SAVE_HEADER_BYTES = 12;

export interface StartupOptions {
  canvasSize: number | null;
  zoom: number | null;
  bench: boolean;
  noise: boolean;
  /** 시작할 때 열 파일이나 폴더. */
  open: string | null;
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
    filters: openFilters(),
  });
  return typeof path === "string" ? path : null;
}

/** 프로젝트로 열 폴더를 고른다. 취소하면 `null`. */
export async function chooseFolder(): Promise<string | null> {
  const path = await open({ multiple: false, directory: true });
  return typeof path === "string" ? path : null;
}

/** 프로젝트 폴더 안의 하위 폴더와 그림 파일(`src-tauri/src/project.rs`). */
export interface FolderEntry {
  path: string;
  /** 폴더 기준 경로. 구분자는 `/`. */
  relative: string;
  isDir: boolean;
}

export interface FolderListing {
  entries: FolderEntry[];
  /** 항목이 너무 많아 뒤를 버렸다. */
  truncated: boolean;
}

export function listFolder(path: string): Promise<FolderListing> {
  return invoke<FolderListing>("list_folder", { path });
}

/** 폴더 감시를 시작한다(전에 보던 폴더는 그만 본다). */
export function watchFolder(path: string): Promise<void> {
  return invoke("watch_folder", { path });
}

/** 바깥에서 바뀐 경로를 받는다. 빈 목록은 놓친 알림이 있어 전부 다시 봐야 한다는 뜻이다. */
export async function onFolderChanged(
  handle: (paths: string[]) => void,
): Promise<void> {
  await listen<string[]>("folder-changed", ({ payload }) => handle(payload));
}

/** 파일 수정 시각과 크기를 묶은 표시. 파일이 없으면 `null`. */
export function fileStamp(path: string): Promise<string | null> {
  return invoke<string | null>("file_stamp", { path });
}

/** 파일이나 폴더의 이름을 바꾼다. 같은 이름이 있으면 실패한다. */
export function renamePath(from: string, to: string): Promise<void> {
  return invoke("rename_path", { from, to });
}

/** 새 폴더를 만든다. 이미 있으면 실패한다. */
export function createFolder(path: string): Promise<void> {
  return invoke("create_folder", { path });
}

/** 휴지통으로 옮긴다. */
export function trashPath(path: string): Promise<void> {
  return invoke("trash_path", { path });
}

/** 글자를 클립보드에 넣는다. 웹 클립보드는 창에 초점이 없으면 실패해서 Tauri 플러그인을 쓴다. */
export function copyText(text: string): Promise<void> {
  return writeText(text);
}

/** 파일 탐색기에서 그 항목을 골라 보여 준다. */
export function revealPath(path: string): Promise<void> {
  return invoke("reveal_path", { path });
}

/** 휴지통으로 옮길지 묻는다. 열린 탭의 저장 안 한 변경이 함께 버려지면 그것도 알린다. */
export function confirmTrash(
  name: string,
  discardsChanges: boolean,
): Promise<boolean> {
  const body = t("dialog.trashBody");
  return ask(discardsChanges ? `${body}\n${t("dialog.trashDiscards")}` : body, {
    title: t("dialog.trashTitle", { name }),
    kind: "warning",
    okLabel: t("dialog.trash"),
    cancelLabel: t("dialog.cancel"),
  });
}

/** 열린 파일이 바깥에서 바뀌었는데 앱에도 저장 안 한 변경이 있을 때 다시 읽을지 묻는다. */
export function askReload(name: string): Promise<boolean> {
  return ask(t("dialog.reloadBody"), {
    title: t("dialog.reloadTitle", { name }),
    kind: "warning",
    okLabel: t("dialog.reload"),
    cancelLabel: t("dialog.keepMine"),
  });
}

/** tessera가 열 수 있는 그림 파일인지(확장자로 본다). */
export function isOpenablePath(path: string): boolean {
  const extension = extensionOf(path);
  return (
    SPRITE_EXTENSIONS.includes(extension) ||
    IMAGE_EXTENSIONS.includes(extension)
  );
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

/** 경로의 부모 폴더. 구분자가 없으면 그대로 준다. */
export function parentFolder(path: string): string {
  const cut = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return cut > 0 ? path.slice(0, cut) : path;
}

export async function loadImage(path: string): Promise<PixelImage> {
  return decodeImage(await invoke<ArrayBuffer>("load_image", { path }));
}

/** `[너비 u32][높이 u32][RGBA]` 응답을 그림으로 바꾼다. */
function decodeImage(bytes: ArrayBuffer): PixelImage {
  const view = new DataView(bytes);
  const width = view.getUint32(0, true);
  const height = view.getUint32(4, true);
  return new PixelImage(
    width,
    height,
    new Uint8ClampedArray(bytes.slice(IMAGE_HEADER_BYTES)),
  );
}

/** 시스템 클립보드의 그림. 그림이 없으면 `null`. */
export async function readClipboardImage(): Promise<PixelImage | null> {
  const bytes = await invoke<ArrayBuffer>("read_clipboard_image");
  return bytes.byteLength === 0 ? null : decodeImage(bytes);
}

/** 그림을 시스템 클립보드에 올려 다른 프로그램에 붙여 넣을 수 있게 한다. */
export async function writeClipboardImage(image: PixelImage): Promise<void> {
  const body = new Uint8Array(IMAGE_HEADER_BYTES + image.data.length);
  const view = new DataView(body.buffer);
  view.setUint32(0, image.width, true);
  view.setUint32(4, image.height, true);
  body.set(image.data, IMAGE_HEADER_BYTES);
  await invoke("write_clipboard_image", body);
}

/** 창에 파일을 끌어다 놓았을 때. `point`는 창 안 CSS 픽셀 위치다. */
export interface FileDrop {
  paths: string[];
  point: { x: number; y: number };
}

/** 파일을 끌어다 놓는 것을 듣는다. 돌려준 함수로 그만 듣는다. */
export async function onFileDrop(
  handler: (drop: FileDrop) => void,
): Promise<() => void> {
  return getCurrentWebview().onDragDropEvent((event) => {
    if (event.payload.type !== "drop") return;
    const scale = window.devicePixelRatio;
    const { x, y } = event.payload.position;
    handler({
      paths: event.payload.paths,
      point: { x: x / scale, y: y / scale },
    });
  });
}

/** 붙여 넣을 그림이 캔버스보다 클 때 캔버스를 키울지 묻는다. */
export function askEnlargeCanvas(
  width: number,
  height: number,
): Promise<boolean> {
  return ask(t("dialog.enlargeCanvasBody", { width, height }), {
    title: t("dialog.enlargeCanvasTitle"),
    kind: "info",
    okLabel: t("dialog.enlargeCanvas"),
    cancelLabel: t("dialog.keepCanvasSize"),
  });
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

/** .aseprite 파일을 읽는다. 셀은 캔버스 크기로 펼쳐서 온다. */
export async function loadSprite(path: string): Promise<LoadedSprite> {
  return decodeSpritePackage(
    await invoke<ArrayBuffer>("load_sprite", { path }),
  );
}

/** .aseprite로 저장한다. */
export async function saveSprite(
  path: string,
  sprite: SpriteData,
): Promise<void> {
  await invoke("save_sprite", encodeSpritePackage(sprite, path));
}

/** 실행 중인 앱의 버전과 빌드 커밋(`build.rs`). */
export interface BuildInfo {
  version: string;
  /** 빌드할 때 git이 없었으면 빈 문자열. */
  commit: string;
  /** 이 빌드에 들어간 커밋 안 된 변경 수. */
  dirty: number;
}

export async function buildInfo(): Promise<BuildInfo> {
  const [version, build] = await Promise.all([
    getVersion(),
    invoke<{ commit: string; dirty: number }>("build_info"),
  ]);
  return { version, ...build };
}

/** GitHub Releases에 올라온 새 버전(`tauri.conf.json`의 `plugins.updater`). */
export interface AvailableUpdate {
  version: string;
  /** 받은 양의 비율(0–1)을 알린다. 전체 크기를 모르면 `null`. */
  download(onProgress: (fraction: number | null) => void): Promise<void>;
  /** 받은 설치 파일을 실행한다. Windows에서는 앱이 바로 끝나고 설치 뒤 다시 켜진다. */
  install(): Promise<void>;
}

/** 새 버전이 있으면 그것을, 최신이면 `null`을 준다. 서명은 플러그인이 확인한다. */
export async function checkUpdate(): Promise<AvailableUpdate | null> {
  const update = await check();
  if (!update) return null;
  return {
    version: update.version,
    download: async (onProgress) => {
      let total = 0;
      let received = 0;
      await update.download((event) => {
        if (event.event === "Started") total = event.data.contentLength ?? 0;
        if (event.event === "Progress") {
          received += event.data.chunkLength;
          onProgress(total > 0 ? Math.min(1, received / total) : null);
        }
      });
    },
    install: () => update.install(),
  };
}

/** 에이전트 CLI가 실행 중인 앱에 보낸 요청(`src-tauri/src/live.rs`). */
export interface LiveRequest {
  id: number;
  kind: "apply" | "snapshot";
  body: string;
}

export interface LiveReply {
  ok: boolean;
  /** 응답 내용 형식(Content-Type). */
  type: string;
  body: Uint8Array<ArrayBuffer>;
  /** 응답에 붙일 `x-tessera-*` 머리글. 값은 라틴 문자만 되므로 호출한 쪽이 인코딩한다. */
  headers?: Record<string, string>;
}

/** 에이전트 요청을 받기 시작한다. `handle`의 답을 Rust 쪽으로 돌려보낸다. */
export async function listenLiveRequests(
  handle: (request: LiveRequest) => Promise<LiveReply>,
): Promise<void> {
  await listen<LiveRequest>("live-request", async ({ payload }) => {
    const reply = await handle(payload);
    await invoke("live_reply", reply.body, {
      headers: {
        ...reply.headers,
        "x-live-id": String(payload.id),
        "x-live-ok": reply.ok ? "1" : "0",
        "x-live-type": reply.type,
      },
    });
  });
}

export interface ConfigFile {
  /** 설정 파일 위치. 파일이 없어도 만들 위치를 알려 준다. */
  path: string;
  /** 파일 내용. 파일이 없으면 `null`. */
  contents: string | null;
}

/** 앱 설정 폴더의 사용자 파일. Rust 쪽이 허용한 이름만 읽고 쓴다(`lib.rs`). */
export type ConfigName = "keymap.json" | "settings.json";

export function readConfigFile(name: ConfigName): Promise<ConfigFile> {
  return invoke<ConfigFile>("read_config", { name });
}

export async function writeConfigFile(
  name: "settings.json",
  contents: string,
): Promise<void> {
  await invoke("write_config", { name, contents });
}

/** PNG로 저장하면 레이어·프레임이 남지 않는다고 알리고 계속할지 묻는다. */
export function confirmFlattenedPng(): Promise<boolean> {
  return ask(t("dialog.pngBody"), {
    title: t("dialog.pngTitle"),
    kind: "warning",
    okLabel: t("dialog.save"),
    cancelLabel: t("dialog.cancel"),
  });
}

export type DiscardAnswer = "save" | "discard" | "cancel";

export async function askSaveChanges(name: string): Promise<DiscardAnswer> {
  const saveLabel = t("dialog.save");
  const discardLabel = t("dialog.dontSave");
  const answer = await message(t("dialog.saveChangesBody"), {
    title: t("dialog.saveChangesTitle", { name }),
    kind: "warning",
    buttons: { yes: saveLabel, no: discardLabel, cancel: t("dialog.cancel") },
  });
  // 사용자 지정 버튼이면 글자가, 아니면 기본 이름이 온다.
  if (answer === saveLabel || answer === "Yes") return "save";
  if (answer === discardLabel || answer === "No") return "discard";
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

const PREVIEW_LABEL = "preview";
/** 처음 여는 미리보기 창 크기(논리 픽셀). */
const PREVIEW_DEFAULT_SIZE = 360;
const PREVIEW_MIN_SIZE = 160;

/**
 * 미리보기 창을 연다. 이미 떠 있으면 앞으로 가져온다. `onClosed`는 창이 닫힐 때 부른다.
 * 미리보기 창은 같은 화면 코드를 `?view=preview`로 띄운 것이다(`main.tsx`).
 */
export async function openPreviewWindow(
  bounds: WindowBounds | null,
  onClosed: () => void,
): Promise<void> {
  const existing = await WebviewWindow.getByLabel(PREVIEW_LABEL);
  if (existing) {
    await existing.setFocus();
    return;
  }
  const preview = new WebviewWindow(PREVIEW_LABEL, {
    url: "index.html?view=preview",
    title: t("preview.title"),
    decorations: false,
    width: bounds?.width ?? PREVIEW_DEFAULT_SIZE,
    height: bounds?.height ?? PREVIEW_DEFAULT_SIZE,
    ...(bounds ? { x: bounds.x, y: bounds.y } : { center: true }),
    minWidth: PREVIEW_MIN_SIZE,
    minHeight: PREVIEW_MIN_SIZE,
    // 배경 불투명도를 낮추면 창 뒤가 비친다(PreviewApp).
    transparent: true,
    dragDropEnabled: false,
  });
  await new Promise<void>((resolve, reject) => {
    void preview.once("tauri://created", () => resolve());
    void preview.once("tauri://error", (event) =>
      reject(new Error(String(event.payload))),
    );
  });
  void preview.once("tauri://destroyed", onClosed);
}

export async function closePreviewWindow(): Promise<void> {
  await (await WebviewWindow.getByLabel(PREVIEW_LABEL))?.close();
}

/** 이 창(미리보기 창)을 옮기거나 크기를 바꿀 때마다 논리 픽셀 자리를 알린다. 해제 함수를 돌려준다. */
export function watchWindowBounds(
  onChange: (bounds: WindowBounds) => void,
): () => void {
  const appWindow = getCurrentWindow();
  const stops: (() => void)[] = [];
  let disposed = false;
  const report = async () => {
    const [position, size, scale] = await Promise.all([
      appWindow.outerPosition(),
      appWindow.innerSize(),
      appWindow.scaleFactor(),
    ]);
    if (disposed) return;
    onChange({
      x: Math.round(position.x / scale),
      y: Math.round(position.y / scale),
      width: Math.round(size.width / scale),
      height: Math.round(size.height / scale),
    });
  };
  for (const watch of [appWindow.onMoved, appWindow.onResized]) {
    void watch
      .call(appWindow, () => void report())
      .then((unlisten) => {
        if (disposed) unlisten();
        else stops.push(unlisten);
      });
  }
  return () => {
    disposed = true;
    stops.forEach((stop) => stop());
  };
}

/** Tauri 쪽 기능: 파일 대화상자, PNG 읽기·쓰기, 실행 인자, 창. 화면 쪽 나머지는 이 모듈만 거친다. */

import { invoke } from "@tauri-apps/api/core";
import { homeDir, join } from "@tauri-apps/api/path";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { message, open, save } from "@tauri-apps/plugin-dialog";
import { PixelImage } from "../core";

const IMAGE_FILTERS = [
  { name: "Images", extensions: ["png", "gif", "bmp", "jpg", "jpeg"] },
];
const PNG_FILTERS = [{ name: "PNG", extensions: ["png"] }];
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
    filters: IMAGE_FILTERS,
  });
  return typeof path === "string" ? path : null;
}

/** 저장할 위치를 고른다. 확장자가 없으면 `.png`를 붙인다. 취소하면 `null`. */
export async function chooseSavePath(
  currentPath: string | null,
): Promise<string | null> {
  const defaultPath =
    currentPath ?? (await join(await homeDir(), UNTITLED_FILE_NAME));
  const path = await save({ defaultPath, filters: PNG_FILTERS });
  return path ? withPngExtension(path) : null;
}

export const UNTITLED_FILE_NAME = "untitled.png";

export function withPngExtension(path: string): string {
  return /\.png$/i.test(path) ? path : `${path}.png`;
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

export async function showError(title: string, detail: string): Promise<void> {
  await message(detail, { title, kind: "error" });
}

export function setWindowTitle(title: string): Promise<void> {
  window.document.title = title;
  return getCurrentWindow().setTitle(title);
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

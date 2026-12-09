/**
 * 파일 읽기·쓰기. 앱과 같은 Rust 코드를 도우미 `tessera-io`로 부른다(`src-tauri/src/io_tool.rs`).
 * 도우미가 없거나 Rust 소스보다 오래됐으면 빌드한다.
 */

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  compositeFrame,
  decodeSpritePackage,
  type Document,
  documentFromSprite,
  encodeSpritePackage,
  type PixelImage,
  type Rgba,
  spriteFromDocument,
} from "../core";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const MANIFEST = resolve(ROOT, "src-tauri/Cargo.toml");
const EXE = process.platform === "win32" ? ".exe" : "";
const HELPER_CANDIDATES = ["debug", "release"].map((profile) =>
  resolve(ROOT, `src-tauri/target/${profile}/tessera-io${EXE}`),
);
/** 큰 캔버스 여러 프레임도 한 번에 받게 넉넉히 잡는다. */
const MAX_OUTPUT_BYTES = 1 << 30;

export interface LoadedFile {
  document: Document;
  palette: Rgba[];
  warnings: string[];
}

export function isSpritePath(path: string): boolean {
  return /\.(aseprite|ase)$/i.test(path);
}

export function loadFile(path: string): LoadedFile {
  const bytes = runHelper(["read", resolve(path)]);
  const loaded = decodeSpritePackage(
    bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer,
  );
  return {
    document: documentFromSprite(loaded.sprite),
    palette: [...loaded.sprite.palette],
    warnings: loaded.warnings,
  };
}

/**
 * 저장한다. .aseprite면 전부, PNG면 `frame` 프레임의 보이는 레이어를 합쳐 저장한다.
 * PNG로 잃는 내용이 있으면 경고 문구를 돌려준다.
 */
export function saveFile(
  path: string,
  document: Document,
  palette: readonly Rgba[],
  frame = 0,
): string[] {
  const absolute = resolve(path);
  if (isSpritePath(absolute)) {
    runHelper(
      ["write-sprite"],
      encodeSpritePackage(spriteFromDocument(document, palette), absolute),
    );
    return [];
  }
  if (!/\.png$/i.test(absolute)) {
    throw new Error(`unsupported output type: ${path} (use .aseprite or .png)`);
  }
  writePng(absolute, compositeFrame(document, frame));
  return document.layers.length > 1 || document.frames.length > 1
    ? [`PNG keeps only frame ${frame} with visible layers merged.`]
    : [];
}

export function writePng(path: string, image: PixelImage): void {
  runHelper(
    ["write-png", resolve(path), String(image.width), String(image.height)],
    new Uint8Array(image.data.buffer, image.data.byteOffset, image.data.length),
  );
}

function runHelper(args: string[], input?: Uint8Array): Buffer {
  const result = spawnSync(helperPath(), args, {
    input,
    maxBuffer: MAX_OUTPUT_BYTES,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(result.stderr.toString().trim() || `tessera-io failed`);
  }
  return result.stdout;
}

/**
 * `TESSERA_IO`가 있으면 그 경로, 아니면 빌드된 도우미.
 * 오래된 도우미는 새 파일 항목(예: 레이어 불투명도)을 조용히 버리므로, 소스보다 오래됐으면 다시 빌드한다.
 */
function helperPath(): string {
  const fromEnv = process.env.TESSERA_IO;
  if (fromEnv) return fromEnv;
  const sourceTime = newestSourceTime();
  const found = HELPER_CANDIDATES.find(
    (path) => existsSync(path) && statSync(path).mtimeMs >= sourceTime,
  );
  if (found) return found;
  process.stderr.write("building tessera-io...\n");
  const build = spawnSync(
    "cargo",
    ["build", "--manifest-path", MANIFEST, "--bin", "tessera-io"],
    { stdio: ["ignore", "inherit", "inherit"] },
  );
  if (build.status !== 0 || !existsSync(HELPER_CANDIDATES[0])) {
    throw new Error(
      "could not build tessera-io; run `cargo build --bin tessera-io` in src-tauri",
    );
  }
  return HELPER_CANDIDATES[0];
}

/** 도우미 빌드에 들어가는 Rust 소스와 매니페스트 중 가장 최근 수정 시각. */
function newestSourceTime(): number {
  const crate = dirname(MANIFEST);
  const sources = readdirSync(resolve(crate, "src"), { recursive: true })
    .map(String)
    .filter((name) => name.endsWith(".rs"))
    .map((name) => resolve(crate, "src", name));
  return Math.max(
    ...[MANIFEST, resolve(crate, "Cargo.lock"), ...sources]
      .filter((path) => existsSync(path))
      .map((path) => statSync(path).mtimeMs),
  );
}

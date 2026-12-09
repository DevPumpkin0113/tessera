/**
 * 실행 중인 tessera 앱과 주고받기(`@live` 대상).
 * 앱이 연 로컬 서버(`src-tauri/src/live.rs`)의 포트와 토큰을 설정 폴더의 `live.json`에서 읽어 접속한다.
 */

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { decodeSpritePackage, documentFromSprite } from "../core";
import { type LoadedFile } from "./io";

/** 파일 대신 이 이름을 주면 실행 중인 앱에 열린 문서가 대상이 된다. */
export const LIVE_TARGET = "@live";
/** Tauri 앱 식별자(`tauri.conf.json`). 설정 폴더 이름이 된다. */
const APP_ID = "com.tessera.editor";

interface LiveFile {
  port: number;
  token: string;
  pid: number;
  dev: boolean;
}

/** 앱 쪽 문서 정보. */
export interface LiveInfo {
  /** 앱에서 연 파일. 저장한 적 없는 새 문서면 `null`. */
  appFile: string | null;
  /** 앱에서 저장하지 않은 변경이 있다. */
  modified: boolean;
  /** 개발 빌드(`tauri dev`)에 연결됐다. */
  dev: boolean;
}

export type LiveDocument = LoadedFile & LiveInfo;

export interface LiveApplyResult extends LiveInfo {
  ops: number;
  width: number;
  height: number;
  layers: number;
  frames: number;
  warnings: string[];
}

export async function loadLive(): Promise<LiveDocument> {
  const { response, info } = await request("/snapshot");
  const loaded = decodeSpritePackage(await response.arrayBuffer());
  return {
    document: documentFromSprite(loaded.sprite),
    palette: [...loaded.sprite.palette],
    warnings: loaded.warnings,
    ...liveInfo(response, info),
  };
}

/** 명령을 앱에 보낸다. 앱은 실행 취소 한 단계로 적용하고, 하나라도 틀리면 아무것도 바꾸지 않는다. */
export async function applyLive(ops: unknown[]): Promise<LiveApplyResult> {
  const { response, info } = await request("/apply", {
    method: "POST",
    body: JSON.stringify(ops),
  });
  const result = (await response.json()) as Omit<
    LiveApplyResult,
    keyof LiveInfo
  >;
  return { ...result, ...liveInfo(response, info) };
}

async function request(
  path: string,
  init: RequestInit = {},
): Promise<{ response: Response; info: LiveFile }> {
  const info = readLiveFile();
  let response: Response;
  try {
    response = await fetch(`http://127.0.0.1:${info.port}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${info.token}` },
    });
  } catch {
    throw new Error(
      "could not reach the tessera app; start it and retry (it was probably closed)",
    );
  }
  if (!response.ok) {
    const text = await response.text();
    let message = text;
    try {
      message = (JSON.parse(text) as { error?: string }).error ?? text;
    } catch {
      // 앱이 아니라 서버가 보낸 글자 응답이다.
    }
    throw new Error(`tessera app: ${message}`);
  }
  return { response, info };
}

function readLiveFile(): LiveFile {
  const path = liveFilePath();
  try {
    const value = JSON.parse(readFileSync(path, "utf8")) as LiveFile;
    if (!Number.isInteger(value.port) || typeof value.token !== "string") {
      throw new Error("bad live file");
    }
    return value;
  } catch {
    throw new Error(
      `no running tessera app found (${path}); start the app first`,
    );
  }
}

/** Tauri `app_config_dir`와 같은 위치. `TESSERA_LIVE_FILE`로 바꿀 수 있다. */
function liveFilePath(): string {
  const fromEnv = process.env.TESSERA_LIVE_FILE;
  if (fromEnv) return fromEnv;
  const base =
    process.platform === "win32"
      ? (process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"))
      : process.platform === "darwin"
        ? join(homedir(), "Library", "Application Support")
        : (process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"));
  return join(base, APP_ID, "live.json");
}

function liveInfo(response: Response, file: LiveFile): LiveInfo {
  const path = decodeURIComponent(response.headers.get("x-tessera-path") ?? "");
  return {
    appFile: path || null,
    modified: response.headers.get("x-tessera-modified") === "1",
    dev: file.dev,
  };
}

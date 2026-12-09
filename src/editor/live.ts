/**
 * 에이전트 CLI의 `@live` 요청 처리. 요청은 Rust 로컬 서버(`src-tauri/src/live.rs`)가 넘겨준다.
 * - `apply`: 편집 명령(JSON 목록)을 열린 문서에 실행 취소 한 단계로 적용한다.
 * - `snapshot`: 열린 문서를 스프라이트 묶음(`core/package.ts`)으로 돌려준다.
 * 사람이 획을 긋는 중이면 끝날 때까지 기다렸다가 처리해, 두 편집이 한 획 안에 섞이지 않게 한다.
 */

import { type Editor } from "./editor";
import * as platform from "./platform";

const IDLE_POLL_MS = 50;
/** Rust 쪽이 답을 기다리는 시간(60초)보다 짧게 잡는다. 늦게 적용돼 에이전트는 실패로 아는 일을 막는다. */
const IDLE_WAIT_MS = 45_000;
const JSON_TYPE = "application/json; charset=utf-8";
const BYTES_TYPE = "application/octet-stream";

export function startLive(editor: Editor): Promise<void> {
  return platform.listenLiveRequests((request) => handle(editor, request));
}

async function handle(
  editor: Editor,
  request: platform.LiveRequest,
): Promise<platform.LiveReply> {
  try {
    await waitUntilIdle(editor);
    if (request.kind === "snapshot") {
      return {
        ok: true,
        type: BYTES_TYPE,
        body: editor.agentSnapshot(),
        headers: documentHeaders(editor),
      };
    }
    const ops = parseOps(request.body);
    const warnings = editor.applyAgentOps(ops);
    const { document } = editor;
    return jsonReply(
      true,
      {
        ok: true,
        ops: ops.length,
        width: document.width,
        height: document.height,
        layers: document.layers.length,
        frames: document.frames.length,
        warnings,
      },
      documentHeaders(editor),
    );
  } catch (error) {
    return jsonReply(false, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

async function waitUntilIdle(editor: Editor): Promise<void> {
  const deadline = Date.now() + IDLE_WAIT_MS;
  while (!editor.idleForAgent) {
    if (Date.now() > deadline) {
      throw new Error("the app stayed busy (drawing or a file dialog); retry");
    }
    await new Promise((resolve) => setTimeout(resolve, IDLE_POLL_MS));
  }
}

function parseOps(body: string): unknown[] {
  const parsed: unknown = JSON.parse(body);
  if (!Array.isArray(parsed)) throw new Error("ops must be a JSON list");
  return parsed;
}

/** 문서 파일 위치와 저장 여부. 머리글 값은 라틴 문자만 되므로 경로는 URI 인코딩한다. */
function documentHeaders(editor: Editor): Record<string, string> {
  return {
    "x-tessera-path": encodeURIComponent(editor.path ?? ""),
    "x-tessera-modified": editor.modified ? "1" : "0",
  };
}

function jsonReply(
  ok: boolean,
  value: unknown,
  headers?: Record<string, string>,
): platform.LiveReply {
  return {
    ok,
    type: JSON_TYPE,
    body: new TextEncoder().encode(JSON.stringify(value)),
    headers,
  };
}

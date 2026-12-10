import type { Locale } from "../i18n";
import type { Editor } from "./editor";

/**
 * 메인 창과 미리보기 창 사이의 연결. 두 창은 같은 앱의 같은 출처(origin) 웹 화면이라
 * `BroadcastChannel`로 그림을 주고받는다. 미리보기 창은 문서를 갖지 않고 받은 그림만 그린다.
 */
export const PREVIEW_CHANNEL = "tessera-preview";

/** 미리보기 창에 보내는 지금 문서 상태. 그림은 보이는 레이어를 합친 RGBA다. */
export interface PreviewDoc {
  readonly type: "doc";
  readonly locale: Locale;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  /** 프레임마다 길이(ms). */
  readonly durations: readonly number[];
  readonly activeFrame: number;
  /** 지금 프레임 그림. */
  readonly frame: ArrayBuffer;
  /** 미리보기 창이 재생 중일 때만 담는 모든 프레임 그림. */
  readonly frames: readonly ArrayBuffer[] | null;
  /** 저장해 둔 배경 불투명도(%). */
  readonly backdrop: number;
}

/** 미리보기 창의 위치·크기(논리 픽셀). 다음에 열 때 같은 자리에 연다. */
export interface WindowBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export type ToMain =
  | { readonly type: "hello" }
  | { readonly type: "play"; readonly playing: boolean }
  | { readonly type: "bounds"; readonly bounds: WindowBounds }
  | { readonly type: "backdrop"; readonly opacity: number };

/** 그리는 중 다시 보내는 최소 간격(ms). 획마다 그림 전체를 합치므로 너무 자주 보내지 않는다. */
const SEND_INTERVAL_MS = 33;

/** 편집기 상태가 바뀌면 미리보기 창에 지금 그림을 보낸다. 해제 함수를 돌려준다. */
export function startPreviewLink(editor: Editor): () => void {
  const channel = new BroadcastChannel(PREVIEW_CHANNEL);
  let wantsAllFrames = false;
  let lastKey = "";
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastSent = 0;

  const send = () => {
    timer = null;
    lastSent = performance.now();
    const message = editor.previewMessage(wantsAllFrames);
    channel.postMessage(message);
  };
  const schedule = (force = false) => {
    if (!editor.previewOpen && !force) return;
    const key = editor.previewKey(wantsAllFrames);
    if (!force && key === lastKey) return;
    lastKey = key;
    if (timer !== null) return;
    const wait = Math.max(0, SEND_INTERVAL_MS - (performance.now() - lastSent));
    timer = setTimeout(send, wait);
  };

  channel.onmessage = (event: MessageEvent<ToMain>) => {
    const message = event.data;
    switch (message.type) {
      case "hello":
        editor.setPreviewOpen(true);
        schedule(true);
        return;
      case "play":
        wantsAllFrames = message.playing;
        schedule(true);
        return;
      case "bounds":
        editor.setPreviewBounds(message.bounds);
        return;
      case "backdrop":
        editor.setPreviewBackdrop(message.opacity);
        return;
    }
  };
  const unsubscribe = editor.subscribe(() => schedule());
  return () => {
    unsubscribe();
    if (timer !== null) clearTimeout(timer);
    channel.close();
  };
}

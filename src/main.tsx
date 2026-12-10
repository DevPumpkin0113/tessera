import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Editor } from "./editor/editor";
import { startLive } from "./editor/live";
import {
  showError,
  startupOptions,
  type StartupOptions,
} from "./editor/platform";
import { App } from "./ui/App";
import { PreviewApp } from "./ui/PreviewApp";
import { startPreviewLink } from "./editor/previewLink";
import "./styles.css";

const DEFAULT_OPTIONS: StartupOptions = {
  canvasSize: null,
  zoom: null,
  bench: false,
  noise: false,
  open: null,
};

// 브라우저 기본 우클릭 메뉴(뒤로·새로고침·검사 등)는 어디서도 띄우지 않는다.
// 앞쪽 단계(capture)에서 막아, 요소가 막는 것을 잊어도 새지 않게 한다.
// 패널이 필요한 자리는 `ui/ContextMenu.tsx`의 `useContextMenu`로 따로 연다.
window.addEventListener("contextmenu", (event) => event.preventDefault(), {
  capture: true,
});

/** 미리보기 창(`?view=preview`)은 편집기 없이 메인 창이 보낸 그림만 그린다. */
function startPreview() {
  // 창 자체가 투명하므로 페이지 배경도 비운다(styles.css `.preview-window`).
  document.documentElement.classList.add("preview-window");
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <PreviewApp />
    </StrictMode>,
  );
}

async function start() {
  let options = DEFAULT_OPTIONS;
  try {
    options = await startupOptions();
  } catch (error) {
    await showError("Invalid arguments", String(error));
  }
  const editor = new Editor(options);
  void editor.loadKeymap();
  // 지난번 프로젝트는 설정을 읽은 뒤에 연다.
  void editor.loadSettings().then(() => editor.startProject(options.open));
  void editor.checkForUpdate();
  void startLive(editor);
  startPreviewLink(editor);
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App editor={editor} />
    </StrictMode>,
  );
}

if (new URLSearchParams(window.location.search).get("view") === "preview") {
  startPreview();
} else {
  void start();
}

import { describe, expect, it, vi } from "vitest";
import { Mask, PixelImage } from "../core";

// 창 제목·설정 저장 등이 Tauri를 부르지 않게 한다.
vi.mock("./platform", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./platform")>();
  const resolved = () => Promise.resolve();
  return {
    ...actual,
    setWindowTitle: vi.fn(resolved),
    writeConfigFile: vi.fn(resolved),
    showError: vi.fn(resolved),
    askSaveChanges: vi.fn(() => Promise.resolve(saveAnswer)),
    askReload: vi.fn(() => Promise.resolve(reloadAnswer)),
    fileStamp: vi.fn(() => Promise.resolve(diskStamp)),
    loadImage: vi.fn(() => Promise.resolve(new PixelImage(3, 3))),
    readClipboardImage: vi.fn(() => Promise.resolve(systemClipboard)),
    writeClipboardImage: vi.fn((image: PixelImage) => {
      systemClipboard = image.clone();
      return Promise.resolve();
    }),
    askEnlargeCanvas: vi.fn(() => Promise.resolve(enlargeAnswer)),
    renamePath: vi.fn(resolved),
    trashPath: vi.fn(resolved),
    confirmTrash: vi.fn(() => Promise.resolve(true)),
    buildInfo: vi.fn(() =>
      Promise.resolve({ version: "0.1.0", commit: "abc", dirty: 0 }),
    ),
    checkUpdate: vi.fn(() => Promise.resolve(releasedUpdate)),
    onFolderChanged: vi.fn((handle: (paths: string[]) => void) => {
      folderChanged = handle;
      return Promise.resolve();
    }),
  };
});

let reloadAnswer = false;
/** GitHub Releases에 올라온 새 버전 흉내. `null`이면 최신. */
let releasedUpdate: import("./platform").AvailableUpdate | null = null;

/** 시스템 클립보드 흉내. */
let systemClipboard: PixelImage | null = null;
let enlargeAnswer = true;
let diskStamp: string | null = "1";
let folderChanged: (paths: string[]) => void = () => {};

/** 저장 확인 창의 답. 시험마다 정한다. */
let saveAnswer: "save" | "discard" | "cancel" = "cancel";

// 그리기 예약은 이 시험과 상관없어 아무것도 하지 않게 둔다.
vi.stubGlobal("requestAnimationFrame", vi.fn());

const { Editor } = await import("./editor");
const platform = await import("./platform");
const { crosshairCursor } = await import("./cursors");

const POINT = { x: 10, y: 10 };
const WHEEL_DOWN = 100;
const WHEEL_UP = -100;

function pencilEditor() {
  const editor = new Editor({
    canvasSize: 16,
    zoom: 4,
    bench: false,
    noise: false,
    open: null,
  });
  editor.setTool("pencil");
  editor.setBrush("pencil", { size: 4 });
  return editor;
}

describe("Editor.cursor", () => {
  const NO_KEYS = { shift: false, ctrl: false, alt: false };

  it("shows the tool badge and the eyedropper while Alt is held", () => {
    const editor = pencilEditor();
    editor.setTool("fill");
    expect(editor.cursor).toBe(crosshairCursor("fill"));
    editor.pointerMove(POINT, 0, { ...NO_KEYS, alt: true });
    expect(editor.cursor).toBe(crosshairCursor("eyedropper"));
    editor.pointerMove(POINT, 0, NO_KEYS);
    expect(editor.cursor).toBe(crosshairCursor("fill"));
  });

  it("shows the selection mode and moving inside a selection", () => {
    const editor = pencilEditor();
    editor.setTool("lasso");
    editor.pointerMove(POINT, 0, { ...NO_KEYS, shift: true });
    expect(editor.cursor).toBe(crosshairCursor("add"));
    editor.pointerMove(POINT, 0, { ...NO_KEYS, alt: true });
    expect(editor.cursor).toBe(crosshairCursor("subtract"));
    editor.pointerMove(POINT, 0, NO_KEYS);
    expect(editor.cursor).toBe(crosshairCursor("lasso"));
    editor.document.selection = Mask.rect(16, 16, {
      x: 0,
      y: 0,
      width: 16,
      height: 16,
    });
    expect(editor.hover).not.toBeNull();
    expect(editor.cursor).toBe("move");
  });
});

describe("Editor preview", () => {
  it("sends the merged frame and every frame only when asked", () => {
    const editor = pencilEditor();
    editor.addFrame();
    const single = editor.previewMessage(false);
    expect(single.durations).toHaveLength(2);
    expect(single.activeFrame).toBe(1);
    expect(single.frame.byteLength).toBe(16 * 16 * 4);
    expect(single.frames).toBeNull();
    expect(editor.previewMessage(true).frames).toHaveLength(2);
    expect(single.backdrop).toBe(100);
    editor.setPreviewBackdrop(140);
    expect(editor.previewMessage(false).backdrop).toBe(100);
    editor.setPreviewBackdrop(30);
    expect(editor.previewMessage(false).backdrop).toBe(30);
  });

  it("changes the preview key only when something visible changes", () => {
    const editor = pencilEditor();
    const before = editor.previewKey(false);
    expect(editor.previewKey(false)).toBe(before);
    editor.addFrame();
    expect(editor.previewKey(false)).not.toBe(before);
  });
});

describe("Editor.wheel", () => {
  it("changes the brush size with Ctrl, growing when rolled up", () => {
    const editor = pencilEditor();
    editor.wheel(POINT, WHEEL_UP, true);
    editor.wheel(POINT, WHEEL_UP, true);
    expect(editor.appSettings.tools.brush.size).toBe(6);
    editor.wheel(POINT, WHEEL_DOWN, true);
    expect(editor.appSettings.tools.brush.size).toBe(5);
    expect(editor.viewport.zoom).toBe(4);
  });

  it("keeps the brush cursor while Ctrl+wheel sizes the brush", () => {
    const editor = pencilEditor();
    const ctrl = {
      code: "ControlLeft",
      ctrl: true,
      shift: false,
      alt: false,
      repeat: false,
    };
    editor.keyDown(ctrl);
    expect(editor.cursor).toBe("move");
    editor.wheel(POINT, WHEEL_UP, true);
    expect(editor.activeTool).toBe("pencil");
    expect(editor.cursor).toBe(crosshairCursor("pencil"));
    editor.keyUp("ControlLeft");
    editor.keyDown(ctrl);
    expect(editor.activeTool).toBe("move");
  });

  it("zooms without Ctrl and leaves the brush alone", () => {
    const editor = pencilEditor();
    editor.wheel(POINT, WHEEL_UP);
    expect(editor.viewport.zoom).toBeGreaterThan(4);
    expect(editor.appSettings.tools.brush.size).toBe(4);
  });
});

describe("Editor tool keys", () => {
  const key = (code: string) => ({
    code,
    ctrl: false,
    shift: false,
    alt: false,
    repeat: false,
  });
  const down = { point: POINT, shift: false, alt: false, ctrl: false };

  it("stays on the tool when the key is only tapped", () => {
    const editor = pencilEditor();
    editor.keyDown(key("KeyE"));
    editor.keyUp("KeyE");
    expect(editor.tool).toBe("eraser");
  });

  it("returns to the previous tool after drawing with the key held", () => {
    const editor = pencilEditor();
    editor.keyDown(key("KeyE"));
    editor.pointerDown({ ...down, button: 0 });
    editor.pointerUp(0);
    editor.keyUp("KeyE");
    expect(editor.tool).toBe("pencil");
  });

  it("waits for the stroke to end when the key is released mid-stroke", () => {
    const editor = pencilEditor();
    editor.keyDown(key("KeyE"));
    editor.pointerDown({ ...down, button: 0 });
    editor.keyUp("KeyE");
    expect(editor.tool).toBe("eraser");
    editor.pointerUp(0);
    expect(editor.tool).toBe("pencil");
  });

  it("returns after a long hold even without drawing", () => {
    vi.useFakeTimers();
    try {
      const editor = pencilEditor();
      editor.keyDown(key("KeyE"));
      vi.advanceTimersByTime(1000);
      editor.keyUp("KeyE");
      expect(editor.tool).toBe("pencil");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Editor touch", () => {
  const down = { point: POINT, shift: false, alt: false, ctrl: false };

  it("zooms with two fingers", () => {
    const editor = pencilEditor();
    editor.touchDown(1, { x: 0, y: 0 });
    editor.touchDown(2, { x: 100, y: 0 });
    editor.touchMove(2, { x: 200, y: 0 });
    expect(editor.viewport.zoom).toBeGreaterThan(4);
  });

  it("ignores fingers while the pen is drawing", () => {
    const editor = pencilEditor();
    editor.pointerDown({ ...down, button: 0 });
    editor.touchDown(1, { x: 0, y: 0 });
    editor.touchDown(2, { x: 100, y: 0 });
    editor.touchMove(2, { x: 200, y: 0 });
    expect(editor.viewport.zoom).toBe(4);
  });
});

describe("Editor tabs", () => {
  const scribble = (editor: InstanceType<typeof Editor>) =>
    editor.applyAgentOps([{ op: "pixels", points: [[0, 0]], color: 1 }]);

  it("reuses the untouched starting tab, then opens new ones beside it", async () => {
    const editor = pencilEditor();
    await editor.createSprite(8, 8);
    expect(editor.tabs).toHaveLength(1);
    expect(editor.document.width).toBe(8);
    scribble(editor);
    await editor.createSprite(4, 4);
    expect(editor.tabs).toHaveLength(2);
    expect(editor.document.width).toBe(4);
    editor.stepTab(1);
    expect(editor.document.width).toBe(8);
  });

  it("keeps undo history and palette per tab", async () => {
    const editor = pencilEditor();
    scribble(editor);
    const first = editor.activeTabId;
    await editor.createSprite(4, 4);
    editor.palette.add({ r: 1, g: 2, b: 3, a: 255 });
    expect(editor.document.canUndo()).toBe(false);
    editor.selectTab(first);
    expect(editor.document.canUndo()).toBe(true);
    expect(editor.palette.colors).toHaveLength(16);
  });

  it("asks before closing a modified tab and keeps it on cancel", async () => {
    const editor = pencilEditor();
    scribble(editor);
    saveAnswer = "cancel";
    await editor.closeTab();
    expect(editor.tabs).toHaveLength(1);
    expect(editor.modified).toBe(true);
    saveAnswer = "discard";
    await editor.closeTab();
    expect(platform.askSaveChanges).toHaveBeenCalledTimes(2);
    // 마지막 탭을 닫으면 빈 새 문서가 남는다.
    expect(editor.tabs).toHaveLength(1);
    expect(editor.modified).toBe(false);
    expect(editor.path).toBeNull();
  });

  it("opens preview tabs that the next preview replaces until pinned", async () => {
    const editor = pencilEditor();
    scribble(editor);
    await editor.openProjectFile("c:/art/a.png", true);
    await editor.openProjectFile("c:/art/b.png", true);
    // 두 번째 미리보기가 첫 미리보기 자리를 바꿔 쓴다.
    expect(editor.tabs.map((tab) => tab.path)).toEqual([null, "c:/art/b.png"]);
    // 고치면 고정되어, 다음 미리보기는 새 탭으로 열린다.
    scribble(editor);
    expect(editor.tabs[1].preview).toBe(false);
    await editor.openProjectFile("c:/art/c.png", true);
    expect(editor.tabs).toHaveLength(3);
    // 두 번 누르기(고정 열기)는 이미 열린 미리보기를 고정한다.
    await editor.openProjectFile("c:/art/c.png");
    expect(editor.tabs[2].preview).toBe(false);
    await editor.openProjectFile("c:/art/d.png", true);
    expect(editor.tabs).toHaveLength(4);
  });

  it("leaves a fresh untitled tab when the last untitled tab closes", async () => {
    const editor = pencilEditor();
    const first = editor.tabs[0].id;
    await editor.closeTab();
    expect(editor.tabs).toHaveLength(1);
    expect(editor.tabs[0].id).not.toBe(first);
    // 남은 탭이 지금 탭이라 그 문서에 그릴 수 있다.
    expect(editor.displayName).toBe(editor.tabName(editor.tabs[0]));
  });

  it("asks for every modified tab when the window closes", async () => {
    vi.mocked(platform.askSaveChanges).mockClear();
    const editor = pencilEditor();
    scribble(editor);
    await editor.createSprite(4, 4);
    scribble(editor);
    await editor.createSprite(4, 4);
    saveAnswer = "discard";
    expect(await editor.shouldClose()).toBe(true);
    expect(platform.askSaveChanges).toHaveBeenCalledTimes(2);
  });
});

describe("Editor file panel actions", () => {
  it("moves open tabs along with a renamed folder", async () => {
    const editor = pencilEditor();
    await editor.openProjectFile("c:/art/x/a.png");
    await editor.openProjectFile("c:/art/xy.png");
    expect(await editor.renameEntry("c:/art/x", "y")).toBe(true);
    expect(platform.renamePath).toHaveBeenCalledWith("c:/art/x", "c:/art/y");
    expect(editor.tabs.map((tab) => tab.path)).toEqual([
      "c:/art/y/a.png",
      "c:/art/xy.png",
    ]);
    // 쓸 수 없는 이름이면 파일을 건드리지 않는다.
    vi.mocked(platform.renamePath).mockClear();
    expect(await editor.renameEntry("c:/art/y", "a:b")).toBe(false);
    expect(platform.renamePath).not.toHaveBeenCalled();
  });

  it("closes tabs of a trashed folder and says when edits are lost", async () => {
    const editor = pencilEditor();
    await editor.openProjectFile("c:/art/x/a.png");
    editor.applyAgentOps([{ op: "pixels", points: [[0, 0]], color: 1 }]);
    await editor.openProjectFile("c:/art/b.png");
    await editor.trashEntry("c:/art/x");
    expect(platform.confirmTrash).toHaveBeenCalledWith("x", true);
    expect(platform.trashPath).toHaveBeenCalledWith("c:/art/x");
    expect(editor.tabs.map((tab) => tab.path)).toEqual(["c:/art/b.png"]);
    // 마지막 탭을 지우면 빈 문서가 남는다.
    await editor.trashEntry("c:/art/b.png");
    expect(editor.tabs.map((tab) => tab.path)).toEqual([null]);
  });
});

describe("Editor external file changes", () => {
  /** 바깥 변경 알림을 보내고 처리가 끝나기를 기다린다. */
  async function change(path: string) {
    folderChanged([path]);
    await vi.waitFor(() => expect(platform.fileStamp).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  it("reloads an unmodified tab and asks before dropping app edits", async () => {
    const editor = pencilEditor();
    diskStamp = "1";
    await editor.startProject("C:/art/a.png");
    expect(editor.path).toBe("C:/art/a.png");
    const original = editor.document;

    // 앱 저장과 같은 표시면 무시한다.
    vi.mocked(platform.fileStamp).mockClear();
    await change("c:\\art\\a.png");
    expect(editor.document).toBe(original);

    diskStamp = "2";
    vi.mocked(platform.fileStamp).mockClear();
    await change("c:\\art\\a.png");
    expect(editor.document).not.toBe(original);
    expect(platform.askReload).not.toHaveBeenCalled();

    editor.applyAgentOps([{ op: "pixels", points: [[0, 0]], color: 1 }]);
    const edited = editor.document;
    diskStamp = "3";
    reloadAnswer = false;
    vi.mocked(platform.fileStamp).mockClear();
    await change("C:/art/a.png");
    expect(platform.askReload).toHaveBeenCalledTimes(1);
    expect(editor.document).toBe(edited);
    // 같은 변경으로는 다시 묻지 않는다.
    vi.mocked(platform.fileStamp).mockClear();
    await change("C:/art/a.png");
    expect(platform.askReload).toHaveBeenCalledTimes(1);
  });
});

describe("Editor clipboard images", () => {
  const RED = { r: 255, g: 0, b: 0, a: 255 };

  function filled(width: number, height: number): PixelImage {
    const image = new PixelImage(width, height);
    for (let index = 0; index < width * height; index++) {
      image.setAt(index, RED);
    }
    return image;
  }

  function freshEditor() {
    systemClipboard = null;
    return pencilEditor();
  }

  it("pastes an image from another app in the middle of the canvas", async () => {
    const editor = freshEditor();
    // 캔버스 전체가 보이는 화면.
    editor.setArea({ width: 200, height: 200, scale: 1 });
    systemClipboard = filled(4, 2);
    await editor.paste();
    expect(editor.hasFloating).toBe(true);
    editor.commitFloating();
    expect(editor.document.activeCel()?.get({ x: 6, y: 7 })).toEqual(RED);
    expect(editor.document.activeCel()?.get({ x: 5, y: 7 })?.a).toBe(0);
  });

  it("pastes its own copy back in place", async () => {
    const editor = freshEditor();
    editor.document.beginEdit();
    editor.document.setPixel({ x: 1, y: 1 }, RED);
    editor.document.endEdit();
    editor.copy();
    expect(platform.writeClipboardImage).toHaveBeenCalled();
    await editor.paste();
    editor.nudge(1, 0);
    editor.commitFloating();
    expect(editor.document.activeCel()?.get({ x: 2, y: 1 })).toEqual(RED);
  });

  it("asks to enlarge the canvas for a larger image", async () => {
    const editor = freshEditor();
    systemClipboard = filled(20, 18);
    enlargeAnswer = true;
    await editor.paste();
    expect([editor.document.width, editor.document.height]).toEqual([20, 18]);

    const keep = freshEditor();
    systemClipboard = filled(20, 18);
    enlargeAnswer = false;
    await keep.paste();
    expect([keep.document.width, keep.document.height]).toEqual([16, 16]);
    expect(keep.hasFloating).toBe(true);
  });

  it("undoes an enlarged paste in one step", async () => {
    const editor = freshEditor();
    systemClipboard = filled(20, 18);
    enlargeAnswer = true;
    await editor.paste();
    editor.commitFloating();
    editor.undo();
    expect([editor.document.width, editor.document.height]).toEqual([16, 16]);
    expect(editor.canUndo).toBe(false);
    editor.redo();
    expect([editor.document.width, editor.document.height]).toEqual([20, 18]);
    expect(editor.document.activeCel()?.get({ x: 19, y: 17 })).toEqual(RED);
  });

  it("cancelling an enlarged paste restores the canvas size", async () => {
    const editor = freshEditor();
    systemClipboard = filled(20, 18);
    enlargeAnswer = true;
    await editor.paste();
    editor.cancelFloating();
    expect([editor.document.width, editor.document.height]).toEqual([16, 16]);
    expect(editor.canUndo).toBe(false);
    expect(editor.canRedo).toBe(false);
  });

  it("undoes floating changes one step at a time, then the paste", async () => {
    const editor = freshEditor();
    editor.setArea({ width: 200, height: 200, scale: 1 });
    systemClipboard = filled(4, 2);
    await editor.paste();
    editor.nudge(1, 0);
    editor.flip("horizontal");
    editor.undo();
    expect(editor.hasFloating).toBe(true);
    expect(editor.canRedo).toBe(true);
    editor.undo();
    editor.commitFloating();
    expect(editor.document.activeCel()?.get({ x: 6, y: 7 })).toEqual(RED);
    expect(editor.document.activeCel()?.get({ x: 10, y: 7 })?.a).toBe(0);
    editor.undo();
    expect(editor.document.activeCel()).toBeNull();
  });

  it("cancels the paste and its selection when nothing is left to undo", async () => {
    const editor = freshEditor();
    systemClipboard = filled(4, 2);
    await editor.paste();
    editor.nudge(2, 0);
    editor.undo();
    editor.undo();
    expect(editor.hasFloating).toBe(false);
    expect(editor.hasSelection).toBe(false);
    expect(editor.document.activeCel()).toBeNull();
    editor.redo();
    expect(editor.document.activeCel()).toBeNull();
  });

  it("opens the clipboard image as a new sprite", async () => {
    const editor = freshEditor();
    systemClipboard = filled(5, 3);
    await editor.pasteAsNewSprite();
    expect([editor.document.width, editor.document.height]).toEqual([5, 3]);
  });

  it("pastes a dropped image file where it lands on the canvas", async () => {
    const editor = freshEditor();
    vi.mocked(platform.loadImage).mockResolvedValueOnce(filled(2, 2));
    await editor.dropFiles(["C:/art/dot.png"], { x: 0, y: 0 });
    expect(editor.hasFloating).toBe(true);
    expect(editor.tabs).toHaveLength(1);
  });
});

describe("Editor escape", () => {
  it("clears the selection only with a selection tool", () => {
    const editor = pencilEditor();
    editor.selectAll();
    editor.run("edit.cancel");
    expect(editor.hasSelection).toBe(true);
    editor.setTool("lasso");
    editor.run("edit.cancel");
    expect(editor.hasSelection).toBe(false);
  });
});

describe("Editor updates", () => {
  it("downloads, asks to save, then installs", async () => {
    vi.stubEnv("DEV", false);
    const download = vi.fn((onProgress: (fraction: number | null) => void) => {
      onProgress(0.5);
      return Promise.resolve();
    });
    const install = vi.fn(() => Promise.resolve());
    releasedUpdate = { version: "0.2.0", download, install };
    const editor = pencilEditor();
    vi.unstubAllEnvs();
    await editor.checkForUpdate();
    expect(editor.update).toEqual({ kind: "available", version: "0.2.0" });
    expect(editor.buildInfo?.version).toBe("0.1.0");

    editor.applyAgentOps([{ op: "pixels", points: [[0, 0]], color: 1 }]);
    saveAnswer = "cancel";
    await editor.installUpdate();
    expect(download).toHaveBeenCalledOnce();
    expect(install).not.toHaveBeenCalled();
    expect(editor.update).toEqual({ kind: "available", version: "0.2.0" });

    // 이미 받은 파일은 다시 받지 않는다.
    saveAnswer = "discard";
    await editor.installUpdate();
    expect(download).toHaveBeenCalledOnce();
    expect(install).toHaveBeenCalledOnce();
    expect(editor.update).toEqual({ kind: "installing", version: "0.2.0" });
    releasedUpdate = null;
  });

  it("shows a failed check and never installs from a dev build", async () => {
    vi.mocked(platform.checkUpdate).mockRejectedValueOnce(new Error("offline"));
    const editor = pencilEditor();
    await editor.checkForUpdate();
    expect(editor.update.kind).toBe("failed");

    const install = vi.fn(() => Promise.resolve());
    releasedUpdate = {
      version: "0.2.0",
      download: () => Promise.resolve(),
      install,
    };
    await editor.checkForUpdate();
    expect(editor.canInstallUpdate).toBe(false);
    await editor.installUpdate();
    expect(install).not.toHaveBeenCalled();
    releasedUpdate = null;
  });
});

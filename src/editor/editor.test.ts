import { describe, expect, it, vi } from "vitest";

// 창 제목·설정 저장 등이 Tauri를 부르지 않게 한다.
vi.mock("./platform", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./platform")>();
  const resolved = () => Promise.resolve();
  return {
    ...actual,
    setWindowTitle: vi.fn(resolved),
    writeConfigFile: vi.fn(resolved),
    showError: vi.fn(resolved),
  };
});

// 그리기 예약은 이 시험과 상관없어 아무것도 하지 않게 둔다.
vi.stubGlobal("requestAnimationFrame", vi.fn());

const { Editor } = await import("./editor");

const POINT = { x: 10, y: 10 };
const WHEEL_DOWN = 100;
const WHEEL_UP = -100;

function pencilEditor() {
  const editor = new Editor({
    canvasSize: 16,
    zoom: 4,
    bench: false,
    noise: false,
  });
  editor.setTool("pencil");
  editor.setBrush("pencil", { size: 4 });
  return editor;
}

describe("Editor.wheel", () => {
  it("changes the brush size with Ctrl, growing when rolled down", () => {
    const editor = pencilEditor();
    editor.wheel(POINT, WHEEL_DOWN, true);
    editor.wheel(POINT, WHEEL_DOWN, true);
    expect(editor.appSettings.tools.brush.size).toBe(6);
    editor.wheel(POINT, WHEEL_UP, true);
    expect(editor.appSettings.tools.brush.size).toBe(5);
    expect(editor.viewport.zoom).toBe(4);
  });

  it("zooms without Ctrl and leaves the brush alone", () => {
    const editor = pencilEditor();
    editor.wheel(POINT, WHEEL_UP);
    expect(editor.viewport.zoom).toBeGreaterThan(4);
    expect(editor.appSettings.tools.brush.size).toBe(4);
  });
});

import { useEffect } from "react";
import { type Editor } from "../editor/editor";
import { onCloseRequested } from "../editor/platform";
import { CanvasView } from "./CanvasView";
import { ContextMenuHost } from "./ContextMenu";
import { FilePanel } from "./FilePanel";
import { FrameStrip } from "./FrameStrip";
import { NewSpriteDialog } from "./NewSpriteDialog";
import { GridSettingsDialog } from "./GridSettingsDialog";
import { SettingsDialog } from "./SettingsDialog";
import { SidePanel } from "./SidePanel";
import { StatusBar } from "./StatusBar";
import { TabBar } from "./TabBar";
import { TitleBar } from "./TitleBar";
import { ToolOptions } from "./ToolOptions";
import { ToolStrip } from "./ToolStrip";
import { EditorContext, useEditor } from "./useEditor";

export function App({ editor }: { editor: Editor }) {
  return (
    <EditorContext.Provider value={editor}>
      <ContextMenuHost>
        <EditorShell />
      </ContextMenuHost>
    </EditorContext.Provider>
  );
}

function EditorShell() {
  const editor = useEditor();
  useKeyboard(editor);
  useCloseGuard(editor);
  return (
    <div className="app">
      <TitleBar />
      <ToolOptions />
      <div className="workspace">
        {editor.filePanelVisible && <FilePanel />}
        <div className="canvas-column">
          <TabBar />
          <div className="canvas-area">
            <CanvasView />
            <ToolStrip />
          </div>
        </div>
        <SidePanel />
      </div>
      <FrameStrip />
      <StatusBar />
      {editor.newSpriteOpen && <NewSpriteDialog />}
      {editor.settingsOpen && <SettingsDialog />}
      {editor.gridSettingsOpen && <GridSettingsDialog />}
    </div>
  );
}

function useKeyboard(editor: Editor) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // 입력란과 대화상자 안의 키는 그쪽에 둔다.
      if (isTextField(event.target) || editor.dialogOpen) {
        return;
      }
      const handled = editor.keyDown({
        code: event.code,
        ctrl: event.ctrlKey,
        shift: event.shiftKey,
        alt: event.altKey,
        repeat: event.repeat,
      });
      if (handled) {
        event.preventDefault();
      }
    };
    const onKeyUp = (event: KeyboardEvent) => editor.keyUp(event.code);
    const onBlur = () => editor.releaseHeldKeys();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [editor]);
}

function useCloseGuard(editor: Editor) {
  useEffect(() => {
    const unlisten = onCloseRequested(() => editor.shouldClose());
    return () => {
      void unlisten.then((stop) => stop());
    };
  }, [editor]);
}

/** 글자를 입력받는 칸. 체크박스처럼 글자를 받지 않는 입력은 단축키를 막지 않는다. */
const NON_TEXT_INPUTS = new Set([
  "checkbox",
  "radio",
  "range",
  "button",
  "color",
]);

function isTextField(target: EventTarget | null): boolean {
  return (
    (target instanceof HTMLInputElement && !NON_TEXT_INPUTS.has(target.type)) ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

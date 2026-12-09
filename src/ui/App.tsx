import { useEffect } from "react";
import { type Editor } from "../editor/editor";
import { onCloseRequested } from "../editor/platform";
import { CanvasView } from "./CanvasView";
import { NewSpriteDialog } from "./NewSpriteDialog";
import { Palette } from "./Palette";
import { StatusBar } from "./StatusBar";
import { Toolbar } from "./Toolbar";
import { EditorContext, useEditor } from "./useEditor";

export function App({ editor }: { editor: Editor }) {
  return (
    <EditorContext.Provider value={editor}>
      <EditorShell />
    </EditorContext.Provider>
  );
}

function EditorShell() {
  const editor = useEditor();
  useKeyboard(editor);
  useCloseGuard(editor);
  return (
    <div className="app">
      <Toolbar />
      <div className="workspace">
        <Palette />
        <CanvasView />
      </div>
      <StatusBar />
      {editor.newSpriteOpen && <NewSpriteDialog />}
    </div>
  );
}

function useKeyboard(editor: Editor) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // 입력란과 대화상자 안의 키는 그쪽에 둔다.
      if (isTextField(event.target) || editor.newSpriteOpen) {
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
    // 창이 초점을 잃으면 keyup이 오지 않으므로 Space를 뗀 것으로 본다.
    const onBlur = () => editor.keyUp("Space");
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

function isTextField(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

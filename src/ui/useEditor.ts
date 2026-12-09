import { createContext, useContext, useSyncExternalStore } from "react";
import { type Editor } from "../editor/editor";

export const EditorContext = createContext<Editor | null>(null);

/** 편집기를 읽고, 상태가 바뀔 때마다 다시 그린다. */
export function useEditor(): Editor {
  const editor = useContext(EditorContext);
  if (!editor) {
    throw new Error("useEditor must be used inside EditorContext");
  }
  useSyncExternalStore(editor.subscribe, editor.getVersion);
  return editor;
}

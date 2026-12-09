import { createContext, useContext } from "react";
import { type Editor } from "../editor/editor";
import { type MenuEntry } from "./menus";

/** 패널 항목을 만드는 함수. 열려 있는 동안 편집기 상태가 바뀌면 다시 만든다. */
export type BuildEntries = (editor: Editor) => MenuEntry[];

export type OpenContextMenu = (
  event: React.MouseEvent,
  build: BuildEntries,
) => void;

export const ContextMenuContext = createContext<OpenContextMenu | null>(null);

/**
 * 우클릭 패널을 여는 함수. 요소의 `onContextMenu`에서 부른다.
 * 이것을 부르지 않는 자리의 우클릭은 아무것도 띄우지 않는다(브라우저 기본 메뉴는 `main.tsx`가 늘 막는다).
 */
export function useContextMenu(): OpenContextMenu {
  const open = useContext(ContextMenuContext);
  if (!open) {
    throw new Error(
      "useContextMenu must be used inside ContextMenuHost (ContextMenu.tsx)",
    );
  }
  return open;
}

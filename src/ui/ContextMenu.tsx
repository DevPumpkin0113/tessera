import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { placeMenu } from "./menus";
import { MenuList } from "./MenuList";
import {
  type BuildEntries,
  ContextMenuContext,
  type OpenContextMenu,
} from "./useContextMenu";
import { useEditor } from "./useEditor";

interface OpenState {
  point: { x: number; y: number };
  build: BuildEntries;
}

/** 우클릭 패널을 하나만 띄운다. 바깥을 누르거나 Esc, 휠, 창 크기 변경, 창 초점 잃음에 닫힌다. */
export function ContextMenuHost({ children }: { children: ReactNode }) {
  const [state, setState] = useState<OpenState | null>(null);
  const open = useCallback<OpenContextMenu>((event, build) => {
    // 안쪽 요소의 패널이 바깥 요소의 패널보다 앞선다.
    event.stopPropagation();
    setState({ point: { x: event.clientX, y: event.clientY }, build });
  }, []);
  return (
    <ContextMenuContext.Provider value={open}>
      {children}
      {state && (
        <ContextMenuPanel state={state} onClose={() => setState(null)} />
      )}
    </ContextMenuContext.Provider>
  );
}

function ContextMenuPanel({
  state,
  onClose,
}: {
  state: OpenState;
  onClose: () => void;
}) {
  const editor = useEditor();
  const panelRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(
    null,
  );

  // 크기를 재야 창 안에 맞출 수 있으므로, 처음에는 숨겨 그린 뒤 자리를 정한다.
  useLayoutEffect(() => {
    const rect = panelRef.current!.getBoundingClientRect();
    setPosition(
      placeMenu(
        state.point,
        { width: rect.width, height: rect.height },
        { width: window.innerWidth, height: window.innerHeight },
      ),
    );
  }, [state]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!panelRef.current?.contains(event.target as Node)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // 편집기가 Esc를 따로 처리(선택 취소 등)하지 않게 여기서 멈춘다.
      event.stopPropagation();
      event.preventDefault();
      onClose();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("wheel", onClose, true);
    window.addEventListener("resize", onClose);
    window.addEventListener("blur", onClose);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("wheel", onClose, true);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);

  return (
    <MenuList
      ref={panelRef}
      className="context-menu"
      entries={state.build(editor)}
      onDone={onClose}
      style={{
        left: position?.x ?? state.point.x,
        top: position?.y ?? state.point.y,
        visibility: position ? "visible" : "hidden",
      }}
    />
  );
}

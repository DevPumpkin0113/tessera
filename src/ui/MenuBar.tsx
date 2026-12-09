import { useEffect, useRef, useState } from "react";
import { buildMenus } from "./menus";
import { MenuList } from "./MenuList";
import { useEditor } from "./useEditor";

/** 타이틀바 안의 메뉴. 하나를 연 뒤에는 다른 메뉴 위로 마우스를 옮기면 그 메뉴가 열린다. */
export function MenuBar() {
  const editor = useEditor();
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const menus = buildMenus(editor);

  useEffect(() => {
    if (openIndex === null) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpenIndex(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenIndex(null);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [openIndex]);

  return (
    <div className="menu-bar" ref={rootRef}>
      {menus.map((menu, index) => (
        <div key={menu.label} className="menu">
          <button
            type="button"
            className={`menu-title ${openIndex === index ? "open" : ""}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setOpenIndex(openIndex === index ? null : index)}
            onMouseEnter={() => openIndex !== null && setOpenIndex(index)}
          >
            {menu.label}
          </button>
          {openIndex === index && (
            <MenuList
              entries={menu.entries}
              onDone={() => setOpenIndex(null)}
            />
          )}
        </div>
      ))}
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import { IconCheck } from "@tabler/icons-react";
import { buildMenus, type Menu } from "./menus";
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
            <MenuList menu={menu} onDone={() => setOpenIndex(null)} />
          )}
        </div>
      ))}
    </div>
  );
}

function MenuList({ menu, onDone }: { menu: Menu; onDone: () => void }) {
  const editor = useEditor();
  return (
    <div className="menu-list" role="menu">
      {menu.entries.map((entry, index) =>
        entry === "separator" ? (
          <div key={index} className="menu-separator" />
        ) : (
          <button
            key={entry.id}
            type="button"
            role="menuitem"
            className={`menu-item ${entry.dimmed ? "dimmed" : ""}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              onDone();
              editor.run(entry.id);
            }}
          >
            <span className="menu-check">
              {entry.checked && <IconCheck size={14} />}
            </span>
            <span className="menu-label">{entry.label}</span>
            <span className="menu-shortcut">{entry.shortcut}</span>
          </button>
        ),
      )}
    </div>
  );
}

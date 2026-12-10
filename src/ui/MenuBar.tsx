import { useEffect, useRef, useState } from "react";
import { buildMenus } from "./menus";
import { MenuList } from "./MenuList";
import { useEditor } from "./useEditor";

/**
 * 타이틀바 안의 메뉴. 하나를 연 뒤에는 다른 메뉴 위로 마우스를 옮기거나 ←→로 옆 메뉴가 열린다.
 * 우클릭 패널과 같이 바깥 누르기, 창 크기 변경, 창 초점 잃음에 닫힌다(Esc는 `MenuList`가 받는다).
 */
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
    const close = () => setOpenIndex(null);
    // 우클릭 패널보다 먼저 받아, 메뉴가 열린 채 우클릭해도 둘이 같이 뜨지 않게 한다.
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("resize", close);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("blur", close);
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
              onSideways={(delta) =>
                setOpenIndex((index + delta + menus.length) % menus.length)
              }
            />
          )}
        </div>
      ))}
    </div>
  );
}

import {
  type CSSProperties,
  type Ref,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { IconCheck } from "@tabler/icons-react";
import { type MenuEntry, stepHighlight } from "./menus";

/**
 * 메뉴 항목 목록. 타이틀바 메뉴와 우클릭 패널이 함께 쓴다.
 * 열려 있는 동안 ↑↓·Home·End로 항목을 고르고 Enter·Space로 실행하며 Esc로 닫는다.
 * ←→는 `onSideways`가 있으면 옆 메뉴로 넘긴다. 흐린 항목은 고를 수도 누를 수도 없다.
 */
export function MenuList({
  entries,
  onDone,
  onSideways,
  className = "",
  style,
  ref,
}: {
  entries: readonly MenuEntry[];
  onDone: () => void;
  onSideways?: (delta: 1 | -1) => void;
  className?: string;
  style?: CSSProperties;
  ref?: Ref<HTMLDivElement>;
}) {
  const [highlight, setHighlight] = useState<number | null>(null);
  // 켜고 끄는 항목이 없는 목록은 체크 칸을 비워 두지 않는다.
  const checkable = entries.some(
    (entry) => entry !== "separator" && entry.checked !== undefined,
  );

  // 최신 값을 창 이벤트 처리기에서 읽는다.
  const state = useRef({ entries, highlight, onDone, onSideways });
  useLayoutEffect(() => {
    state.current = { entries, highlight, onDone, onSideways };
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const { entries, highlight, onDone, onSideways } = state.current;
      switch (event.key) {
        case "ArrowDown":
          setHighlight(stepHighlight(entries, highlight, 1));
          break;
        case "ArrowUp":
          setHighlight(stepHighlight(entries, highlight, -1));
          break;
        case "Home":
          setHighlight(stepHighlight(entries, null, 1));
          break;
        case "End":
          setHighlight(stepHighlight(entries, null, -1));
          break;
        case "ArrowLeft":
        case "ArrowRight":
          if (!onSideways) return;
          onSideways(event.key === "ArrowRight" ? 1 : -1);
          break;
        case "Enter":
        case " ": {
          const entry = highlight === null ? null : entries[highlight];
          if (!entry || entry === "separator") return;
          onDone();
          entry.run();
          break;
        }
        case "Escape":
          onDone();
          break;
        default:
          return;
      }
      // 편집기 단축키(←→ 프레임 이동, Esc 선택 취소 등)가 같은 키를 다시 처리하지 않게 여기서 멈춘다.
      event.stopPropagation();
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  return (
    <div
      ref={ref}
      className={`menu-list ${checkable ? "" : "no-check"} ${className}`}
      style={style}
      role="menu"
    >
      {entries.map((entry, index) =>
        entry === "separator" ? (
          <div key={index} className="menu-separator" />
        ) : (
          <button
            key={entry.key}
            type="button"
            role="menuitem"
            aria-disabled={entry.dimmed || undefined}
            className={`menu-item ${entry.dimmed ? "dimmed" : ""} ${index === highlight ? "highlight" : ""}`}
            onMouseDown={(event) => event.preventDefault()}
            onPointerEnter={() => setHighlight(entry.dimmed ? null : index)}
            onClick={() => {
              if (entry.dimmed) return;
              onDone();
              entry.run();
            }}
          >
            {checkable && (
              <span className="menu-check">
                {entry.checked && <IconCheck size={14} />}
              </span>
            )}
            <span className="menu-label">{entry.label}</span>
            <span className="menu-shortcut">{entry.shortcut}</span>
          </button>
        ),
      )}
    </div>
  );
}

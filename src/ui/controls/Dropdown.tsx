import { IconCheck, IconChevronDown } from "@tabler/icons-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export interface DropdownOption<T extends string> {
  value: T;
  label: string;
}

/** 목록과 창 가장자리 사이에 남길 틈. */
const LIST_MARGIN = 4;

/**
 * tessera 모양의 드롭다운. 브라우저 `<select>`는 펼친 목록이 운영체제 모양으로 떠서 쓰지 않는다.
 * 눌러서는 초점을 가져가지 않으므로 고른 뒤에도 단축키가 그대로 먹는다.
 */
export function Dropdown<T extends string>({
  value,
  options,
  onChange,
  label,
  className = "",
}: {
  value: T;
  options: readonly DropdownOption<T>[];
  onChange: (value: T) => void;
  label?: string;
  className?: string;
}) {
  // 펼쳤을 때 목록을 붙일 단추. 접혀 있으면 `null`.
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const open = anchor !== null;
  const current = options.find((option) => option.value === value);
  return (
    <>
      <button
        type="button"
        className={`dropdown option-input ${open ? "open" : ""} ${className}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => setAnchor(open ? null : event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setAnchor(event.currentTarget);
          }
        }}
      >
        <span className="dropdown-label">{current?.label ?? value}</span>
        <IconChevronDown size={13} />
      </button>
      {anchor && (
        <DropdownList
          trigger={anchor}
          value={value}
          options={options}
          onPick={(picked) => {
            setAnchor(null);
            if (picked !== value) onChange(picked);
          }}
          onClose={() => setAnchor(null)}
        />
      )}
    </>
  );
}

/** `trigger` 아래(자리가 없으면 위)에 펼치는 목록. 드롭다운과 콤보박스가 함께 쓴다. */
export function DropdownList<T extends string>({
  trigger,
  value,
  options,
  onPick,
  onClose,
  spacePicks = true,
}: {
  trigger: HTMLElement;
  value: T;
  options: readonly DropdownOption<T>[];
  onPick: (value: T) => void;
  onClose: () => void;
  /** Space로 고르는지. 글자 입력란에 붙인 목록은 Space를 띄어쓰기로 둔다. */
  spacePicks?: boolean;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const [highlight, setHighlight] = useState(() =>
    Math.max(
      0,
      options.findIndex((option) => option.value === value),
    ),
  );
  const [position, setPosition] = useState<{ x: number; y: number } | null>(
    null,
  );

  // 목록 높이를 재야 아래에 자리가 없을 때 위로 펼 수 있다.
  useLayoutEffect(() => {
    const anchor = trigger.getBoundingClientRect();
    const height = listRef.current!.getBoundingClientRect().height;
    const below = anchor.bottom + height + LIST_MARGIN <= window.innerHeight;
    setPosition({
      x: anchor.left,
      y: below
        ? anchor.bottom + 2
        : Math.max(LIST_MARGIN, anchor.top - height - 2),
    });
  }, [trigger]);

  // 최신 값을 창 이벤트 처리기에서 읽는다.
  const state = useRef({ highlight, options, onPick, onClose, spacePicks });
  useLayoutEffect(() => {
    state.current = { highlight, options, onPick, onClose, spacePicks };
  });

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      // 드롭다운 단추를 다시 누르면 단추가 직접 닫는다.
      if (listRef.current?.contains(target) || trigger.contains(target)) return;
      state.current.onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const { highlight, options, onPick, onClose, spacePicks } = state.current;
      const count = options.length;
      if (event.key === " " && !spacePicks) return;
      switch (event.key) {
        case "ArrowDown":
          setHighlight((highlight + 1) % count);
          break;
        case "ArrowUp":
          setHighlight((highlight - 1 + count) % count);
          break;
        case "Home":
          setHighlight(0);
          break;
        case "End":
          setHighlight(count - 1);
          break;
        case "Enter":
        case " ":
          onPick(options[highlight]!.value);
          break;
        case "Escape":
        case "Tab":
          onClose();
          break;
        default:
          return;
      }
      // 편집기 단축키와 대화상자의 Esc가 같은 키를 다시 처리하지 않게 여기서 멈춘다.
      event.stopPropagation();
      event.preventDefault();
    };
    const onScroll = (event: Event) => {
      if (!listRef.current?.contains(event.target as Node)) {
        state.current.onClose();
      }
    };
    const close = () => state.current.onClose();
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("wheel", onScroll, true);
    window.addEventListener("resize", close);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("wheel", onScroll, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("blur", close);
    };
  }, [trigger]);

  return createPortal(
    <div
      ref={listRef}
      className="menu-list dropdown-list"
      role="listbox"
      style={{
        left: position?.x ?? 0,
        top: position?.y ?? 0,
        minWidth: trigger.getBoundingClientRect().width,
        visibility: position ? "visible" : "hidden",
      }}
    >
      {options.map((option, index) => (
        <button
          key={option.value}
          type="button"
          role="option"
          aria-selected={option.value === value}
          className={`menu-item ${index === highlight ? "highlight" : ""}`}
          onMouseDown={(event) => event.preventDefault()}
          onPointerEnter={() => setHighlight(index)}
          onClick={() => onPick(option.value)}
        >
          <span className="menu-check">
            {option.value === value && <IconCheck size={14} />}
          </span>
          <span className="menu-label">{option.label}</span>
        </button>
      ))}
    </div>,
    document.body,
  );
}

import { type CSSProperties, type Ref } from "react";
import { IconCheck } from "@tabler/icons-react";
import { type MenuEntry } from "./menus";

/** 메뉴 항목 목록. 타이틀바 메뉴와 우클릭 패널이 함께 쓴다. */
export function MenuList({
  entries,
  onDone,
  className = "",
  style,
  ref,
}: {
  entries: readonly MenuEntry[];
  onDone: () => void;
  className?: string;
  style?: CSSProperties;
  ref?: Ref<HTMLDivElement>;
}) {
  return (
    <div
      ref={ref}
      className={`menu-list ${className}`}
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
            className={`menu-item ${entry.dimmed ? "dimmed" : ""}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              onDone();
              entry.run();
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

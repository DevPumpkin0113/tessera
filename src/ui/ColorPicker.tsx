import { useEffect, useRef, useState } from "react";
import { parseHex, type Rgba, rgba, toHex } from "../core";
import { cssColor } from "./css";

/** 색 칸. 누르면 RGB 선택, 알파, 16진 입력이 있는 작은 창이 열린다. */
export function ColorWell({
  label,
  color,
  onChange,
}: {
  label: string;
  color: Rgba;
  onChange: (color: Rgba) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  return (
    <div className="color-well" ref={rootRef}>
      <span className="color-well-label">{label}</span>
      <button
        type="button"
        aria-label={`${label} color`}
        className="color-swatch checker"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        <span style={{ background: cssColor(color) }} />
      </button>
      {open && (
        <ColorPopover
          color={color}
          onChange={onChange}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

function ColorPopover({
  color,
  onChange,
  onClose,
}: {
  color: Rgba;
  onChange: (color: Rgba) => void;
  onClose: () => void;
}) {
  const [hex, setHex] = useState(toHex(color));
  const [hexError, setHexError] = useState(false);
  const [lastColor, setLastColor] = useState(color);
  // 바깥에서 색이 바뀌면(스포이트 등) 입력란도 따라간다.
  if (lastColor !== color) {
    setLastColor(color);
    setHex(toHex(color));
    setHexError(false);
  }

  const applyHex = () => {
    const parsed = parseHex(hex);
    setHexError(parsed === null);
    if (parsed) {
      onChange(parsed);
    }
  };

  return (
    <div
      className="color-popover"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          onClose();
        }
      }}
    >
      <input
        type="color"
        aria-label="RGB"
        value={toHex({ ...color, a: 255 })}
        onChange={(event) => {
          const parsed = parseHex(event.target.value);
          if (parsed) {
            onChange(rgba(parsed.r, parsed.g, parsed.b, color.a));
          }
        }}
      />
      <label className="field">
        <span>Alpha</span>
        <input
          type="range"
          min={0}
          max={255}
          value={color.a}
          onChange={(event) =>
            onChange({ ...color, a: Number(event.target.value) })
          }
        />
        <span className="alpha-value">{color.a}</span>
      </label>
      <label className="field">
        <span>Hex</span>
        <input
          type="text"
          autoComplete="off"
          spellCheck={false}
          className={hexError ? "invalid" : undefined}
          value={hex}
          onChange={(event) => setHex(event.target.value)}
          onBlur={applyHex}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              applyHex();
            }
          }}
        />
      </label>
    </div>
  );
}

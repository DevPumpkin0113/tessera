import { useRef, useState } from "react";
import { fitNumber, type NumberLimits, parseNumberInput } from "./number";

/** 화살표 키 한 번에 바꾸는 양. Shift를 누르면 크게 바꾼다. */
const STEP = 1;
const LARGE_STEP = 10;

/**
 * 숫자 입력란. 입력하는 동안은 값을 바꾸지 않고 Enter·초점 이동에 범위를 맞춰 알린다.
 * Esc는 입력을 버리고, 위·아래 화살표는 값을 바로 바꾼다.
 */
export function NumberField({
  value,
  onCommit,
  min,
  max,
  integer,
  label,
  title,
  className = "",
}: NumberLimits & {
  value: number;
  onCommit: (value: number) => void;
  /** 화면에 이름이 없을 때 읽어 줄 이름. */
  label?: string;
  title?: string;
  className?: string;
}) {
  const limits = { min, max, integer };
  // 입력 중인 글자. 입력하지 않을 때는 `value`를 보여 준다.
  const [draft, setDraft] = useState<string | null>(null);
  const discard = useRef(false);

  const commit = (text: string) => {
    setDraft(null);
    if (discard.current) {
      discard.current = false;
      return;
    }
    const next = parseNumberInput(text, limits);
    if (next !== null && next !== value) onCommit(next);
  };

  return (
    <input
      className={`option-input number ${className}`}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      spellCheck={false}
      aria-label={label}
      title={title}
      value={draft ?? String(value)}
      onChange={(event) => setDraft(event.target.value)}
      onFocus={(event) => event.target.select()}
      onBlur={(event) => commit(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        } else if (event.key === "Escape") {
          // 대화상자가 Esc로 닫히지 않게 여기서 멈춘다.
          event.stopPropagation();
          discard.current = true;
          event.currentTarget.blur();
        } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
          event.preventDefault();
          const base =
            parseNumberInput(event.currentTarget.value, limits) ?? value;
          const step = event.shiftKey ? LARGE_STEP : STEP;
          const next = fitNumber(
            base + (event.key === "ArrowUp" ? step : -step),
            limits,
          );
          setDraft(null);
          if (next !== value) onCommit(next);
        }
      }}
    />
  );
}

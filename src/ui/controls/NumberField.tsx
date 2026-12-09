import { useState } from "react";
import { flushSync } from "react-dom";
import { fitNumber, type NumberLimits, parseNumberInput } from "./number";

/** 화살표 키 한 번에 바꾸는 양. Shift를 누르면 크게 바꾼다. */
const STEP = 1;
const LARGE_STEP = 10;

/**
 * 숫자 입력란. 입력하는 동안은 값을 바꾸지 않고 Enter·초점 이동에 범위를 맞춰 알린다.
 * Esc는 고치던 입력을 버리고(없으면 그대로 넘겨 대화상자가 닫히게 한다), 위·아래 화살표는 값을 바로 바꾼다. 폼 안에서는 Enter가 값을 적용한 뒤 폼을 제출한다.
 */
export function NumberField({
  value,
  onCommit,
  min,
  max,
  integer,
  label,
  title,
  autoFocus,
  className = "",
}: NumberLimits & {
  value: number;
  onCommit: (value: number) => void;
  /** 화면에 이름이 없을 때 읽어 줄 이름. */
  label?: string;
  title?: string;
  autoFocus?: boolean;
  className?: string;
}) {
  const limits = { min, max, integer };
  // 입력 중인 글자. 입력하지 않을 때는 `value`를 보여 준다.
  const [draft, setDraft] = useState<string | null>(null);

  const commit = (text: string) => {
    setDraft(null);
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
      autoFocus={autoFocus}
      value={draft ?? String(value)}
      onChange={(event) => setDraft(event.target.value)}
      onFocus={(event) => event.target.select()}
      onBlur={(event) => commit(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          const input = event.currentTarget;
          // 제출 처리기가 적용한 값을 읽도록 다시 그린 뒤 제출한다.
          flushSync(() => input.blur());
          input.form?.requestSubmit();
        } else if (event.key === "Escape" && draft !== null) {
          // 입력만 버리고 대화상자는 닫지 않는다.
          event.stopPropagation();
          setDraft(null);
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

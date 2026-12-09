import { type CSSProperties } from "react";

/**
 * 끄는 동안 `onInput`으로 미리 보여 주고, 놓거나 초점을 잃을 때 `onCommit`으로 확정한다.
 * 놓으면 초점을 내려놓는다. 초점이 남으면 화살표 키가 슬라이더와 단축키를 함께 움직인다.
 */
export function Slider({
  value,
  min,
  max,
  onInput,
  onCommit,
  label,
  className = "",
}: {
  value: number;
  min: number;
  max: number;
  onInput: (value: number) => void;
  onCommit: (value: number) => void;
  label?: string;
  className?: string;
}) {
  const filled = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return (
    <input
      className={`slider ${className}`}
      type="range"
      min={min}
      max={max}
      value={value}
      aria-label={label}
      // 채운 부분의 길이. 트랙 배경이 이 값으로 두 색을 나눈다.
      style={{ "--filled": `${filled}%` } as CSSProperties}
      onChange={(event) => onInput(Number(event.target.value))}
      onPointerUp={(event) => {
        onCommit(Number(event.currentTarget.value));
        event.currentTarget.blur();
      }}
      onBlur={(event) => onCommit(Number(event.currentTarget.value))}
    />
  );
}

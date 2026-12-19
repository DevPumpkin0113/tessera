import { type MouseEvent, type ReactNode } from "react";

/**
 * 작은 아이콘 버튼(26×24). 초점을 가져가지 않는다(가져가면 Space가 버튼을 누르게 된다).
 * `stopPointerDown`은 버튼이 누르면 골라지는 줄(레이어 줄 등) 안에 있을 때 그 줄까지 눌리지 않게 한다.
 */
export function BarButton({
  title,
  active = false,
  disabled = false,
  stopPointerDown = false,
  narrow = false,
  onClick,
  children,
}: {
  title: string;
  active?: boolean;
  disabled?: boolean;
  stopPointerDown?: boolean;
  /** 옆 단추에 딸린 작은 단추(펼침 화살표 등). 폭을 줄인다. */
  narrow?: boolean;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`bar-button ${active ? "active" : ""} ${narrow ? "narrow" : ""}`}
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onPointerDown={
        stopPointerDown ? (event) => event.stopPropagation() : undefined
      }
      onClick={onClick}
    >
      {children}
    </button>
  );
}

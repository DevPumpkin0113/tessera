import { type FormEvent, type ReactNode } from "react";

/**
 * 가운데 뜨는 대화상자 틀. 바깥을 누르거나 Esc를 누르면 `onClose`를 부른다.
 * `onSubmit`을 주면 폼으로 그려 Enter로 제출된다.
 */
export function Dialog({
  title,
  onClose,
  onSubmit,
  footer,
  className = "",
  children,
}: {
  title: string;
  onClose: () => void;
  onSubmit?: () => void;
  /** 아래 단추 줄. */
  footer: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const Body = onSubmit ? "form" : "div";
  return (
    <div className="dialog-backdrop" onPointerDown={onClose}>
      <Body
        className={`dialog ${className}`}
        role="dialog"
        aria-label={title}
        onPointerDown={(event) => event.stopPropagation()}
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          onSubmit?.();
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
        }}
      >
        <h2>{title}</h2>
        {children}
        <div className="dialog-footer">{footer}</div>
      </Body>
    </div>
  );
}

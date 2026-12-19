import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";
import { IconX } from "@tabler/icons-react";
import { t } from "../../i18n";

/** 대화상자 안에서 Tab으로 오가는 요소. */
const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * 가운데 뜨는 대화상자 틀. 바깥을 눌렀다 떼거나 Esc를 누르면 `onClose`를 부른다.
 * `onSubmit`을 주면 폼으로 그려 Enter로 제출된다.
 * 열리면 초점을 안으로 가져오고(안에서 `autoFocus`한 요소가 없으면 틀 자체), Tab은 안에서만 돌며,
 * 닫히면 열기 전 초점으로 돌려준다.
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
  const bodyRef = useRef<HTMLFormElement & HTMLDivElement>(null);
  // 바깥을 누른 채 시작한 경우에만 떼었을 때 닫는다(안에서 끌다 바깥에서 놓아도 닫히지 않게).
  const pressedOutside = useRef(false);
  const close = useRef(onClose);
  useLayoutEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const body = bodyRef.current!;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    if (!body.contains(document.activeElement)) body.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      // 안쪽 컨트롤(드롭다운 목록, 고치던 숫자 칸)이 먼저 Esc를 쓰면 여기까지 오지 않는다.
      if (event.key === "Escape") {
        event.preventDefault();
        close.current();
      } else if (event.key === "Tab") {
        const items = [...body.querySelectorAll<HTMLElement>(FOCUSABLE)];
        if (items.length === 0) return;
        const index = items.indexOf(document.activeElement as HTMLElement);
        const next = event.shiftKey
          ? index <= 0
            ? items.length - 1
            : index - 1
          : index === items.length - 1
            ? 0
            : index + 1;
        event.preventDefault();
        items[next]!.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  return (
    <div
      className="dialog-backdrop"
      onPointerDown={(event) => {
        pressedOutside.current = event.target === event.currentTarget;
      }}
      onPointerUp={(event) => {
        if (pressedOutside.current && event.target === event.currentTarget) {
          close.current();
        }
        pressedOutside.current = false;
      }}
    >
      <Body
        ref={bodyRef}
        className={`dialog ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          onSubmit?.();
        }}
      >
        <div className="dialog-header">
          <h2>{title}</h2>
          <button
            type="button"
            className="dialog-close"
            title={t("dialog.close")}
            aria-label={t("dialog.close")}
            onClick={() => close.current()}
          >
            <IconX size={14} />
          </button>
        </div>
        {children}
        <div className="dialog-footer">{footer}</div>
      </Body>
    </div>
  );
}

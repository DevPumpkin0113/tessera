import { type ComponentProps } from "react";

/**
 * 한 줄 글자 입력란. 웹 화면 엔진이 띄우는 "저장된 정보" 목록과 맞춤법 밑줄을 끈다
 * (agent-kit `guides/desktop-app.md` 입력란).
 */
export function TextField({
  className = "",
  ...props
}: ComponentProps<"input">) {
  return (
    <input
      type="text"
      autoComplete="off"
      spellCheck={false}
      {...props}
      className={`option-input ${className}`}
    />
  );
}

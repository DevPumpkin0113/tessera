import { type ComponentProps } from "react";

/**
 * 글자 버튼. 대화상자 단추, 업데이트, 프레임 추가, 폴더 열기 등 모든 글자 버튼이 같은 크기를 쓴다.
 * `primary`는 그 자리의 기본 동작(파란 채움)이다.
 */
export function Button({
  primary = false,
  className = "",
  type = "button",
  ...props
}: ComponentProps<"button"> & { primary?: boolean }) {
  return (
    <button
      type={type}
      {...props}
      className={`text-button ${primary ? "primary" : ""} ${className}`}
    />
  );
}

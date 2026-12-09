import { IconCheck } from "@tabler/icons-react";

/** tessera 모양의 체크박스. 실제 입력은 숨겨 두고 상자만 그린다. */
export function Checkbox({
  label,
  title,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  title?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    // 체크박스가 초점을 가져가면 Space가 체크박스를 누르게 되므로 눌러서는 초점을 주지 않는다.
    <label
      className={`checkbox option-field ${disabled ? "disabled" : ""}`}
      title={title}
      onMouseDown={(event) => event.preventDefault()}
    >
      <input
        className="checkbox-input"
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="checkbox-box" aria-hidden>
        {checked && <IconCheck size={11} stroke={3} />}
      </span>
      {label}
    </label>
  );
}

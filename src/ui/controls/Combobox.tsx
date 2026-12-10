import { IconChevronDown } from "@tabler/icons-react";
import { useRef, useState } from "react";
import { DropdownList } from "./Dropdown";
import { TextField } from "./TextField";

/**
 * 고르거나 직접 쓰는 입력란. 브라우저 `<datalist>`는 펼친 목록이 운영체제 모양으로 떠서 쓰지 않는다.
 * 목록은 오른쪽 단추나 ↓로 펼치고, 글자를 치면 접힌다.
 */
export function Combobox({
  value,
  options,
  onChange,
  label,
  className = "",
}: {
  value: string;
  options: readonly string[];
  onChange: (value: string) => void;
  label: string;
  className?: string;
}) {
  const boxRef = useRef<HTMLSpanElement>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <span ref={boxRef} className="combobox">
      <TextField
        className={className}
        aria-label={label}
        role="combobox"
        aria-expanded={anchor !== null}
        value={value}
        onChange={(event) => {
          setAnchor(null);
          onChange(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && anchor === null) {
            event.preventDefault();
            setAnchor(boxRef.current);
          }
        }}
      />
      <button
        type="button"
        className="combobox-toggle"
        aria-label={label}
        tabIndex={-1}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setAnchor(anchor ? null : boxRef.current)}
      >
        <IconChevronDown size={13} />
      </button>
      {anchor && (
        <DropdownList
          trigger={anchor}
          value={value}
          options={options.map((option) => ({ value: option, label: option }))}
          // 글자를 치는 중이라 Space는 띄어쓰기로 둔다.
          spacePicks={false}
          onPick={(picked) => {
            setAnchor(null);
            if (picked !== value) onChange(picked);
          }}
          onClose={() => setAnchor(null)}
        />
      )}
    </span>
  );
}

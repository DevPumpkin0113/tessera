import { type PointerEvent as ReactPointerEvent, useState } from "react";
import {
  colorsEqual,
  type Hsv,
  hsvToRgb,
  parseHex,
  type Rgba,
  rgbToHsv,
  toHex,
} from "../core";
import { t } from "../i18n";
import { cssColor } from "./css";
import { TextField } from "./controls/TextField";
import { NumberField } from "./controls/NumberField";

const MAX_ALPHA = 255;

/**
 * 패널에 펼쳐 두는 색 선택기: 채도·명도 영역, 색상 막대, 알파 막대, 16진 입력.
 * HSV를 직접 들고 있어 회색(채도 0)을 지나도 색상 값이 튀지 않는다.
 */
export function ColorEditor({
  color,
  onChange,
}: {
  color: Rgba;
  onChange: (color: Rgba) => void;
}) {
  const [hsv, setHsv] = useState<Hsv>(() => rgbToHsv(color));
  const [lastColor, setLastColor] = useState(color);
  // 바깥에서 색이 바뀌면(팔레트, 스포이트 등) 따라간다. 내가 바꾼 색이면 HSV를 그대로 둔다.
  if (!colorsEqual(lastColor, color)) {
    setLastColor(color);
    if (!colorsEqual(hsvToRgb(hsv, color.a), color)) {
      setHsv(rgbToHsv(color));
    }
  }

  const change = (next: Hsv, alpha = color.a) => {
    setHsv(next);
    const rgb = hsvToRgb(next, alpha);
    setLastColor(rgb);
    onChange(rgb);
  };
  const hueColor = cssColor(hsvToRgb({ h: hsv.h, s: 1, v: 1 }));
  const opaque = cssColor({ ...color, a: 255 });

  return (
    <div className="color-editor">
      <div
        className="sv-area"
        style={{ backgroundColor: hueColor }}
        {...dragHandlers((fx, fy) => change({ ...hsv, s: fx, v: 1 - fy }))}
      >
        <div className="sv-white" />
        <div className="sv-black" />
        <div
          className="sv-thumb"
          style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%` }}
        />
      </div>
      <div
        className="color-bar hue-bar"
        {...dragHandlers((fx) => change({ ...hsv, h: fx * 360 }))}
      >
        <div
          className="color-bar-thumb"
          style={{ left: `${(hsv.h / 360) * 100}%` }}
        />
      </div>
      <div
        className="color-bar alpha-bar checker"
        {...dragHandlers((fx) => change(hsv, Math.round(fx * 255)))}
      >
        <div
          className="alpha-bar-fill"
          style={{
            background: `linear-gradient(to right, transparent, ${opaque})`,
          }}
        />
        <div
          className="color-bar-thumb"
          style={{ left: `${(color.a / 255) * 100}%` }}
        />
      </div>
      <HexField color={color} onChange={onChange} />
    </div>
  );
}

function HexField({
  color,
  onChange,
}: {
  color: Rgba;
  onChange: (color: Rgba) => void;
}) {
  const [text, setText] = useState(toHex(color));
  const [error, setError] = useState(false);
  const [lastColor, setLastColor] = useState(color);
  if (!colorsEqual(lastColor, color)) {
    setLastColor(color);
    setText(toHex(color));
    setError(false);
  }
  const apply = () => {
    const parsed = parseHex(text);
    setError(parsed === null);
    if (parsed) onChange(parsed);
  };
  return (
    <div className="hex-row">
      <span>{t("color.hex")}</span>
      <TextField
        className={error ? "invalid" : ""}
        aria-label={t("color.hex")}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={apply}
        onKeyDown={(event) => {
          if (event.key === "Enter") apply();
        }}
      />
      <span>{t("color.alphaLabel")}</span>
      <NumberField
        label={t("color.alphaLabel")}
        value={color.a}
        min={0}
        max={MAX_ALPHA}
        onCommit={(a) => onChange({ ...color, a })}
      />
    </div>
  );
}

/** 요소 안에서 누르고 끄는 위치를 0~1 비율로 알린다. */
function dragHandlers(onPoint: (fx: number, fy: number) => void) {
  const report = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const fx = clamp01((event.clientX - rect.left) / rect.width);
    const fy = clamp01((event.clientY - rect.top) / rect.height);
    onPoint(fx, fy);
  };
  return {
    onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      report(event);
    },
    onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) report(event);
    },
  };
}

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}

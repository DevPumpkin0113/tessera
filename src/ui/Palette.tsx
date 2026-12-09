import { colorsEqual } from "../core";
import { MouseButton, PALETTE } from "../editor/editor";
import { ColorWell } from "./ColorPicker";
import { cssColor } from "./css";
import { useEditor } from "./useEditor";

/** 왼쪽 색 패널. 칸을 왼쪽 클릭하면 전경색, 오른쪽 클릭하면 배경색이 된다. */
export function Palette() {
  const editor = useEditor();
  return (
    <div className="palette">
      <ColorWell
        label="FG"
        color={editor.foreground}
        onChange={(color) => editor.setColor("foreground", color)}
      />
      <ColorWell
        label="BG"
        color={editor.background}
        onChange={(color) => editor.setColor("background", color)}
      />
      <div className="swatches">
        {PALETTE.map((color, index) => {
          const role = colorsEqual(color, editor.foreground)
            ? "fg"
            : colorsEqual(color, editor.background)
              ? "bg"
              : "";
          return (
            <div
              key={index}
              className={`swatch ${role}`}
              style={{ background: cssColor(color) }}
              onPointerDown={(event) => {
                if (event.button === MouseButton.Left)
                  editor.setColor("foreground", color);
                if (event.button === MouseButton.Right)
                  editor.setColor("background", color);
              }}
              onContextMenu={(event) => event.preventDefault()}
            />
          );
        })}
      </div>
    </div>
  );
}

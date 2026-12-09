import { useEffect, useRef, useState } from "react";
import { MAX_IMAGE_SIDE } from "../core";
import { useEditor } from "./useEditor";

/** Aseprite의 New Sprite처럼 너비·높이를 묻는다. */
export function NewSpriteDialog() {
  const editor = useEditor();
  const [width, setWidth] = useState(String(editor.document.width));
  const [height, setHeight] = useState(String(editor.document.height));
  const [error, setError] = useState<string | null>(null);
  const widthRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    widthRef.current?.select();
  }, []);

  const submit = async () => {
    const ok = await editor.createSprite(parseSide(width), parseSide(height));
    if (!ok) {
      setError(`Width and height must be 1 to ${MAX_IMAGE_SIDE}.`);
    }
  };

  return (
    <div
      className="dialog-backdrop"
      onPointerDown={() => editor.closeNewSprite()}
    >
      <form
        className="dialog"
        role="dialog"
        aria-label="New Sprite"
        onPointerDown={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            editor.closeNewSprite();
          }
        }}
      >
        <h2>New Sprite</h2>
        <label className="field">
          <span>Width</span>
          <input
            ref={widthRef}
            inputMode="numeric"
            autoComplete="off"
            value={width}
            onChange={(event) => setWidth(event.target.value)}
          />
        </label>
        <label className="field">
          <span>Height</span>
          <input
            inputMode="numeric"
            autoComplete="off"
            value={height}
            onChange={(event) => setHeight(event.target.value)}
          />
        </label>
        {error && <p className="error">{error}</p>}
        <div className="dialog-footer">
          <button type="button" onClick={() => editor.closeNewSprite()}>
            Cancel
          </button>
          <button type="submit" className="primary">
            Create
          </button>
        </div>
      </form>
    </div>
  );
}

/** 정수가 아니면 `NaN`이 되어 크기 확인에서 걸린다. */
function parseSide(text: string): number {
  return /^\s*\d+\s*$/.test(text) ? Number(text) : Number.NaN;
}

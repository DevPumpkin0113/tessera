import { useState } from "react";
import { MAX_IMAGE_SIDE } from "../core";
import { t } from "../i18n";
import { Dialog } from "./controls/Dialog";
import { NumberField } from "./controls/NumberField";
import { useEditor } from "./useEditor";
import { Button } from "./controls/Button";

/** Aseprite의 New Sprite처럼 너비·높이를 묻는다. 칸이 1~`MAX_IMAGE_SIDE`로 맞춰 준다. */
export function NewSpriteDialog() {
  const editor = useEditor();
  const [width, setWidth] = useState(editor.document.width);
  const [height, setHeight] = useState(editor.document.height);
  return (
    <Dialog
      title={t("newSprite.title")}
      onClose={() => editor.closeNewSprite()}
      onSubmit={() => void editor.createSprite(width, height)}
      footer={
        <>
          <Button onClick={() => editor.closeNewSprite()}>
            {t("newSprite.cancel")}
          </Button>
          <Button type="submit" primary>
            {t("newSprite.create")}
          </Button>
        </>
      }
    >
      <label className="field">
        <span>{t("newSprite.width")}</span>
        <NumberField
          autoFocus
          value={width}
          min={1}
          max={MAX_IMAGE_SIDE}
          onCommit={setWidth}
        />
      </label>
      <label className="field">
        <span>{t("newSprite.height")}</span>
        <NumberField
          value={height}
          min={1}
          max={MAX_IMAGE_SIDE}
          onCommit={setHeight}
        />
      </label>
    </Dialog>
  );
}

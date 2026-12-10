import { useState } from "react";
import { MAX_IMAGE_SIDE } from "../core";
import { t } from "../i18n";
import { Dialog } from "./controls/Dialog";
import { NumberField } from "./controls/NumberField";
import { useEditor } from "./useEditor";
import { Button } from "./controls/Button";
import { TextField } from "./controls/TextField";

/** Aseprite의 New Sprite처럼 너비·높이를 묻는다. 칸이 1~`MAX_IMAGE_SIDE`로 맞춰 준다. */
export function NewSpriteDialog() {
  const editor = useEditor();
  const [width, setWidth] = useState(editor.document.width);
  const [height, setHeight] = useState(editor.document.height);
  // 파일 패널의 폴더에서 열면 이름을 받아 그 폴더에 바로 저장한다.
  const folder = editor.newSpriteFolder;
  const [name, setName] = useState(t("window.untitled"));
  return (
    <Dialog
      title={t("newSprite.title")}
      onClose={() => editor.closeNewSprite()}
      onSubmit={() => void editor.createSprite(width, height, name)}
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
      {folder !== null && (
        <label className="field">
          <span>{t("newSprite.name")}</span>
          <TextField
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            onFocus={(event) => event.target.select()}
          />
        </label>
      )}
      <label className="field">
        <span>{t("newSprite.width")}</span>
        <NumberField
          autoFocus={folder === null}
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

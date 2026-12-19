import { useState } from "react";
import { IconArrowsExchange, IconFolder } from "@tabler/icons-react";
import { MAX_IMAGE_SIDE } from "../core";
import { fileName } from "../editor/platform";
import { t } from "../i18n";
import { BarButton } from "./BarButton";
import { Dialog } from "./controls/Dialog";
import { NumberField } from "./controls/NumberField";
import { useEditor } from "./useEditor";
import { Button } from "./controls/Button";
import { TextField } from "./controls/TextField";

/** 자주 쓰는 정사각형 크기(px). */
const SIZE_PRESETS = [16, 32, 64, 128, 256] as const;
/** 비율 미리보기 상자의 긴 변(px). */
const RATIO_BOX = 40;

/** Aseprite의 New Sprite처럼 너비·높이를 묻는다. 칸이 1~`MAX_IMAGE_SIDE`로 맞춰 준다. */
export function NewSpriteDialog() {
  const editor = useEditor();
  const [width, setWidth] = useState(editor.document.width);
  const [height, setHeight] = useState(editor.document.height);
  // 파일 패널의 폴더에서 열면 이름을 받아 그 폴더에 바로 저장한다.
  const folder = editor.newSpriteFolder;
  const [name, setName] = useState(t("window.untitled"));
  const root = editor.project?.root;
  const folderLabel =
    folder === null
      ? ""
      : root && folder.startsWith(root)
        ? [fileName(root), folder.slice(root.length).replace(/^[/\\]/, "")]
            .filter(Boolean)
            .join("/")
        : fileName(folder);
  const scale = RATIO_BOX / Math.max(width, height);
  return (
    <Dialog
      title={t("newSprite.title")}
      className="new-sprite-dialog"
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
        <>
          <div className="new-sprite-folder" title={folder}>
            <IconFolder size={14} />
            <span>{folderLabel}</span>
          </div>
          <label className="field">
            <span>{t("newSprite.name")}</span>
            <TextField
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              onFocus={(event) => event.target.select()}
            />
            <span className="field-unit">.aseprite</span>
          </label>
        </>
      )}
      <div className="field">
        <span>{t("newSprite.presets")}</span>
        <div className="size-presets">
          {SIZE_PRESETS.map((size) => (
            <button
              key={size}
              type="button"
              className={`chip ${width === size && height === size ? "active" : ""}`}
              onClick={() => {
                setWidth(size);
                setHeight(size);
              }}
            >
              {size}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <span>{t("newSprite.size")}</span>
        <NumberField
          label={t("newSprite.width")}
          autoFocus={folder === null}
          value={width}
          min={1}
          max={MAX_IMAGE_SIDE}
          onCommit={setWidth}
        />
        <span className="field-unit">×</span>
        <NumberField
          label={t("newSprite.height")}
          value={height}
          min={1}
          max={MAX_IMAGE_SIDE}
          onCommit={setHeight}
        />
        <span className="field-unit">px</span>
        <BarButton
          title={t("newSprite.swap")}
          onClick={() => {
            setWidth(height);
            setHeight(width);
          }}
        >
          <IconArrowsExchange size={14} />
        </BarButton>
        <span className="ratio-box">
          <span
            style={{
              width: Math.max(1, Math.round(width * scale)),
              height: Math.max(1, Math.round(height * scale)),
            }}
          />
        </span>
      </div>
    </Dialog>
  );
}

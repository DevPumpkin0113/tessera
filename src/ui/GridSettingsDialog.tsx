import {
  GRID_MODES,
  type GridMode,
  MAX_GRID_CELL,
  MAX_GRID_OFFSET,
  MIN_GRID_CELL,
} from "../editor/grid";
import { t } from "../i18n";
import { Dialog } from "./controls/Dialog";
import { Dropdown } from "./controls/Dropdown";
import { NumberField } from "./controls/NumberField";
import { useEditor } from "./useEditor";
import { Button } from "./controls/Button";

/** 칸 격자의 모양·크기·시작 위치. 바꾸는 대로 캔버스에 보인다. */
export function GridSettingsDialog() {
  const editor = useEditor();
  const { grid } = editor;
  const close = () => editor.closeGridSettings();
  return (
    <Dialog
      title={t("grid.title")}
      onClose={close}
      footer={
        <Button primary onClick={close}>
          {t("settings.close")}
        </Button>
      }
    >
      <div className="field">
        <span>{t("grid.mode")}</span>
        <Dropdown<GridMode>
          label={t("grid.mode")}
          value={grid.mode}
          options={GRID_MODES.map((mode) => ({
            value: mode,
            label: t(`grid.${mode}`),
          }))}
          onChange={(mode) => editor.setGrid({ mode })}
        />
      </div>
      <div className="field">
        <span>{t("grid.size")}</span>
        <NumberField
          label={`${t("grid.size")} W`}
          value={grid.width}
          min={MIN_GRID_CELL}
          max={MAX_GRID_CELL}
          onCommit={(width) => editor.setGrid({ width })}
        />
        <NumberField
          label={`${t("grid.size")} H`}
          value={grid.height}
          min={MIN_GRID_CELL}
          max={MAX_GRID_CELL}
          onCommit={(height) => editor.setGrid({ height })}
        />
      </div>
      <div className="field">
        <span>{t("grid.offset")}</span>
        <NumberField
          label={`${t("grid.offset")} X`}
          value={grid.x}
          min={0}
          max={MAX_GRID_OFFSET}
          onCommit={(x) => editor.setGrid({ x })}
        />
        <NumberField
          label={`${t("grid.offset")} Y`}
          value={grid.y}
          min={0}
          max={MAX_GRID_OFFSET}
          onCommit={(y) => editor.setGrid({ y })}
        />
      </div>
    </Dialog>
  );
}

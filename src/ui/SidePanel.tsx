import { useRef, useState } from "react";
import {
  IconArrowDown,
  IconArrowsExchange,
  IconArrowUp,
  IconCopy,
  IconEye,
  IconEyeOff,
  IconPlus,
  IconReplace,
  IconTrash,
} from "@tabler/icons-react";
import { colorsEqual, MAX_LAYER_OPACITY, toHex } from "../core";
import { type ColorSlot, MouseButton } from "../editor/editor";
import { BarButton } from "./BarButton";
import { ColorEditor } from "./ColorPicker";
import { cssColor } from "./css";
import { useContextMenu } from "./useContextMenu";
import { commandTitle, layerContextMenu } from "./menus";
import { useEditor } from "./useEditor";
import { t } from "../i18n";

/** 오른쪽 패널. 위는 색(선택기와 팔레트를 한 영역에), 아래는 레이어. */
export function SidePanel() {
  return (
    <aside className="side-panel">
      <ColorSection />
      <LayersSection />
    </aside>
  );
}

function ColorSection() {
  const editor = useEditor();
  const slot = editor.editingSlot;
  return (
    <section className="panel-section">
      <div className="section-header">
        <h3>{t("panel.color")}</h3>
      </div>
      <div className="color-pair">
        <SlotWell slot="foreground" />
        <SlotWell slot="background" />
        <BarButton
          title={commandTitle(editor, "color.swap")}
          onClick={() => editor.swapColors()}
        >
          <IconArrowsExchange size={16} />
        </BarButton>
        <span className="color-hex">{toHex(editor.color(slot))}</span>
      </div>
      <ColorEditor
        color={editor.color(slot)}
        onChange={(color) => editor.setColor(slot, color)}
      />
      <Palette />
    </section>
  );
}

/** 전경·배경색 칸. 누르면 색 선택기가 그 색을 바꾼다. */
function SlotWell({ slot }: { slot: ColorSlot }) {
  const editor = useEditor();
  const label = t(
    slot === "foreground" ? "color.foreground" : "color.background",
  );
  return (
    <button
      type="button"
      className={`color-swatch checker ${slot} ${editor.editingSlot === slot ? "editing" : ""}`}
      title={label}
      aria-label={label}
      aria-pressed={editor.editingSlot === slot}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => editor.setEditingSlot(slot)}
    >
      <span style={{ background: cssColor(editor.color(slot)) }} />
    </button>
  );
}

/** 팔레트 칸과 편집 버튼. 색 영역 안, 선택기 아래에 둔다. */
function Palette() {
  const editor = useEditor();
  const { palette } = editor;
  return (
    <>
      <div className="palette-tools">
        <span className="palette-count">
          {t(
            palette.colors.length === 1 ? "palette.oneColor" : "palette.colors",
            {
              count: palette.colors.length,
            },
          )}
        </span>
        <BarButton
          title={commandTitle(editor, "color.addToPalette")}
          onClick={() => editor.addColorToPalette()}
        >
          <IconPlus size={14} />
        </BarButton>
        <BarButton
          title={t("palette.replace")}
          disabled={palette.selected === null}
          onClick={() => editor.replacePaletteColor()}
        >
          <IconReplace size={14} />
        </BarButton>
        <BarButton
          title={t("palette.remove")}
          disabled={palette.selected === null}
          onClick={() => editor.removePaletteColor()}
        >
          <IconTrash size={14} />
        </BarButton>
      </div>
      <div className="palette-grid">
        {palette.colors.map((color, index) => {
          // 알림이 가리키는 칸은 알림마다 새로 그려 반짝임을 다시 튼다.
          const flash =
            editor.notice?.paletteIndex === index ? editor.notice : null;
          const role = colorsEqual(color, editor.foreground)
            ? "fg"
            : colorsEqual(color, editor.background)
              ? "bg"
              : "";
          return (
            <div
              key={flash ? `${index}:${flash.id}` : index}
              className={`swatch checker ${role} ${palette.selected === index ? "selected" : ""} ${flash ? "flash" : ""}`}
              title={toHex(color)}
              onPointerDown={(event) => {
                if (event.button === MouseButton.Left)
                  editor.pickPaletteColor(index, "foreground");
                if (event.button === MouseButton.Right)
                  editor.pickPaletteColor(index, "background");
              }}
            >
              <span style={{ background: cssColor(color) }} />
            </div>
          );
        })}
      </div>
    </>
  );
}

function LayersSection() {
  const editor = useEditor();
  const { document } = editor;
  // 위 레이어가 위에 보이게 거꾸로 나열한다.
  const rows = document.layers
    .map((layer, index) => ({ layer, index }))
    .reverse();
  return (
    <section className="panel-section layers">
      <div className="section-header">
        <h3>{t("panel.layers")}</h3>
        <BarButton
          title={commandTitle(editor, "layer.new")}
          onClick={() => editor.addLayer()}
        >
          <IconPlus size={14} />
        </BarButton>
        <BarButton
          title={commandTitle(editor, "layer.duplicate")}
          onClick={() => editor.duplicateLayer()}
        >
          <IconCopy size={14} />
        </BarButton>
        <BarButton
          title={commandTitle(editor, "layer.moveUp")}
          disabled={document.activeLayer >= document.layers.length - 1}
          onClick={() => editor.moveLayer(1)}
        >
          <IconArrowUp size={14} />
        </BarButton>
        <BarButton
          title={commandTitle(editor, "layer.moveDown")}
          disabled={document.activeLayer <= 0}
          onClick={() => editor.moveLayer(-1)}
        >
          <IconArrowDown size={14} />
        </BarButton>
        <BarButton
          title={commandTitle(editor, "layer.delete")}
          disabled={document.layers.length <= 1}
          onClick={() => editor.deleteLayer()}
        >
          <IconTrash size={14} />
        </BarButton>
      </div>
      <LayerOpacity />
      <div className="layer-list">
        {rows.map(({ layer, index }) => (
          <LayerRow
            key={layer.id}
            index={index}
            name={layer.name}
            visible={layer.visible}
            active={index === document.activeLayer}
          />
        ))}
      </div>
    </section>
  );
}

/** 지금 레이어의 불투명도. 슬라이더는 끄는 동안 미리 보여 주고 놓을 때 한 단계로 기록한다. */
function LayerOpacity() {
  const editor = useEditor();
  const { document } = editor;
  const index = document.activeLayer;
  const opacity = document.layer.opacity;
  const commit = (input: HTMLInputElement) => {
    editor.setLayerOpacity(index, Number(input.value));
    input.value = String(editor.document.layer.opacity);
  };
  return (
    <label className="layer-opacity option-field">
      {t("option.opacity")}
      <input
        type="range"
        min={0}
        max={MAX_LAYER_OPACITY}
        value={opacity}
        onChange={(event) =>
          editor.previewLayerOpacity(index, Number(event.target.value))
        }
        onPointerUp={(event) => {
          commit(event.currentTarget);
          // 슬라이더가 초점을 갖고 있으면 화살표 키가 슬라이더와 단축키를 함께 움직인다.
          event.currentTarget.blur();
        }}
        onBlur={(event) => commit(event.currentTarget)}
      />
      <input
        // 다른 레이어를 고르거나 슬라이더로 바꾸면 입력란도 새 값으로 다시 그린다.
        key={`${document.layer.id}:${opacity}`}
        className="option-input number"
        type="number"
        min={0}
        max={MAX_LAYER_OPACITY}
        defaultValue={opacity}
        onBlur={(event) => commit(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
      />
    </label>
  );
}

function LayerRow({
  index,
  name,
  visible,
  active,
}: {
  index: number;
  name: string;
  visible: boolean;
  active: boolean;
}) {
  const editor = useEditor();
  const openContextMenu = useContextMenu();
  const [editing, setEditing] = useState(false);
  const cancelled = useRef(false);
  const startRename = () => {
    cancelled.current = false;
    setEditing(true);
  };
  return (
    <div
      className={`layer-row ${active ? "active" : ""} ${visible ? "" : "hidden-layer"}`}
      // 어느 버튼으로 누르든 그 레이어를 고른다. 우클릭 패널의 명령은 고른 레이어에 쓰인다.
      onPointerDown={() => editor.selectLayer(index)}
      onDoubleClick={startRename}
      onContextMenu={(event) => {
        if (editing) return;
        openContextMenu(event, (current) =>
          layerContextMenu(current, startRename),
        );
      }}
    >
      <button
        type="button"
        className="eye-button"
        title={t(visible ? "layer.hide" : "layer.show")}
        aria-label={t(visible ? "layer.hide" : "layer.show")}
        onMouseDown={(event) => event.preventDefault()}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => editor.setLayerVisible(index, !visible)}
      >
        {visible ? <IconEye size={15} /> : <IconEyeOff size={15} />}
      </button>
      {editing ? (
        <input
          className="option-input layer-name-input"
          aria-label={t("layer.name")}
          defaultValue={name}
          autoFocus
          onFocus={(event) => event.target.select()}
          onBlur={(event) => {
            if (!cancelled.current)
              editor.renameLayer(index, event.target.value);
            setEditing(false);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") cancelled.current = true;
            if (event.key === "Enter" || event.key === "Escape")
              event.currentTarget.blur();
          }}
        />
      ) : (
        <span className="layer-name">{name}</span>
      )}
    </div>
  );
}

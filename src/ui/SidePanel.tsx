import { useRef, useState } from "react";
import {
  IconArrowDown,
  IconArrowsExchange,
  IconArrowUp,
  IconCopy,
  IconEye,
  IconEyeOff,
  IconLock,
  IconLockOpen,
  IconPlus,
  IconReplace,
  IconTrash,
} from "@tabler/icons-react";
import { colorsEqual, MAX_LAYER_OPACITY, toHex } from "../core";
import { type ColorSlot, MouseButton } from "../editor/editor";
import { BarButton } from "./BarButton";
import { NumberField } from "./controls/NumberField";
import { Slider } from "./controls/Slider";
import { ColorEditor } from "./ColorPicker";
import { cssColor } from "./css";
import { useContextMenu } from "./useContextMenu";
import { commandTitle, layerContextMenu } from "./menus";
import { useEditor } from "./useEditor";
import { t } from "../i18n";
import { TextField } from "./controls/TextField";
import { PixelThumbnail } from "./PixelThumbnail";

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
          <IconArrowsExchange size={14} />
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
      <LayerList />
    </section>
  );
}

/** 지금 레이어의 불투명도. 슬라이더는 끄는 동안 미리 보여 주고 놓을 때 한 단계로 기록한다. */
function LayerOpacity() {
  const editor = useEditor();
  const { document } = editor;
  const index = document.activeLayer;
  const opacity = document.layer.opacity;
  return (
    <div className="layer-opacity option-field">
      {t("option.opacity")}
      <Slider
        label={t("option.opacity")}
        value={opacity}
        min={0}
        max={MAX_LAYER_OPACITY}
        onInput={(value) => editor.previewLayerOpacity(index, value)}
        onCommit={(value) => editor.setLayerOpacity(index, value)}
      />
      <NumberField
        label={t("option.opacity")}
        value={opacity}
        min={0}
        max={MAX_LAYER_OPACITY}
        onCommit={(value) => editor.setLayerOpacity(index, value)}
      />
    </div>
  );
}

/** 누른 채 이만큼(px) 움직여야 끌기로 본다. 그보다 작으면 누르기(레이어 고르기)다. */
const LAYER_DRAG_THRESHOLD = 4;
/** 레이어 줄 썸네일 크기(px). */
const LAYER_THUMB_SIZE = 20;

/** 끌고 있는 레이어와 놓을 자리. */
interface LayerDrag {
  readonly from: number;
  readonly startY: number;
  readonly pointerId: number;
  /** 문턱을 넘어 끌기가 시작됐다. */
  moving: boolean;
}

/**
 * 레이어 목록. 위 레이어가 위에 보이게 거꾸로 나열하고, 줄을 끌어 순서를 바꾼다.
 * 끄는 동안 놓을 자리에 선을 보이고, 놓으면 실행 취소 한 단계로 옮긴다.
 */
function LayerList() {
  const editor = useEditor();
  const { document } = editor;
  const drag = useRef<LayerDrag | null>(null);
  /** 끌고 있는 레이어와 놓을 자리(레이어 번호). 끌지 않으면 `null`. */
  const [drop, setDrop] = useState<{ from: number; to: number } | null>(null);
  const rows = document.layers
    .map((layer, index) => ({ layer, index }))
    .reverse();

  /** 포인터 높이에 있는 줄의 레이어 번호. 목록 위·아래 밖이면 맨 위·맨 아래 레이어. */
  const layerAt = (list: HTMLElement, clientY: number): number => {
    const rowElements = [
      ...list.querySelectorAll<HTMLElement>("[data-layer-index]"),
    ];
    for (const row of rowElements) {
      if (clientY < row.getBoundingClientRect().bottom) {
        return Number(row.dataset.layerIndex);
      }
    }
    return 0;
  };
  const finish = () => {
    drag.current = null;
    setDrop(null);
  };

  return (
    <div
      className="layer-list"
      onPointerDown={(event) => {
        const row = (event.target as HTMLElement).closest<HTMLElement>(
          "[data-layer-index]",
        );
        if (
          event.button !== MouseButton.Left ||
          !row ||
          (event.target as HTMLElement).closest("button, input")
        ) {
          return;
        }
        drag.current = {
          from: Number(row.dataset.layerIndex),
          startY: event.clientY,
          pointerId: event.pointerId,
          moving: false,
        };
      }}
      onPointerMove={(event) => {
        const current = drag.current;
        if (!current || current.pointerId !== event.pointerId) return;
        if (!current.moving) {
          if (Math.abs(event.clientY - current.startY) < LAYER_DRAG_THRESHOLD) {
            return;
          }
          current.moving = true;
          event.currentTarget.setPointerCapture(event.pointerId);
        }
        setDrop({
          from: current.from,
          to: layerAt(event.currentTarget, event.clientY),
        });
      }}
      onPointerUp={(event) => {
        const current = drag.current;
        if (current?.moving && drop) {
          editor.moveLayerTo(drop.from, drop.to);
        }
        if (current?.pointerId === event.pointerId) finish();
      }}
      onPointerCancel={finish}
      onLostPointerCapture={() => {
        if (drag.current?.moving) finish();
      }}
    >
      {rows.map(({ layer, index }) => {
        const dropClass =
          drop && drop.to === index && drop.from !== index
            ? index > drop.from
              ? "drop-above"
              : "drop-below"
            : "";
        return (
          <LayerRow
            key={layer.id}
            index={index}
            name={layer.name}
            visible={layer.visible}
            locked={layer.locked}
            active={index === document.activeLayer}
            dropClass={dropClass}
            revision={document.revision}
            frame={document.activeFrame}
          />
        );
      })}
    </div>
  );
}

function LayerRow({
  index,
  name,
  visible,
  locked,
  active,
  dropClass,
  revision,
  frame,
}: {
  index: number;
  name: string;
  visible: boolean;
  locked: boolean;
  active: boolean;
  /** 끌어 놓을 자리 표시(`drop-above`·`drop-below`) 또는 빈 글자. */
  dropClass: string;
  revision: number;
  frame: number;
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
      className={`layer-row ${active ? "active" : ""} ${visible ? "" : "hidden-layer"} ${dropClass}`}
      data-layer-index={index}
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
      <BarButton
        title={t(visible ? "layer.hide" : "layer.show")}
        stopPointerDown
        onClick={(event) => {
          // Alt+누르기: 이 레이어만 보이기, 다시 누르면 모두 보이기.
          if (event.altKey) editor.soloLayer(index);
          else editor.setLayerVisible(index, !visible);
        }}
      >
        {visible ? <IconEye size={14} /> : <IconEyeOff size={14} />}
      </BarButton>
      <span className={`layer-lock ${locked ? "locked" : ""}`}>
        <BarButton
          title={t(locked ? "layer.unlock" : "layer.lock")}
          stopPointerDown
          onClick={() => editor.setLayerLocked(index, !locked)}
        >
          {locked ? <IconLock size={14} /> : <IconLockOpen size={14} />}
        </BarButton>
      </span>
      <PixelThumbnail
        className="layer-thumb"
        getImage={() => editor.document.cel(index, frame)}
        source={editor.document}
        revision={`${revision}|${index}|${frame}`}
        size={LAYER_THUMB_SIZE}
      />
      {editing ? (
        <TextField
          className="layer-name-input"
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

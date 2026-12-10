import {
  IconChevronLeft,
  IconChevronRight,
  IconCopy,
  IconMovie,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
import {
  compositeFrame,
  MAX_FRAME_DURATION,
  MIN_FRAME_DURATION,
} from "../core";
import { BarButton } from "./BarButton";
import { PixelThumbnail } from "./PixelThumbnail";
import { NumberField } from "./controls/NumberField";
import { useContextMenu } from "./useContextMenu";
import { commandTitle, frameContextMenu } from "./menus";
import { useEditor } from "./useEditor";
import { t } from "../i18n";
import { Button } from "./controls/Button";

/** 프레임 썸네일 한 칸의 CSS 픽셀 크기. */
const THUMB_SIZE = 40;

/**
 * 아래 프레임 줄. 프레임이 하나뿐이면 접어서 "프레임 추가" 버튼만 둔다.
 * 레이어는 오른쪽 패널에서 고르고, 여기서는 프레임만 고른다(셀은 드러내지 않는다).
 */
export function FrameStrip() {
  const editor = useEditor();
  const openContextMenu = useContextMenu();
  const { document } = editor;
  if (document.frames.length === 1) {
    return (
      <div className="frame-strip collapsed">
        <Button
          title={commandTitle(editor, "frame.new")}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => editor.addFrame()}
        >
          <IconMovie size={14} /> {t("frame.add")}
        </Button>
      </div>
    );
  }
  const active = document.frames[document.activeFrame];
  return (
    <div className="frame-strip">
      <div className="frame-controls">
        <BarButton
          title={commandTitle(editor, "frame.previous")}
          onClick={() => editor.run("frame.previous")}
        >
          <IconChevronLeft size={14} />
        </BarButton>
        <BarButton
          title={commandTitle(editor, "frame.play")}
          active={editor.playing}
          onClick={() => editor.togglePlay()}
        >
          {editor.playing ? (
            <IconPlayerStop size={14} />
          ) : (
            <IconPlayerPlay size={14} />
          )}
        </BarButton>
        <BarButton
          title={commandTitle(editor, "frame.next")}
          onClick={() => editor.run("frame.next")}
        >
          <IconChevronRight size={14} />
        </BarButton>
        <div className="separator" />
        <BarButton
          title={commandTitle(editor, "frame.new")}
          onClick={() => editor.addFrame()}
        >
          <IconPlus size={14} />
        </BarButton>
        <BarButton
          title={commandTitle(editor, "frame.duplicate")}
          onClick={() => editor.duplicateFrame()}
        >
          <IconCopy size={14} />
        </BarButton>
        <BarButton
          title={commandTitle(editor, "frame.delete")}
          onClick={() => editor.deleteFrame()}
        >
          <IconTrash size={14} />
        </BarButton>
        <label className="option-field" title={t("frame.duration")}>
          <NumberField
            label={t("frame.duration")}
            value={active.duration}
            min={MIN_FRAME_DURATION}
            max={MAX_FRAME_DURATION}
            onCommit={(duration) =>
              editor.setFrameDuration(document.activeFrame, duration)
            }
          />
          ms
        </label>
      </div>
      <div className="frame-list">
        {document.frames.map((_, index) => (
          <button
            key={index}
            type="button"
            className={`frame-thumb ${index === document.activeFrame ? "active" : ""}`}
            title={t("frame.number", { number: index + 1 })}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => editor.selectFrame(index)}
            onContextMenu={(event) => {
              // 우클릭한 프레임을 골라 두면 패널의 명령이 그 프레임에 쓰인다.
              editor.selectFrame(index);
              openContextMenu(event, frameContextMenu);
            }}
          >
            {/* 프레임을 합친 그림. 문서 내용이 바뀔 때만 다시 그린다. */}
            <PixelThumbnail
              getImage={() => compositeFrame(document, index)}
              source={document}
              revision={`${document.revision}|${index}`}
              size={THUMB_SIZE}
            />
            <span>{index + 1}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

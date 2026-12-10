import { useEffect, useRef, useState } from "react";
import {
  IconMinus,
  IconPlayerPlay,
  IconPlayerStop,
  IconX,
  IconZoomReset,
  IconZoomScan,
} from "@tabler/icons-react";
import appIcon from "../assets/app-icon.png";
import { controlWindow, watchWindowBounds } from "../editor/platform";
import {
  PREVIEW_CHANNEL,
  type PreviewDoc,
  type ToMain,
} from "../editor/previewLink";
import {
  actualSizeView,
  fittedView,
  frameAt,
  imageOrigin,
  panView,
  type PreviewView,
  zoomViewAt,
} from "../editor/previewView";
import { setLocale, t } from "../i18n";
import { BarButton } from "./BarButton";
import { Slider } from "./controls/Slider";

const DEV_BUILD = import.meta.env.DEV;
/** 배경색(--canvas-backdrop)의 RGB. 불투명도는 아래 슬라이더로 정한다. */
const BACKDROP_RGB = "24 25 27";
/** 그림 칸 경계 테두리. 투명한 곳을 비워 두므로 칸 범위만 흐리게 보여 준다. 칸 바깥에 1장치 픽셀로 그린다. */
const BOUNDS_COLOR = "rgb(255 255 255 / 22%)";

/**
 * 미리보기 창. 투명한 곳은 체크 무늬 없이 창 배경으로 두어 칠한 픽셀만 보인다(사용자 요청).
 * 메인 창이 보낸 그림(보이는 레이어를 합친 지금 프레임)을 따로 확대해 보여 주고,
 * 재생을 누르면 메인 창의 프레임은 그대로 둔 채 이 창에서만 애니메이션을 돌린다.
 */
export function PreviewApp() {
  const [doc, setDoc] = useState<PreviewDoc | null>(null);
  const [playing, setPlaying] = useState(false);
  /** 맞춤·원본 크기 단추를 누른 횟수와 종류. 횟수가 바뀌면 그 보기로 바꾼다. */
  const [viewRequest, setViewRequest] = useState<ViewRequest>({
    kind: "fit",
    count: 0,
  });
  const request = (kind: ViewRequest["kind"]) =>
    setViewRequest((last) => ({ kind, count: last.count + 1 }));
  const [zoom, setZoom] = useState<number | null>(null);
  /** 이 창에서 바꾼 배경 불투명도. 바꾸기 전에는 메인 창이 보낸 저장값을 쓴다. */
  const [backdropEdit, setBackdropEdit] = useState<number | null>(null);
  const backdrop = backdropEdit ?? doc?.backdrop ?? 100;
  const channelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    const channel = new BroadcastChannel(PREVIEW_CHANNEL);
    channelRef.current = channel;
    const post = (message: ToMain) => channel.postMessage(message);
    channel.onmessage = (event: MessageEvent<PreviewDoc>) => {
      setLocale(event.data.locale);
      setDoc(event.data);
    };
    post({ type: "hello" });
    const stopBounds = watchWindowBounds((bounds) =>
      post({ type: "bounds", bounds }),
    );
    return () => {
      stopBounds();
      channel.close();
      channelRef.current = null;
    };
  }, []);

  const canPlay = (doc?.durations.length ?? 0) > 1;
  const isPlaying = playing && canPlay;
  const togglePlay = () => {
    const next = !isPlaying;
    setPlaying(next);
    channelRef.current?.postMessage({
      type: "play",
      playing: next,
    } satisfies ToMain);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Alt·F10을 그냥 두면 Windows가 창 메뉴로 초점을 옮겨 마우스 입력이 멈춘다(App.tsx와 같다).
      if (event.key === "Alt" || event.key === "F10") event.preventDefault();
      if (event.code === "Space" || event.code === "Enter") {
        event.preventDefault();
        if (canPlay) togglePlay();
      }
      // 메인 창의 확대 단계 키와 같게: 1은 원본 크기, 0은 창에 맞춤.
      if (event.code === "Digit1" || event.code === "Numpad1")
        request("actual");
      if (event.code === "Digit0" || event.code === "Numpad0") request("fit");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const title = doc
    ? `${t("preview.title")} · ${doc.name}`
    : t("preview.title");
  return (
    <div className="preview-app">
      <header className="title-bar">
        <div className="title-app" data-tauri-drag-region>
          <img
            src={appIcon}
            alt=""
            className={DEV_BUILD ? "dev-icon" : undefined}
          />
        </div>
        <div className="title-drag" data-tauri-drag-region>
          <span className="title-name" data-tauri-drag-region>
            {title}
          </span>
        </div>
        <div className="preview-tools">
          <BarButton
            title={t(isPlaying ? "preview.stop" : "preview.play")}
            active={isPlaying}
            disabled={!canPlay}
            onClick={togglePlay}
          >
            {isPlaying ? (
              <IconPlayerStop size={14} />
            ) : (
              <IconPlayerPlay size={14} />
            )}
          </BarButton>
          <BarButton
            title={t("preview.actualSize")}
            onClick={() => request("actual")}
          >
            <IconZoomReset size={14} />
          </BarButton>
          <BarButton title={t("preview.fit")} onClick={() => request("fit")}>
            <IconZoomScan size={14} />
          </BarButton>
        </div>
        <div className="window-controls">
          <button
            type="button"
            aria-label={t("window.minimize")}
            onClick={() => void controlWindow("minimize")}
          >
            <IconMinus size={14} />
          </button>
          <button
            type="button"
            aria-label={t("window.close")}
            className="window-close"
            onClick={() => void controlWindow("close")}
          >
            <IconX size={15} />
          </button>
        </div>
      </header>
      {doc ? (
        <PreviewCanvas
          doc={doc}
          playing={isPlaying}
          viewRequest={viewRequest}
          backdrop={backdrop}
          onZoom={setZoom}
        />
      ) : (
        <div className="preview-waiting">{t("preview.waiting")}</div>
      )}
      <footer className="preview-footer">
        <span className="preview-zoom">
          {zoom === null ? "" : `${zoom * 100}%`}
        </span>
        <div className="separator" />
        <span>{t("preview.backdrop")}</span>
        <Slider
          className="preview-backdrop"
          label={t("preview.backdrop")}
          value={backdrop}
          min={0}
          max={100}
          onInput={setBackdropEdit}
          onCommit={(opacity) =>
            channelRef.current?.postMessage({
              type: "backdrop",
              opacity,
            } satisfies ToMain)
          }
        />
        <span className="preview-backdrop-value">{backdrop}%</span>
      </footer>
    </div>
  );
}

interface ViewRequest {
  readonly kind: "fit" | "actual";
  readonly count: number;
}

/** RGBA 바이트를 그릴 수 있는 그림으로 바꾼다. */
function toCanvas(
  data: ArrayBuffer,
  width: number,
  height: number,
): OffscreenCanvas {
  const canvas = new OffscreenCanvas(width, height);
  canvas
    .getContext("2d")!
    .putImageData(
      new ImageData(new Uint8ClampedArray(data), width, height),
      0,
      0,
    );
  return canvas;
}

function PreviewCanvas({
  doc,
  playing,
  viewRequest,
  backdrop,
  onZoom,
}: {
  doc: PreviewDoc;
  playing: boolean;
  viewRequest: ViewRequest;
  /** 배경 불투명도(%). */
  backdrop: number;
  onZoom: (zoom: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [area, setArea] = useState({ width: 0, height: 0 });
  const [view, setView] = useState<PreviewView | null>(null);

  // 창 크기를 장치 픽셀로 맞춘다(CanvasView와 같은 방식).
  useEffect(() => {
    const canvas = canvasRef.current!;
    const observer = new ResizeObserver(([entry]) => {
      const device = entry.devicePixelContentBoxSize?.[0];
      const css = entry.contentBoxSize[0];
      const width =
        device?.inlineSize ?? Math.round(css.inlineSize * devicePixelRatio);
      const height =
        device?.blockSize ?? Math.round(css.blockSize * devicePixelRatio);
      canvas.width = width;
      canvas.height = height;
      setArea({ width, height });
    });
    observer.observe(canvas, { box: "device-pixel-content-box" });
    return () => observer.disconnect();
  }, []);

  // 단추를 누르면 늘 그 보기로, 창·그림 크기가 바뀔 때는 맞춤 상태일 때만 다시 맞춘다.
  const sizeKey = `${area.width}x${area.height}|${doc.width}x${doc.height}`;
  const [applied, setApplied] = useState({ count: -1, sizeKey: "" });
  if (
    area.width > 0 &&
    (applied.count !== viewRequest.count || applied.sizeKey !== sizeKey)
  ) {
    const requested = applied.count !== viewRequest.count;
    setApplied({ count: viewRequest.count, sizeKey });
    if (requested && viewRequest.kind === "actual") {
      setView(actualSizeView());
    } else if (requested || !view || view.fit) {
      setView(fittedView(doc.width, doc.height, area.width, area.height));
    }
  }

  const zoom = view?.zoom;
  useEffect(() => {
    if (zoom !== undefined) onZoom(zoom);
  }, [zoom, onZoom]);

  const current = useMemoCanvas(doc.frame, doc.width, doc.height);
  const frames = useFrameCanvases(doc);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const context = canvas.getContext("2d")!;
    if (!view) return;
    const draw = (image: OffscreenCanvas) => {
      context.imageSmoothingEnabled = false;
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = `rgb(${BACKDROP_RGB} / ${backdrop}%)`;
      context.fillRect(0, 0, canvas.width, canvas.height);
      const origin = imageOrigin(
        view,
        doc.width,
        doc.height,
        canvas.width,
        canvas.height,
      );
      const width = Math.round(doc.width * view.zoom);
      const height = Math.round(doc.height * view.zoom);
      context.fillStyle = BOUNDS_COLOR;
      context.fillRect(origin.x - 1, origin.y - 1, width + 2, 1);
      context.fillRect(origin.x - 1, origin.y + height, width + 2, 1);
      context.fillRect(origin.x - 1, origin.y, 1, height);
      context.fillRect(origin.x + width, origin.y, 1, height);
      context.drawImage(image, origin.x, origin.y, width, height);
    };
    if (!playing || !frames) {
      draw(current);
      return;
    }
    const started = performance.now();
    let handle = 0;
    const tick = (now: number) => {
      draw(frames[frameAt(doc.durations, now - started)] ?? current);
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [view, current, frames, playing, doc, area, backdrop]);

  // 휠은 마우스 자리 기준 확대·축소, 끌기는 이동, 두 번 누르면 맞춤.
  useEffect(() => {
    const canvas = canvasRef.current!;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.deltaY === 0) return;
      const rect = canvas.getBoundingClientRect();
      const x =
        (event.clientX - rect.left) * devicePixelRatio - canvas.width / 2;
      const y =
        (event.clientY - rect.top) * devicePixelRatio - canvas.height / 2;
      const direction = event.deltaY < 0 ? 1 : -1;
      setView((current) => current && zoomViewAt(current, direction, x, y));
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, []);

  const dragFrom = useRef<{ x: number; y: number } | null>(null);
  return (
    <div className="preview-area">
      <canvas
        ref={canvasRef}
        className="preview-canvas"
        onPointerDown={(event) => {
          if (event.button !== 0 && event.button !== 1) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          dragFrom.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerMove={(event) => {
          const from = dragFrom.current;
          if (!from) return;
          dragFrom.current = { x: event.clientX, y: event.clientY };
          const dx = Math.round((event.clientX - from.x) * devicePixelRatio);
          const dy = Math.round((event.clientY - from.y) * devicePixelRatio);
          setView((current) => current && panView(current, dx, dy));
        }}
        onPointerUp={() => {
          dragFrom.current = null;
        }}
        onDoubleClick={() =>
          setView(fittedView(doc.width, doc.height, area.width, area.height))
        }
      />
    </div>
  );
}

function useMemoCanvas(data: ArrayBuffer, width: number, height: number) {
  const [cache, setCache] = useState<{
    data: ArrayBuffer;
    canvas: OffscreenCanvas;
  } | null>(null);
  if (cache?.data !== data) {
    const next = { data, canvas: toCanvas(data, width, height) };
    setCache(next);
    return next.canvas;
  }
  return cache.canvas;
}

function useFrameCanvases(doc: PreviewDoc): OffscreenCanvas[] | null {
  const [cache, setCache] = useState<{
    frames: readonly ArrayBuffer[] | null;
    canvases: OffscreenCanvas[] | null;
  }>({ frames: null, canvases: null });
  if (cache.frames !== doc.frames) {
    const canvases =
      doc.frames?.map((data) => toCanvas(data, doc.width, doc.height)) ?? null;
    setCache({ frames: doc.frames, canvases });
    return canvases;
  }
  return cache.canvases;
}

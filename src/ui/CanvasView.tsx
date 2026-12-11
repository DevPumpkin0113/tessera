import { useEffect, useRef } from "react";
import { MouseButton } from "../editor/editor";
import { onFileDrop } from "../editor/platform";
import { useEditor } from "./useEditor";

/** 캔버스 영역. 크기를 장치 픽셀에 맞추고 마우스·펜·손가락 입력을 편집기로 넘긴다. */
export function CanvasView() {
  const editor = useEditor();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    editor.attachCanvas(canvas.getContext("2d", { alpha: false }));

    const resize = (
      cssWidth: number,
      cssHeight: number,
      deviceWidth?: number,
      deviceHeight?: number,
    ) => {
      const scale = window.devicePixelRatio;
      // 정확한 장치 픽셀 크기를 알 수 있으면 그 값을 쓴다. 반올림 오차로 화면이 흐려지지 않게.
      canvas.width = deviceWidth ?? Math.round(cssWidth * scale);
      canvas.height = deviceHeight ?? Math.round(cssHeight * scale);
      editor.setArea({ width: cssWidth, height: cssHeight, scale });
    };
    const observer = new ResizeObserver(([entry]) => {
      const device = entry.devicePixelContentBoxSize?.[0];
      const css = entry.contentBoxSize[0];
      resize(
        css.inlineSize,
        css.blockSize,
        device?.inlineSize,
        device?.blockSize,
      );
    });
    observer.observe(canvas, { box: "device-pixel-content-box" });

    // React의 onWheel은 passive라 기본 동작(창 확대)을 막을 수 없어 직접 단다.
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      editor.wheel(pointOf(canvas, event), event.deltaY, event.ctrlKey);
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });

    // 창 어디에 놓든 여기서 받아, 캔버스 위면 그 자리를 함께 넘긴다.
    const stopDrop = onFileDrop(({ paths, point }) => {
      const rect = canvas.getBoundingClientRect();
      const inside =
        point.x >= rect.left &&
        point.x < rect.right &&
        point.y >= rect.top &&
        point.y < rect.bottom;
      void editor.dropFiles(
        paths,
        inside ? { x: point.x - rect.left, y: point.y - rect.top } : null,
      );
    });
    return () => {
      observer.disconnect();
      canvas.removeEventListener("wheel", onWheel);
      void stopDrop.then((stop) => stop());
      editor.attachCanvas(null);
    };
  }, [editor]);

  return (
    <canvas
      ref={canvasRef}
      className="canvas-view"
      style={{ cursor: editor.cursor }}
      onPointerDown={(event) => {
        const canvas = event.currentTarget;
        // 창 밖에서 버튼을 떼도 pointerup을 받는다.
        canvas.setPointerCapture(event.pointerId);
        // 손가락은 그리지 않고 화면 이동·확대만 한다.
        if (event.pointerType === "touch") {
          editor.touchDown(event.pointerId, pointOf(canvas, event));
          return;
        }
        editor.pointerDown({
          point: pointOf(canvas, event),
          button: event.button,
          shift: event.shiftKey,
          alt: event.altKey,
          ctrl: event.ctrlKey,
        });
        if (event.button === MouseButton.Middle) {
          event.preventDefault();
        }
      }}
      onPointerMove={(event) => {
        const point = pointOf(event.currentTarget, event);
        if (event.pointerType === "touch") {
          editor.touchMove(event.pointerId, point);
          return;
        }
        editor.pointerMove(point, event.buttons, {
          shift: event.shiftKey,
          ctrl: event.ctrlKey,
          alt: event.altKey,
        });
      }}
      onPointerUp={(event) => {
        if (event.pointerType === "touch") editor.touchUp(event.pointerId);
        else editor.pointerUp(event.button);
      }}
      onPointerCancel={(event) => {
        if (event.pointerType === "touch") editor.touchUp(event.pointerId);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType !== "touch") editor.pointerLeave();
      }}
    />
  );
}

function pointOf(
  canvas: HTMLCanvasElement,
  event: MouseEvent | React.MouseEvent,
) {
  const rect = canvas.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

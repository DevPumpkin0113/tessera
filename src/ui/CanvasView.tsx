import { useEffect, useRef } from "react";
import { MouseButton } from "../editor/editor";
import { useEditor } from "./useEditor";

/** 캔버스 영역. 크기를 장치 픽셀에 맞추고 마우스 입력을 편집기로 넘긴다. */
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
      editor.wheel(pointOf(canvas, event), event.deltaY);
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      observer.disconnect();
      canvas.removeEventListener("wheel", onWheel);
      editor.attachCanvas(null);
    };
  }, [editor]);

  const cursor =
    editor.panning || editor.moving
      ? "grabbing"
      : editor.spaceHeld || editor.tool === "hand"
        ? "grab"
        : editor.tool === "text"
          ? "text"
          : "crosshair";

  return (
    <canvas
      ref={canvasRef}
      className="canvas-view"
      style={{ cursor }}
      onPointerDown={(event) => {
        const canvas = event.currentTarget;
        // 창 밖에서 버튼을 떼도 pointerup을 받는다.
        canvas.setPointerCapture(event.pointerId);
        editor.pointerDown({
          point: pointOf(canvas, event),
          button: event.button,
          shift: event.shiftKey,
          alt: event.altKey,
        });
        if (event.button === MouseButton.Middle) {
          event.preventDefault();
        }
      }}
      onPointerMove={(event) =>
        editor.pointerMove(
          pointOf(event.currentTarget, event),
          event.buttons,
          event.shiftKey,
        )
      }
      onPointerUp={(event) => editor.pointerUp(event.button)}
      onPointerLeave={() => editor.pointerLeave()}
      onContextMenu={(event) => event.preventDefault()}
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

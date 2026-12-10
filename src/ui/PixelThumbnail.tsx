import { useEffect, useRef } from "react";
import { type PixelImage } from "../core";

/**
 * 그림을 작은 정사각형에 비율을 지켜 가운데 그린다(체크 무늬 위, 픽셀 선명하게).
 * `getImage`는 비쌀 수 있어(레이어 합치기 등) `source`나 `revision`이 바뀔 때만 다시 부른다.
 */
export function PixelThumbnail({
  getImage,
  source,
  revision,
  size,
  className = "",
}: {
  getImage: () => PixelImage | null;
  /** 그림이 나오는 문서. 탭을 바꾸면 새 문서의 `revision`이 우연히 같을 수 있어 함께 본다. */
  source: object;
  /** 바뀌면 다시 그린다. 문서 `revision`과 프레임·레이어처럼 그림을 고르는 값을 묶는다. */
  revision: string;
  /** 화면 크기(CSS px). */
  size: number;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const getImageRef = useRef(getImage);
  useEffect(() => {
    getImageRef.current = getImage;
  });
  useEffect(() => {
    const canvas = canvasRef.current!;
    const context = canvas.getContext("2d")!;
    context.clearRect(0, 0, canvas.width, canvas.height);
    const image = getImageRef.current();
    if (!image) return;
    const offscreen = new OffscreenCanvas(image.width, image.height);
    offscreen
      .getContext("2d")!
      .putImageData(new ImageData(image.data, image.width, image.height), 0, 0);
    const scale = Math.min(
      canvas.width / image.width,
      canvas.height / image.height,
    );
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    context.imageSmoothingEnabled = false;
    context.drawImage(
      offscreen,
      Math.floor((canvas.width - width) / 2),
      Math.floor((canvas.height - height) / 2),
      width,
      height,
    );
  }, [source, revision]);
  const pixels = Math.round(size * window.devicePixelRatio);
  return (
    <canvas
      ref={canvasRef}
      className={`pixel-thumbnail ${className}`}
      width={pixels}
      height={pixels}
      style={{ width: size, height: size }}
    />
  );
}

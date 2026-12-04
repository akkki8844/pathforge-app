/// <reference lib="webworker" />
/**
 * Builds and paints avatars off the main thread. See raster.ts for why.
 *
 * The page sends only the avatar's 24-character code; the drawing is
 * generated here as well as painted, so a list of a hundred people costs the
 * main thread a hundred tiny messages and nothing else.
 *
 * It hands back an ImageBitmap, transferred rather than copied. Encoding to
 * PNG instead cost about 86ms per avatar (painting takes about 2.5ms), and the
 * page can draw a bitmap straight into a <canvas> without decoding anything.
 */
import { paintAvatarMarkup } from "./raster-core";
import { renderAvatarSvg } from "./render";
import { decodeAvatar } from "./schema";

self.onmessage = (e: MessageEvent<{ id: number; code: string; viewBox?: string; size: number; height?: number }>) => {
  const { id, code, viewBox, size } = e.data;
  const height = e.data.height ?? size;
  const scope = self as unknown as DedicatedWorkerGlobalScope;
  try {
    const config = decodeAvatar(code);
    if (!config) throw new Error("bad avatar code");
    const svg = renderAvatarSvg(config, { uid: "r", viewBox });
    const canvas = new OffscreenCanvas(size, height);
    // Painted on the CPU, in this worker. A GPU-backed canvas drew every
    // avatar on the same GPU that draws the page, so a grid of editor tiles
    // repainting after a pick held up the frame; and the page's tile
    // canvases, which are CPU-backed, then had to read each bitmap back.
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("no 2d context");
    paintAvatarMarkup(ctx, svg, size, height);
    const bitmap = canvas.transferToImageBitmap();
    scope.postMessage({ id, bitmap }, [bitmap]);
  } catch (err) {
    scope.postMessage({ id, error: String(err) });
  }
};

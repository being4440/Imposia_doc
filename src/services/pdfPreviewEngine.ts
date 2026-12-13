import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { BoxPt } from '../types/imposition';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const MAX_THUMBNAIL_CACHE = 80;

export interface RenderCanvasResult {
  widthCssPx: number;
  heightCssPx: number;
  pageWidthPt: number;
  pageHeightPt: number;
}

export interface GeneratedPdfViewerSession {
  pageCount: number;
  getPageSizePt: (pageNumber: number) => Promise<{ widthPt: number; heightPt: number }>;
  renderPageToCanvas: (params: {
    pageNumber: number;
    canvas: HTMLCanvasElement;
    scale: number;
    cropBoxPt?: BoxPt;
    renderIdRef?: { current: number };
    renderId?: number;
  }) => Promise<RenderCanvasResult | null>;
  renderThumbnail: (pageNumber: number, targetWidth?: number) => Promise<string>;
  cancelActiveRenders: () => void;
  destroy: () => Promise<void>;
}

export async function createGeneratedPdfViewerSession(
  pdfBytes: Uint8Array
): Promise<GeneratedPdfViewerSession> {
  // Always copy bytes so pdf.js worker transfer cannot detach caller's downloadable Uint8Array
  const dataCopy = new Uint8Array(pdfBytes);
  const loadingTask = pdfjsLib.getDocument({ data: dataCopy });
  const pdf = await loadingTask.promise;

  const thumbnailCache = new Map<string, string>();
  const sizeCache = new Map<number, { widthPt: number; heightPt: number }>();
  const activeRenderTasks = new Set<{ cancel: () => void }>();

  const setThumbCache = (key: string, dataUrl: string) => {
    if (thumbnailCache.has(key)) {
      thumbnailCache.delete(key);
    } else if (thumbnailCache.size >= MAX_THUMBNAIL_CACHE) {
      const oldestKey = thumbnailCache.keys().next().value;
      if (oldestKey) thumbnailCache.delete(oldestKey);
    }
    thumbnailCache.set(key, dataUrl);
  };

  const getPageSizePt = async (
    pageNumber: number
  ): Promise<{ widthPt: number; heightPt: number }> => {
    const safePage = Math.max(1, Math.min(pdf.numPages, pageNumber));
    const cached = sizeCache.get(safePage);
    if (cached) return cached;

    const page = await pdf.getPage(safePage);
    const vp = page.getViewport({ scale: 1 });
    const size = { widthPt: vp.width, heightPt: vp.height };
    sizeCache.set(safePage, size);
    return size;
  };

  const renderPageToCanvas: GeneratedPdfViewerSession['renderPageToCanvas'] = async ({
    pageNumber,
    canvas,
    scale,
    cropBoxPt,
    renderIdRef,
    renderId,
  }) => {
    const safePage = Math.max(1, Math.min(pdf.numPages, pageNumber));
    const page = await pdf.getPage(safePage);

    if (renderIdRef && renderId !== undefined && renderIdRef.current !== renderId) {
      return null;
    }

    const baseVp = page.getViewport({ scale: 1 });
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const safeScale = Math.max(0.15, Math.min(4, scale));

    if (!cropBoxPt) {
      const viewport = page.getViewport({ scale: safeScale });
      const pixelW = Math.max(1, Math.round(viewport.width * dpr));
      const pixelH = Math.max(1, Math.round(viewport.height * dpr));

      canvas.width = pixelW;
      canvas.height = pixelH;
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, pixelW, pixelH);

      const renderTask = page.render({
        canvasContext: ctx,
        viewport,
        transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
        canvas,
      });

      const wrapper = { cancel: () => renderTask.cancel() };
      activeRenderTasks.add(wrapper);

      try {
        await renderTask.promise;
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (name === 'RenderingCancelledException') {
          return null;
        }
        throw err;
      } finally {
        activeRenderTasks.delete(wrapper);
      }

      return {
        widthCssPx: viewport.width,
        heightCssPx: viewport.height,
        pageWidthPt: baseVp.width,
        pageHeightPt: baseVp.height,
      };
    }

    // Mode B: Individual cell crop directly from the actual PDF page vector stream
    // PDF coordinates have origin at bottom-left; canvas viewport has origin at top-left.
    const cropLeftPx = cropBoxPt.x * safeScale;
    const cropTopPx = (baseVp.height - (cropBoxPt.y + cropBoxPt.height)) * safeScale;
    const cropWidthPx = Math.max(1, cropBoxPt.width * safeScale);
    const cropHeightPx = Math.max(1, cropBoxPt.height * safeScale);

    const viewport = page.getViewport({
      scale: safeScale,
      offsetX: -cropLeftPx,
      offsetY: -cropTopPx,
    });

    const pixelW = Math.max(1, Math.round(cropWidthPx * dpr));
    const pixelH = Math.max(1, Math.round(cropHeightPx * dpr));

    canvas.width = pixelW;
    canvas.height = pixelH;
    canvas.style.width = `${cropWidthPx}px`;
    canvas.style.height = `${cropHeightPx}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, pixelW, pixelH);

    const renderTask = page.render({
      canvasContext: ctx,
      viewport,
      transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
      canvas,
    });

    const wrapper = { cancel: () => renderTask.cancel() };
    activeRenderTasks.add(wrapper);

    try {
      await renderTask.promise;
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'RenderingCancelledException') {
        return null;
      }
      throw err;
    } finally {
      activeRenderTasks.delete(wrapper);
    }

    return {
      widthCssPx: cropWidthPx,
      heightCssPx: cropHeightPx,
      pageWidthPt: baseVp.width,
      pageHeightPt: baseVp.height,
    };
  };

  const renderThumbnail = async (
    pageNumber: number,
    targetWidth = 196
  ): Promise<string> => {
    const safePage = Math.max(1, Math.min(pdf.numPages, pageNumber));
    const key = `${safePage}-${targetWidth}`;
    const existing = thumbnailCache.get(key);
    if (existing) {
      // Refresh LRU position
      thumbnailCache.delete(key);
      thumbnailCache.set(key, existing);
      return existing;
    }

    const page = await pdf.getPage(safePage);
    const baseVp = page.getViewport({ scale: 1 });
    const scale = targetWidth / Math.max(1, baseVp.width);
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));

    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const renderTask = page.render({ canvasContext: ctx, viewport, canvas });
    await renderTask.promise;

    const url = canvas.toDataURL('image/jpeg', 0.84);
    setThumbCache(key, url);
    return url;
  };

  const cancelActiveRenders = () => {
    activeRenderTasks.forEach((task) => {
      try {
        task.cancel();
      } catch {
        // Ignore already finished tasks
      }
    });
    activeRenderTasks.clear();
  };

  const destroy = async () => {
    cancelActiveRenders();
    thumbnailCache.clear();
    sizeCache.clear();
    await pdf.cleanup();
    await loadingTask.destroy();
  };

  return {
    pageCount: pdf.numPages,
    getPageSizePt,
    renderPageToCanvas,
    renderThumbnail,
    cancelActiveRenders,
    destroy,
  };
}

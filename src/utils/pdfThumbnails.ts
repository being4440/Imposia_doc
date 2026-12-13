import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const PT_TO_MM = 25.4 / 72;

export interface ParsedPdfMetadata {
  pageCount: number;
  firstPageWidthMm: number;
  firstPageHeightMm: number;
  thumbnails: string[];
}

export async function inspectAndRenderThumbnails(
  pdfBytes: Uint8Array,
  maxThumbnails = 24
): Promise<ParsedPdfMetadata> {
  // Pass a copy because pdfjs transfers/detaches the underlying ArrayBuffer
  const dataCopy = new Uint8Array(pdfBytes);
  const loadingTask = pdfjsLib.getDocument({ data: dataCopy });
  const pdf = await loadingTask.promise;

  const pageCount = pdf.numPages;
  const firstPage = await pdf.getPage(1);
  const firstViewport = firstPage.getViewport({ scale: 1 });
  const firstPageWidthMm = Math.round(firstViewport.width * PT_TO_MM);
  const firstPageHeightMm = Math.round(firstViewport.height * PT_TO_MM);

  const countToRender = Math.min(pageCount, maxThumbnails);
  const thumbnails: string[] = [];

  for (let i = 1; i <= countToRender; i++) {
    const page = i === 1 ? firstPage : await pdf.getPage(i);
    const baseVp = page.getViewport({ scale: 1 });
    const targetWidth = 220;
    const scale = targetWidth / baseVp.width;
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      thumbnails.push(canvas.toDataURL('image/jpeg', 0.82));
    }
  }

  await pdf.cleanup();
  await loadingTask.destroy();

  return {
    pageCount,
    firstPageWidthMm,
    firstPageHeightMm,
    thumbnails,
  };
}

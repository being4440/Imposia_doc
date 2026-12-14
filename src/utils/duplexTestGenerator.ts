import { PDFDocument, StandardFonts, degrees, rgb, type PDFPage } from 'pdf-lib';
import { MM_TO_PT, resolvePaperSizeMm } from './impositionEngine';
import { toWinAnsiSafe } from './printPackGenerator';
import type { ComputedPlan, PrintSidedness, SimpleConfig } from '../types/imposition';

export interface DuplexTestSheetOptions {
  paperWidthMm: number;
  paperHeightMm: number;
  sheetOrientation: 'portrait' | 'landscape';
  sidedness: PrintSidedness;
  flipEdge: 'long-edge' | 'short-edge';
  paperLabel?: string;
  referenceNumber?: string;
}

export function buildDuplexTestFilename(options: {
  paperLabel?: string;
  sheetOrientation: 'portrait' | 'landscape';
  sidedness: PrintSidedness;
  flipEdge: 'long-edge' | 'short-edge';
}): string {
  const paper = (options.paperLabel || 'Custom')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  const orient = options.sheetOrientation === 'portrait' ? 'Portrait' : 'Landscape';
  const mode =
    options.sidedness === 'single'
      ? 'SingleSided'
      : options.flipEdge === 'long-edge'
      ? 'LongEdge'
      : 'ShortEdge';
  return `ImposiaDoc_DuplexTest_${paper}_${orient}_${mode}.pdf`;
}

export function createDuplexTestOptionsFromPlan(
  simpleConfig: SimpleConfig,
  plan: ComputedPlan,
  overrideFlipEdge?: 'long-edge' | 'short-edge',
  overrideSidedness?: PrintSidedness
): DuplexTestSheetOptions {
  const rawPaper = resolvePaperSizeMm(simpleConfig);
  const sidedness = overrideSidedness ?? simpleConfig.sidedness;
  const flipEdge =
    overrideFlipEdge ??
    (plan.duplexFlip === 'short-edge' ? 'short-edge' : 'long-edge');

  const w =
    plan.sheetOrientation === 'portrait'
      ? Math.min(rawPaper.width, rawPaper.height)
      : Math.max(rawPaper.width, rawPaper.height);
  const h =
    plan.sheetOrientation === 'portrait'
      ? Math.max(rawPaper.width, rawPaper.height)
      : Math.min(rawPaper.width, rawPaper.height);

  return {
    paperWidthMm: w,
    paperHeightMm: h,
    sheetOrientation: plan.sheetOrientation,
    sidedness,
    flipEdge,
    paperLabel: plan.printerInstructions.paperSizeLabel,
    referenceNumber: '01',
  };
}

/**
 * Generates an independent 1-sheet (1 page if single-sided, 2 pages if double-sided)
 * calibration test PDF without touching or modifying the user's actual document.
 */
export async function generateDuplexTestSheetPdf(
  options: DuplexTestSheetOptions
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);

  const rawMin = Math.min(options.paperWidthMm, options.paperHeightMm);
  const rawMax = Math.max(options.paperWidthMm, options.paperHeightMm);
  const sheetWMm = options.sheetOrientation === 'portrait' ? rawMin : rawMax;
  const sheetHMm = options.sheetOrientation === 'portrait' ? rawMax : rawMin;

  const sheetW = sheetWMm * MM_TO_PT;
  const sheetH = sheetHMm * MM_TO_PT;
  const refNum = options.referenceNumber || '01';
  const paperLabel = options.paperLabel || `${Math.round(sheetWMm)}x${Math.round(sheetHMm)}mm`;
  const orientLabel = options.sheetOrientation === 'portrait' ? 'Portrait' : 'Landscape';
  const flipLabel =
    options.sidedness === 'single'
      ? 'Single-Sided Alignment'
      : options.flipEdge === 'long-edge'
      ? 'Flip on Long Edge'
      : 'Flip on Short Edge';

  // Exact duplex tumble transformation matching impositionEngine.ts:
  // Portrait + Long Edge => horizontal flip (isTumble = false)
  // Landscape + Short Edge => horizontal flip (isTumble = false)
  // Landscape + Long Edge or Portrait + Short Edge => 180° vertical tumble (isTumble = true)
  const isTumbleBack =
    options.sidedness === 'double' &&
    ((options.sheetOrientation === 'landscape' && options.flipEdge === 'long-edge') ||
      (options.sheetOrientation === 'portrait' && options.flipEdge === 'short-edge'));

  const drawSide = (page: PDFPage, side: 'FRONT' | 'BACK', rotate180: boolean) => {
    const navy = rgb(0.06, 0.14, 0.22);
    const ocean = rgb(0.09, 0.42, 0.57);
    const sky = rgb(0.01, 0.52, 0.78);
    const slate = rgb(0.32, 0.43, 0.54);
    const softBg = rgb(0.95, 0.98, 1);

    // Coordinate mapper supporting upright (0°) and tumbled (180°) layouts without relying on PDF /Rotate
    const pt = (x: number, y: number) =>
      rotate180 ? { x: sheetW - x, y: sheetH - y } : { x, y };

    const drawRect = (
      x: number,
      y: number,
      w: number,
      h: number,
      opts: Parameters<PDFPage['drawRectangle']>[0]
    ) => {
      if (!rotate180) {
        page.drawRectangle({ x, y, width: w, height: h, ...opts });
      } else {
        page.drawRectangle({
          x: sheetW - x - w,
          y: sheetH - y - h,
          width: w,
          height: h,
          ...opts,
        });
      }
    };

    const drawTextRot = (
      text: string,
      x: number,
      y: number,
      size: number,
      font: typeof fontBold,
      color: ReturnType<typeof rgb>
    ) => {
      const p = pt(x, y);
      page.drawText(toWinAnsiSafe(text), {
        x: p.x,
        y: p.y,
        size,
        font,
        color,
        rotate: rotate180 ? degrees(180) : degrees(0),
      });
    };

    const drawLineRot = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      thickness: number,
      color: ReturnType<typeof rgb>,
      dashArray?: number[]
    ) => {
      const p1 = pt(x1, y1);
      const p2 = pt(x2, y2);
      page.drawLine({
        start: p1,
        end: p2,
        thickness,
        color,
        ...(dashArray ? { dashArray } : {}),
      });
    };

    const drawCross = (cx: number, cy: number, radius: number, label?: string) => {
      drawLineRot(cx - radius, cy, cx + radius, cy, 1.1, navy);
      drawLineRot(cx, cy - radius, cx, cy + radius, 1.1, navy);
      const cp = pt(cx, cy);
      page.drawCircle({
        x: cp.x,
        y: cp.y,
        size: radius * 0.55,
        borderColor: side === 'FRONT' ? sky : ocean,
        borderWidth: 1.1,
      });
      if (label) {
        drawTextRot(label, cx - 16, cy - radius - 11, 7, fontBold, slate);
      }
    };

    // Outer & inner frames (deliberately different between FRONT and BACK)
    const frameInset = 18;
    if (side === 'FRONT') {
      drawRect(frameInset, frameInset, sheetW - frameInset * 2, sheetH - frameInset * 2, {
        borderColor: sky,
        borderWidth: 2,
      });
      drawRect(frameInset + 5, frameInset + 5, sheetW - (frameInset + 5) * 2, sheetH - (frameInset + 5) * 2, {
        borderColor: rgb(0.75, 0.88, 0.96),
        borderWidth: 0.75,
      });
      // Solid registration wedge at top-right on FRONT
      drawLineRot(sheetW - 58, sheetH - frameInset, sheetW - frameInset, sheetH - 58, 2.5, sky);
      drawLineRot(sheetW - 46, sheetH - frameInset, sheetW - frameInset, sheetH - 46, 1.5, sky);
    } else {
      // BACK uses dashed outer lines & distinct corner hash marks at top-left
      drawLineRot(frameInset, frameInset, sheetW - frameInset, frameInset, 2, navy, [6, 4]);
      drawLineRot(frameInset, sheetH - frameInset, sheetW - frameInset, sheetH - frameInset, 2, navy, [6, 4]);
      drawLineRot(frameInset, frameInset, frameInset, sheetH - frameInset, 2, navy, [6, 4]);
      drawLineRot(sheetW - frameInset, frameInset, sheetW - frameInset, sheetH - frameInset, 2, navy, [6, 4]);
      // Distinct corner hatch at top-left on BACK (which sits behind top-right on FRONT when horizontally mirrored)
      for (let step = 12; step <= 48; step += 8) {
        drawLineRot(frameInset, sheetH - frameInset - step, frameInset + step, sheetH - frameInset, 1.2, ocean);
      }
    }

    // 4 Corner Alignment Crosses
    const crossOffset = 34;
    drawCross(crossOffset, sheetH - crossOffset, 9);
    drawCross(sheetW - crossOffset, sheetH - crossOffset, 9);
    drawCross(crossOffset, crossOffset, 9);
    drawCross(sheetW - crossOffset, crossOffset, 9);

    // Centre Alignment Indicator
    const midX = sheetW / 2;
    const midY = sheetH / 2;
    drawCross(midX, midY, 16, 'CENTER');

    // Large TOP Arrow (pointing up toward sheet top)
    const topTipY = sheetH - 26;
    const topBaseY = sheetH - 64;
    drawLineRot(midX, topBaseY, midX, topTipY, 3, side === 'FRONT' ? sky : navy);
    drawLineRot(midX - 11, topTipY - 12, midX, topTipY, 3, side === 'FRONT' ? sky : navy);
    drawLineRot(midX + 11, topTipY - 12, midX, topTipY, 3, side === 'FRONT' ? sky : navy);
    drawRect(midX - 28, topBaseY - 18, 56, 16, {
      color: side === 'FRONT' ? sky : navy,
    });
    drawTextRot('TOP', midX - 11, topBaseY - 13.5, 9.5, fontBold, rgb(1, 1, 1));

    // BOTTOM Marker
    drawRect(midX - 42, 24, 84, 18, {
      color: softBg,
      borderColor: side === 'FRONT' ? sky : navy,
      borderWidth: 1.2,
    });
    drawTextRot('BOTTOM', midX - 21, 29.5, 9, fontBold, navy);

    // LEFT Marker
    drawRect(24, midY - 11, 52, 22, {
      color: side === 'FRONT' ? navy : softBg,
      borderColor: navy,
      borderWidth: 1.2,
    });
    drawTextRot('<- LEFT', 30, midY - 3.5, 8.5, fontBold, side === 'FRONT' ? rgb(1, 1, 1) : navy);

    // RIGHT Marker
    drawRect(sheetW - 78, midY - 11, 54, 22, {
      color: side === 'FRONT' ? softBg : navy,
      borderColor: navy,
      borderWidth: 1.2,
    });
    drawTextRot(
      'RIGHT ->',
      sheetW - 72,
      midY - 3.5,
      8.5,
      fontBold,
      side === 'FRONT' ? navy : rgb(1, 1, 1)
    );

    // Main FRONT / BACK Header Banner
    const bannerW = Math.min(sheetW - 140, 300);
    const bannerX = midX - bannerW / 2;
    const bannerY = sheetH - 126;
    drawRect(bannerX, bannerY, bannerW, 38, {
      color: side === 'FRONT' ? sky : navy,
    });
    const title = side === 'FRONT' ? 'FRONT  (SIDE 1)' : 'BACK  (SIDE 2)';
    drawTextRot(title, midX - title.length * 4.5, bannerY + 13, 15, fontBold, rgb(1, 1, 1));

    // Large Reference Number Card (clearly distinct visual box above center / below header)
    const refBoxW = Math.min(sheetW - 140, 240);
    const refBoxX = midX - refBoxW / 2;
    const refBoxY = midY + 34;
    drawRect(refBoxX, refBoxY, refBoxW, 70, {
      color: side === 'FRONT' ? softBg : rgb(0.95, 0.96, 0.98),
      borderColor: side === 'FRONT' ? sky : navy,
      borderWidth: side === 'FRONT' ? 1.5 : 1.5,
    });
    const largeNumber = side === 'FRONT' ? refNum : `${refNum}B`;
    drawTextRot(
      largeNumber,
      midX - largeNumber.length * 10.5,
      refBoxY + 24,
      34,
      fontBold,
      side === 'FRONT' ? sky : navy
    );
    const refCaption =
      side === 'FRONT'
        ? `REFERENCE #${refNum}  |  FRONT`
        : `REFERENCE #${refNum}  |  BACK`;
    drawTextRot(refCaption, midX - refCaption.length * 2.35, refBoxY + 8, 8.2, fontBold, slate);

    // Orientation Text & Verification Checklist Box below center
    const infoW = Math.min(sheetW - 110, 340);
    const infoX = midX - infoW / 2;
    const infoY = Math.max(54, midY - 128);
    drawRect(infoX, infoY, infoW, 82, {
      color: rgb(1, 1, 1),
      borderColor: rgb(0.79, 0.87, 0.94),
      borderWidth: 1,
    });

    const specLine = `Paper: ${paperLabel}  |  Orientation: ${orientLabel}`;
    const modeLine = `Printer Test Mode: ${flipLabel}`;
    drawTextRot(specLine, infoX + 12, infoY + 62, 8.5, fontBold, navy);
    drawTextRot(modeLine, infoX + 12, infoY + 47, 8.5, fontBold, ocean);

    const check1 =
      side === 'FRONT'
        ? '1. Hold sheet up to light after printing both sides.'
        : isTumbleBack
        ? '1. Tumble check: BACK TOP should sit right behind FRONT TOP.'
        : '1. Book-turn check: BACK TOP should sit right behind FRONT TOP.';
    const check2 =
      side === 'FRONT'
        ? '2. TOP, CENTER, and all 4 corner crosses should align with BACK.'
        : '2. If BACK appears upside down, switch Long-Edge / Short-Edge in printer.';
    drawTextRot(check1, infoX + 12, infoY + 28, 7.6, fontRegular, slate);
    drawTextRot(check2, infoX + 12, infoY + 15, 7.6, fontRegular, slate);
  };

  const frontPage = doc.addPage([sheetW, sheetH]);
  drawSide(frontPage, 'FRONT', false);

  if (options.sidedness === 'double') {
    const backPage = doc.addPage([sheetW, sheetH]);
    drawSide(backPage, 'BACK', isTumbleBack);
  }

  return await doc.save();
}

import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { MM_TO_PT } from './impositionEngine';

export interface DemoPageStyle {
  pageNumber: number;
  padded: string;
  bgHex: string;
  bgRgb: [number, number, number];
  accentHex: string;
  accentRgb: [number, number, number];
  pattern: 'dots' | 'stripes' | 'grid' | 'diamond';
}

export interface StackIdentityStyle {
  stackIndex: number;
  letter: string;
  label: string;
  borderColorHex: string;
  borderStyle: 'solid' | 'dashed' | 'dotted' | 'double';
  borderStyleLabel: string;
  tintBgHex: string;
  textHex: string;
}

export const DEMO_PAGE_STYLES: DemoPageStyle[] = [
  { pageNumber: 1, padded: '01', bgHex: '#DBEAFE', bgRgb: [0.859, 0.918, 0.996], accentHex: '#1D4ED8', accentRgb: [0.114, 0.306, 0.847], pattern: 'dots' },
  { pageNumber: 2, padded: '02', bgHex: '#E0F2FE', bgRgb: [0.878, 0.949, 0.996], accentHex: '#0369A1', accentRgb: [0.012, 0.412, 0.631], pattern: 'stripes' },
  { pageNumber: 3, padded: '03', bgHex: '#FFEDD5', bgRgb: [1.0, 0.929, 0.835], accentHex: '#C2410C', accentRgb: [0.761, 0.255, 0.047], pattern: 'grid' },
  { pageNumber: 4, padded: '04', bgHex: '#FEF3C7', bgRgb: [0.996, 0.953, 0.78], accentHex: '#B45309', accentRgb: [0.706, 0.325, 0.035], pattern: 'diamond' },
  { pageNumber: 5, padded: '05', bgHex: '#DCFCE7', bgRgb: [0.863, 0.988, 0.906], accentHex: '#15803D', accentRgb: [0.082, 0.502, 0.239], pattern: 'dots' },
  { pageNumber: 6, padded: '06', bgHex: '#D1FAE5', bgRgb: [0.82, 0.98, 0.898], accentHex: '#047857', accentRgb: [0.016, 0.471, 0.341], pattern: 'stripes' },
  { pageNumber: 7, padded: '07', bgHex: '#F3E8FF', bgRgb: [0.953, 0.91, 1.0], accentHex: '#7E22CE', accentRgb: [0.494, 0.133, 0.808], pattern: 'grid' },
  { pageNumber: 8, padded: '08', bgHex: '#FAE8FF', bgRgb: [0.98, 0.91, 1.0], accentHex: '#A21CAF', accentRgb: [0.635, 0.11, 0.686], pattern: 'diamond' },
  { pageNumber: 9, padded: '09', bgHex: '#CCFBF1', bgRgb: [0.8, 0.984, 0.945], accentHex: '#0F766E', accentRgb: [0.059, 0.463, 0.431], pattern: 'dots' },
  { pageNumber: 10, padded: '10', bgHex: '#ECFEFF', bgRgb: [0.925, 0.996, 1.0], accentHex: '#0E7490', accentRgb: [0.055, 0.455, 0.565], pattern: 'stripes' },
  { pageNumber: 11, padded: '11', bgHex: '#FFE4E6', bgRgb: [1.0, 0.894, 0.902], accentHex: '#BE123C', accentRgb: [0.745, 0.071, 0.235], pattern: 'grid' },
  { pageNumber: 12, padded: '12', bgHex: '#FCE7F3', bgRgb: [0.988, 0.906, 0.953], accentHex: '#BE185D', accentRgb: [0.745, 0.094, 0.365], pattern: 'diamond' },
  { pageNumber: 13, padded: '13', bgHex: '#ECFCCB', bgRgb: [0.925, 0.988, 0.796], accentHex: '#4D7C0F', accentRgb: [0.302, 0.486, 0.059], pattern: 'dots' },
  { pageNumber: 14, padded: '14', bgHex: '#FEF9C3', bgRgb: [0.996, 0.976, 0.765], accentHex: '#A16207', accentRgb: [0.631, 0.384, 0.027], pattern: 'stripes' },
  { pageNumber: 15, padded: '15', bgHex: '#E0E7FF', bgRgb: [0.878, 0.906, 1.0], accentHex: '#4338CA', accentRgb: [0.263, 0.22, 0.792], pattern: 'grid' },
  { pageNumber: 16, padded: '16', bgHex: '#EDE9FE', bgRgb: [0.929, 0.914, 0.996], accentHex: '#6D28D9', accentRgb: [0.427, 0.157, 0.851], pattern: 'diamond' },
];

export function getDemoPageStyle(pageNumber: number): DemoPageStyle {
  const idx = ((pageNumber - 1) % DEMO_PAGE_STYLES.length + DEMO_PAGE_STYLES.length) % DEMO_PAGE_STYLES.length;
  const base = DEMO_PAGE_STYLES[idx];
  return {
    ...base,
    pageNumber,
    padded: String(pageNumber).padStart(2, '0'),
  };
}

const STACK_STYLE_POOL: Omit<StackIdentityStyle, 'stackIndex' | 'letter' | 'label'>[] = [
  {
    borderColorHex: '#2563EB', // Stack A: solid blue
    borderStyle: 'solid',
    borderStyleLabel: 'Solid blue',
    tintBgHex: '#EFF6FF',
    textHex: '#1E40AF',
  },
  {
    borderColorHex: '#EA580C', // Stack B: dashed orange
    borderStyle: 'dashed',
    borderStyleLabel: 'Dashed orange',
    tintBgHex: '#FFF7ED',
    textHex: '#9A3412',
  },
  {
    borderColorHex: '#16A34A', // Stack C: dotted green
    borderStyle: 'dotted',
    borderStyleLabel: 'Dotted green',
    tintBgHex: '#F0FDF4',
    textHex: '#166534',
  },
  {
    borderColorHex: '#9333EA', // Stack D: double purple
    borderStyle: 'double',
    borderStyleLabel: 'Double purple',
    tintBgHex: '#FAF5FF',
    textHex: '#6B21A8',
  },
  {
    borderColorHex: '#0D9488', // Stack E: dashed teal
    borderStyle: 'dashed',
    borderStyleLabel: 'Dashed teal',
    tintBgHex: '#F0FDFA',
    textHex: '#115E59',
  },
  {
    borderColorHex: '#E11D48', // Stack F: solid crimson
    borderStyle: 'solid',
    borderStyleLabel: 'Solid rose',
    tintBgHex: '#FFF1F2',
    textHex: '#9F1239',
  },
  {
    borderColorHex: '#D97706', // Stack G: dotted amber
    borderStyle: 'dotted',
    borderStyleLabel: 'Dotted amber',
    tintBgHex: '#FFFBEB',
    textHex: '#92400E',
  },
  {
    borderColorHex: '#0284C7', // Stack H: double sky blue
    borderStyle: 'double',
    borderStyleLabel: 'Double sky',
    tintBgHex: '#F0F9FF',
    textHex: '#075985',
  },
];

export function getStackIdentityStyle(stackIndex: number): StackIdentityStyle {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const letter =
    stackIndex < letters.length ? letters[stackIndex] : `S${stackIndex + 1}`;
  const base = STACK_STYLE_POOL[stackIndex % STACK_STYLE_POOL.length];
  return {
    stackIndex,
    letter,
    label: `Stack ${letter}`,
    ...base,
  };
}

/**
 * Generates the dedicated 16-page educational demonstration PDF.
 * Every page features a distinct pastel background, large bold page number (01-16),
 * ORIGINAL PAGE XX label, top orientation indicator, and clean geometric pattern.
 */
export async function createEducationalDemoPdf(
  options?: { widthMm?: number; heightMm?: number; pageCount?: number }
): Promise<Uint8Array> {
  const widthMm = options?.widthMm ?? 105;
  const heightMm = options?.heightMm ?? 148;
  const pageCount = options?.pageCount ?? 16;

  const doc = await PDFDocument.create();
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);

  const pageW = widthMm * MM_TO_PT;
  const pageH = heightMm * MM_TO_PT;
  const scaleFactor = Math.min(pageW / (105 * MM_TO_PT), pageH / (148 * MM_TO_PT));

  for (let i = 1; i <= pageCount; i++) {
    const style = getDemoPageStyle(i);
    const page = doc.addPage([pageW, pageH]);
    const bgColor = rgb(...style.bgRgb);
    const accentColor = rgb(...style.accentRgb);

    // 1. Pastel background fill
    page.drawRectangle({
      x: 0,
      y: 0,
      width: pageW,
      height: pageH,
      color: bgColor,
    });

    // 2. Clean inner educational frame
    const inset = Math.max(8, 12 * scaleFactor);
    page.drawRectangle({
      x: inset,
      y: inset,
      width: pageW - inset * 2,
      height: pageH - inset * 2,
      borderColor: accentColor,
      borderWidth: Math.max(1.2, 1.8 * scaleFactor),
    });

    // 3. Top orientation bar + upward arrow marker so orientation is unmistakable
    const barH = Math.max(18, 26 * scaleFactor);
    page.drawRectangle({
      x: inset,
      y: pageH - inset - barH,
      width: pageW - inset * 2,
      height: barH,
      color: accentColor,
    });

    const headerFontSize = Math.max(7.5, 9.5 * scaleFactor);
    page.drawText(`ORIGINAL PAGE ${style.padded}`, {
      x: inset + 8 * scaleFactor,
      y: pageH - inset - barH + (barH - headerFontSize) / 2 + 1,
      size: headerFontSize,
      font: fontBold,
      color: rgb(1, 1, 1),
    });

    // Orientation indicator text & upward chevron icon on right of top bar
    const orientText = 'TOP UP';
    const orientW = fontBold.widthOfTextAtSize(orientText, headerFontSize * 0.85);
    const arrowBaseX = pageW - inset - 14 * scaleFactor;
    const arrowBaseY = pageH - inset - barH / 2 - 3 * scaleFactor;
    page.drawText(orientText, {
      x: arrowBaseX - orientW - 8 * scaleFactor,
      y: pageH - inset - barH + (barH - headerFontSize * 0.85) / 2 + 1,
      size: headerFontSize * 0.85,
      font: fontBold,
      color: rgb(1, 1, 1),
    });
    // Vector upward arrow
    page.drawLine({
      start: { x: arrowBaseX, y: arrowBaseY },
      end: { x: arrowBaseX, y: arrowBaseY + 8 * scaleFactor },
      thickness: Math.max(1.2, 1.6 * scaleFactor),
      color: rgb(1, 1, 1),
    });
    page.drawLine({
      start: { x: arrowBaseX - 3.5 * scaleFactor, y: arrowBaseY + 4.5 * scaleFactor },
      end: { x: arrowBaseX, y: arrowBaseY + 8 * scaleFactor },
      thickness: Math.max(1.2, 1.6 * scaleFactor),
      color: rgb(1, 1, 1),
    });
    page.drawLine({
      start: { x: arrowBaseX + 3.5 * scaleFactor, y: arrowBaseY + 4.5 * scaleFactor },
      end: { x: arrowBaseX, y: arrowBaseY + 8 * scaleFactor },
      thickness: Math.max(1.2, 1.6 * scaleFactor),
      color: rgb(1, 1, 1),
    });

    // 4. Large, highly visible centered page number (01 - 16)
    const numSize = Math.max(44, 76 * scaleFactor);
    const numWidth = fontBold.widthOfTextAtSize(style.padded, numSize);
    page.drawText(style.padded, {
      x: (pageW - numWidth) / 2,
      y: pageH * 0.48 - numSize * 0.35,
      size: numSize,
      font: fontBold,
      color: accentColor,
    });

    // 5. Small vector geometric diagram/pattern below the number
    const patY = pageH * 0.24;
    const cx = pageW / 2;
    if (style.pattern === 'dots') {
      for (let c = -2; c <= 2; c++) {
        for (let r = 0; r <= 1; r++) {
          page.drawCircle({
            x: cx + c * 14 * scaleFactor,
            y: patY + r * 14 * scaleFactor,
            size: Math.max(2, 3.2 * scaleFactor),
            color: accentColor,
            opacity: (c + r) % 2 === 0 ? 0.75 : 0.3,
          });
        }
      }
    } else if (style.pattern === 'stripes') {
      for (let s = -2; s <= 2; s++) {
        const lx = cx + s * 14 * scaleFactor;
        page.drawLine({
          start: { x: lx - 6 * scaleFactor, y: patY - 4 * scaleFactor },
          end: { x: lx + 6 * scaleFactor, y: patY + 14 * scaleFactor },
          thickness: Math.max(1.5, 2.2 * scaleFactor),
          color: accentColor,
          opacity: 0.55,
        });
      }
    } else if (style.pattern === 'grid') {
      const boxS = 11 * scaleFactor;
      for (let gx = -1; gx <= 1; gx++) {
        for (let gy = 0; gy <= 1; gy++) {
          page.drawRectangle({
            x: cx + gx * (boxS + 4 * scaleFactor) - boxS / 2,
            y: patY + gy * (boxS + 4 * scaleFactor) - 3 * scaleFactor,
            width: boxS,
            height: boxS,
            borderColor: accentColor,
            borderWidth: Math.max(1, 1.3 * scaleFactor),
            opacity: 0.65,
          });
        }
      }
    } else {
      // diamond motif
      for (let d = -1; d <= 1; d++) {
        const dx = cx + d * 22 * scaleFactor;
        const dy = patY + 5 * scaleFactor;
        const rad = 8 * scaleFactor;
        page.drawLine({ start: { x: dx, y: dy + rad }, end: { x: dx + rad, y: dy }, thickness: 1.5, color: accentColor, opacity: 0.65 });
        page.drawLine({ start: { x: dx + rad, y: dy }, end: { x: dx, y: dy - rad }, thickness: 1.5, color: accentColor, opacity: 0.65 });
        page.drawLine({ start: { x: dx, y: dy - rad }, end: { x: dx - rad, y: dy }, thickness: 1.5, color: accentColor, opacity: 0.65 });
        page.drawLine({ start: { x: dx - rad, y: dy }, end: { x: dx, y: dy + rad }, thickness: 1.5, color: accentColor, opacity: 0.65 });
      }
    }

    // 6. Consistent footer caption
    const footerText = `SEQ ${style.padded} OF ${String(pageCount).padStart(2, '0')} · ${Math.round(widthMm)}×${Math.round(heightMm)}MM`;
    const footerSize = Math.max(6.5, 8 * scaleFactor);
    const footerW = fontRegular.widthOfTextAtSize(footerText, footerSize);
    page.drawText(footerText, {
      x: (pageW - footerW) / 2,
      y: inset + 8 * scaleFactor,
      size: footerSize,
      font: fontRegular,
      color: accentColor,
    });
  }

  return await doc.save();
}

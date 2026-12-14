import { MissingPageContentsEmbeddingError, PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import type {
  AdvancedConfig,
  BoxPt,
  ComputedPlan,
  CuttingLine,
  DimensionsMm,
  DrawCommandPt,
  ImpositionSequenceOptions,
  LogicalPageEntry,
  PageSizePreset,
  PaperSizePreset,
  RotationCWOption,
  SheetPlan,
  SideCell,
  SimpleConfig,
  SourceDimensionSummary,
  SourcePageMetric,
  StackPieceSummary,
} from '../types/imposition';

export const MM_TO_PT = 72 / 25.4;
export const PT_TO_MM = 25.4 / 72;

export const PAGE_PRESETS_MM: Record<Exclude<PageSizePreset, 'custom'>, DimensionsMm> = {
  A5: { width: 148, height: 210 },
  A6: { width: 105, height: 148 },
  A7: { width: 74, height: 105 },
};

export const PAPER_PRESETS_MM: Record<Exclude<PaperSizePreset, 'custom'>, DimensionsMm> = {
  A4: { width: 210, height: 297 },
  A3: { width: 297, height: 420 },
};

export const DEFAULT_ADVANCED_CONFIG: AdvancedConfig = {
  orientation: 'auto',
  cols: 'auto',
  rows: 'auto',
  marginsMm: { top: 0, right: 0, bottom: 0, left: 0 },
  gutterXMm: 0,
  gutterYMm: 0,
  readingOrder: 'left-to-right',
  rotation: 'auto',
  flipEdge: 'auto',
  cutMarks: 'edge-ticks',
  customCellOrder: null,
};

export function resolvePageSizeMm(config: SimpleConfig): DimensionsMm {
  if (config.finalPageSize === 'custom') {
    return {
      width: Math.max(20, Number(config.customPageSizeMm.width) || 148),
      height: Math.max(20, Number(config.customPageSizeMm.height) || 210),
    };
  }
  return PAGE_PRESETS_MM[config.finalPageSize];
}

export function resolvePaperSizeMm(config: SimpleConfig): DimensionsMm {
  if (config.printingPaper === 'custom') {
    return {
      width: Math.max(50, Number(config.customPaperSizeMm.width) || 210),
      height: Math.max(50, Number(config.customPaperSizeMm.height) || 297),
    };
  }
  return PAPER_PRESETS_MM[config.printingPaper];
}

export function getGridPositionLabel(
  row: number,
  col: number,
  rows: number,
  cols: number
): string {
  const vLabel =
    rows === 1
      ? ''
      : row === 0
      ? 'Top'
      : row === rows - 1
      ? 'Bottom'
      : `Row ${row + 1}`;
  const hLabel =
    cols === 1
      ? ''
      : col === 0
      ? 'Left'
      : col === cols - 1
      ? 'Right'
      : `Col ${col + 1}`;

  if (vLabel && hLabel) return `${vLabel}-${hLabel.toLowerCase()}`;
  if (vLabel) return vLabel;
  if (hLabel) return hLabel;
  return 'Full sheet';
}

function getPieceLetter(index: number): string {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (index < letters.length) return letters[index];
  return `P${index + 1}`;
}

function normalizeAngle(deg: number): number {
  const mod = ((Math.round(deg) % 360) + 360) % 360;
  if (mod === 90 || mod === 180 || mod === 270) return mod;
  return 0;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function extractSourcePageMetricsFromPdfDoc(srcDoc: PDFDocument): SourcePageMetric[] {
  return srcDoc.getPages().map((page, idx) => {
    const media = page.getMediaBox();
    const crop = page.getCropBox();
    const cropW = crop.width > 0 ? crop.width : media.width;
    const cropH = crop.height > 0 ? crop.height : media.height;
    const cropX = crop.width > 0 ? crop.x : media.x;
    const cropY = crop.height > 0 ? crop.y : media.y;
    const rotationCW = normalizeAngle(page.getRotation().angle);
    const swapped = rotationCW === 90 || rotationCW === 270;

    return {
      pageNumber: idx + 1,
      cropXPt: cropX,
      cropYPt: cropY,
      cropWidthPt: cropW,
      cropHeightPt: cropH,
      rotationCW,
      visualWidthPt: swapped ? cropH : cropW,
      visualHeightPt: swapped ? cropW : cropH,
    };
  });
}

export async function extractSourcePageMetrics(
  sourcePdfBytes: Uint8Array
): Promise<SourcePageMetric[]> {
  const srcDoc = await PDFDocument.load(sourcePdfBytes, { ignoreEncryption: true });
  return extractSourcePageMetricsFromPdfDoc(srcDoc);
}

export function detectSourceDimensionSummary(
  sourcePagesMeta?: SourcePageMetric[]
): SourceDimensionSummary | null {
  if (!sourcePagesMeta || sourcePagesMeta.length === 0) return null;

  const groups: Array<{
    widthMm: number;
    heightMm: number;
    labelMm: string;
    pages: number[];
  }> = [];

  for (const meta of sourcePagesMeta) {
    const wMm = Math.round(meta.visualWidthPt * PT_TO_MM * 10) / 10;
    const hMm = Math.round(meta.visualHeightPt * PT_TO_MM * 10) / 10;

    // Group sizes within +/- 1.5mm tolerance so minor rounding deltas don't false-trigger mixed warning
    const match = groups.find(
      (g) => Math.abs(g.widthMm - wMm) <= 1.5 && Math.abs(g.heightMm - hMm) <= 1.5
    );
    if (match) {
      match.pages.push(meta.pageNumber);
    } else {
      groups.push({
        widthMm: wMm,
        heightMm: hMm,
        labelMm: `${Math.round(wMm)} × ${Math.round(hMm)} mm`,
        pages: [meta.pageNumber],
      });
    }
  }

  groups.sort((a, b) => b.pages.length - a.pages.length);
  const primary = groups[0];

  return {
    hasMixedDimensions: groups.length > 1,
    distinctSizesMm: groups.map((g) => ({
      widthMm: g.widthMm,
      heightMm: g.heightMm,
      labelMm: g.labelMm,
      pageCount: g.pages.length,
      samplePages: g.pages.slice(0, 6),
    })),
    primaryWidthMm: primary.widthMm,
    primaryHeightMm: primary.heightMm,
  };
}

/**
 * Single source of truth for cell PDF-point placement.
 * Given a cell box on the output sheet, the layout/duplex CCW rotation, and the source page's
 * CropBox + CW /Rotate metadata, returns:
 * - placementPt: visual bounding box on the output sheet (bottom-left origin)
 * - drawCommandPt: exact (x, y, width, height, rotateCCW) passed to pdf-lib's page.drawPage()
 */
export function computeCellPlacement(params: {
  cellBoxPt: BoxPt;
  layoutRotCCW: number;
  normalizeToCell?: boolean;
  sourceMetric: Pick<
    SourcePageMetric,
    'cropWidthPt' | 'cropHeightPt' | 'rotationCW' | 'visualWidthPt' | 'visualHeightPt'
  >;
}): {
  placementPt: BoxPt;
  drawCommandPt: DrawCommandPt;
  sourceRotationCW: number;
  totalRotateCCW: number;
} {
  const { cellBoxPt, layoutRotCCW, normalizeToCell = true, sourceMetric } = params;
  const srcVisW = Math.max(1, sourceMetric.visualWidthPt);
  const srcVisH = Math.max(1, sourceMetric.visualHeightPt);
  const rawW = Math.max(1, sourceMetric.cropWidthPt);
  const rawH = Math.max(1, sourceMetric.cropHeightPt);
  const srcRotCW = normalizeAngle(sourceMetric.rotationCW);
  const layRotCCW = normalizeAngle(layoutRotCCW);

  const layoutSwapped = layRotCCW === 90 || layRotCCW === 270;
  const fitScale = layoutSwapped
    ? Math.min(cellBoxPt.width / srcVisH, cellBoxPt.height / srcVisW)
    : Math.min(cellBoxPt.width / srcVisW, cellBoxPt.height / srcVisH);
  const scale = normalizeToCell ? fitScale : Math.min(1, fitScale);

  const effW = (layoutSwapped ? srcVisH : srcVisW) * scale;
  const effH = (layoutSwapped ? srcVisW : srcVisH) * scale;

  const cx = cellBoxPt.x + (cellBoxPt.width - effW) / 2;
  const cy = cellBoxPt.y + (cellBoxPt.height - effH) / 2;

  // PDF /Rotate is clockwise; pdf-lib drawPage({ rotate }) is counter-clockwise.
  const srcCompensateCCW = (360 - srcRotCW) % 360;
  const totalRotateCCW = (srcCompensateCCW + layRotCCW) % 360;

  const drawW = rawW * scale;
  const drawH = rawH * scale;

  let drawX = cx;
  let drawY = cy;

  if (totalRotateCCW === 90) {
    drawX = cx + drawH;
    drawY = cy;
  } else if (totalRotateCCW === 180) {
    drawX = cx + drawW;
    drawY = cy + drawH;
  } else if (totalRotateCCW === 270) {
    drawX = cx;
    drawY = cy + drawW;
  }

  return {
    placementPt: {
      x: round2(cx),
      y: round2(cy),
      width: round2(effW),
      height: round2(effH),
    },
    drawCommandPt: {
      x: round2(drawX),
      y: round2(drawY),
      width: round2(drawW),
      height: round2(drawH),
      rotateCCW: totalRotateCCW,
    },
    sourceRotationCW: srcRotCW,
    totalRotateCCW,
  };
}

export function applyExtraRotationCW(
  metric: SourcePageMetric,
  extraRotationCW: RotationCWOption = 0
): SourcePageMetric {
  const extra = normalizeAngle(extraRotationCW) as RotationCWOption;
  if (extra === 0) return metric;
  const swapped = extra === 90 || extra === 270;
  return {
    ...metric,
    rotationCW: normalizeAngle(metric.rotationCW + extra),
    visualWidthPt: swapped ? metric.visualHeightPt : metric.visualWidthPt,
    visualHeightPt: swapped ? metric.visualWidthPt : metric.visualHeightPt,
  };
}

export function computeImpositionPlan(
  sourcePageCount: number,
  simple: SimpleConfig,
  advanced: AdvancedConfig,
  sourcePagesMeta?: SourcePageMetric[],
  sequenceOptions?: ImpositionSequenceOptions
): ComputedPlan {
  const safePageCount = Math.max(1, sourcePageCount);
  let resolvedEntries: LogicalPageEntry[] = [];

  if (sequenceOptions?.logicalSequence && sequenceOptions.logicalSequence.length > 0) {
    resolvedEntries = sequenceOptions.logicalSequence
      .filter(
        (entry) =>
          entry.kind === 'blank' ||
          (entry.sourcePageNumber !== null &&
            entry.sourcePageNumber >= 1 &&
            entry.sourcePageNumber <= safePageCount)
      )
      .map((entry) => ({
        ...entry,
        extraRotationCW: (normalizeAngle(entry.extraRotationCW ?? 0) as RotationCWOption),
      }));
  } else {
    const excludedSet = new Set(
      (sequenceOptions?.excludedPages ?? []).filter((p) => p >= 1 && p <= safePageCount)
    );
    for (let p = 1; p <= safePageCount; p++) {
      if (!excludedSet.has(p)) {
        resolvedEntries.push({
          id: `src-${p}`,
          kind: 'source',
          sourcePageNumber: p,
          extraRotationCW: 0,
        });
      }
    }
  }

  if (resolvedEntries.length === 0) {
    resolvedEntries = [
      { id: 'src-1', kind: 'source', sourcePageNumber: 1, extraRotationCW: 0 },
    ];
  }

  const activeSourcePages = resolvedEntries
    .filter((e) => e.kind === 'source' && e.sourcePageNumber !== null)
    .map((e) => e.sourcePageNumber as number);
  const includedSourceSet = new Set(activeSourcePages);
  const excludedPagesList: number[] = [];
  for (let p = 1; p <= safePageCount; p++) {
    if (!includedSourceSet.has(p)) excludedPagesList.push(p);
  }
  const insertedBlankPageCount = resolvedEntries.filter((e) => e.kind === 'blank').length;
  const isSequenceCustomized =
    resolvedEntries.length !== safePageCount ||
    insertedBlankPageCount > 0 ||
    excludedPagesList.length > 0 ||
    resolvedEntries.some(
      (e, idx) =>
        e.kind !== 'source' ||
        e.sourcePageNumber !== idx + 1 ||
        e.extraRotationCW !== 0
    );

  const activeCount = Math.max(1, resolvedEntries.length);
  const targetMm = resolvePageSizeMm(simple);
  const rawPaperMm = resolvePaperSizeMm(simple);
  const applyFinishedSizeToAllPages = simple.applyFinishedSizeToAllPages !== false;
  const sourceDimensionSummary = detectSourceDimensionSummary(sourcePagesMeta);

  const portraitPaper: DimensionsMm = {
    width: Math.min(rawPaperMm.width, rawPaperMm.height),
    height: Math.max(rawPaperMm.width, rawPaperMm.height),
  };
  const landscapePaper: DimensionsMm = {
    width: Math.max(rawPaperMm.width, rawPaperMm.height),
    height: Math.min(rawPaperMm.width, rawPaperMm.height),
  };

  const margins = advanced.marginsMm;
  const gutterX = Math.max(0, advanced.gutterXMm);
  const gutterY = Math.max(0, advanced.gutterYMm);

  interface Candidate {
    sheetOrientation: 'portrait' | 'landscape';
    sheetW: number;
    sheetH: number;
    cols: number;
    rows: number;
    cellRotated: boolean;
    rotationDeg: number;
    score: number;
    fillRatio: number;
  }

  const candidateOrientations: Array<'portrait' | 'landscape'> =
    advanced.orientation === 'auto'
      ? ['portrait', 'landscape']
      : [advanced.orientation];

  const candidateRotations: Array<{ rotated: boolean; deg: number }> =
    advanced.rotation === 'auto'
      ? [
          { rotated: false, deg: 0 },
          { rotated: true, deg: 90 },
        ]
      : [
          {
            rotated: advanced.rotation === 90 || advanced.rotation === 270,
            deg: advanced.rotation,
          },
        ];

  let best: Candidate | null = null;

  for (const orient of candidateOrientations) {
    const paper = orient === 'portrait' ? portraitPaper : landscapePaper;
    const availW = Math.max(10, paper.width - margins.left - margins.right);
    const availH = Math.max(10, paper.height - margins.top - margins.bottom);

    for (const rot of candidateRotations) {
      const cellW = rot.rotated ? targetMm.height : targetMm.width;
      const cellH = rot.rotated ? targetMm.width : targetMm.height;

      // Allow slight 1.5mm tolerance so 210mm A5 fits cleanly inside 210mm A4 or 148.5mm inside 297mm
      const maxCols = Math.max(
        1,
        Math.floor((availW + gutterX + 1.5) / (cellW + gutterX))
      );
      const maxRows = Math.max(
        1,
        Math.floor((availH + gutterY + 1.5) / (cellH + gutterY))
      );

      const cols = advanced.cols === 'auto' ? maxCols : Math.max(1, advanced.cols);
      const rows = advanced.rows === 'auto' ? maxRows : Math.max(1, advanced.rows);
      const count = cols * rows;

      const boxW = (availW - gutterX * (cols - 1)) / cols;
      const boxH = (availH - gutterY * (rows - 1)) / rows;
      const scale = Math.min(boxW / cellW, boxH / cellH, 1.25);
      const usedArea = count * (cellW * scale) * (cellH * scale);
      const fillRatio = Math.min(1, usedArea / (paper.width * paper.height));
      const fitsFullSize =
        cols * cellW + gutterX * (cols - 1) <= availW + 1.5 &&
        rows * cellH + gutterY * (rows - 1) <= availH + 1.5;

      // Prefer:
      // 1. Layouts that fit at full finished size without shrinking/clipping
      // 2. Higher count of pages per sheet
      // 3. Upright (non-rotated) cells when count ties
      // 4. Higher sheet fill efficiency
      const score =
        (fitsFullSize ? 1000000 : 0) +
        count * 10000 +
        (rot.rotated ? 0 : 250) +
        fillRatio * 100 +
        (orient === 'portrait' ? 5 : 0);

      if (!best || score > best.score) {
        best = {
          sheetOrientation: orient,
          sheetW: paper.width,
          sheetH: paper.height,
          cols,
          rows,
          cellRotated: rot.rotated,
          rotationDeg: rot.deg,
          score,
          fillRatio,
        };
      }
    }
  }

  const chosen = best!;
  const cols = chosen.cols;
  const rows = chosen.rows;
  const pagesPerSide = cols * rows;

  const usableW = Math.max(
    10,
    chosen.sheetW - margins.left - margins.right - gutterX * (cols - 1)
  );
  const usableH = Math.max(
    10,
    chosen.sheetH - margins.top - margins.bottom - gutterY * (rows - 1)
  );
  const cellWidthMm = usableW / cols;
  const cellHeightMm = usableH / rows;

  const sheetWidthPt = round2(chosen.sheetW * MM_TO_PT);
  const sheetHeightPt = round2(chosen.sheetH * MM_TO_PT);
  const marginLeftPt = margins.left * MM_TO_PT;
  const marginTopPt = margins.top * MM_TO_PT;
  const boxWPt = cellWidthMm * MM_TO_PT;
  const boxHPt = cellHeightMm * MM_TO_PT;
  const gutterXPt = gutterX * MM_TO_PT;
  const gutterYPt = gutterY * MM_TO_PT;

  // Duplex flip configuration:
  // Natural book-turn flip is Long Edge for Portrait, Short Edge for Landscape.
  let duplexFlip: 'long-edge' | 'short-edge' | 'none' = 'none';
  let isTumbleFlip = false;
  let duplexTransformSummary = 'Single-sided (no back side)';

  if (simple.sidedness === 'double') {
    if (advanced.flipEdge === 'auto') {
      duplexFlip = chosen.sheetOrientation === 'portrait' ? 'long-edge' : 'short-edge';
    } else {
      duplexFlip = advanced.flipEdge;
    }

    isTumbleFlip =
      (chosen.sheetOrientation === 'landscape' && duplexFlip === 'long-edge') ||
      (chosen.sheetOrientation === 'portrait' && duplexFlip === 'short-edge');

    if (isTumbleFlip) {
      duplexTransformSummary =
        duplexFlip === 'long-edge'
          ? 'Tumble vertical + 180° rotation (long-edge landscape)'
          : 'Tumble vertical + 180° rotation (short-edge portrait)';
    } else {
      duplexTransformSummary =
        duplexFlip === 'long-edge'
          ? 'Mirror horizontal columns (long-edge portrait)'
          : 'Mirror horizontal columns (short-edge landscape)';
    }
  }

  // Ordered grid coordinates (row, col) -> slotIndex (0..pagesPerSide-1)
  const defaultGridCoords: Array<{ row: number; col: number }> = [];
  for (let r = 0; r < rows; r++) {
    if (advanced.readingOrder === 'snake' && r % 2 === 1) {
      for (let c = cols - 1; c >= 0; c--) {
        defaultGridCoords.push({ row: r, col: c });
      }
    } else {
      for (let c = 0; c < cols; c++) {
        defaultGridCoords.push({ row: r, col: c });
      }
    }
  }

  const slotToCoord = new Map<number, { row: number; col: number }>();
  const coordToSlot = new Map<string, number>();

  const validCustomOrder =
    advanced.customCellOrder &&
    advanced.customCellOrder.length === pagesPerSide &&
    new Set(advanced.customCellOrder).size === pagesPerSide &&
    advanced.customCellOrder.every((n) => n >= 0 && n < pagesPerSide);

  if (validCustomOrder && advanced.customCellOrder) {
    for (let visualIdx = 0; visualIdx < pagesPerSide; visualIdx++) {
      const r = Math.floor(visualIdx / cols);
      const c = visualIdx % cols;
      const slot = advanced.customCellOrder[visualIdx];
      slotToCoord.set(slot, { row: r, col: c });
      coordToSlot.set(`${r}-${c}`, slot);
    }
  } else {
    defaultGridCoords.forEach((coord, slot) => {
      slotToCoord.set(slot, coord);
      coordToSlot.set(`${coord.row}-${coord.col}`, slot);
    });
  }

  const pagesPerPhysicalSheet =
    simple.sidedness === 'double' ? pagesPerSide * 2 : pagesPerSide;
  const physicalSheets = Math.ceil(activeCount / pagesPerPhysicalSheet);
  const pdfSides = simple.sidedness === 'double' ? physicalSheets * 2 : physicalSheets;

  const fallbackMetric: SourcePageMetric = {
    pageNumber: 1,
    cropXPt: 0,
    cropYPt: 0,
    cropWidthPt: targetMm.width * MM_TO_PT,
    cropHeightPt: targetMm.height * MM_TO_PT,
    rotationCW: 0,
    visualWidthPt: targetMm.width * MM_TO_PT,
    visualHeightPt: targetMm.height * MM_TO_PT,
  };

  const getMetricForEntry = (entry: LogicalPageEntry | null): SourcePageMetric => {
    if (!entry || entry.kind === 'blank' || entry.sourcePageNumber === null) {
      return fallbackMetric;
    }
    const base =
      sourcePagesMeta && sourcePagesMeta[entry.sourcePageNumber - 1]
        ? sourcePagesMeta[entry.sourcePageNumber - 1]
        : fallbackMetric;
    return applyExtraRotationCW(base, entry.extraRotationCW);
  };

  const makeCellBoxPt = (row: number, col: number): BoxPt => ({
    x: round2(marginLeftPt + col * (boxWPt + gutterXPt)),
    y: round2(sheetHeightPt - marginTopPt - (row + 1) * boxHPt - row * gutterYPt),
    width: round2(boxWPt),
    height: round2(boxHPt),
  });

  const sheets: SheetPlan[] = [];
  const stackPagesMap = new Map<
    number,
    Array<{ sheetNumber: number; frontPage: number | null; backPage: number | null }>
  >();

  for (let slot = 0; slot < pagesPerSide; slot++) {
    stackPagesMap.set(slot, []);
  }

  for (let s = 0; s < physicalSheets; s++) {
    const frontCells: SideCell[] = [];
    const backCells: SideCell[] | null = simple.sidedness === 'double' ? [] : null;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const slot = coordToSlot.get(`${r}-${c}`) ?? r * cols + c;
        let frontEntry: LogicalPageEntry | null = null;
        let backEntry: LogicalPageEntry | null = null;

        if (advanced.readingOrder === 'cut-and-stack') {
          if (simple.sidedness === 'double') {
            const pFront = slot * (physicalSheets * 2) + s * 2 + 1;
            const pBack = pFront + 1;
            frontEntry = pFront <= resolvedEntries.length ? resolvedEntries[pFront - 1] : null;
            backEntry = pBack <= resolvedEntries.length ? resolvedEntries[pBack - 1] : null;
          } else {
            const pFront = slot * physicalSheets + s + 1;
            frontEntry = pFront <= resolvedEntries.length ? resolvedEntries[pFront - 1] : null;
          }
        } else {
          // Default ('left-to-right' or 'snake'): sheet-by-sheet consecutive pairs
          if (simple.sidedness === 'double') {
            const base = s * pagesPerPhysicalSheet + slot * 2 + 1;
            frontEntry = base <= resolvedEntries.length ? resolvedEntries[base - 1] : null;
            backEntry =
              base + 1 <= resolvedEntries.length ? resolvedEntries[base] : null;
          } else {
            const base = s * pagesPerSide + slot + 1;
            frontEntry = base <= resolvedEntries.length ? resolvedEntries[base - 1] : null;
          }
        }

        const frontPageNum =
          frontEntry && frontEntry.kind === 'source' ? frontEntry.sourcePageNumber : null;
        const backPageNum =
          backEntry && backEntry.kind === 'source' ? backEntry.sourcePageNumber : null;

        const pieceLabel = `Piece ${getPieceLetter(slot)}`;
        const frontCellBox = makeCellBoxPt(r, c);
        const frontPlacement = computeCellPlacement({
          cellBoxPt: frontCellBox,
          layoutRotCCW: chosen.rotationDeg,
          normalizeToCell: applyFinishedSizeToAllPages,
          sourceMetric: getMetricForEntry(frontEntry),
        });

        frontCells.push({
          row: r,
          col: c,
          positionLabel: getGridPositionLabel(r, c, rows, cols),
          slotIndex: slot,
          sourcePageNumber: frontPageNum,
          rotationDeg: chosen.rotationDeg,
          sourceRotationCW: frontPlacement.sourceRotationCW,
          extraRotationCW: frontEntry?.extraRotationCW ?? 0,
          isUserInsertedBlank: frontEntry?.kind === 'blank' ? true : undefined,
          totalRotateCCW: frontPlacement.totalRotateCCW,
          duplexTransform: 'none',
          pieceLabel,
          cellBoxPt: frontCellBox,
          placementPt: frontPlacement.placementPt,
          drawCommandPt: frontPlacement.drawCommandPt,
        });

        stackPagesMap.get(slot)!.push({
          sheetNumber: s + 1,
          frontPage: frontPageNum,
          backPage: backPageNum,
        });

        if (backCells) {
          const backRow = isTumbleFlip ? rows - 1 - r : r;
          const backCol = isTumbleFlip ? c : cols - 1 - c;
          const backRot = isTumbleFlip ? (chosen.rotationDeg + 180) % 360 : chosen.rotationDeg;
          const backCellBox = makeCellBoxPt(backRow, backCol);
          const backPlacement = computeCellPlacement({
            cellBoxPt: backCellBox,
            layoutRotCCW: backRot,
            normalizeToCell: applyFinishedSizeToAllPages,
            sourceMetric: getMetricForEntry(backEntry),
          });

          backCells.push({
            row: backRow,
            col: backCol,
            positionLabel: getGridPositionLabel(backRow, backCol, rows, cols),
            slotIndex: slot,
            sourcePageNumber: backPageNum,
            rotationDeg: backRot,
            sourceRotationCW: backPlacement.sourceRotationCW,
            extraRotationCW: backEntry?.extraRotationCW ?? 0,
            isUserInsertedBlank: backEntry?.kind === 'blank' ? true : undefined,
            totalRotateCCW: backPlacement.totalRotateCCW,
            duplexTransform: duplexTransformSummary,
            pieceLabel,
            cellBoxPt: backCellBox,
            placementPt: backPlacement.placementPt,
            drawCommandPt: backPlacement.drawCommandPt,
          });
        }
      }
    }

    if (backCells) {
      backCells.sort((a, b) => (a.row !== b.row ? a.row - b.row : a.col - b.col));
    }

    sheets.push({
      sheetNumber: s + 1,
      frontCells,
      backCells,
    });
  }

  // Build stack/piece summaries directly from the exact sheet cell assignments
  const stackPiles: StackPieceSummary[] = [];
  for (let slot = 0; slot < pagesPerSide; slot++) {
    const coord = slotToCoord.get(slot) ?? { row: 0, col: 0 };
    const pages = stackPagesMap.get(slot) ?? [];

    let pageRangeText = 'Blank padding';
    if (advanced.readingOrder === 'cut-and-stack') {
      const nums: number[] = [];
      pages.forEach((p) => {
        if (p.frontPage !== null) nums.push(p.frontPage);
        if (p.backPage !== null) nums.push(p.backPage);
      });
      if (nums.length > 0) {
        const minP = Math.min(...nums);
        const maxP = Math.max(...nums);
        pageRangeText = minP === maxP ? `Page ${minP}` : `Pages ${minP}–${maxP}`;
      }
    } else {
      const pairTexts = pages
        .map((p) => {
          if (p.frontPage === null && p.backPage === null) return null;
          if (simple.sidedness === 'double') {
            return `${p.frontPage ?? '—'}/${p.backPage ?? 'Blank'}`;
          }
          return `${p.frontPage ?? '—'}`;
        })
        .filter(Boolean);
      pageRangeText =
        pairTexts.length > 0 ? `Pages ${pairTexts.join(', ')}` : 'Blank padding';
    }

    stackPiles.push({
      pieceIndex: slot,
      pieceLabel:
        advanced.readingOrder === 'cut-and-stack'
          ? `Stack ${getPieceLetter(slot)}`
          : `Piece ${getPieceLetter(slot)}`,
      gridPositionLabel: getGridPositionLabel(coord.row, coord.col, rows, cols),
      row: coord.row,
      col: coord.col,
      pagesInStack: pages,
      pageRangeText,
    });
  }

  const collationInstructions =
    advanced.readingOrder === 'cut-and-stack'
      ? 'Cut the full stack along the dotted lines, then place Stack A directly on top of Stack B (and so on) so every page runs 1 to end.'
      : physicalSheets === 1
      ? 'Cut the sheet along the dotted lines, then stack the pieces in order (Piece A on top of Piece B, C, D...) so every page runs 1 to end.'
      : 'Cut each sheet along the dotted lines. For Sheet 1, place Piece A on top of Piece B (and so on), then place Sheet 1’s pile on top of Sheet 2’s pile so pages run 1 to end.';

  // Build cutting lines
  const cuttingLines: CuttingLine[] = [];
  let cutCounter = 1;
  for (let c = 1; c < cols; c++) {
    const posMm = margins.left + c * cellWidthMm + (c - 0.5) * gutterX;
    cuttingLines.push({
      axis: 'vertical',
      positionMm: Number(posMm.toFixed(1)),
      percent: (posMm / chosen.sheetW) * 100,
      orderIndex: cutCounter++,
      label: `Vertical cut ${c} (${posMm.toFixed(0)} mm from left)`,
    });
  }
  for (let r = 1; r < rows; r++) {
    const posMm = margins.top + r * cellHeightMm + (r - 0.5) * gutterY;
    cuttingLines.push({
      axis: 'horizontal',
      positionMm: Number(posMm.toFixed(1)),
      percent: (posMm / chosen.sheetH) * 100,
      orderIndex: cutCounter++,
      label: `Horizontal cut ${r} (${posMm.toFixed(0)} mm from top)`,
    });
  }

  const finalPageCount = resolvedEntries.length;
  const totalCapacity = physicalSheets * pagesPerPhysicalSheet;
  const blankSlotCount = Math.max(0, totalCapacity - finalPageCount);

  const paperSizeLabel =
    simple.printingPaper === 'custom'
      ? `Custom (${Math.round(rawPaperMm.width)} × ${Math.round(rawPaperMm.height)} mm)`
      : simple.printingPaper;
  const orientationLabel = chosen.sheetOrientation === 'portrait' ? 'Portrait' : 'Landscape';
  const sidednessLabel =
    simple.sidedness === 'double'
      ? 'Double-sided (2-sided)'
      : 'Single-sided (1-sided)';
  const flipEdgeLabel =
    simple.sidedness === 'single'
      ? 'Not needed (Single-sided)'
      : duplexFlip === 'long-edge'
      ? 'Flip on Long Edge'
      : 'Flip on Short Edge';

  const plainTextSummary = [
    `Printer Settings for Imposia Doc PDF:`,
    `- Paper Size: ${paperSizeLabel}`,
    `- Orientation: ${orientationLabel}`,
    `- Two-Sided Printing: ${sidednessLabel}`,
    ...(simple.sidedness === 'double' ? [`- Flip Setting: ${flipEdgeLabel}`] : []),
    `- Scale: Actual Size / 100% (Do not "Fit to page")`,
    `- Pages per Sheet (in printer dialog): 1`,
    `- Booklet Mode: OFF`,
  ].join('\n');

  const targetPageLabel =
    simple.finalPageSize === 'custom'
      ? `${Math.round(targetMm.width)} × ${Math.round(targetMm.height)} mm`
      : simple.finalPageSize;

  return {
    sheetWidthMm: chosen.sheetW,
    sheetHeightMm: chosen.sheetH,
    sheetWidthPt,
    sheetHeightPt,
    sheetOrientation: chosen.sheetOrientation,
    paperOrientationSetting: advanced.orientation,
    targetPageWidthMm: targetMm.width,
    targetPageHeightMm: targetMm.height,
    applyFinishedSizeToAllPages,
    hasMixedSourceDimensions: Boolean(sourceDimensionSummary?.hasMixedDimensions),
    sourceDimensionSummary,
    cellWidthMm,
    cellHeightMm,
    cols,
    rows,
    pagesPerSide,
    autoRotatedCells: chosen.cellRotated,
    effectiveRotationDeg: chosen.rotationDeg,
    duplexFlip,
    duplexTransformSummary,
    isTumbleFlip,
    marginsMm: margins,
    gutterXMm: gutterX,
    gutterYMm: gutterY,
    readingOrder: advanced.readingOrder,
    cutMarks: advanced.cutMarks,
    physicalSheets,
    pdfSides,
    sourcePageCount: safePageCount,
    excludedSourcePages: excludedPagesList.length > 0 ? excludedPagesList : undefined,
    activeSourcePages: isSequenceCustomized ? activeSourcePages : undefined,
    logicalSequence: isSequenceCustomized ? resolvedEntries : undefined,
    insertedBlankPageCount: insertedBlankPageCount > 0 ? insertedBlankPageCount : undefined,
    finalPageCount,
    blankSlotCount,
    sheets,
    stackPiles,
    cuttingLines,
    collationInstructions,
    printerInstructions: {
      paperSizeLabel,
      orientationLabel,
      sidednessLabel,
      flipEdgeLabel,
      scaleLabel: 'Actual size / 100%',
      pagesPerSheetLabel: '1 (already arranged)',
      bookletModeLabel: 'OFF',
      plainTextSummary,
    },
    fitEfficiencyPercent: Math.round(chosen.fillRatio * 100),
    scaleDescription: `${pagesPerSide} ${targetPageLabel} pages per side (${cols} × ${rows} grid)`,
  };
}

export async function generateImposedPdfWithPlan(
  sourcePdfBytes: Uint8Array,
  simple: SimpleConfig,
  advanced: AdvancedConfig,
  sequenceOptions?: ImpositionSequenceOptions
): Promise<{ pdfBytes: Uint8Array; plan: ComputedPlan }> {
  const srcDoc = await PDFDocument.load(sourcePdfBytes, { ignoreEncryption: true });
  const sourceMetrics = extractSourcePageMetricsFromPdfDoc(srcDoc);
  const plan = computeImpositionPlan(
    srcDoc.getPageCount(),
    simple,
    advanced,
    sourceMetrics,
    sequenceOptions
  );
  const pdfBytes = await generateImposedPdf(sourcePdfBytes, plan, srcDoc);
  return { pdfBytes, plan };
}

export async function generateImposedPdf(
  sourcePdfBytes: Uint8Array,
  plan: ComputedPlan,
  preloadedSrcDoc?: PDFDocument
): Promise<Uint8Array> {
  const srcDoc =
    preloadedSrcDoc ??
    (await PDFDocument.load(sourcePdfBytes, { ignoreEncryption: true }));
  const outDoc = await PDFDocument.create();

  const sheetW = plan.sheetWidthMm * MM_TO_PT;
  const sheetH = plan.sheetHeightMm * MM_TO_PT;
  const srcPages = srcDoc.getPages();
  const sourceMetrics = extractSourcePageMetricsFromPdfDoc(srcDoc);

  const embeddedCache = new Map<
    number,
    Awaited<ReturnType<PDFDocument['embedPage']>> | 'blank'
  >();

  const getEmbedded = async (pageNum1Based: number) => {
    if (embeddedCache.has(pageNum1Based)) {
      return embeddedCache.get(pageNum1Based)!;
    }
    const srcPage = srcPages[pageNum1Based - 1];
    const metric = sourceMetrics[pageNum1Based - 1];
    if (!srcPage || !srcPage.node.Contents()) {
      embeddedCache.set(pageNum1Based, 'blank');
      return 'blank' as const;
    }

    try {
      const embedded = await outDoc.embedPage(srcPage, {
        left: metric.cropXPt,
        bottom: metric.cropYPt,
        right: metric.cropXPt + metric.cropWidthPt,
        top: metric.cropYPt + metric.cropHeightPt,
      });
      embeddedCache.set(pageNum1Based, embedded);
      return embedded;
    } catch (err) {
      if (err instanceof MissingPageContentsEmbeddingError) {
        embeddedCache.set(pageNum1Based, 'blank');
        return 'blank' as const;
      }
      throw err;
    }
  };

  const drawCutGuides = (pdfPage: ReturnType<PDFDocument['addPage']>) => {
    if (plan.cutMarks === 'none') return;
    const guideColor = rgb(0.62, 0.74, 0.84);

    if (plan.cutMarks === 'full-lines') {
      for (const line of plan.cuttingLines) {
        if (line.axis === 'vertical') {
          const x = line.positionMm * MM_TO_PT;
          pdfPage.drawLine({
            start: { x, y: 0 },
            end: { x, y: sheetH },
            thickness: 0.5,
            color: guideColor,
            dashArray: [4, 4],
          });
        } else {
          const y = sheetH - line.positionMm * MM_TO_PT;
          pdfPage.drawLine({
            start: { x: 0, y },
            end: { x: sheetW, y },
            thickness: 0.5,
            color: guideColor,
            dashArray: [4, 4],
          });
        }
      }
    } else if (plan.cutMarks === 'edge-ticks') {
      const tickLen = 4 * MM_TO_PT;
      for (const line of plan.cuttingLines) {
        if (line.axis === 'vertical') {
          const x = line.positionMm * MM_TO_PT;
          pdfPage.drawLine({
            start: { x, y: 0 },
            end: { x, y: tickLen },
            thickness: 0.75,
            color: guideColor,
          });
          pdfPage.drawLine({
            start: { x, y: sheetH - tickLen },
            end: { x, y: sheetH },
            thickness: 0.75,
            color: guideColor,
          });
        } else {
          const y = sheetH - line.positionMm * MM_TO_PT;
          pdfPage.drawLine({
            start: { x: 0, y },
            end: { x: tickLen, y },
            thickness: 0.75,
            color: guideColor,
          });
          pdfPage.drawLine({
            start: { x: sheetW - tickLen, y },
            end: { x: sheetW, y },
            thickness: 0.75,
            color: guideColor,
          });
        }
      }
    }
  };

  const renderCellsOntoSide = async (
    pdfPage: ReturnType<PDFDocument['addPage']>,
    cells: SideCell[]
  ) => {
    for (const cell of cells) {
      if (cell.sourcePageNumber === null) continue;
      if (cell.sourcePageNumber < 1 || cell.sourcePageNumber > srcPages.length) continue;

      const embedded = await getEmbedded(cell.sourcePageNumber);
      if (embedded === 'blank') continue;

      const metric = applyExtraRotationCW(
        sourceMetrics[cell.sourcePageNumber - 1],
        cell.extraRotationCW ?? 0
      );
      const placement = computeCellPlacement({
        cellBoxPt: cell.cellBoxPt,
        layoutRotCCW: cell.rotationDeg,
        normalizeToCell: plan.applyFinishedSizeToAllPages,
        sourceMetric: metric,
      });

      // Keep plan cell placement synchronized with the exact geometry written into the PDF
      cell.sourceRotationCW = placement.sourceRotationCW;
      cell.totalRotateCCW = placement.totalRotateCCW;
      cell.placementPt = placement.placementPt;
      cell.drawCommandPt = placement.drawCommandPt;

      pdfPage.drawPage(embedded, {
        x: placement.drawCommandPt.x,
        y: placement.drawCommandPt.y,
        width: placement.drawCommandPt.width,
        height: placement.drawCommandPt.height,
        rotate: degrees(placement.drawCommandPt.rotateCCW),
      });
    }

    drawCutGuides(pdfPage);
  };

  for (const sheet of plan.sheets) {
    const frontPage = outDoc.addPage([sheetW, sheetH]);
    await renderCellsOntoSide(frontPage, sheet.frontCells);

    if (sheet.backCells) {
      const backPage = outDoc.addPage([sheetW, sheetH]);
      await renderCellsOntoSide(backPage, sheet.backCells);
    }
  }

  return await outDoc.save();
}

export async function createSamplePlannerPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);

  const pageW = 148 * MM_TO_PT;
  const pageH = 210 * MM_TO_PT;

  const titles = [
    { heading: 'Weekly Journal', sub: 'Cover Page · Undated Edition', accent: rgb(0.01, 0.52, 0.78) },
    { heading: 'Monday & Tuesday', sub: 'Priorities, Notes & Focus', accent: rgb(0.05, 0.45, 0.68) },
    { heading: 'Wednesday & Thursday', sub: 'Mid-Week Reflection & Tasks', accent: rgb(0.05, 0.45, 0.68) },
    { heading: 'Friday & Weekend', sub: 'Wrap-up & Creative Space', accent: rgb(0.05, 0.45, 0.68) },
    { heading: 'Monthly Habit Grid', sub: '30-Day Consistency Tracker', accent: rgb(0.02, 0.58, 0.45) },
    { heading: 'Reading & Study Log', sub: 'Books, Quotes & Takeaways', accent: rgb(0.02, 0.58, 0.45) },
    { heading: 'Project Ideas', sub: 'Sketches & Action Steps', accent: rgb(0.18, 0.36, 0.58) },
    { heading: 'Dot-Grid Notes', sub: 'Freeform Blank Spread', accent: rgb(0.18, 0.36, 0.58) },
  ];

  titles.forEach((item, idx) => {
    const page = doc.addPage([pageW, pageH]);
    page.drawRectangle({
      x: 14,
      y: 14,
      width: pageW - 28,
      height: pageH - 28,
      borderColor: rgb(0.84, 0.9, 0.95),
      borderWidth: 1,
    });

    page.drawRectangle({
      x: 28,
      y: pageH - 58,
      width: 44,
      height: 5,
      color: item.accent,
    });

    page.drawText(`PAGE ${idx + 1} OF ${titles.length}`, {
      x: 28,
      y: pageH - 44,
      size: 9,
      font: fontBold,
      color: item.accent,
    });

    page.drawText(item.heading, {
      x: 28,
      y: pageH - 92,
      size: 22,
      font: fontBold,
      color: rgb(0.06, 0.14, 0.22),
    });

    page.drawText(item.sub, {
      x: 28,
      y: pageH - 114,
      size: 11,
      font: fontRegular,
      color: rgb(0.32, 0.43, 0.54),
    });

    const startY = pageH - 155;
    for (let line = 0; line < 14; line++) {
      const y = startY - line * 26;
      page.drawLine({
        start: { x: 28, y },
        end: { x: pageW - 28, y },
        thickness: 0.6,
        color: rgb(0.88, 0.93, 0.97),
      });
    }

    page.drawText(`${idx + 1}`, {
      x: pageW / 2 - 4,
      y: 26,
      size: 11,
      font: fontBold,
      color: rgb(0.28, 0.4, 0.52),
    });
  });

  return await doc.save();
}

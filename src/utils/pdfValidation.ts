import { PDFDocument } from 'pdf-lib';
import type {
  AdvancedConfig,
  ComputedPlan,
  LogicalPageEntry,
  PdfValidationReport,
  SimpleConfig,
  ValidationCheckItem,
  ValidationSeverity,
} from '../types/imposition';

const PT_TOLERANCE = 1.75;
const BOUNDS_TOLERANCE = 0.75;

export function buildDownloadFilename(
  simpleConfig: SimpleConfig,
  plan: ComputedPlan
): string {
  const pageLabel =
    simpleConfig.finalPageSize === 'custom'
      ? `${Math.round(plan.targetPageWidthMm)}x${Math.round(plan.targetPageHeightMm)}mm`
      : simpleConfig.finalPageSize;
  const paperLabel =
    simpleConfig.printingPaper === 'custom'
      ? `${Math.round(plan.sheetWidthMm)}x${Math.round(plan.sheetHeightMm)}mm`
      : simpleConfig.printingPaper;
  const modeLabel = simpleConfig.sidedness === 'double' ? 'Duplex' : 'SingleSided';
  return `ImposiaDoc_${pageLabel}_${paperLabel}_${modeLabel}_PrintReady.pdf`;
}

function serializeLogicalSequence(seq?: LogicalPageEntry[]): string {
  if (!seq || seq.length === 0) return 'default';
  const isDefault = seq.every(
    (entry, idx) =>
      entry.kind === 'source' &&
      entry.sourcePageNumber === idx + 1 &&
      entry.extraRotationCW === 0
  );
  if (isDefault) return 'default';
  return seq
    .map((e) => `${e.kind}:${e.sourcePageNumber ?? 'blank'}:${e.extraRotationCW}`)
    .join('|');
}

export function getConfigDiffReasons(
  snapshot: {
    simpleConfig: SimpleConfig;
    advancedConfig: AdvancedConfig;
    logicalSequence?: LogicalPageEntry[];
  } | null,
  currentSimple: SimpleConfig,
  currentAdvanced: AdvancedConfig,
  currentLogicalSequence?: LogicalPageEntry[]
): string[] {
  if (!snapshot) return [];
  const reasons: string[] = [];
  const prevS = snapshot.simpleConfig;
  const prevA = snapshot.advancedConfig;

  if (
    prevS.finalPageSize !== currentSimple.finalPageSize ||
    (prevS.applyFinishedSizeToAllPages !== false) !==
      (currentSimple.applyFinishedSizeToAllPages !== false) ||
    (currentSimple.finalPageSize === 'custom' &&
      (prevS.customPageSizeMm.width !== currentSimple.customPageSizeMm.width ||
        prevS.customPageSizeMm.height !== currentSimple.customPageSizeMm.height))
  ) {
    reasons.push('Finished page size');
  }

  if (
    prevS.printingPaper !== currentSimple.printingPaper ||
    (currentSimple.printingPaper === 'custom' &&
      (prevS.customPaperSizeMm.width !== currentSimple.customPaperSizeMm.width ||
        prevS.customPaperSizeMm.height !== currentSimple.customPaperSizeMm.height))
  ) {
    reasons.push('Printing paper size');
  }

  if (prevS.sidedness !== currentSimple.sidedness) {
    reasons.push('Printing method (single/double-sided)');
  }

  if (
    prevA.orientation !== currentAdvanced.orientation ||
    prevA.cols !== currentAdvanced.cols ||
    prevA.rows !== currentAdvanced.rows ||
    prevA.readingOrder !== currentAdvanced.readingOrder ||
    JSON.stringify(prevA.customCellOrder) !== JSON.stringify(currentAdvanced.customCellOrder)
  ) {
    reasons.push('Grid layout or page ordering');
  }

  if (
    prevA.rotation !== currentAdvanced.rotation ||
    prevA.flipEdge !== currentAdvanced.flipEdge ||
    prevA.cutMarks !== currentAdvanced.cutMarks
  ) {
    reasons.push('Rotation, flip edge, or cut marks');
  }

  if (
    prevA.marginsMm.top !== currentAdvanced.marginsMm.top ||
    prevA.marginsMm.right !== currentAdvanced.marginsMm.right ||
    prevA.marginsMm.bottom !== currentAdvanced.marginsMm.bottom ||
    prevA.marginsMm.left !== currentAdvanced.marginsMm.left ||
    prevA.gutterXMm !== currentAdvanced.gutterXMm ||
    prevA.gutterYMm !== currentAdvanced.gutterYMm
  ) {
    reasons.push('Margins or gutters');
  }

  if (
    currentLogicalSequence !== undefined &&
    serializeLogicalSequence(snapshot.logicalSequence) !==
      serializeLogicalSequence(currentLogicalSequence)
  ) {
    reasons.push('Page order, blanks, or pre-imposition rotations');
  }

  return reasons;
}

export async function validateImposedPdf(
  pdfBytes: Uint8Array,
  plan: ComputedPlan
): Promise<PdfValidationReport> {
  const checks: ValidationCheckItem[] = [];
  const warnings: string[] = [];
  const errors: string[] = [];

  let outDoc: PDFDocument | null = null;
  let verifiedPageCount = 0;

  // 1. Output PDF can be opened
  try {
    outDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    verifiedPageCount = outDoc.getPageCount();
    checks.push({
      id: 'pdf-readable',
      label: 'Output PDF structure',
      status: 'ready',
      detail: `Opened cleanly (${verifiedPageCount} ${verifiedPageCount === 1 ? 'page' : 'pages'}).`,
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Generated PDF could not be parsed.';
    errors.push(`Output PDF cannot be opened (${msg}).`);
    checks.push({
      id: 'pdf-readable',
      label: 'Output PDF structure',
      status: 'error',
      detail: 'Generated file could not be opened as a valid PDF.',
    });
  }

  // 2. Output PDF page count matches generated metadata
  if (outDoc) {
    if (verifiedPageCount === plan.pdfSides) {
      checks.push({
        id: 'page-count-match',
        label: 'Output page count',
        status: 'ready',
        detail: `Matches plan metadata (${verifiedPageCount} PDF ${
          verifiedPageCount === 1 ? 'side' : 'sides'
        }).`,
      });
    } else {
      errors.push(
        `Output PDF has ${verifiedPageCount} pages, but layout metadata expects ${plan.pdfSides}.`
      );
      checks.push({
        id: 'page-count-match',
        label: 'Output page count',
        status: 'error',
        detail: `Mismatch: PDF has ${verifiedPageCount} pages vs ${plan.pdfSides} expected.`,
      });
    }
  }

  // 3, 4, 5. Every expected source page represented, no unintended duplication, none missing
  const pageOccurrences = new Map<number, number>();
  let countedBlankSlots = 0;

  for (const sheet of plan.sheets) {
    const sides = sheet.backCells
      ? [sheet.frontCells, sheet.backCells]
      : [sheet.frontCells];
    for (const cells of sides) {
      for (const cell of cells) {
        if (cell.sourcePageNumber === null) {
          countedBlankSlots++;
        } else {
          pageOccurrences.set(
            cell.sourcePageNumber,
            (pageOccurrences.get(cell.sourcePageNumber) ?? 0) + 1
          );
        }
      }
    }
  }

  const expectedPageCounts = new Map<number, number>();
  if (plan.logicalSequence && plan.logicalSequence.length > 0) {
    for (const entry of plan.logicalSequence) {
      if (entry.kind === 'source' && entry.sourcePageNumber !== null) {
        expectedPageCounts.set(
          entry.sourcePageNumber,
          (expectedPageCounts.get(entry.sourcePageNumber) ?? 0) + 1
        );
      }
    }
  } else {
    const expectedPages =
      plan.activeSourcePages ??
      Array.from({ length: plan.sourcePageCount }, (_, idx) => idx + 1);
    for (const p of expectedPages) {
      expectedPageCounts.set(p, (expectedPageCounts.get(p) ?? 0) + 1);
    }
  }

  const missingPages: number[] = [];
  const duplicatedPages: number[] = [];
  for (const [p, expectedQty] of expectedPageCounts.entries()) {
    const actualQty = pageOccurrences.get(p) ?? 0;
    if (actualQty < expectedQty) missingPages.push(p);
    if (actualQty > expectedQty) duplicatedPages.push(p);
  }
  for (const [pageNum] of pageOccurrences.entries()) {
    if (pageNum < 1 || pageNum > plan.sourcePageCount || !expectedPageCounts.has(pageNum)) {
      errors.push(`Unexpected or excluded source page ${pageNum} referenced.`);
    }
  }

  if (missingPages.length === 0 && duplicatedPages.length === 0) {
    checks.push({
      id: 'source-coverage',
      label: 'Source page completeness',
      status: 'ready',
      detail: `All ${plan.activeSourcePages?.length ?? expectedPageCounts.size} active source pages placed cleanly with zero missing or duplicate pages.`,
    });
  } else {
    if (missingPages.length > 0) {
      errors.push(
        `Missing source ${missingPages.length === 1 ? 'page' : 'pages'}: ${missingPages.join(', ')}.`
      );
    }
    if (duplicatedPages.length > 0) {
      errors.push(
        `Duplicate source ${duplicatedPages.length === 1 ? 'page' : 'pages'}: ${duplicatedPages.join(', ')}.`
      );
    }
    checks.push({
      id: 'source-coverage',
      label: 'Source page completeness',
      status: 'error',
      detail: `${missingPages.length} missing, ${duplicatedPages.length} duplicated.`,
    });
  }

  // 6. Physical sheet dimensions are correct
  if (outDoc && verifiedPageCount > 0) {
    const pages = outDoc.getPages();
    const badDimPages: number[] = [];
    pages.forEach((p, idx) => {
      const box = p.getMediaBox();
      if (
        Math.abs(box.width - plan.sheetWidthPt) > PT_TOLERANCE ||
        Math.abs(box.height - plan.sheetHeightPt) > PT_TOLERANCE
      ) {
        badDimPages.push(idx + 1);
      }
    });

    if (badDimPages.length === 0) {
      checks.push({
        id: 'sheet-dimensions',
        label: 'Physical sheet dimensions',
        status: 'ready',
        detail: `Every sheet matches ${plan.sheetWidthMm} × ${plan.sheetHeightMm} mm (${plan.sheetOrientation}).`,
      });
    } else {
      errors.push(
        `Output PDF page(s) ${badDimPages.join(', ')} do not match ${plan.sheetWidthMm} × ${plan.sheetHeightMm} mm.`
      );
      checks.push({
        id: 'sheet-dimensions',
        label: 'Physical sheet dimensions',
        status: 'error',
        detail: `Dimension mismatch on PDF page(s) ${badDimPages.join(', ')}.`,
      });
    }
  }

  // 7 & 8. Placement within boundaries + no overlap or clipping
  let outOfBoundsCount = 0;
  let overlapCount = 0;

  for (const sheet of plan.sheets) {
    const sides = sheet.backCells
      ? [sheet.frontCells, sheet.backCells]
      : [sheet.frontCells];

    for (const cells of sides) {
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        if (cell.sourcePageNumber === null) continue;

        const { x, y, width, height } = cell.placementPt;
        if (
          x < -BOUNDS_TOLERANCE ||
          y < -BOUNDS_TOLERANCE ||
          x + width > plan.sheetWidthPt + BOUNDS_TOLERANCE ||
          y + height > plan.sheetHeightPt + BOUNDS_TOLERANCE
        ) {
          outOfBoundsCount++;
        }

        for (let j = i + 1; j < cells.length; j++) {
          const other = cells[j];
          if (other.sourcePageNumber === null) continue;
          const b = other.placementPt;
          const ox = x < b.x + b.width - BOUNDS_TOLERANCE && x + width > b.x + BOUNDS_TOLERANCE;
          const oy = y < b.y + b.height - BOUNDS_TOLERANCE && y + height > b.y + BOUNDS_TOLERANCE;
          if (ox && oy) {
            overlapCount++;
          }
        }
      }
    }
  }

  if (outOfBoundsCount === 0 && overlapCount === 0) {
    checks.push({
      id: 'bounds-overlap',
      label: 'Placement bounds & overlap',
      status: 'ready',
      detail: 'All cells sit inside sheet margins with zero overlap or clipping.',
    });
  } else {
    if (outOfBoundsCount > 0) {
      errors.push(`${outOfBoundsCount} placed cell(s) extend outside sheet boundaries.`);
    }
    if (overlapCount > 0) {
      errors.push(`${overlapCount} cell pair(s) overlap on the same sheet side.`);
    }
    checks.push({
      id: 'bounds-overlap',
      label: 'Placement bounds & overlap',
      status: 'error',
      detail: `${outOfBoundsCount} out-of-bounds, ${overlapCount} overlapping.`,
    });
  }

  // 9. Front / back mapping completeness
  if (plan.duplexFlip !== 'none') {
    const incompleteBackSheets = plan.sheets.filter(
      (s) => !s.backCells || s.backCells.length !== s.frontCells.length
    );
    if (incompleteBackSheets.length === 0) {
      checks.push({
        id: 'duplex-mapping',
        label: 'Front & back duplex pairing',
        status: 'ready',
        detail: `All ${plan.physicalSheets} physical ${
          plan.physicalSheets === 1 ? 'sheet has' : 'sheets have'
        } paired front & back cells (${plan.printerInstructions.flipEdgeLabel}).`,
      });
    } else {
      errors.push(
        `Front/back duplex mapping is incomplete on sheet(s) ${incompleteBackSheets
          .map((s) => s.sheetNumber)
          .join(', ')}.`
      );
      checks.push({
        id: 'duplex-mapping',
        label: 'Front & back duplex pairing',
        status: 'error',
        detail: 'Missing back-side mapping cells.',
      });
    }
  } else {
    checks.push({
      id: 'duplex-mapping',
      label: 'Single-sided layout',
      status: 'ready',
      detail: `Single-sided output across ${plan.physicalSheets} ${
        plan.physicalSheets === 1 ? 'sheet' : 'sheets'
      }.`,
    });
  }

  // 10. Blank slots are intentional (trailing sheet padding + any user-inserted blanks)
  const expectedTotalNullSlots =
    plan.blankSlotCount + (plan.insertedBlankPageCount ?? 0);
  if (countedBlankSlots !== expectedTotalNullSlots) {
    errors.push(
      `Blank slot count mismatch: counted ${countedBlankSlots} blank slots vs ${expectedTotalNullSlots} expected.`
    );
    checks.push({
      id: 'blank-slots',
      label: 'Blank padding slots',
      status: 'error',
      detail: 'Blank slot count does not match sheet grid capacity.',
    });
  } else if (plan.blankSlotCount > 0) {
    const sheetsWithBlanks = plan.sheets.filter((s) => {
      const fBlank = s.frontCells.some((c) => c.sourcePageNumber === null);
      const bBlank = s.backCells?.some((c) => c.sourcePageNumber === null) ?? false;
      return fBlank || bBlank;
    }).length;
    const msg = `${sheetsWithBlanks === 1 ? 'One sheet contains' : `${sheetsWithBlanks} sheets contain`} ${plan.blankSlotCount} intentional blank ${
      plan.blankSlotCount === 1 ? 'position' : 'positions'
    } because ${plan.finalPageCount} ${
      plan.finalPageCount === 1 ? 'page does' : 'pages do'
    } not completely fill the ${plan.pagesPerSide}-per-side layout.`;
    warnings.push(msg);
    checks.push({
      id: 'blank-slots',
      label: 'Blank padding slots',
      status: 'warning',
      detail: msg,
    });
  } else {
    checks.push({
      id: 'blank-slots',
      label: 'Blank padding slots',
      status: 'ready',
      detail: 'Every sheet slot is filled — no blank padding needed.',
    });
  }

  let overallStatus: ValidationSeverity = 'ready';
  if (errors.length > 0) {
    overallStatus = 'error';
  } else if (warnings.length > 0) {
    overallStatus = 'warning';
  }

  const headline =
    overallStatus === 'ready'
      ? 'Ready to print'
      : overallStatus === 'warning'
      ? 'Warning — review recommended'
      : 'Error — generation needs correction';

  const summaryMessage =
    overallStatus === 'ready'
      ? `All ${checks.length} layout, placement, and PDF checks passed.`
      : overallStatus === 'warning'
      ? warnings[0]
      : errors[0];

  return {
    overallStatus,
    headline,
    summaryMessage,
    checks,
    warnings,
    errors,
    verifiedPageCount,
    validatedAtIso: new Date().toISOString(),
  };
}

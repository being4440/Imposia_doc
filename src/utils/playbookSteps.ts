import type { ComputedPlan } from '../types/imposition';
import { getStackIdentityStyle, type StackIdentityStyle } from './demoSamplePdf';

export interface PhysicalCutPiece {
  pieceId: string;
  sheetNumber: number;
  stackIndex: number;
  stackStyle: StackIdentityStyle;
  gridPositionLabel: string;
  frontPage: number | null;
  backPage: number | null;
  sortKey: number;
  displayLabel: string;
}

export interface StackInitialState {
  stackIndex: number;
  stackStyle: StackIdentityStyle;
  gridPositionLabel: string;
  piecesTopToBottom: PhysicalCutPiece[];
}

export interface PlaybookStep {
  stepNumber: number; // 0 = initial stacks, 1..M = pick & place, M+1 = final reveal
  kind: 'intro' | 'pick' | 'reveal';
  activePiece: PhysicalCutPiece | null;
  remainingInStacks: Record<number, PhysicalCutPiece[]>;
  assembledPile: PhysicalCutPiece[]; // top-to-bottom or reading order 1..end
  assembledReadingPages: number[];
  caption: string;
}

export interface PlaybookSequence {
  stackCount: number;
  stacks: StackInitialState[];
  pickCount: number;
  steps: PlaybookStep[];
  finalReadingOrder: number[];
}

/**
 * Pure mapping-driven Paper Playbook step sequence builder.
 * Zero hardcoded stack counts or page numbers: consumes ComputedPlan directly
 * so any 2-up, 4-up, 6-up, single-sided, or duplex configuration animates accurately.
 */
export function buildPlaybookSequence(plan: ComputedPlan): PlaybookSequence {
  const stackCount = plan.stackPiles.length;

  const stacks: StackInitialState[] = plan.stackPiles.map((pile, stackIdx) => {
    const stackStyle = getStackIdentityStyle(stackIdx);
    const piecesTopToBottom: PhysicalCutPiece[] = [];

    pile.pagesInStack.forEach((entry) => {
      if (entry.frontPage === null && entry.backPage === null) {
        return;
      }
      const sortKey = entry.frontPage ?? entry.backPage ?? Number.MAX_SAFE_INTEGER;
      const paddedFront =
        entry.frontPage !== null ? String(entry.frontPage).padStart(2, '0') : '—';
      const paddedBack =
        entry.backPage !== null ? String(entry.backPage).padStart(2, '0') : null;

      const displayLabel =
        plan.duplexFlip !== 'none'
          ? `p.${paddedFront}/${paddedBack ?? 'Blank'}`
          : `p.${paddedFront}`;

      piecesTopToBottom.push({
        pieceId: `s${entry.sheetNumber}-k${stackIdx}`,
        sheetNumber: entry.sheetNumber,
        stackIndex: stackIdx,
        stackStyle,
        gridPositionLabel: pile.gridPositionLabel,
        frontPage: entry.frontPage,
        backPage: entry.backPage,
        sortKey,
        displayLabel,
      });
    });

    return {
      stackIndex: stackIdx,
      stackStyle,
      gridPositionLabel: pile.gridPositionLabel,
      piecesTopToBottom,
    };
  });

  // Sort all physical pieces into exact reading order by their lowest/front page number
  const allPiecesOrdered = stacks
    .flatMap((s) => s.piecesTopToBottom)
    .sort((a, b) => a.sortKey - b.sortKey);

  const finalReadingOrder: number[] = [];
  allPiecesOrdered.forEach((piece) => {
    if (piece.frontPage !== null) finalReadingOrder.push(piece.frontPage);
    if (piece.backPage !== null) finalReadingOrder.push(piece.backPage);
  });

  const makeInitialMap = (): Record<number, PhysicalCutPiece[]> => {
    const rec: Record<number, PhysicalCutPiece[]> = {};
    stacks.forEach((s) => {
      rec[s.stackIndex] = [...s.piecesTopToBottom];
    });
    return rec;
  };

  const steps: PlaybookStep[] = [];
  let currentMap = makeInitialMap();
  const assembled: PhysicalCutPiece[] = [];

  const getAssembledPages = (list: PhysicalCutPiece[]): number[] => {
    const pages: number[] = [];
    list.forEach((p) => {
      if (p.frontPage !== null) pages.push(p.frontPage);
      if (p.backPage !== null) pages.push(p.backPage);
    });
    return pages;
  };

  // Step 0: Initial state after cutting
  steps.push({
    stepNumber: 0,
    kind: 'intro',
    activePiece: null,
    remainingInStacks: makeInitialMap(),
    assembledPile: [],
    assembledReadingPages: [],
    caption: `After cutting ${plan.physicalSheets} ${
      plan.physicalSheets === 1 ? 'sheet' : 'sheets'
    }, you have ${stackCount} separated ${stackCount === 1 ? 'stack' : 'stacks'} side-by-side.`,
  });

  // Step 1..N: Hand picks top matching piece from the next stack in reading order
  allPiecesOrdered.forEach((piece, idx) => {
    const nextMap: Record<number, PhysicalCutPiece[]> = {};
    Object.keys(currentMap).forEach((key) => {
      const k = Number(key);
      nextMap[k] =
        k === piece.stackIndex
          ? currentMap[k].filter((p) => p.pieceId !== piece.pieceId)
          : [...currentMap[k]];
    });

    assembled.push(piece);
    currentMap = nextMap;

    const pagePhrase =
      piece.backPage !== null
        ? `Pages ${String(piece.frontPage ?? '—').padStart(2, '0')} & ${String(
            piece.backPage
          ).padStart(2, '0')}`
        : `Page ${String(piece.frontPage ?? '—').padStart(2, '0')}`;

    steps.push({
      stepNumber: idx + 1,
      kind: 'pick',
      activePiece: piece,
      remainingInStacks: nextMap,
      assembledPile: [...assembled],
      assembledReadingPages: getAssembledPages(assembled),
      caption: `Hand lifts ${pagePhrase} from ${piece.stackStyle.label} (${piece.gridPositionLabel}) onto the combined pile.`,
    });
  });

  // Final reveal step: Finished combined pile opens in sequential order 1 -> end
  steps.push({
    stepNumber: allPiecesOrdered.length + 1,
    kind: 'reveal',
    activePiece: null,
    remainingInStacks: currentMap,
    assembledPile: [...assembled],
    assembledReadingPages: finalReadingOrder,
    caption: `Complete! Flipping through the combined pile reveals Pages ${String(
      finalReadingOrder[0] ?? 1
    ).padStart(2, '0')} → ${String(
      finalReadingOrder[finalReadingOrder.length - 1] ?? plan.finalPageCount
    ).padStart(2, '0')} in exact reading order.`,
  });

  return {
    stackCount,
    stacks,
    pickCount: allPiecesOrdered.length,
    steps,
    finalReadingOrder,
  };
}

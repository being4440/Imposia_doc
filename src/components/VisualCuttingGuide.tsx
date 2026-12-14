import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  BookOpenCheck,
  FlipHorizontal2,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Scissors,
} from 'lucide-react';
import type { ComputedPlan, UploadedPdfInfo } from '../types/imposition';
import {
  type PdfPreviewSession,
  createPdfPreviewSession,
} from '../services/pdfService';

interface VisualCuttingGuideProps {
  plan: ComputedPlan;
  pdfInfo: UploadedPdfInfo;
}

type GuideStage = 0 | 1 | 2 | 3;

const STAGE_INFO: Array<{
  stage: GuideStage;
  title: string;
  subtitle: string;
}> = [
  {
    stage: 0,
    title: '1. Full Printed Sheet',
    subtitle: 'Stack your printed sheets neatly face-up in order (Sheet 1 on top).',
  },
  {
    stage: 1,
    title: '2. Cut Along Dotted Lines',
    subtitle: 'Make straight cuts through the whole stack using scissors or a paper trimmer.',
  },
  {
    stage: 2,
    title: '3. Separated Pieces & Front/Back Check',
    subtitle: 'Each cut pile holds consecutive pages front and back.',
  },
  {
    stage: 3,
    title: '4. Stack & Bind in Final Order',
    subtitle: 'Place Pile A on top of Pile B (and so on) so every page runs 1 to end.',
  },
];

export const VisualCuttingGuide: React.FC<VisualCuttingGuideProps> = ({
  plan,
  pdfInfo,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [stage, setStage] = useState<GuideStage>(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedSheetIdx, setSelectedSheetIdx] = useState(0);
  const [showBackSide, setShowBackSide] = useState(false);
  const [lazyThumbs, setLazyThumbs] = useState<Record<number, string>>({});

  const safeSheetIdx = Math.min(selectedSheetIdx, Math.max(0, plan.sheets.length - 1));
  const activeSheet = plan.sheets[safeSheetIdx];
  const hasBackSide = Boolean(activeSheet?.backCells);

  // Stop cutting animation if user scrolls away or unmounts
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.every((e) => !e.isIntersecting)) {
          setIsPlaying(false);
        }
      },
      { threshold: 0.05 }
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      setIsPlaying(false);
    };
  }, []);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setStage((prev) => ((prev + 1) % 4) as GuideStage);
    }, 2600);
    return () => window.clearInterval(timer);
  }, [isPlaying]);

  const sheetAspect = plan.sheetWidthMm / plan.sheetHeightMm;
  const activeCells =
    showBackSide && activeSheet?.backCells
      ? activeSheet.backCells
      : activeSheet?.frontCells ?? [];

  // Lazily render only thumbnails needed for the active sheet when not already present
  useEffect(() => {
    if (pdfInfo.thumbnails.length > 0 || !pdfInfo.bytes || activeCells.length === 0) {
      return;
    }
    let cancelled = false;
    let session: PdfPreviewSession | null = null;

    const loadActiveThumbs = async () => {
      try {
        session = await createPdfPreviewSession(pdfInfo.bytes);
        for (const cell of activeCells) {
          if (cancelled || !cell.sourcePageNumber) continue;
          const url = await session.renderPageToDataUrl(cell.sourcePageNumber, 180);
          if (!cancelled && url) {
            setLazyThumbs((prev) => ({ ...prev, [cell.sourcePageNumber!]: url }));
          }
        }
      } catch {
        // Fallback to clean page number tiles
      } finally {
        if (session) {
          await session.destroy().catch(() => undefined);
        }
      }
    };

    loadActiveThumbs();
    return () => {
      cancelled = true;
    };
  }, [pdfInfo.bytes, pdfInfo.thumbnails.length, safeSheetIdx, showBackSide]);

  // Map front cell -> corresponding back page for any piece
  const getBackPageForSlot = (slotIndex: number): number | null => {
    if (!activeSheet?.backCells) return null;
    const match = activeSheet.backCells.find((c) => c.slotIndex === slotIndex);
    return match?.sourcePageNumber ?? null;
  };

  const getFrontPageForSlot = (slotIndex: number): number | null => {
    const match = activeSheet?.frontCells.find((c) => c.slotIndex === slotIndex);
    return match?.sourcePageNumber ?? null;
  };

  return (
    <div ref={rootRef} className="space-y-6">
      {/* Stage Stepper + Playback Controls */}
      <div className="flex flex-col gap-4 rounded-xl border border-[#DCEAF5] bg-[#F8FBFE] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          {STAGE_INFO.map((item) => {
            const active = stage === item.stage;
            return (
              <button
                key={item.stage}
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setStage(item.stage);
                }}
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors text-left cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#0284C7] text-white'
                    : 'bg-white text-[#47647E] border border-[#DCEAF5] hover:border-[#7DD3FC] hover:text-[#0F2438]'
                }`}
              >
                {item.title}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBDCEB] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F2438] hover:bg-[#F0F7FC] cursor-pointer whitespace-nowrap"
          >
            {isPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5 text-[#0284C7]" />
                Pause Animation
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 text-[#0284C7]" />
                Animate All Steps
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setStage(0);
            }}
            aria-label="Restart cutting guide"
            className="inline-flex items-center justify-center rounded-lg border border-[#CBDCEB] bg-white p-2 text-[#47647E] hover:bg-[#F0F7FC] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Main Visual Stage */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Interactive Animated Paper Stage */}
        <div className="lg:col-span-7 rounded-2xl border border-[#DCEAF5] bg-[#F1F7FC] p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="font-display text-base font-bold text-[#0F2438]">
                {STAGE_INFO[stage].title}
              </h4>
              <p className="text-xs text-[#47647E] mt-0.5">
                {STAGE_INFO[stage].subtitle}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {plan.sheets.length > 1 && (
                <select
                  aria-label="Inspect sheet number"
                  value={safeSheetIdx}
                  onChange={(e) => setSelectedSheetIdx(Number(e.target.value))}
                  className="rounded-lg border border-[#CBDCEB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F2438]"
                >
                  {plan.sheets.map((s, idx) => (
                    <option key={s.sheetNumber} value={idx}>
                      Sheet {s.sheetNumber} of {plan.sheets.length}
                    </option>
                  ))}
                </select>
              )}

              {hasBackSide && stage < 3 && (
                <button
                  type="button"
                  onClick={() => setShowBackSide((b) => !b)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    showBackSide
                      ? 'border-[#0284C7] bg-[#E0F2FE] text-[#0C4A6E]'
                      : 'border-[#CBDCEB] bg-white text-[#334E68] hover:bg-[#F8FBFE]'
                  }`}
                >
                  <FlipHorizontal2 className="h-3.5 w-3.5" />
                  {showBackSide ? 'Viewing Back Side' : 'Viewing Front Side'}
                </button>
              )}
            </div>
          </div>

          {/* Stages 0, 1, 2: Sheet -> Cut -> Separated Pieces */}
          {stage < 3 ? (
            <div className="flex flex-col items-center justify-center py-4">
              <div
                className="relative w-full max-w-[440px]"
                style={{ aspectRatio: `${sheetAspect}` }}
              >
                {/* Sheet container */}
                <div
                  className={`grid h-full w-full transition-all duration-500 ${
                    stage === 2 ? 'gap-3.5 sm:gap-4' : 'gap-0 rounded-md border border-[#94B3CE] bg-white shadow-sm'
                  }`}
                  style={{
                    gridTemplateColumns: `repeat(${plan.cols}, minmax(0, 1fr))`,
                    gridTemplateRows: `repeat(${plan.rows}, minmax(0, 1fr))`,
                  }}
                >
                  {activeCells.map((cell) => {
                    const thumb =
                      (cell.sourcePageNumber &&
                        (pdfInfo.thumbnails[cell.sourcePageNumber - 1] ||
                          lazyThumbs[cell.sourcePageNumber])) ||
                      undefined;
                    const frontNum = getFrontPageForSlot(cell.slotIndex);
                    const backNum = getBackPageForSlot(cell.slotIndex);

                    return (
                      <motion.div
                        key={`${cell.row}-${cell.col}-${showBackSide ? 'b' : 'f'}`}
                        layout
                        animate={{
                          scale: stage === 2 ? 0.96 : 1,
                        }}
                        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                        className={`relative flex flex-col items-center justify-center overflow-hidden bg-white p-2 ${
                          stage === 2
                            ? 'rounded-lg border border-[#7DD3FC] shadow-md'
                            : 'border border-[#E2EEF7]'
                        }`}
                      >
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={`Page ${cell.sourcePageNumber}`}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-contain opacity-85"
                            style={{
                              transform:
                                (cell.extraRotationCW ?? 0) - cell.rotationDeg !== 0
                                  ? `rotate(${(cell.extraRotationCW ?? 0) - cell.rotationDeg}deg)`
                                  : undefined,
                            }}
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center bg-[#F8FBFE] text-xs text-[#8CA3B8]">
                            {cell.sourcePageNumber
                              ? `Page ${cell.sourcePageNumber}`
                              : cell.isUserInsertedBlank
                              ? 'Added Blank'
                              : 'Blank'}
                          </div>
                        )}

                        {/* Clear Front/Back Badge Overlay */}
                        <div className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-between gap-1 rounded bg-[#0F2438]/88 px-2 py-1 text-[10px] text-white backdrop-blur-xs">
                          <span className="font-semibold">
                            {cell.pieceLabel.replace('Piece ', 'Stack ')}
                          </span>
                          <span className="font-mono tabular-nums">
                            {hasBackSide
                              ? `F:${frontNum ?? '—'} / B:${backNum ?? '—'}`
                              : `Page ${frontNum ?? '—'}`}
                          </span>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>

                {/* Stage 1 & 0: Cut lines + Animated Scissors */}
                {stage <= 1 &&
                  plan.cuttingLines.map((line, idx) =>
                    line.axis === 'vertical' ? (
                      <div
                        key={`v-${idx}`}
                        className="pointer-events-none absolute top-0 bottom-0"
                        style={{ left: `${line.percent}%` }}
                      >
                        <div className="h-full border-l-2 border-dashed border-[#0284C7]" />
                        {stage === 1 && isPlaying && (
                          <motion.div
                            initial={{ top: '-6%' }}
                            animate={{ top: ['0%', '96%', '0%'] }}
                            transition={{
                              duration: 2.2,
                              repeat: Infinity,
                              ease: 'easeInOut',
                              delay: idx * 0.35,
                            }}
                            className="absolute -left-3.5 flex h-7 w-7 items-center justify-center rounded-full bg-[#0284C7] text-white shadow"
                          >
                            <Scissors className="h-3.5 w-3.5 rotate-90" />
                          </motion.div>
                        )}
                      </div>
                    ) : (
                      <div
                        key={`h-${idx}`}
                        className="pointer-events-none absolute left-0 right-0"
                        style={{ top: `${line.percent}%` }}
                      >
                        <div className="w-full border-t-2 border-dashed border-[#0284C7]" />
                        {stage === 1 && isPlaying && (
                          <motion.div
                            initial={{ left: '-6%' }}
                            animate={{ left: ['0%', '94%', '0%'] }}
                            transition={{
                              duration: 2.2,
                              repeat: Infinity,
                              ease: 'easeInOut',
                              delay: idx * 0.35,
                            }}
                            className="absolute -top-3.5 flex h-7 w-7 items-center justify-center rounded-full bg-[#0284C7] text-white shadow"
                          >
                            <Scissors className="h-3.5 w-3.5" />
                          </motion.div>
                        )}
                      </div>
                    )
                  )}
              </div>

              {plan.cuttingLines.length === 0 && (
                <p className="mt-3 text-xs font-medium text-[#47647E]">
                  Your selected page size fills the entire sheet — no cuts needed.
                </p>
              )}
            </div>
          ) : (
            /* Stage 3: Visual Stacking & Binding Sequence */
            <div className="py-3 space-y-5">
              {plan.readingOrder !== 'cut-and-stack' && plan.physicalSheets > 1 ? (
                <div className="space-y-3">
                  {plan.sheets.map((sheet) => {
                    const sheetPieces = plan.stackPiles
                      .map((pile) => {
                        const match = pile.pagesInStack.find(
                          (p) => p.sheetNumber === sheet.sheetNumber
                        );
                        if (!match || (match.frontPage === null && match.backPage === null)) {
                          return null;
                        }
                        const pairLabel =
                          hasBackSide
                            ? `Pages ${match.frontPage ?? '—'}/${match.backPage ?? 'Blank'}`
                            : `Page ${match.frontPage ?? '—'}`;
                        return { pile, pairLabel };
                      })
                      .filter(Boolean) as Array<{
                      pile: (typeof plan.stackPiles)[number];
                      pairLabel: string;
                    }>;

                    return (
                      <div
                        key={sheet.sheetNumber}
                        className="rounded-xl border border-[#DCEAF5] bg-white/75 p-3"
                      >
                        <div className="mb-2 text-center font-mono text-[11px] font-bold text-[#0284C7] uppercase tracking-wide">
                          Sheet {sheet.sheetNumber} Pile
                        </div>
                        <div className="flex flex-wrap items-center justify-center gap-3">
                          {sheetPieces.map(({ pile, pairLabel }, idx) => (
                            <motion.div
                              key={`${sheet.sheetNumber}-${pile.pieceIndex}`}
                              initial={{ opacity: 0, y: 10 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: idx * 0.08 }}
                              className="flex items-center gap-2"
                            >
                              <div className="w-32 rounded-xl border border-[#7DD3FC] bg-white p-2.5 text-center shadow-sm">
                                <div className="font-mono text-[11px] font-semibold text-[#0284C7] tabular-nums">
                                  Step {idx + 1}
                                </div>
                                <div className="font-display text-sm font-bold text-[#0F2438] mt-0.5">
                                  {pile.pieceLabel}
                                </div>
                                <div className="text-[11px] text-[#5B7690]">
                                  {pile.gridPositionLabel}
                                </div>
                                <div className="mt-1.5 rounded bg-[#EEF6FC] px-2 py-1 font-mono text-xs font-semibold text-[#0C4A6E] tabular-nums">
                                  {pairLabel}
                                </div>
                              </div>
                              {idx < sheetPieces.length - 1 && (
                                <span className="text-xs font-semibold text-[#0284C7]">
                                  on top of
                                </span>
                              )}
                            </motion.div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                  <div className="text-center text-xs font-semibold text-[#0284C7]">
                    Then place Sheet 1 Pile on top of Sheet 2 Pile{plan.physicalSheets > 2 ? ' (and so on)' : ''}
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-center gap-3">
                  {plan.stackPiles.map((pile, idx) => (
                    <motion.div
                      key={pile.pieceIndex}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.12 }}
                      className="flex items-center gap-2"
                    >
                      <div className="w-32 rounded-xl border border-[#7DD3FC] bg-white p-3 text-center shadow-sm">
                        <div className="font-mono text-[11px] font-semibold text-[#0284C7] tabular-nums">
                          Step {idx + 1}
                        </div>
                        <div className="font-display text-sm font-bold text-[#0F2438] mt-0.5">
                          {pile.pieceLabel}
                        </div>
                        <div className="text-[11px] text-[#5B7690]">
                          From {pile.gridPositionLabel}
                        </div>
                        <div className="mt-2 rounded bg-[#EEF6FC] px-2 py-1 font-mono text-xs font-semibold text-[#0C4A6E] tabular-nums">
                          {pile.pageRangeText}
                        </div>
                      </div>
                      {idx < plan.stackPiles.length - 1 && (
                        <span className="text-xs font-semibold text-[#0284C7]">on top of</span>
                      )}
                    </motion.div>
                  ))}
                </div>
              )}

              {/* Finished Bound Booklet Graphic */}
              <div className="mx-auto max-w-md rounded-xl border border-[#B8D7EC] bg-white p-4 flex items-center gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#0284C7] text-white">
                  <BookOpenCheck className="h-6 w-6" />
                </div>
                <div>
                  <div className="font-display text-sm font-bold text-[#0F2438]">
                    Final Binding Sequence: Pages 1 → {plan.finalPageCount}
                  </div>
                  <p className="text-xs text-[#47647E] mt-0.5">
                    {plan.collationInstructions}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Every Piece Front/Back Table + Exact Cutting & Stacking Sequence */}
        <div className="lg:col-span-5 space-y-5">
          {/* Exact Cutting Steps */}
          <div className="rounded-xl border border-[#DCEAF5] bg-white p-5">
            <h4 className="font-display text-sm font-bold text-[#0F2438] flex items-center gap-2">
              <Scissors className="h-4 w-4 text-[#0284C7]" />
              Cutting Sequence ({plan.cuttingLines.length}{' '}
              {plan.cuttingLines.length === 1 ? 'cut' : 'cuts'})
            </h4>
            {plan.cuttingLines.length === 0 ? (
              <p className="mt-2 text-xs text-[#47647E]">
                No cutting needed — each sheet holds one finished page.
              </p>
            ) : (
              <ol className="mt-3 space-y-2 text-xs text-[#334E68]">
                {plan.cuttingLines.map((cut) => (
                  <li key={cut.orderIndex} className="flex items-start gap-2.5">
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#E0F2FE] font-mono text-[11px] font-bold text-[#0284C7] tabular-nums">
                      {cut.orderIndex}
                    </span>
                    <span className="pt-0.5 leading-relaxed">{cut.label}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>

          {/* Front & Back Page Map for Every Cut Piece */}
          <div className="rounded-xl border border-[#DCEAF5] bg-white p-5">
            <h4 className="font-display text-sm font-bold text-[#0F2438] flex items-center gap-2">
              <Layers className="h-4 w-4 text-[#0284C7]" />
              Every Cut Piece (Front, Back &amp; Stack Order)
            </h4>
            <p className="mt-1 text-xs text-[#47647E]">
              Showing Sheet {activeSheet?.sheetNumber ?? 1} front &amp; back numbers plus full stack order:
            </p>

            <div className="mt-3 divide-y divide-[#E8F1F8]">
              {plan.stackPiles.map((pile, idx) => {
                const onThisSheet = pile.pagesInStack.find(
                  (p) => p.sheetNumber === (activeSheet?.sheetNumber ?? 1)
                );
                return (
                  <div
                    key={pile.pieceIndex}
                    className="flex items-center justify-between gap-3 py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-[#0F2438]">
                        {idx + 1}. {pile.pieceLabel}{' '}
                        <span className="font-normal text-[#5B7690]">
                          ({pile.gridPositionLabel})
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-[#47647E] tabular-nums">
                        Sheet {activeSheet?.sheetNumber ?? 1}: Front{' '}
                        {onThisSheet?.frontPage ?? 'Blank'}
                        {hasBackSide && ` · Back ${onThisSheet?.backPage ?? 'Blank'}`}
                      </div>
                    </div>
                    <div className="shrink-0 font-mono text-xs font-semibold text-[#0284C7] tabular-nums">
                      {pile.pageRangeText}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

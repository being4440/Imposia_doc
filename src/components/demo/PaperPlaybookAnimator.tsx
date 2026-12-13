import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  BookOpenCheck,
  ChevronLeft,
  ChevronRight,
  Layers,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import type { ComputedPlan } from '../../types/imposition';
import { getDemoPageStyle } from '../../utils/demoSamplePdf';
import { buildPlaybookSequence } from '../../utils/playbookSteps';

interface PaperPlaybookAnimatorProps {
  plan: ComputedPlan;
  useEducationalPalette?: boolean;
}

const HandPointerSvg: React.FC = () => (
  <svg
    viewBox="0 0 36 36"
    fill="none"
    className="h-7 w-7 drop-shadow-sm"
    aria-hidden="true"
  >
    <path
      d="M15.5 6.5a2 2 0 0 1 4 0v9h1.2a2 2 0 0 1 2 2v.4h1.1a2 2 0 0 1 2 2v.6h1a2 2 0 0 1 2 2v4.8c0 4-3.1 6.7-7.1 6.7h-4.9c-2.6 0-5-1.4-6.3-3.6l-3.4-5.7a2 2 0 0 1 3.4-2.1l2.1 3.2V6.5z"
      fill="#FDE68A"
      stroke="#102D46"
      strokeWidth="2"
      strokeLinejoin="round"
    />
  </svg>
);

export const PaperPlaybookAnimator: React.FC<PaperPlaybookAnimatorProps> = ({
  plan,
  useEducationalPalette = true,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sequence = useMemo(() => buildPlaybookSequence(plan), [plan]);
  const maxStepIndex = Math.max(0, sequence.steps.length - 1);

  // Do not mount or start animation until user explicitly clicks Start Animation
  const [hasStarted, setHasStarted] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  // Reset cleanly whenever the underlying imposition plan changes
  useEffect(() => {
    setHasStarted(false);
    setStepIndex(0);
    setIsPlaying(false);
  }, [plan]);

  // Pause animation automatically if the user scrolls away from this section
  useEffect(() => {
    const el = containerRef.current;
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
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!hasStarted || !isPlaying) return;
    if (stepIndex >= maxStepIndex) {
      setIsPlaying(false);
      return;
    }

    const timer = window.setTimeout(() => {
      setStepIndex((prev) => Math.min(maxStepIndex, prev + 1));
    }, 1550);

    return () => window.clearTimeout(timer);
  }, [hasStarted, isPlaying, stepIndex, maxStepIndex]);

  const currentStep = sequence.steps[Math.min(stepIndex, maxStepIndex)] ?? sequence.steps[0];
  const activePiece = currentStep.activePiece;

  const handleStartAnimation = () => {
    setHasStarted(true);
    setStepIndex(0);
    setIsPlaying(true);
  };

  const handleReplay = () => {
    setHasStarted(true);
    setStepIndex(0);
    setIsPlaying(true);
  };

  const activePageText = activePiece
    ? activePiece.backPage !== null
      ? `Pages ${String(activePiece.frontPage ?? '—').padStart(2, '0')} / ${String(
          activePiece.backPage
        ).padStart(2, '0')}`
      : `Page ${String(activePiece.frontPage ?? '—').padStart(2, '0')}`
    : currentStep.kind === 'reveal'
    ? `Pages ${String(sequence.finalReadingOrder[0] ?? 1).padStart(2, '0')} → ${String(
        sequence.finalReadingOrder[sequence.finalReadingOrder.length - 1] ??
          plan.finalPageCount
      ).padStart(2, '0')}`
    : 'Ready';

  return (
    <div
      ref={containerRef}
      className="rounded-2xl border border-[#D4E4F2] bg-white p-5 sm:p-6 space-y-5"
    >
      {/* Header + Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E6F0F8] pb-4">
        <div>
          <span className="text-xs font-semibold tracking-wide text-[#176B91]">
            Paper Playbook · Mapping-Driven Stack Merging
          </span>
          <h3 className="font-display text-lg font-bold text-[#102D46]">
            How {sequence.stackCount} Cut {sequence.stackCount === 1 ? 'Stack' : 'Stacks'} Merge Into
            Reading Order
          </h3>
        </div>

        {hasStarted && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={stepIndex <= 0}
              onClick={() => {
                setIsPlaying(false);
                setStepIndex((s) => Math.max(0, s - 1));
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[#CBDCEB] bg-[#F5FAFD] px-3 py-2 text-xs font-semibold text-[#102D46] hover:border-[#35A9C8] disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Prev Step</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (stepIndex >= maxStepIndex) {
                  handleReplay();
                } else {
                  setIsPlaying((p) => !p);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#176B91] px-4 py-2 text-xs font-bold text-white hover:bg-[#102D46] cursor-pointer whitespace-nowrap"
            >
              {isPlaying ? (
                <>
                  <Pause className="h-3.5 w-3.5" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  <span>{stepIndex >= maxStepIndex ? 'Play Again' : 'Play'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={stepIndex >= maxStepIndex}
              onClick={() => {
                setIsPlaying(false);
                setStepIndex((s) => Math.min(maxStepIndex, s + 1));
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[#CBDCEB] bg-[#F5FAFD] px-3 py-2 text-xs font-semibold text-[#102D46] hover:border-[#35A9C8] disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <span>Next Step</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={handleReplay}
              className="inline-flex items-center gap-1 rounded-lg border border-[#CBDCEB] bg-white px-3 py-2 text-xs font-semibold text-[#47647E] hover:text-[#102D46] cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Replay</span>
            </button>
          </div>
        )}
      </div>

      {/* On-Demand Gate: Animations load and start ONLY when user clicks Start */}
      {!hasStarted ? (
        <div className="rounded-2xl border border-[#DCEAF5] bg-[#F5FAFD] p-6 sm:p-8 flex flex-col items-center text-center space-y-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#E0F2FE] text-[#176B91]">
            <Layers className="h-6 w-6" />
          </div>
          <div className="max-w-lg space-y-1.5">
            <h4 className="font-display text-base font-bold text-[#102D46]">
              Ready to animate {sequence.pickCount} cut pieces across {sequence.stackCount}{' '}
              {sequence.stackCount === 1 ? 'stack' : 'stacks'}
            </h4>
            <p className="text-xs leading-relaxed text-[#47647E]">
              Watch a step-by-step hand animation pick each cut piece from Stack{' '}
              {sequence.stacks.map((s) => s.stackStyle.letter).join(', ')} and combine them into
              pages {String(sequence.finalReadingOrder[0] ?? 1).padStart(2, '0')} →{' '}
              {String(
                sequence.finalReadingOrder[sequence.finalReadingOrder.length - 1] ??
                  plan.finalPageCount
              ).padStart(2, '0')}
              .
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleStartAnimation}
              className="inline-flex items-center gap-2 rounded-xl bg-[#176B91] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#102D46] cursor-pointer whitespace-nowrap"
            >
              <Play className="h-4 w-4" />
              <span>Start Playbook Animation</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setHasStarted(true);
                setIsPlaying(false);
                setStepIndex(1);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBDCEB] bg-white px-4 py-2.5 text-xs font-semibold text-[#102D46] hover:border-[#35A9C8] cursor-pointer whitespace-nowrap"
            >
              <span>Step Manually</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Live Step Readout Strip (unboxed tabular figures) */}
          <dl className="grid grid-cols-1 gap-3 border-b border-[#EEF5FB] pb-4 text-xs sm:grid-cols-4">
            <div>
              <dt className="text-[#5B7690]">Step counter</dt>
              <dd className="mt-0.5 font-mono text-sm font-bold text-[#102D46] tabular-nums">
                Step {stepIndex} of {maxStepIndex}
              </dd>
            </div>
            <div>
              <dt className="text-[#5B7690]">Current stack</dt>
              <dd className="mt-0.5 font-semibold text-[#102D46]">
                {activePiece
                  ? `${activePiece.stackStyle.label} (${activePiece.gridPositionLabel})`
                  : currentStep.kind === 'reveal'
                  ? 'All stacks merged'
                  : `${sequence.stackCount} cut stacks ready`}
              </dd>
            </div>
            <div>
              <dt className="text-[#5B7690]">Current page</dt>
              <dd className="mt-0.5 font-mono text-sm font-bold text-[#176B91] tabular-nums">
                {activePageText}
              </dd>
            </div>
            <div>
              <dt className="text-[#5B7690]">Assembled count</dt>
              <dd className="mt-0.5 font-mono text-sm font-bold text-[#102D46] tabular-nums">
                {currentStep.assembledReadingPages.length} / {sequence.finalReadingOrder.length} pages
              </dd>
            </div>
          </dl>

          {/* Interactive Animation Stage */}
          <div className="rounded-2xl border border-[#DCEAF5] bg-[#F5FAFD] p-5 space-y-5">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
              {/* Left 7 cols: Source Cut Stacks A..N positioned side-by-side */}
              <div className="lg:col-span-7 flex flex-col justify-between rounded-xl border border-[#DCEAF5] bg-white p-4">
                <div className="mb-3 flex items-center justify-between text-xs">
                  <span className="font-display font-bold text-[#102D46] flex items-center gap-1.5">
                    <Layers className="h-4 w-4 text-[#176B91]" />
                    Cut Stacks ({sequence.stackCount})
                  </span>
                  <span className="text-[#5B7690]">Border = Grid Stack · Fill = Page</span>
                </div>

                <div
                  className="grid gap-3 my-auto"
                  style={{
                    gridTemplateColumns: `repeat(${Math.min(
                      sequence.stackCount,
                      sequence.stackCount <= 2 ? 2 : sequence.stackCount <= 4 ? 4 : 3
                    )}, minmax(0, 1fr))`,
                  }}
                >
                  {sequence.stacks.map((stack) => {
                    const remaining =
                      currentStep.remainingInStacks[stack.stackIndex] ?? [];
                    const isActiveStack =
                      activePiece?.stackIndex === stack.stackIndex;
                    const topPiece = remaining[0];
                    const topStyle = topPiece?.frontPage
                      ? getDemoPageStyle(topPiece.frontPage)
                      : null;

                    return (
                      <div
                        key={stack.stackIndex}
                        className={`relative flex flex-col items-center rounded-xl p-2.5 transition-all ${
                          isActiveStack
                            ? 'bg-[#EFF8FC] ring-2 ring-[#176B91]/30'
                            : 'bg-[#F8FBFE]'
                        }`}
                      >
                        {isActiveStack && activePiece && (
                          <motion.div
                            key={`hand-${stepIndex}-${stack.stackIndex}`}
                            initial={{ opacity: 0, y: -14, x: 0 }}
                            animate={{
                              opacity: [0, 1, 1, 0.9],
                              y: [-14, -4, -18, -22],
                              x: [0, 0, 14, 28],
                            }}
                            transition={{ duration: 1.05, ease: [0.16, 1, 0.3, 1] }}
                            className="pointer-events-none absolute -top-3 right-1 z-30 flex items-center gap-1"
                          >
                            <HandPointerSvg />
                          </motion.div>
                        )}

                        <div className="mb-2 text-center">
                          <div
                            className="font-display text-xs font-bold"
                            style={{ color: stack.stackStyle.textHex }}
                          >
                            {stack.stackStyle.label}
                          </div>
                          <div className="text-[10px] text-[#5B7690]">
                            {stack.gridPositionLabel}
                          </div>
                        </div>

                        <div className="relative h-24 w-full max-w-[112px] flex items-center justify-center">
                          {remaining.length === 0 && !isActiveStack ? (
                            <div className="flex h-20 w-16 items-center justify-center rounded-lg border border-dashed border-[#CBDCEB] text-[10px] text-[#8CA3B8]">
                              Empty
                            </div>
                          ) : (
                            <>
                              {remaining.slice(1, 4).map((_, depthIdx) => (
                                <div
                                  key={depthIdx}
                                  style={{
                                    borderColor: stack.stackStyle.borderColorHex,
                                    borderStyle: stack.stackStyle.borderStyle,
                                    borderWidth:
                                      stack.stackStyle.borderStyle === 'double'
                                        ? 3
                                        : 2,
                                    transform: `translate(${(depthIdx + 1) * 3}px, ${
                                      (depthIdx + 1) * 3
                                    }px)`,
                                  }}
                                  className="absolute h-20 w-16 rounded-lg bg-white opacity-70"
                                />
                              ))}

                              {topPiece && (
                                <div
                                  style={{
                                    backgroundColor:
                                      useEducationalPalette && topStyle
                                        ? topStyle.bgHex
                                        : '#FFFFFF',
                                    borderColor: stack.stackStyle.borderColorHex,
                                    borderStyle: stack.stackStyle.borderStyle,
                                    borderWidth:
                                      stack.stackStyle.borderStyle === 'double'
                                        ? 4
                                        : 3,
                                  }}
                                  className="relative z-10 flex h-20 w-16 flex-col items-center justify-center rounded-lg shadow-xs"
                                >
                                  <span className="font-mono text-sm font-bold text-[#102D46] tabular-nums">
                                    {String(topPiece.frontPage ?? '—').padStart(2, '0')}
                                  </span>
                                  {topPiece.backPage !== null && (
                                    <span className="font-mono text-[10px] text-[#47647E] tabular-nums">
                                      back {String(topPiece.backPage).padStart(2, '0')}
                                    </span>
                                  )}
                                </div>
                              )}

                              {isActiveStack && activePiece && (
                                <motion.div
                                  key={`lift-${activePiece.pieceId}`}
                                  initial={{ opacity: 1, x: 0, y: 0, scale: 1 }}
                                  animate={{
                                    opacity: [1, 1, 0],
                                    x: [0, 36, 96],
                                    y: [0, -18, 0],
                                    scale: [1, 1.06, 0.92],
                                  }}
                                  transition={{ duration: 0.95, ease: [0.16, 1, 0.3, 1] }}
                                  style={{
                                    backgroundColor: useEducationalPalette
                                      ? getDemoPageStyle(activePiece.frontPage ?? 1).bgHex
                                      : '#FFFFFF',
                                    borderColor: stack.stackStyle.borderColorHex,
                                    borderStyle: stack.stackStyle.borderStyle,
                                    borderWidth:
                                      stack.stackStyle.borderStyle === 'double'
                                        ? 4
                                        : 3,
                                  }}
                                  className="absolute z-20 flex h-20 w-16 flex-col items-center justify-center rounded-lg shadow-md"
                                >
                                  <span className="font-mono text-sm font-bold text-[#102D46] tabular-nums">
                                    {String(activePiece.frontPage ?? '—').padStart(2, '0')}
                                  </span>
                                  {activePiece.backPage !== null && (
                                    <span className="font-mono text-[10px] text-[#47647E] tabular-nums">
                                      back {String(activePiece.backPage).padStart(2, '0')}
                                    </span>
                                  )}
                                </motion.div>
                              )}
                            </>
                          )}
                        </div>

                        <span className="mt-2 font-mono text-[11px] text-[#5B7690] tabular-nums">
                          {remaining.length} {remaining.length === 1 ? 'piece' : 'pieces'} left
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right 5 cols: Combined Pile Building & Final Open Reading Reveal */}
              <div className="lg:col-span-5 flex flex-col justify-between rounded-xl border border-[#A9DFE8] bg-white p-4">
                <div className="mb-3 flex items-center justify-between text-xs">
                  <span className="font-display font-bold text-[#102D46] flex items-center gap-1.5">
                    <BookOpenCheck className="h-4 w-4 text-[#176B91]" />
                    Final Combined Pile
                  </span>
                  <span className="font-mono text-[11px] text-[#176B91] tabular-nums">
                    {currentStep.assembledPile.length} / {sequence.pickCount} pieces
                  </span>
                </div>

                {currentStep.kind === 'reveal' ? (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                    className="my-auto space-y-3"
                  >
                    <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2 text-center text-xs font-semibold text-[#065F46]">
                      Finished pile opens in exact sequential order!
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {sequence.finalReadingOrder.map((pageNum, idx) => {
                        const st = getDemoPageStyle(pageNum);
                        return (
                          <motion.div
                            key={`rev-${pageNum}-${idx}`}
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: idx * 0.03 }}
                            style={{
                              backgroundColor: useEducationalPalette ? st.bgHex : '#EFF8FC',
                              borderColor: useEducationalPalette ? st.accentHex : '#7DD3FC',
                            }}
                            className="rounded-md border px-2 py-1.5 text-center font-mono text-xs font-bold text-[#102D46] tabular-nums"
                          >
                            {String(pageNum).padStart(2, '0')}
                          </motion.div>
                        );
                      })}
                    </div>
                  </motion.div>
                ) : (
                  <div className="my-auto flex flex-col items-center justify-center py-2">
                    {currentStep.assembledPile.length === 0 ? (
                      <div className="flex h-28 w-44 items-center justify-center rounded-xl border-2 border-dashed border-[#CBDCEB] bg-[#F5FAFD] text-center text-xs text-[#5B7690] px-4">
                        Press Play or Next Step to watch pieces assemble in order.
                      </div>
                    ) : (
                      <div className="grid grid-cols-4 gap-1.5 w-full">
                        {currentStep.assembledPile.map((piece, idx) => {
                          const st = getDemoPageStyle(piece.frontPage ?? 1);
                          const isLatest = idx === currentStep.assembledPile.length - 1;
                          return (
                            <motion.div
                              key={`asm-${piece.pieceId}`}
                              initial={isLatest ? { scale: 0.85, opacity: 0 } : false}
                              animate={{ scale: 1, opacity: 1 }}
                              transition={{ duration: 0.28 }}
                              style={{
                                backgroundColor: useEducationalPalette ? st.bgHex : '#EFF8FC',
                                borderColor: piece.stackStyle.borderColorHex,
                                borderStyle: piece.stackStyle.borderStyle,
                                borderWidth:
                                  piece.stackStyle.borderStyle === 'double' ? 3 : 2,
                              }}
                              className="rounded-lg px-1.5 py-2 text-center shadow-xs"
                            >
                              <div className="font-mono text-xs font-bold text-[#102D46] tabular-nums">
                                {String(piece.frontPage ?? '—').padStart(2, '0')}
                                {piece.backPage !== null
                                  ? `/${String(piece.backPage).padStart(2, '0')}`
                                  : ''}
                              </div>
                              <div
                                className="text-[9px] font-semibold truncate"
                                style={{ color: piece.stackStyle.textHex }}
                              >
                                {piece.stackStyle.label}
                              </div>
                            </motion.div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                <div className="mt-3 border-t border-[#EEF5FB] pt-2.5">
                  <div className="text-[11px] font-medium text-[#5B7690] mb-1">
                    Final reading sequence:
                  </div>
                  <div className="font-mono text-xs font-semibold text-[#102D46] tabular-nums break-words">
                    {currentStep.assembledReadingPages.length > 0
                      ? currentStep.assembledReadingPages
                          .map((n) => String(n).padStart(2, '0'))
                          .join(' → ')
                      : 'Waiting for first piece...'}
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[#DCEAF5] bg-white px-4 py-3 text-center text-sm font-medium text-[#102D46]">
              {currentStep.caption}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

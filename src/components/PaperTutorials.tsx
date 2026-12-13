import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Pause, Play, Scissors } from 'lucide-react';
import type { ComputedPlan, SimpleConfig } from '../types/imposition';

export type TutorialId =
  | 'duplex-settings'
  | 'a4-to-a5'
  | 'a4-to-a6'
  | 'a4-to-a7'
  | 'front-back-check'
  | 'page-collation'
  | 'binding-prep';

export interface TutorialDefinition {
  id: TutorialId;
  title: string;
  durationLabel: string;
  summary: string;
  tip: string;
}

export const ALL_TUTORIALS: TutorialDefinition[] = [
  {
    id: 'duplex-settings',
    title: 'Duplex Printer Settings',
    durationLabel: '10 sec visual guide',
    summary:
      'Turn your sheet left-to-right like a book: use Long Edge for Portrait sheets, or Short Edge for Landscape sheets.',
    tip: 'Always keep Scale at 100% (Actual Size) and Booklet Mode turned OFF.',
  },
  {
    id: 'a4-to-a5',
    title: 'A4 to A5 Cutting',
    durationLabel: '1 straight cut',
    summary:
      'Place your printed Landscape A4 sheets neatly stacked, then slice straight down the vertical center line (148.5 mm).',
    tip: 'One clean vertical cut turns every A4 sheet into two upright A5 pages.',
  },
  {
    id: 'a4-to-a6',
    title: 'A4 to A6 Cutting',
    durationLabel: '2 straight cuts',
    summary:
      'Cut vertically down the center first, then cut horizontally across the middle to get four crisp A6 pocket pages.',
    tip: 'Keep the left and right halves aligned before making the horizontal cut.',
  },
  {
    id: 'a4-to-a7',
    title: 'A4 to A7 Cutting',
    durationLabel: '4 straight cuts',
    summary:
      'Make three vertical cuts to create four columns, then one horizontal cut across the center to yield eight A7 memo pages.',
    tip: 'Cut small batches of 3–5 sheets at a time for razor-sharp edges.',
  },
  {
    id: 'front-back-check',
    title: 'Front-Back Verification',
    durationLabel: 'Quick alignment test',
    summary:
      'Hold Sheet 1 up to a window or lift the corner: Page 2 on the back should sit right behind Page 1, right-side up.',
    tip: 'If Page 2 appears upside down, switch your printer flip edge setting and reprint Sheet 1.',
  },
  {
    id: 'page-collation',
    title: 'Page Collation & Stacking',
    durationLabel: 'No manual sorting',
    summary:
      'After cutting your printed stack, simply place Stack A on top of Stack B (then C, D...) so all pages run 1 to end.',
    tip: 'Keep every pile facing the same direction when stacking them together.',
  },
  {
    id: 'binding-prep',
    title: 'Notebook Binding Preparation',
    durationLabel: 'Ready for spine',
    summary:
      'Tap the stacked pages gently against a flat table on the spine edge and bottom edge, clip tightly, then punch or staple.',
    tip: 'Use two binder clips to hold the stack steady while punching holes or stapling.',
  },
];

export function getRelevantTutorialIds(
  simple: SimpleConfig,
  plan: ComputedPlan
): TutorialId[] {
  const ids: TutorialId[] = [];

  if (simple.sidedness === 'double') {
    ids.push('duplex-settings');
  }

  if (simple.finalPageSize === 'A5' || (simple.finalPageSize === 'custom' && plan.pagesPerSide === 2)) {
    ids.push('a4-to-a5');
  } else if (
    simple.finalPageSize === 'A6' ||
    (simple.finalPageSize === 'custom' && plan.pagesPerSide === 4)
  ) {
    ids.push('a4-to-a6');
  } else if (
    simple.finalPageSize === 'A7' ||
    (simple.finalPageSize === 'custom' && plan.pagesPerSide === 8)
  ) {
    ids.push('a4-to-a7');
  }

  if (simple.sidedness === 'double') {
    ids.push('front-back-check');
  }

  if (plan.pagesPerSide > 1) {
    ids.push('page-collation');
  }

  ids.push('binding-prep');
  return ids;
}

const TutorialAnimationCanvas: React.FC<{
  id: TutorialId;
  playing: boolean;
  plan: ComputedPlan;
}> = ({ id, playing, plan }) => {
  const flipOrientation = plan.sheetOrientation;
  const firstSheetFront = plan.sheets[0]?.frontCells ?? [];
  const firstSheetBack = plan.sheets[0]?.backCells ?? [];
  const firstFrontPage = firstSheetFront[0]?.sourcePageNumber ?? 1;
  const firstBackMatch = firstSheetBack.find(
    (c) => c.slotIndex === (firstSheetFront[0]?.slotIndex ?? 0)
  );
  const firstBackPage = firstBackMatch?.sourcePageNumber ?? 2;
  const stackA = plan.stackPiles[0];
  const stackB = plan.stackPiles[1];
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    if (!playing) return;
    const interval = window.setInterval(() => {
      setPhase((p) => (p + 1) % 3);
    }, 1700);
    return () => window.clearInterval(interval);
  }, [playing]);

  if (id === 'duplex-settings') {
    const isLandscape = flipOrientation === 'landscape';
    return (
      <div className="relative flex h-44 w-full items-center justify-center rounded-xl bg-[#EEF6FC] p-4 overflow-hidden">
        <div className="flex items-center gap-6">
          <motion.div
            animate={{
              rotateY: phase === 1 ? 180 : 0,
            }}
            transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformStyle: 'preserve-3d' }}
            className={`relative flex items-center justify-center rounded-md border-2 border-[#0284C7] bg-white shadow-sm ${
              isLandscape ? 'h-24 w-36' : 'h-32 w-22'
            }`}
          >
            <div className="text-center px-2">
              <div className="font-mono text-xs font-bold text-[#0284C7]">
                {phase === 1 ? 'BACK (p.2)' : 'FRONT (p.1)'}
              </div>
              <div className="mt-1 text-[10px] text-[#47647E]">
                {isLandscape ? 'Short Edge Flip' : 'Long Edge Flip'}
              </div>
            </div>
          </motion.div>
        </div>
        <div className="absolute bottom-2.5 inset-x-3 text-center text-[11px] font-medium text-[#334E68]">
          {phase === 0 && 'Front side faces you'}
          {phase === 1 && 'Paper turns left-to-right like a book page'}
          {phase === 2 && 'Back side stays upright and aligned'}
        </div>
      </div>
    );
  }

  if (id === 'a4-to-a5') {
    const separated = phase === 2;
    return (
      <div className="relative flex h-44 w-full items-center justify-center rounded-xl bg-[#EEF6FC] p-4 overflow-hidden">
        <div className="relative flex items-center justify-center">
          <div className={`flex transition-all duration-500 ${separated ? 'gap-5' : 'gap-0'}`}>
            <motion.div
              animate={{ x: separated ? -6 : 0 }}
              className="flex h-24 w-17 items-center justify-center rounded-l border border-[#7DD3FC] bg-white shadow-xs"
            >
              <span className="font-mono text-xs font-semibold text-[#0F2438]">A5 · A</span>
            </motion.div>
            <motion.div
              animate={{ x: separated ? 6 : 0 }}
              className="flex h-24 w-17 items-center justify-center rounded-r border border-[#7DD3FC] bg-white shadow-xs"
            >
              <span className="font-mono text-xs font-semibold text-[#0F2438]">A5 · B</span>
            </motion.div>
          </div>
          {!separated && (
            <div className="pointer-events-none absolute top-0 bottom-0 left-1/2 -translate-x-1/2 border-l-2 border-dashed border-[#0284C7]">
              {playing && phase === 1 && (
                <motion.div
                  animate={{ y: [0, 82] }}
                  transition={{ duration: 1.2, repeat: Infinity }}
                  className="-ml-3 flex h-6 w-6 items-center justify-center rounded-full bg-[#0284C7] text-white"
                >
                  <Scissors className="h-3 w-3 rotate-90" />
                </motion.div>
              )}
            </div>
          )}
        </div>
        <div className="absolute bottom-2.5 inset-x-3 text-center text-[11px] font-medium text-[#334E68]">
          {phase === 0 && '1. Landscape A4 sheet'}
          {phase === 1 && '2. Slice straight down center (148.5 mm)'}
          {phase === 2 && '3. Two exact A5 halves ready to stack'}
        </div>
      </div>
    );
  }

  if (id === 'a4-to-a6') {
    const separated = phase === 2;
    return (
      <div className="relative flex h-44 w-full items-center justify-center rounded-xl bg-[#EEF6FC] p-4 overflow-hidden">
        <div className="relative">
          <div
            className={`grid grid-cols-2 transition-all duration-500 ${
              separated ? 'gap-3' : 'gap-0'
            }`}
          >
            {['A', 'B', 'C', 'D'].map((letter) => (
              <div
                key={letter}
                className="flex h-13 w-11 items-center justify-center rounded-xs border border-[#7DD3FC] bg-white font-mono text-[11px] font-semibold text-[#0F2438]"
              >
                A6·{letter}
              </div>
            ))}
          </div>
          {!separated && (
            <>
              <div className="pointer-events-none absolute top-0 bottom-0 left-1/2 border-l-2 border-dashed border-[#0284C7]" />
              <div className="pointer-events-none absolute left-0 right-0 top-1/2 border-t-2 border-dashed border-[#0284C7]" />
              {playing && phase === 1 && (
                <motion.div
                  animate={{ x: [0, 76] }}
                  transition={{ duration: 1.1, repeat: Infinity }}
                  className="absolute top-1/2 -mt-3 -ml-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#0284C7] text-white"
                >
                  <Scissors className="h-3 w-3" />
                </motion.div>
              )}
            </>
          )}
        </div>
        <div className="absolute bottom-2.5 inset-x-3 text-center text-[11px] font-medium text-[#334E68]">
          {phase === 0 && '1. Portrait A4 sheet'}
          {phase === 1 && '2. One vertical + one horizontal cut'}
          {phase === 2 && '3. Four pocket-sized A6 pieces'}
        </div>
      </div>
    );
  }

  if (id === 'a4-to-a7') {
    const separated = phase === 2;
    return (
      <div className="relative flex h-44 w-full items-center justify-center rounded-xl bg-[#EEF6FC] p-4 overflow-hidden">
        <div className="relative">
          <div
            className={`grid grid-cols-4 transition-all duration-500 ${
              separated ? 'gap-2' : 'gap-0'
            }`}
          >
            {['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((letter) => (
              <div
                key={letter}
                className="flex h-11 w-9 items-center justify-center rounded-xs border border-[#7DD3FC] bg-white font-mono text-[10px] font-semibold text-[#0F2438]"
              >
                {letter}
              </div>
            ))}
          </div>
          {!separated && (
            <>
              {[25, 50, 75].map((pct) => (
                <div
                  key={pct}
                  className="pointer-events-none absolute top-0 bottom-0 border-l border-dashed border-[#0284C7]"
                  style={{ left: `${pct}%` }}
                />
              ))}
              <div className="pointer-events-none absolute left-0 right-0 top-1/2 border-t border-dashed border-[#0284C7]" />
            </>
          )}
        </div>
        <div className="absolute bottom-2.5 inset-x-3 text-center text-[11px] font-medium text-[#334E68]">
          {phase === 0 && '1. Landscape A4 sheet'}
          {phase === 1 && '2. Three vertical cuts + one center horizontal cut'}
          {phase === 2 && '3. Eight A7 mini-pages'}
        </div>
      </div>
    );
  }

  if (id === 'front-back-check') {
    return (
      <div className="relative flex h-44 w-full items-center justify-center rounded-xl bg-[#EEF6FC] p-4 overflow-hidden">
        <div className="relative flex items-center gap-6">
          <div className="relative h-24 w-18 rounded border border-[#7DD3FC] bg-white p-2 shadow-xs flex flex-col justify-between">
            <span className="font-mono text-[10px] font-bold text-[#0284C7]">FRONT</span>
            <span className="text-center font-display text-lg font-bold text-[#0F2438] tabular-nums">
              p.{firstFrontPage}
            </span>
            <span className="text-[9px] text-[#5B7690]">Top upright</span>
          </div>

          <motion.div
            animate={{ scale: phase === 1 ? 1.08 : 1 }}
            className="text-xs font-semibold text-[#0284C7]"
          >
            {phase === 1 ? 'Matches behind!' : 'Flip corner'}
          </motion.div>

          <div className="relative h-24 w-18 rounded border border-[#0284C7] bg-[#F8FBFE] p-2 shadow-xs flex flex-col justify-between">
            <span className="font-mono text-[10px] font-bold text-[#059669]">BACK</span>
            <span className="text-center font-display text-lg font-bold text-[#0F2438] tabular-nums">
              p.{firstBackPage}
            </span>
            <span className="text-[9px] text-[#059669]">Right-side up</span>
          </div>
        </div>
        <div className="absolute bottom-2.5 inset-x-3 text-center text-[11px] font-medium text-[#334E68]">
          {phase === 0 && 'Check corner of Sheet 1 after printing'}
          {phase === 1 && `Page ${firstBackPage} sits directly behind Page ${firstFrontPage}`}
          {phase === 2 && 'Both sides point the same direction'}
        </div>
      </div>
    );
  }

  if (id === 'page-collation') {
    const stacked = phase >= 1;
    const isMultiSheetBySheet =
      plan.readingOrder !== 'cut-and-stack' && plan.physicalSheets > 1;
    const labelA = stackA?.pieceLabel ?? 'Piece A';
    const labelB = stackB?.pieceLabel ?? 'Piece B';
    const formatFirstSheetPair = (pile: typeof stackA) => {
      const p0 = pile?.pagesInStack[0];
      if (!p0) return pile?.pageRangeText ?? 'p. 1';
      return p0.backPage !== null
        ? `Sheet 1: p.${p0.frontPage ?? '—'}/${p0.backPage}`
        : `Sheet 1: p.${p0.frontPage ?? '—'}`;
    };
    const rangeA = isMultiSheetBySheet
      ? formatFirstSheetPair(stackA)
      : stackA?.pageRangeText ?? 'p. 1/2';
    const rangeB = isMultiSheetBySheet
      ? formatFirstSheetPair(stackB)
      : stackB?.pageRangeText ?? 'p. 3/4';
    return (
      <div className="relative flex h-44 w-full items-center justify-center rounded-xl bg-[#EEF6FC] p-4 overflow-hidden">
        <div className="relative flex items-center justify-center w-64 h-28">
          <motion.div
            animate={{
              x: stacked ? 0 : -46,
              y: stacked ? -10 : 0,
            }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            className="absolute z-20 flex h-16 w-26 flex-col items-center justify-center rounded-md border border-[#0284C7] bg-white px-2 text-center shadow-sm"
          >
            <span className="font-display text-xs font-bold text-[#0F2438]">{labelA}</span>
            <span className="font-mono text-[10px] text-[#0284C7] truncate max-w-full tabular-nums">
              {rangeA}
            </span>
          </motion.div>

          <motion.div
            animate={{
              x: stacked ? 0 : 46,
              y: stacked ? 8 : 0,
            }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            className="absolute z-10 flex h-16 w-26 flex-col items-center justify-center rounded-md border border-[#7DD3FC] bg-[#F8FBFE] px-2 text-center shadow-sm"
          >
            <span className="font-display text-xs font-bold text-[#0F2438]">{labelB}</span>
            <span className="font-mono text-[10px] text-[#47647E] truncate max-w-full tabular-nums">
              {rangeB}
            </span>
          </motion.div>
        </div>
        <div className="absolute bottom-2.5 inset-x-3 text-center text-[11px] font-medium text-[#334E68]">
          {phase === 0 && 'Cut pieces sit side-by-side'}
          {phase === 1 &&
            (isMultiSheetBySheet
              ? `For each sheet, lift ${labelA} onto ${labelB}`
              : `Lift ${labelA} directly on top of ${labelB}`)}
          {phase === 2 &&
            (isMultiSheetBySheet
              ? `Stack Sheet 1 pile over Sheet 2+ (1 → ${plan.finalPageCount})`
              : `Pages now run 1 → ${plan.finalPageCount} in order!`)}
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex h-44 w-full items-center justify-center rounded-xl bg-[#EEF6FC] p-4 overflow-hidden">
      <div className="relative flex flex-col items-center">
        <motion.div
          animate={{ y: phase === 1 ? [0, 6, 0] : 0 }}
          transition={{ duration: 0.5 }}
          className="relative flex h-24 w-20 items-center justify-center rounded-r-md border border-[#7DD3FC] bg-white shadow-md"
        >
          <div className="absolute left-1.5 top-3 bottom-3 flex flex-col justify-between">
            {[0, 1, 2, 3].map((dot) => (
              <div
                key={dot}
                className={`h-2 w-2 rounded-full ${
                  phase === 2 ? 'bg-[#0284C7]' : 'border border-[#9BB6CE] bg-[#F1F7FC]'
                }`}
              />
            ))}
          </div>
          <span className="ml-3 font-display text-xs font-bold text-[#0F2438]">
            Journal
          </span>
        </motion.div>
        <div className="mt-1 h-1.5 w-32 rounded-full bg-[#B8D4E8]" />
      </div>
      <div className="absolute bottom-2.5 inset-x-3 text-center text-[11px] font-medium text-[#334E68]">
        {phase === 0 && '1. Gather complete stacked pages'}
        {phase === 1 && '2. Tap spine edge flat against table'}
        {phase === 2 && '3. Clip & punch or staple left spine'}
      </div>
    </div>
  );
};

interface PaperTutorialsProps {
  simpleConfig: SimpleConfig;
  plan: ComputedPlan;
  onlyRelevant?: boolean;
}

export const PaperTutorials: React.FC<PaperTutorialsProps> = ({
  simpleConfig,
  plan,
  onlyRelevant = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const relevantIds = getRelevantTutorialIds(simpleConfig, plan);
  const tutorialsToRender = onlyRelevant
    ? ALL_TUTORIALS.filter((t) => relevantIds.includes(t.id))
    : ALL_TUTORIALS;

  // No autoplay: animations stay paused & unloaded until the user clicks Play
  const [activatedMap, setActivatedMap] = useState<Record<string, boolean>>({});
  const [playingMap, setPlayingMap] = useState<Record<string, boolean>>({});

  // Pause active animations when user scrolls away or unmounts the section
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.every((e) => !e.isIntersecting)) {
          setPlayingMap({});
        }
      },
      { threshold: 0.05 }
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      setPlayingMap({});
    };
  }, []);

  const togglePlay = (id: TutorialId) => {
    setActivatedMap((prev) => ({ ...prev, [id]: true }));
    setPlayingMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div ref={containerRef} className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
      {tutorialsToRender.map((tut) => {
        const isActivated = Boolean(activatedMap[tut.id]);
        const isPlaying = Boolean(playingMap[tut.id]);
        const isMatched = relevantIds.includes(tut.id);

        return (
          <article
            key={tut.id}
            className="flex flex-col justify-between rounded-2xl border border-[#D4E4F2] bg-white p-5"
          >
            <div>
              <div className="flex items-start justify-between gap-3 mb-3">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#47647E]">
                    <span>{tut.durationLabel}</span>
                    {!onlyRelevant && isMatched && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#0284C7]">
                          Matches your setup
                        </span>
                      </>
                    )}
                  </div>
                  <h3 className="mt-0.5 font-display text-base font-bold text-[#0F2438]">
                    {tut.title}
                  </h3>
                </div>

                <button
                  type="button"
                  onClick={() => togglePlay(tut.id)}
                  aria-label={isPlaying ? `Pause ${tut.title}` : `Play ${tut.title}`}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#DCEAF5] bg-[#F8FBFE] text-[#0284C7] hover:bg-[#E0F2FE] cursor-pointer"
                >
                  {isPlaying ? (
                    <Pause className="h-3.5 w-3.5" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              {isActivated ? (
                <TutorialAnimationCanvas
                  id={tut.id}
                  playing={isPlaying}
                  plan={plan}
                />
              ) : (
                <div className="relative flex h-44 w-full flex-col items-center justify-center rounded-xl border border-[#DCEAF5] bg-[#F2F8FD] p-4 text-center">
                  <button
                    type="button"
                    onClick={() => togglePlay(tut.id)}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#0284C7] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#0369A1] cursor-pointer whitespace-nowrap"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>Play Visual Guide</span>
                  </button>
                  <p className="mt-2.5 text-[11px] text-[#5B7690]">
                    Loads on demand when you press Play
                  </p>
                </div>
              )}

              <p className="mt-3.5 text-sm leading-relaxed text-[#334E68]">
                {tut.summary}
              </p>
            </div>

            <p className="mt-3 border-t border-[#EBF3FA] pt-2.5 text-xs text-[#5B7690]">
              Tip: {tut.tip}
            </p>
          </article>
        );
      })}
    </div>
  );
};

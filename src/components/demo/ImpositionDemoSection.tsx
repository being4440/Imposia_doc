import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  BookOpen,
  Eye,
  Layers,
  Pause,
  Play,
  Scissors,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { ComputedPlan, SimpleConfig } from '../../types/imposition';
import {
  DEFAULT_ADVANCED_CONFIG,
  computeImpositionPlan,
  generateImposedPdfWithPlan,
} from '../../utils/impositionEngine';
import {
  createEducationalDemoPdf,
  getDemoPageStyle,
  getStackIdentityStyle,
} from '../../utils/demoSamplePdf';
import { inspectAndRenderThumbnails } from '../../utils/pdfThumbnails';

const LazyPaperPlaybookAnimator = lazy(() =>
  import('./PaperPlaybookAnimator').then((mod) => ({
    default: mod.PaperPlaybookAnimator,
  }))
);

type DemoPresetId = 'a6-a4-4up' | 'a5-a4-2up' | 'custom-6up';
type DemoStage = 'original' | 'imposed' | 'cutting' | 'playbook';

interface DemoPreset {
  id: DemoPresetId;
  title: string;
  subtitle: string;
  simpleConfig: SimpleConfig;
}

const DEMO_PRESETS: DemoPreset[] = [
  {
    id: 'a6-a4-4up',
    title: 'A6 on A4 — 4-up',
    subtitle: '2 cols × 2 rows · Duplex · 4 stacks',
    simpleConfig: {
      finalPageSize: 'A6',
      customPageSizeMm: { width: 105, height: 148 },
      printingPaper: 'A4',
      customPaperSizeMm: { width: 210, height: 297 },
      sidedness: 'double',
    },
  },
  {
    id: 'a5-a4-2up',
    title: 'A5 on A4 — 2-up',
    subtitle: '2 cols × 1 row · Duplex · 2 stacks',
    simpleConfig: {
      finalPageSize: 'A5',
      customPageSizeMm: { width: 148, height: 210 },
      printingPaper: 'A4',
      customPaperSizeMm: { width: 210, height: 297 },
      sidedness: 'double',
    },
  },
  {
    id: 'custom-6up',
    title: 'Custom page layout',
    subtitle: '85 × 98 mm on A4 · 6-up · 6 stacks',
    simpleConfig: {
      finalPageSize: 'custom',
      customPageSizeMm: { width: 85, height: 98 },
      printingPaper: 'A4',
      customPaperSizeMm: { width: 210, height: 297 },
      sidedness: 'double',
    },
  },
];

interface GeneratedDemoArtifact {
  originalPdfBytes: Uint8Array;
  originalThumbs: string[];
  imposedPdfBytes: Uint8Array;
  imposedThumbs: string[];
  plan: ComputedPlan;
}

interface ImpositionDemoSectionProps {
  defaultOpen?: boolean;
  onTrySampleInStudio?: (sampleBytes: Uint8Array, fileName: string, config: SimpleConfig) => void;
}

export const ImpositionDemoSection: React.FC<ImpositionDemoSectionProps> = ({
  defaultOpen = false,
  onTrySampleInStudio,
}) => {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [isDemoOpen, setIsDemoOpen] = useState(defaultOpen);
  const [activePresetId, setActivePresetId] = useState<DemoPresetId>('a6-a4-4up');
  const [activeStage, setActiveStage] = useState<DemoStage>('original');
  const [customWidthMm, setCustomWidthMm] = useState(85);
  const [customHeightMm, setCustomHeightMm] = useState(98);
  const [customSidedness, setCustomSidedness] = useState<'double' | 'single'>('double');

  const [artifact, setArtifact] = useState<GeneratedDemoArtifact | null>(null);
  const [isBuildingDemo, setIsBuildingDemo] = useState(false);

  // Stage 2 controls
  const [selectedSheetIndex, setSelectedSheetIndex] = useState(0);
  const [showOverlay, setShowOverlay] = useState(true);

  // Stage 3 cutting animation state (no autoplay)
  const [cutPhase, setCutPhase] = useState<0 | 1 | 2>(1);
  const [isCutAnimating, setIsCutAnimating] = useState(false);

  const activeSimpleConfig: SimpleConfig = useMemo(() => {
    if (activePresetId === 'custom-6up') {
      return {
        finalPageSize: 'custom',
        customPageSizeMm: { width: customWidthMm, height: customHeightMm },
        printingPaper: 'A4',
        customPaperSizeMm: { width: 210, height: 297 },
        sidedness: customSidedness,
      };
    }
    return DEMO_PRESETS.find((p) => p.id === activePresetId)!.simpleConfig;
  }, [activePresetId, customWidthMm, customHeightMm, customSidedness]);

  const fallbackPlan = useMemo(
    () => computeImpositionPlan(16, activeSimpleConfig, DEFAULT_ADVANCED_CONFIG),
    [activeSimpleConfig]
  );

  // Stop cutting animation if user scrolls away from the section or switches stages
  useEffect(() => {
    if (activeStage !== 'cutting') {
      setIsCutAnimating(false);
    }
  }, [activeStage]);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.every((e) => !e.isIntersecting)) {
          setIsCutAnimating(false);
        }
      },
      { threshold: 0.05 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isCutAnimating || activeStage !== 'cutting') return;
    const timer = window.setInterval(() => {
      setCutPhase((p) => (p === 2 ? 1 : 2));
    }, 1800);
    return () => window.clearInterval(timer);
  }, [isCutAnimating, activeStage]);

  // Build real 16-page educational PDF + imposed PDF ONLY after user opens the demonstration
  useEffect(() => {
    if (!isDemoOpen) {
      setArtifact(null);
      setIsBuildingDemo(false);
      return;
    }

    let cancelled = false;
    setIsBuildingDemo(true);
    setSelectedSheetIndex(0);

    const buildDemo = async () => {
      try {
        const targetW =
          activeSimpleConfig.finalPageSize === 'custom'
            ? activeSimpleConfig.customPageSizeMm.width
            : activeSimpleConfig.finalPageSize === 'A5'
            ? 148
            : 105;
        const targetH =
          activeSimpleConfig.finalPageSize === 'custom'
            ? activeSimpleConfig.customPageSizeMm.height
            : activeSimpleConfig.finalPageSize === 'A5'
            ? 210
            : 148;

        const origBytes = await createEducationalDemoPdf({
          widthMm: targetW,
          heightMm: targetH,
          pageCount: 16,
        });

        const { pdfBytes: impBytes, plan: resolvedPlan } =
          await generateImposedPdfWithPlan(
            origBytes,
            activeSimpleConfig,
            DEFAULT_ADVANCED_CONFIG
          );

        const [origParsed, impParsed] = await Promise.all([
          inspectAndRenderThumbnails(origBytes, 16),
          inspectAndRenderThumbnails(impBytes, resolvedPlan.pdfSides),
        ]);

        if (cancelled) return;
        setArtifact({
          originalPdfBytes: origBytes,
          originalThumbs: origParsed.thumbnails,
          imposedPdfBytes: impBytes,
          imposedThumbs: impParsed.thumbnails,
          plan: resolvedPlan,
        });
      } finally {
        if (!cancelled) setIsBuildingDemo(false);
      }
    };

    buildDemo();
    return () => {
      cancelled = true;
    };
  }, [isDemoOpen, activeSimpleConfig]);

  const plan = artifact?.plan ?? fallbackPlan;
  const activeSheet =
    plan.sheets[Math.min(selectedSheetIndex, plan.sheets.length - 1)] ?? plan.sheets[0];
  const isDuplex = plan.duplexFlip !== 'none';

  const frontPdfSideIdx = activeSheet ? (activeSheet.sheetNumber - 1) * (isDuplex ? 2 : 1) : 0;
  const backPdfSideIdx = frontPdfSideIdx + 1;

  const frontThumbUrl = artifact?.imposedThumbs[frontPdfSideIdx];
  const backThumbUrl = isDuplex ? artifact?.imposedThumbs[backPdfSideIdx] : undefined;

  const sheetAspect = plan.sheetWidthMm / Math.max(1, plan.sheetHeightMm);

  const renderImposedSideCard = (
    title: string,
    thumbUrl: string | undefined,
    cells: typeof activeSheet.frontCells
  ) => (
    <div className="flex flex-col items-center space-y-2.5 w-full">
      <div className="font-display text-xs font-bold text-[#102D46]">{title}</div>
      <div
        className="relative w-full max-w-[300px] overflow-hidden rounded-lg border border-[#9BB6CE] bg-white shadow-sm"
        style={{ aspectRatio: `${sheetAspect}` }}
      >
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt={title}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-contain"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[#F8FBFE] text-xs text-[#6B859D]">
            Rendering PDF sheet...
          </div>
        )}

        {/* Viewer-Only Source Page + Unique Stack Border Overlay */}
        {showOverlay &&
          cells.map((cell) => {
            const stackStyle = getStackIdentityStyle(cell.slotIndex);
            const leftPct = (cell.cellBoxPt.x / plan.sheetWidthPt) * 100;
            const bottomPct = (cell.cellBoxPt.y / plan.sheetHeightPt) * 100;
            const widthPct = (cell.cellBoxPt.width / plan.sheetWidthPt) * 100;
            const heightPct = (cell.cellBoxPt.height / plan.sheetHeightPt) * 100;

            return (
              <div
                key={`demo-ov-${cell.row}-${cell.col}`}
                style={{
                  left: `${leftPct}%`,
                  bottom: `${bottomPct}%`,
                  width: `${widthPct}%`,
                  height: `${heightPct}%`,
                  borderColor: stackStyle.borderColorHex,
                  borderStyle: stackStyle.borderStyle,
                  borderWidth: stackStyle.borderStyle === 'double' ? 4 : 3,
                }}
                className="pointer-events-none absolute flex flex-col justify-between p-1"
              >
                <span
                  style={{ backgroundColor: stackStyle.borderColorHex }}
                  className="self-start rounded px-1.5 py-0.5 font-mono text-[10px] font-bold text-white shadow-xs tabular-nums"
                >
                  {stackStyle.letter} ·{' '}
                  {cell.sourcePageNumber !== null
                    ? `p.${String(cell.sourcePageNumber).padStart(2, '0')}`
                    : 'Blank'}
                </span>
                <span className="self-end rounded bg-[#102D46]/80 px-1 py-0.5 text-[9px] font-medium text-white">
                  {cell.positionLabel}
                </span>
              </div>
            );
          })}
      </div>
    </div>
  );

  return (
    <section
      ref={sectionRef}
      aria-labelledby="demo-section-heading"
      className="mt-14 border-t border-[#DCEAF5] pt-10 space-y-6"
    >
      {/* Section Header */}
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <span className="text-xs font-semibold tracking-wide text-[#176B91]">
            Interactive 16-Page Walkthrough · No Upload Required
          </span>
          <h2
            id="demo-section-heading"
            className="mt-1 font-display text-2xl font-bold tracking-tight text-[#102D46] sm:text-3xl"
            style={{ textWrap: 'balance' }}
          >
            See how your PDF becomes print-ready.
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[#47647E]">
            Explore a dedicated 16-page educational PDF from original sequential pages to
            imposed front/back sheets, physical cutting stacks, and Paper Playbook merging.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto shrink-0">
          {isDemoOpen ? (
            <>
              {onTrySampleInStudio && artifact && (
                <button
                  type="button"
                  onClick={() =>
                    onTrySampleInStudio(
                      artifact.originalPdfBytes,
                      `imposia-16page-demo-${activePresetId}.pdf`,
                      activeSimpleConfig
                    )
                  }
                  className="inline-flex items-center gap-2 rounded-xl border border-[#CBDCEB] bg-white px-4 py-2.5 text-xs font-semibold text-[#102D46] hover:border-[#35A9C8] hover:bg-[#EFF8FC] cursor-pointer whitespace-nowrap"
                >
                  <span>Load This 16-Page Sample Into Studio</span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#176B91]" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setIsCutAnimating(false);
                  setIsDemoOpen(false);
                  setArtifact(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBDCEB] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#47647E] hover:text-[#102D46] cursor-pointer whitespace-nowrap"
              >
                <X className="h-3.5 w-3.5" />
                <span>Close Demonstration</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setIsDemoOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0284C7] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0369A1] cursor-pointer whitespace-nowrap"
            >
              <Play className="h-4 w-4" />
              <span>Open Sample Demonstration</span>
            </button>
          )}
        </div>
      </div>

      {/* 3 Demo Configuration Selectors */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {DEMO_PRESETS.map((preset) => {
          const selected = activePresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setActivePresetId(preset.id);
                setIsDemoOpen(true);
              }}
              className={`rounded-2xl border p-4 text-left transition-colors cursor-pointer ${
                selected && isDemoOpen
                  ? 'border-[#176B91] bg-[#EFF8FC]'
                  : 'border-[#D4E4F2] bg-white hover:border-[#35A9C8]'
              }`}
            >
              <div className="font-display text-sm font-bold text-[#102D46]">
                {preset.title}
              </div>
              <div className="mt-1 text-xs text-[#47647E]">{preset.subtitle}</div>
            </button>
          );
        })}
      </div>

      {/* Collapsed Lightweight Launch State (Nothing generated until opened) */}
      {!isDemoOpen ? (
        <div className="rounded-2xl border border-[#D4E4F2] bg-white p-6 sm:p-8 flex flex-col items-center text-center space-y-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#E0F2FE] text-[#0284C7]">
            <BookOpen className="h-6 w-6" />
          </div>
          <div className="max-w-xl space-y-1.5">
            <h3 className="font-display text-base font-bold text-[#102D46]">
              16-Page Sample PDF &amp; Paper Playbook loads on demand
            </h3>
            <p className="text-xs leading-relaxed text-[#47647E]">
              To keep this page fast and lightweight on mobile devices, sample PDFs and step-by-step
              animations are only generated when you choose a layout above or click Open Sample
              Demonstration.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsDemoOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0284C7] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0369A1] cursor-pointer whitespace-nowrap"
          >
            <Play className="h-4 w-4" />
            <span>Open Sample Demonstration</span>
          </button>
        </div>
      ) : (
        <>
          {/* Interactive Custom Layout Controls when Custom preset is selected */}
          {activePresetId === 'custom-6up' && (
            <div className="rounded-xl border border-[#D4E4F2] bg-white px-4 py-3 flex flex-wrap items-center gap-5 text-xs">
              <span className="font-semibold text-[#102D46] flex items-center gap-1.5">
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#176B91]" />
                Custom page dimensions:
              </span>
              <label className="flex items-center gap-2 text-[#334E68]">
                <span>Width:</span>
                <input
                  type="range"
                  min={55}
                  max={145}
                  value={customWidthMm}
                  onChange={(e) => setCustomWidthMm(Number(e.target.value))}
                  className="accent-[#176B91]"
                />
                <span className="font-mono font-semibold tabular-nums w-12">
                  {customWidthMm} mm
                </span>
              </label>
              <label className="flex items-center gap-2 text-[#334E68]">
                <span>Height:</span>
                <input
                  type="range"
                  min={70}
                  max={200}
                  value={customHeightMm}
                  onChange={(e) => setCustomHeightMm(Number(e.target.value))}
                  className="accent-[#176B91]"
                />
                <span className="font-mono font-semibold tabular-nums w-12">
                  {customHeightMm} mm
                </span>
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCustomSidedness('double')}
                  className={`rounded-lg border px-2.5 py-1 font-medium cursor-pointer ${
                    customSidedness === 'double'
                      ? 'border-[#176B91] bg-[#EFF8FC] text-[#102D46]'
                      : 'border-[#D4E4F2] text-[#47647E]'
                  }`}
                >
                  Double-sided
                </button>
                <button
                  type="button"
                  onClick={() => setCustomSidedness('single')}
                  className={`rounded-lg border px-2.5 py-1 font-medium cursor-pointer ${
                    customSidedness === 'single'
                      ? 'border-[#176B91] bg-[#EFF8FC] text-[#102D46]'
                      : 'border-[#D4E4F2] text-[#47647E]'
                  }`}
                >
                  Single-sided
                </button>
              </div>
              <span className="font-mono text-[#176B91] font-semibold tabular-nums ml-auto">
                {plan.cols} × {plan.rows} ({plan.pagesPerSide}-up · {plan.stackPiles.length} stacks)
              </span>
            </div>
          )}

          {/* Stage Switcher Tabs */}
          <div className="rounded-2xl border border-[#D4E4F2] bg-white overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6F0F8] bg-[#F5FAFD] px-4 py-3">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {[
                  { id: 'original' as const, label: 'Stage 1 · Original PDF (01–16)', icon: BookOpen },
                  { id: 'imposed' as const, label: 'Stage 2 · Imposed PDF Sheets', icon: Layers },
                  { id: 'cutting' as const, label: 'Stage 3 · After Cutting & Stacks', icon: Scissors },
                  { id: 'playbook' as const, label: 'Paper Playbook · Stack Merging', icon: Play },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = activeStage === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveStage(tab.id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#176B91] text-white'
                          : 'bg-white border border-[#DCEAF5] text-[#334E68] hover:border-[#35A9C8]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="font-mono text-xs text-[#47647E] tabular-nums">
                {isBuildingDemo
                  ? 'Generating demo PDFs...'
                  : `${plan.physicalSheets} ${plan.printerInstructions.paperSizeLabel} ${
                      plan.physicalSheets === 1 ? 'sheet' : 'sheets'
                    } · ${plan.cols}×${plan.rows} grid · ${plan.stackPiles.length} stacks`}
              </div>
            </div>

            <div className="p-5 sm:p-6">
              {/* STAGE 1 — ORIGINAL 16-PAGE SEQUENTIAL PDF */}
              {activeStage === 'original' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-base font-bold text-[#102D46]">
                        Stage 1 — Original 16-Page Sequential PDF
                      </h3>
                      <p className="text-xs text-[#47647E]">
                        Every page has a unique pastel hue, bold page number (01–16), orientation
                        arrow, and vector pattern. Reading order starts sequentially from 01 to 16.
                      </p>
                    </div>
                    <span className="font-mono text-xs font-semibold text-[#176B91] tabular-nums">
                      {Math.round(plan.targetPageWidthMm)} × {Math.round(plan.targetPageHeightMm)} mm
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
                    {Array.from({ length: 16 }, (_, idx) => {
                      const pageNum = idx + 1;
                      const thumb = artifact?.originalThumbs[idx];
                      const style = getDemoPageStyle(pageNum);
                      return (
                        <div
                          key={pageNum}
                          className="flex flex-col items-center rounded-xl border border-[#DCEAF5] bg-[#F8FBFE] p-2"
                        >
                          <div
                            className="w-full overflow-hidden rounded-lg border bg-white"
                            style={{
                              aspectRatio: `${plan.targetPageWidthMm / plan.targetPageHeightMm}`,
                              borderColor: style.accentHex,
                            }}
                          >
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={`Original Page ${style.padded}`}
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-contain"
                              />
                            ) : (
                              <div
                                style={{ backgroundColor: style.bgHex, color: style.accentHex }}
                                className="flex h-full w-full items-center justify-center font-mono text-lg font-bold"
                              >
                                {style.padded}
                              </div>
                            )}
                          </div>
                          <span className="mt-1.5 font-mono text-[11px] font-semibold text-[#102D46] tabular-nums">
                            Page {style.padded}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* STAGE 2 — REAL GENERATED IMPOSED PDF SHEETS */}
              {activeStage === 'imposed' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-base font-bold text-[#102D46]">
                        Stage 2 — Generated Imposed {plan.printerInstructions.paperSizeLabel} PDF
                      </h3>
                      <p className="text-xs text-[#47647E]">
                        Rendered directly from the imposed PDF. Viewer-only overlays outline each
                        grid stack and show which original pages sit on Front and Back.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {plan.sheets.length > 1 && (
                        <div className="flex items-center gap-1 rounded-lg border border-[#D4E4F2] bg-[#F5FAFD] p-0.5 text-xs">
                          {plan.sheets.map((s, idx) => (
                            <button
                              key={s.sheetNumber}
                              type="button"
                              onClick={() => setSelectedSheetIndex(idx)}
                              className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                                selectedSheetIndex === idx
                                  ? 'bg-white text-[#176B91] shadow-xs'
                                  : 'text-[#47647E] hover:text-[#102D46]'
                              }`}
                            >
                              Sheet {s.sheetNumber}
                            </button>
                          ))}
                        </div>
                      )}

                      <button
                        type="button"
                        aria-pressed={showOverlay}
                        onClick={() => setShowOverlay((v) => !v)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                          showOverlay
                            ? 'border-[#35A9C8] bg-[#EFF8FC] text-[#102D46]'
                            : 'border-[#D4E4F2] bg-white text-[#47647E]'
                        }`}
                      >
                        <Eye className="h-3.5 w-3.5 text-[#176B91]" />
                        <span>{showOverlay ? 'Hide Stack Overlay' : 'Show Stack Overlay'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Stack Legend */}
                  <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#E6F0F8] bg-[#F8FBFE] px-4 py-2.5 text-xs">
                    <span className="font-semibold text-[#5B7690]">Stack border key (viewer only):</span>
                    {plan.stackPiles.map((pile, idx) => {
                      const st = getStackIdentityStyle(idx);
                      return (
                        <span
                          key={pile.pieceIndex}
                          className="inline-flex items-center gap-1.5 font-medium text-[#102D46]"
                        >
                          <span
                            style={{
                              borderColor: st.borderColorHex,
                              borderStyle: st.borderStyle,
                              borderWidth: st.borderStyle === 'double' ? 3 : 2,
                            }}
                            className="inline-block h-3.5 w-5 rounded-xs bg-white"
                          />
                          <span>
                            {st.label} ({pile.gridPositionLabel})
                          </span>
                        </span>
                      );
                    })}
                  </div>

                  {/* Front and Back Real PDF Sides */}
                  {activeSheet && (
                    <div
                      className={`grid gap-6 items-start justify-items-center ${
                        isDuplex ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'
                      }`}
                    >
                      {renderImposedSideCard(
                        isDuplex
                          ? `Sheet ${activeSheet.sheetNumber} — Front (PDF p.${frontPdfSideIdx + 1})`
                          : `Sheet ${activeSheet.sheetNumber} (PDF p.${frontPdfSideIdx + 1})`,
                        frontThumbUrl,
                        activeSheet.frontCells
                      )}

                      {isDuplex &&
                        activeSheet.backCells &&
                        renderImposedSideCard(
                          `Sheet ${activeSheet.sheetNumber} — Back (PDF p.${backPdfSideIdx + 1})`,
                          backThumbUrl,
                          activeSheet.backCells
                        )}
                    </div>
                  )}

                  <div className="rounded-xl border border-[#DCEAF5] bg-[#F5FAFD] px-4 py-2.5 text-xs text-[#334E68] flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Printer setting: <strong className="text-[#102D46]">{plan.printerInstructions.orientationLabel}</strong> ·{' '}
                      <strong className="text-[#102D46]">{plan.printerInstructions.flipEdgeLabel}</strong>
                    </span>
                    <span className="font-mono text-[11px] text-[#5B7690]">
                      {plan.duplexTransformSummary}
                    </span>
                  </div>
                </div>
              )}

              {/* STAGE 3 — AFTER CUTTING: CUT LINES & IDENTIFIABLE STACKS */}
              {activeStage === 'cutting' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-base font-bold text-[#102D46]">
                        Stage 3 — Cut Along Dotted Lines Into {plan.stackPiles.length} Stacks
                      </h3>
                      <p className="text-xs text-[#47647E]">
                        Each grid position drops into its own stack keeping a distinct border while
                        preserving every page’s pastel color and front/back pairing.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setIsCutAnimating(false);
                          setCutPhase(1);
                        }}
                        className={`rounded-lg border px-3 py-1.5 font-semibold cursor-pointer ${
                          cutPhase <= 1
                            ? 'border-[#176B91] bg-[#EFF8FC] text-[#102D46]'
                            : 'border-[#D4E4F2] bg-white text-[#47647E]'
                        }`}
                      >
                        1. Show Cut Lines
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsCutAnimating(false);
                          setCutPhase(2);
                        }}
                        className={`rounded-lg border px-3 py-1.5 font-semibold cursor-pointer ${
                          cutPhase === 2
                            ? 'border-[#176B91] bg-[#EFF8FC] text-[#102D46]'
                            : 'border-[#D4E4F2] bg-white text-[#47647E]'
                        }`}
                      >
                        2. Separate Pieces
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsCutAnimating((prev) => !prev)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#176B91] px-3 py-1.5 font-semibold text-white hover:bg-[#102D46] cursor-pointer"
                      >
                        {isCutAnimating ? (
                          <>
                            <Pause className="h-3.5 w-3.5" />
                            <span>Stop Animation</span>
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5" />
                            <span>Animate</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
                    {/* Left: Sheet Cut Diagram */}
                    <div className="lg:col-span-5 rounded-xl border border-[#DCEAF5] bg-[#F5FAFD] p-5 flex flex-col items-center">
                      <div className="mb-3 text-xs font-semibold text-[#102D46]">
                        Sheet 1 Front Cut Diagram ({plan.cols} × {plan.rows})
                      </div>

                      <div
                        className="relative w-full max-w-[260px]"
                        style={{ aspectRatio: `${sheetAspect}` }}
                      >
                        <div
                          className={`grid h-full w-full transition-all duration-500 ${
                            cutPhase === 2
                              ? 'gap-3.5'
                              : 'gap-0 rounded-md border border-[#94B3CE] bg-white shadow-sm'
                          }`}
                          style={{
                            gridTemplateColumns: `repeat(${plan.cols}, minmax(0, 1fr))`,
                            gridTemplateRows: `repeat(${plan.rows}, minmax(0, 1fr))`,
                          }}
                        >
                          {plan.sheets[0]?.frontCells.map((cell) => {
                            const stackSt = getStackIdentityStyle(cell.slotIndex);
                            const pageSt = getDemoPageStyle(cell.sourcePageNumber ?? 1);
                            const backMatch = plan.sheets[0]?.backCells?.find(
                              (b) => b.slotIndex === cell.slotIndex
                            );
                            return (
                              <motion.div
                                key={`cut-cell-${cell.row}-${cell.col}`}
                                animate={{ scale: cutPhase === 2 ? 0.96 : 1 }}
                                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                                style={{
                                  backgroundColor:
                                    cell.sourcePageNumber !== null ? pageSt.bgHex : '#F8FBFE',
                                  borderColor: stackSt.borderColorHex,
                                  borderStyle: stackSt.borderStyle,
                                  borderWidth: stackSt.borderStyle === 'double' ? 4 : 3,
                                }}
                                className="relative flex flex-col items-center justify-center rounded-md p-1.5 text-center"
                              >
                                <span
                                  className="font-mono text-base font-bold tabular-nums"
                                  style={{ color: pageSt.accentHex }}
                                >
                                  {cell.sourcePageNumber !== null
                                    ? String(cell.sourcePageNumber).padStart(2, '0')
                                    : '—'}
                                </span>
                                <span
                                  className="text-[10px] font-bold"
                                  style={{ color: stackSt.textHex }}
                                >
                                  {stackSt.label}
                                </span>
                                {isDuplex && (
                                  <span className="font-mono text-[9px] text-[#47647E] tabular-nums">
                                    back:{' '}
                                    {backMatch?.sourcePageNumber !== null &&
                                    backMatch?.sourcePageNumber !== undefined
                                      ? String(backMatch.sourcePageNumber).padStart(2, '0')
                                      : '—'}
                                  </span>
                                )}
                              </motion.div>
                            );
                          })}
                        </div>

                        {/* Cut lines + scissors (animates only when user clicks Animate) */}
                        {cutPhase <= 1 &&
                          plan.cuttingLines.map((line, i) =>
                            line.axis === 'vertical' ? (
                              <div
                                key={`cv-${i}`}
                                style={{ left: `${line.percent}%` }}
                                className="pointer-events-none absolute top-0 bottom-0 border-l-2 border-dashed border-[#0284C7]"
                              >
                                {isCutAnimating ? (
                                  <motion.div
                                    animate={{ top: ['4%', '88%', '4%'] }}
                                    transition={{ duration: 2.1, repeat: Infinity, ease: 'easeInOut' }}
                                    className="absolute -left-3 flex h-6 w-6 items-center justify-center rounded-full bg-[#0284C7] text-white shadow"
                                  >
                                    <Scissors className="h-3 w-3 rotate-90" />
                                  </motion.div>
                                ) : (
                                  <div className="absolute top-[10%] -left-3 flex h-6 w-6 items-center justify-center rounded-full bg-[#0284C7] text-white shadow">
                                    <Scissors className="h-3 w-3 rotate-90" />
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div
                                key={`ch-${i}`}
                                style={{ top: `${line.percent}%` }}
                                className="pointer-events-none absolute left-0 right-0 border-t-2 border-dashed border-[#0284C7]"
                              >
                                {isCutAnimating ? (
                                  <motion.div
                                    animate={{ left: ['4%', '88%', '4%'] }}
                                    transition={{ duration: 2.1, repeat: Infinity, ease: 'easeInOut' }}
                                    className="absolute -top-3 flex h-6 w-6 items-center justify-center rounded-full bg-[#0284C7] text-white shadow"
                                  >
                                    <Scissors className="h-3 w-3" />
                                  </motion.div>
                                ) : (
                                  <div className="absolute left-[10%] -top-3 flex h-6 w-6 items-center justify-center rounded-full bg-[#0284C7] text-white shadow">
                                    <Scissors className="h-3 w-3" />
                                  </div>
                                )}
                              </div>
                            )
                          )}
                      </div>

                      {/* Exact Cutting Steps */}
                      <ol className="mt-4 w-full space-y-1.5 text-xs text-[#334E68]">
                        {plan.cuttingLines.map((c) => (
                          <li key={c.orderIndex} className="flex items-center gap-2">
                            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#E0F2FE] font-mono text-[11px] font-bold text-[#176B91]">
                              {c.orderIndex}
                            </span>
                            <span>{c.label}</span>
                          </li>
                        ))}
                      </ol>
                    </div>

                    {/* Right: Resulting Identifiable Stacks */}
                    <div className="lg:col-span-7 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="font-display text-sm font-bold text-[#102D46]">
                          Resulting Stacks ({plan.stackPiles.length})
                        </h4>
                        <button
                          type="button"
                          onClick={() => setActiveStage('playbook')}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#176B91] hover:underline cursor-pointer"
                        >
                          <span>Watch Stack Merging Playbook</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {plan.stackPiles.map((pile, stackIdx) => {
                          const stackSt = getStackIdentityStyle(stackIdx);
                          return (
                            <div
                              key={pile.pieceIndex}
                              style={{
                                borderColor: stackSt.borderColorHex,
                                borderStyle: stackSt.borderStyle,
                                borderWidth: stackSt.borderStyle === 'double' ? 4 : 3,
                                backgroundColor: stackSt.tintBgHex,
                              }}
                              className="rounded-xl p-3.5 space-y-2.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div>
                                  <div
                                    className="font-display text-sm font-bold"
                                    style={{ color: stackSt.textHex }}
                                  >
                                    {stackSt.label}
                                  </div>
                                  <div className="text-[11px] text-[#47647E]">
                                    {pile.gridPositionLabel} · {stackSt.borderStyleLabel} border
                                  </div>
                                </div>
                              </div>

                              <div className="space-y-1.5">
                                {pile.pagesInStack.map((entry) => {
                                  if (entry.frontPage === null && entry.backPage === null) {
                                    return (
                                      <div
                                        key={`empty-${entry.sheetNumber}`}
                                        className="rounded-lg border border-dashed border-[#CBDCEB] bg-white/70 px-2.5 py-1.5 text-[11px] text-[#6B859D]"
                                      >
                                        Sheet {entry.sheetNumber}: Blank slot
                                      </div>
                                    );
                                  }
                                  const pStyle = getDemoPageStyle(entry.frontPage ?? 1);
                                  return (
                                    <div
                                      key={`sh-${entry.sheetNumber}`}
                                      style={{ backgroundColor: pStyle.bgHex }}
                                      className="flex items-center justify-between rounded-lg border border-[#D4E4F2] px-2.5 py-1.5 text-xs"
                                    >
                                      <span className="font-medium text-[#334E68]">
                                        From Sheet {entry.sheetNumber}
                                      </span>
                                      <span className="font-mono font-bold text-[#102D46] tabular-nums">
                                        {entry.backPage !== null
                                          ? `Front ${String(entry.frontPage ?? '—').padStart(
                                              2,
                                              '0'
                                            )} / Back ${String(entry.backPage).padStart(2, '0')}`
                                          : `Page ${String(entry.frontPage ?? '—').padStart(2, '0')}`}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* STAGE 4 — PAPER PLAYBOOK STACK MERGING ANIMATION (LAZY LOADED) */}
              {activeStage === 'playbook' && (
                <Suspense
                  fallback={
                    <div className="rounded-xl border border-[#DCEAF5] bg-[#F5FAFD] p-8 text-center text-xs text-[#47647E]">
                      Loading Paper Playbook...
                    </div>
                  }
                >
                  <LazyPaperPlaybookAnimator plan={plan} useEducationalPalette={true} />
                </Suspense>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
};

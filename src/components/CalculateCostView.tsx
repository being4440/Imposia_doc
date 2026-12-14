import React, { useMemo, useState } from 'react';
import { ArrowLeft, Calculator, FileText, UploadCloud } from 'lucide-react';
import type {
  AdvancedConfig,
  ComputedPlan,
  LogicalPageEntry,
  PageSizePreset,
  PaperSizePreset,
  PrintSidedness,
  SheetOrientationOption,
  SimpleConfig,
  UploadedPdfInfo,
} from '../types/imposition';
import type { PrintCostInputs } from '../types/cost';
import { computeImpositionPlan } from '../utils/impositionEngine';
import { CostCalculatorCard } from './CostCalculatorCard';
import { PaperOptimiserCard } from './PaperOptimiserCard';

interface CalculateCostViewProps {
  pdfInfo: UploadedPdfInfo | null;
  simpleConfig: SimpleConfig;
  advancedConfig: AdvancedConfig;
  costInputs: PrintCostInputs;
  logicalSequence?: LogicalPageEntry[];
  excludedBlankPages?: number[];
  onSimpleChange: (next: SimpleConfig) => void;
  onAdvancedChange: (next: AdvancedConfig) => void;
  onApplyOptimisation: (nextSimple: SimpleConfig, nextAdvanced: AdvancedConfig) => void;
  onChangeCostInputs: (next: PrintCostInputs) => void;
  onBackToStudio: () => void;
}

export const CalculateCostView: React.FC<CalculateCostViewProps> = ({
  pdfInfo,
  simpleConfig,
  advancedConfig,
  costInputs,
  logicalSequence,
  excludedBlankPages = [],
  onSimpleChange,
  onAdvancedChange,
  onApplyOptimisation,
  onChangeCostInputs,
  onBackToStudio,
}) => {
  // When no PDF is uploaded yet, let users test any page count directly
  const [estimatorPageCount, setEstimatorPageCount] = useState<number>(16);

  const effectiveSourcePageCount = pdfInfo ? pdfInfo.pageCount : Math.max(1, estimatorPageCount);
  const activeLogicalSequence = pdfInfo ? logicalSequence : undefined;
  const activeExcludedPages = pdfInfo ? excludedBlankPages : undefined;

  const activePlan: ComputedPlan = useMemo(
    () =>
      computeImpositionPlan(
        effectiveSourcePageCount,
        simpleConfig,
        advancedConfig,
        pdfInfo?.sourcePagesMeta,
        activeLogicalSequence && activeLogicalSequence.length > 0
          ? { logicalSequence: activeLogicalSequence }
          : activeExcludedPages && activeExcludedPages.length > 0
          ? { excludedPages: activeExcludedPages }
          : undefined
      ),
    [
      effectiveSourcePageCount,
      simpleConfig,
      advancedConfig,
      pdfInfo?.sourcePagesMeta,
      activeLogicalSequence,
      activeExcludedPages,
    ]
  );

  return (
    <div className="mx-auto max-w-[1240px] px-6 py-8 md:py-10 space-y-6">
      {/* Header & Navigation */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBackToStudio}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0284C7] hover:underline cursor-pointer mb-2"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Print Studio
          </button>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#0F2438] flex items-center gap-2.5">
            <Calculator className="h-7 w-7 text-[#0284C7]" />
            <span>Calculate Cost &amp; Paper Savings</span>
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[#47647E]">
            Estimate printing charges, compare single-sided vs double-sided totals, and check paper-saving layouts derived directly from your exact imposition setup.
          </p>
        </div>

        <button
          type="button"
          onClick={onBackToStudio}
          className="inline-flex items-center gap-2 rounded-lg border border-[#CBDCEB] bg-white px-4 py-2 text-xs font-semibold text-[#0F2438] hover:border-[#0284C7] hover:bg-[#F0F9FF] cursor-pointer whitespace-nowrap"
        >
          {pdfInfo ? (
            <>
              <FileText className="h-3.5 w-3.5 text-[#0284C7]" />
              <span>Edit PDF &amp; Pages in Studio</span>
            </>
          ) : (
            <>
              <UploadCloud className="h-3.5 w-3.5 text-[#0284C7]" />
              <span>Upload a PDF in Studio</span>
            </>
          )}
        </button>
      </div>

      {/* Interactive Setup & Context Strip (Synced with Print Studio) */}
      <section
        aria-label="Job settings for cost and waste calculation"
        className="rounded-2xl border border-[#D4E4F2] bg-white p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6F0F8] pb-3">
          <div className="flex items-center gap-2.5 text-xs">
            <FileText className="h-4 w-4 text-[#0284C7]" />
            {pdfInfo ? (
              <span className="text-[#0F2438]">
                Active document: <strong>{pdfInfo.fileName}</strong>{' '}
                <span className="font-mono text-[#47647E] tabular-nums">
                  ({activePlan.finalPageCount} active{' '}
                  {activePlan.finalPageCount === 1 ? 'page' : 'pages'} of{' '}
                  {pdfInfo.pageCount} source)
                </span>
              </span>
            ) : (
              <span className="text-[#47647E]">
                No PDF uploaded yet — adjust page count &amp; layout below to run a quick estimate anytime.
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-[#176B91] tabular-nums">
            <span>{activePlan.scaleDescription}</span>
            <span aria-hidden="true">·</span>
            <span>{activePlan.printerInstructions.orientationLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-[#0F2438]">
              {activePlan.physicalSheets}{' '}
              {activePlan.physicalSheets === 1 ? 'sheet' : 'sheets'} needed
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {!pdfInfo && (
            <label className="block">
              <span className="block text-[11px] font-semibold text-[#47647E] mb-1">
                Document pages
              </span>
              <input
                type="number"
                min={1}
                max={1000}
                value={estimatorPageCount}
                onChange={(e) =>
                  setEstimatorPageCount(Math.max(1, Math.min(1000, Number(e.target.value) || 1)))
                }
                className="w-full rounded-lg border border-[#CBDCEB] bg-[#F8FBFE] px-3 py-2 font-mono text-xs tabular-nums text-[#0F2438] focus:border-[#0284C7] focus:bg-white focus:outline-none"
              />
            </label>
          )}

          <label className="block">
            <span className="block text-[11px] font-semibold text-[#47647E] mb-1">
              Finished page size
            </span>
            <select
              value={simpleConfig.finalPageSize}
              onChange={(e) =>
                onSimpleChange({
                  ...simpleConfig,
                  finalPageSize: e.target.value as PageSizePreset,
                })
              }
              className="w-full rounded-lg border border-[#CBDCEB] bg-[#F8FBFE] px-3 py-2 text-xs font-semibold text-[#0F2438] focus:border-[#0284C7] focus:bg-white focus:outline-none"
            >
              <option value="A5">A5 (148 × 210 mm)</option>
              <option value="A6">A6 (105 × 148 mm)</option>
              <option value="A7">A7 (74 × 105 mm)</option>
              <option value="custom">
                Custom ({Math.round(simpleConfig.customPageSizeMm.width)} ×{' '}
                {Math.round(simpleConfig.customPageSizeMm.height)} mm)
              </option>
            </select>
          </label>

          <label className="block">
            <span className="block text-[11px] font-semibold text-[#47647E] mb-1">
              Printing paper
            </span>
            <select
              value={simpleConfig.printingPaper}
              onChange={(e) =>
                onSimpleChange({
                  ...simpleConfig,
                  printingPaper: e.target.value as PaperSizePreset,
                })
              }
              className="w-full rounded-lg border border-[#CBDCEB] bg-[#F8FBFE] px-3 py-2 text-xs font-semibold text-[#0F2438] focus:border-[#0284C7] focus:bg-white focus:outline-none"
            >
              <option value="A4">A4 (210 × 297 mm)</option>
              <option value="A3">A3 (297 × 420 mm)</option>
              <option value="custom">
                Custom ({Math.round(simpleConfig.customPaperSizeMm.width)} ×{' '}
                {Math.round(simpleConfig.customPaperSizeMm.height)} mm)
              </option>
            </select>
          </label>

          <label className="block">
            <span className="block text-[11px] font-semibold text-[#47647E] mb-1">
              Paper orientation
            </span>
            <select
              value={advancedConfig.orientation}
              onChange={(e) =>
                onAdvancedChange({
                  ...advancedConfig,
                  orientation: e.target.value as SheetOrientationOption,
                })
              }
              className="w-full rounded-lg border border-[#CBDCEB] bg-[#F8FBFE] px-3 py-2 text-xs font-semibold text-[#0F2438] focus:border-[#0284C7] focus:bg-white focus:outline-none"
            >
              <option value="auto">Auto ({activePlan.sheetOrientation})</option>
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
          </label>

          <label className="block">
            <span className="block text-[11px] font-semibold text-[#47647E] mb-1">
              Printing sides
            </span>
            <select
              value={simpleConfig.sidedness}
              onChange={(e) =>
                onSimpleChange({
                  ...simpleConfig,
                  sidedness: e.target.value as PrintSidedness,
                })
              }
              className="w-full rounded-lg border border-[#CBDCEB] bg-[#F8FBFE] px-3 py-2 text-xs font-semibold text-[#0F2438] focus:border-[#0284C7] focus:bg-white focus:outline-none"
            >
              <option value="double">Double-sided</option>
              <option value="single">Single-sided</option>
            </select>
          </label>
        </div>
      </section>

      {/* Paper & Printing Cost Calculator */}
      <CostCalculatorCard
        sourcePageCount={effectiveSourcePageCount}
        simpleConfig={simpleConfig}
        advancedConfig={advancedConfig}
        sourcePagesMeta={pdfInfo?.sourcePagesMeta}
        excludedPages={activeExcludedPages}
        logicalSequence={activeLogicalSequence}
        costInputs={costInputs}
        onChangeCostInputs={onChangeCostInputs}
        onChangeSidedness={(sidedness) =>
          onSimpleChange({ ...simpleConfig, sidedness })
        }
        hasDocument={Boolean(pdfInfo)}
      />

      {/* Paper Waste Optimiser */}
      <PaperOptimiserCard
        sourcePageCount={effectiveSourcePageCount}
        simpleConfig={simpleConfig}
        advancedConfig={advancedConfig}
        plan={activePlan}
        sourcePagesMeta={pdfInfo?.sourcePagesMeta}
        excludedPages={activeExcludedPages}
        logicalSequence={activeLogicalSequence}
        onApplyRecommendation={onApplyOptimisation}
      />
    </div>
  );
};

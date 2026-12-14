import React, { Suspense, lazy, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Printer,
  Scissors,
} from 'lucide-react';
import type {
  AdvancedConfig,
  ComputedPlan,
  PrintSidedness,
  SimpleConfig,
  UploadedPdfInfo,
} from '../types/imposition';
import type { PrintCostInputs } from '../types/cost';
import { buildDownloadFilename } from '../utils/pdfValidation';
import { VisualCuttingGuide } from './VisualCuttingGuide';
import { PaperTutorials } from './PaperTutorials';
import { PageMappingDebugger } from './PageMappingDebugger';
import { PrintShopPackCard } from './PrintShopPackCard';
import { DuplexTestSheetCard } from './DuplexTestSheetCard';
import { CostCalculatorCard } from './CostCalculatorCard';

const LazyPaperPlaybookAnimator = lazy(() =>
  import('./demo/PaperPlaybookAnimator').then((mod) => ({
    default: mod.PaperPlaybookAnimator,
  }))
);

interface ResultsViewProps {
  pdfInfo: UploadedPdfInfo;
  simpleConfig: SimpleConfig;
  advancedConfig: AdvancedConfig;
  plan: ComputedPlan;
  outputPdfBytes: Uint8Array;
  downloadFilename?: string;
  costInputs?: PrintCostInputs;
  onChangeCostInputs?: (next: PrintCostInputs) => void;
  onDownloadPdf: () => void;
  onBackToStudio: () => void;
  onBackToPreview?: () => void;
}

export const ResultsView: React.FC<ResultsViewProps> = ({
  pdfInfo,
  simpleConfig,
  advancedConfig,
  plan,
  outputPdfBytes,
  downloadFilename,
  costInputs,
  onChangeCostInputs,
  onDownloadPdf,
  onBackToStudio,
  onBackToPreview,
}) => {
  const [copied, setCopied] = useState(false);
  const [calcSidednessOverride, setCalcSidednessOverride] =
    useState<PrintSidedness | null>(null);
  const resolvedFilename = downloadFilename ?? buildDownloadFilename(simpleConfig, plan);
  const effectiveCalcSimple: SimpleConfig = calcSidednessOverride
    ? { ...simpleConfig, sidedness: calcSidednessOverride }
    : simpleConfig;

  const handleCopyInstructions = async () => {
    try {
      await navigator.clipboard.writeText(plan.printerInstructions.plainTextSummary);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback copy via textarea if clipboard permission blocked
      const ta = document.createElement('textarea');
      ta.value = plan.printerInstructions.plainTextSummary;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  return (
    <div className="mx-auto max-w-[1240px] px-6 py-8 md:py-10 space-y-10">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DCEAF5] pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-4 mb-2">
            {onBackToPreview && (
              <button
                type="button"
                onClick={onBackToPreview}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#176B91] hover:underline cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to Print Preview Studio
              </button>
            )}
            <button
              type="button"
              onClick={onBackToStudio}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#47647E] hover:text-[#0F2438] hover:underline cursor-pointer"
            >
              Adjust Size or Paper Settings
            </button>
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0F2438] sm:text-3xl">
            Your Ready-to-Print PDF &amp; Cutting Guide
          </h1>
          <p className="mt-1 text-sm text-[#47647E]">
            {pdfInfo.fileName} · {plan.scaleDescription} · {simpleConfig.sidedness === 'double' ? 'Double-sided' : 'Single-sided'}
          </p>
        </div>
      </div>

      {/* SECTION A — PRINT SHOP READY PACK & DOWNLOADS */}
      <section
        aria-labelledby="section-download-heading"
        className="rounded-2xl border border-[#B8D7EC] bg-white p-6 sm:p-8 space-y-6"
      >
        <div className="space-y-2">
          <span className="text-xs font-bold tracking-wide text-[#0284C7]">
            A. Print Shop Ready Pack
          </span>
          <h2
            id="section-download-heading"
            className="font-display text-2xl font-bold text-[#0F2438]"
          >
            Ready for your printer or print shop
          </h2>
          <p className="max-w-2xl text-sm leading-relaxed text-[#47647E]">
            Download the print-ready PDF by itself, grab the one-page{' '}
            <strong className="font-mono text-xs text-[#0F2438]">Print_Instructions.pdf</strong>{' '}
            job ticket, or download both bundled together in a Complete Print Pack.
          </p>
        </div>

        <PrintShopPackCard
          pdfInfo={pdfInfo}
          simpleConfig={simpleConfig}
          plan={plan}
          outputPdfBytes={outputPdfBytes}
          downloadFilename={resolvedFilename}
          onDownloadImposedPdf={onDownloadPdf}
        />

        {/* Clean 3-Stat Summary Strip */}
        <dl className="mt-6 grid grid-cols-1 gap-4 border-t border-[#E6F0F8] pt-6 sm:grid-cols-3">
          <div>
            <dt className="text-xs font-medium text-[#5B7690]">Physical paper sheets needed</dt>
            <dd className="mt-1 font-display text-2xl font-bold text-[#0F2438] tabular-nums">
              {plan.physicalSheets}{' '}
              <span className="text-base font-normal text-[#47647E]">
                {plan.physicalSheets === 1 ? 'sheet' : 'sheets'} of{' '}
                {plan.printerInstructions.paperSizeLabel}
              </span>
            </dd>
          </div>

          <div>
            <dt className="text-xs font-medium text-[#5B7690]">Number of PDF sides</dt>
            <dd className="mt-1 font-display text-2xl font-bold text-[#0F2438] tabular-nums">
              {plan.pdfSides}{' '}
              <span className="text-base font-normal text-[#47647E]">
                {plan.pdfSides === 1 ? 'PDF page' : 'PDF sides'}
              </span>
            </dd>
          </div>

          <div>
            <dt className="text-xs font-medium text-[#5B7690]">Final cut booklet pages</dt>
            <dd className="mt-1 font-display text-2xl font-bold text-[#0F2438] tabular-nums">
              {plan.finalPageCount}{' '}
              <span className="text-base font-normal text-[#47647E]">
                pages ({simpleConfig.finalPageSize === 'custom'
                  ? `${Math.round(plan.targetPageWidthMm)}×${Math.round(plan.targetPageHeightMm)}mm`
                  : simpleConfig.finalPageSize})
              </span>
            </dd>
          </div>
        </dl>
      </section>

      {/* SECTION B — SEND TO YOUR PRINTER */}
      <section
        aria-labelledby="section-printer-heading"
        className="rounded-2xl border border-[#D4E4F2] bg-white p-6 sm:p-8"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
          <div>
            <span className="text-xs font-bold tracking-wide text-[#0284C7]">
              B. Send to Your Printer
            </span>
            <h2
              id="section-printer-heading"
              className="mt-1 flex items-center gap-2 font-display text-2xl font-bold text-[#0F2438]"
            >
              <Printer className="h-6 w-6 text-[#0284C7]" />
              Exact Printer Settings
            </h2>
            <p className="mt-1 text-sm text-[#47647E]">
              Match these 7 settings in your printer window (or hand them to a print shop).
            </p>
          </div>

          <button
            type="button"
            onClick={handleCopyInstructions}
            className="inline-flex items-center gap-2 rounded-lg border border-[#CBDCEB] bg-[#F8FBFE] px-4 py-2.5 text-sm font-semibold text-[#0F2438] transition-colors hover:bg-[#E0F2FE]/60 cursor-pointer whitespace-nowrap shrink-0"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-[#059669]" />
                <span>Instructions Copied!</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4 text-[#0284C7]" />
                <span>Copy Printer Instructions</span>
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2 lg:grid-cols-3 border-t border-[#E6F0F8] pt-5">
          {[
            { label: 'Paper size', value: plan.printerInstructions.paperSizeLabel },
            { label: 'Orientation', value: plan.printerInstructions.orientationLabel },
            { label: 'Two-sided printing', value: plan.printerInstructions.sidednessLabel },
            { label: 'Flip edge setting', value: plan.printerInstructions.flipEdgeLabel },
            { label: 'Scale / Zoom', value: plan.printerInstructions.scaleLabel },
            { label: 'Pages per sheet (in printer)', value: plan.printerInstructions.pagesPerSheetLabel },
            { label: 'Booklet mode (in printer)', value: plan.printerInstructions.bookletModeLabel },
          ].map((row) => (
            <div
              key={row.label}
              className="flex flex-col justify-between border-b border-[#EBF3FA] py-3.5"
            >
              <span className="text-xs font-medium text-[#5B7690]">{row.label}</span>
              <span className="mt-1 font-display text-base font-bold text-[#0F2438]">
                {row.value}
              </span>
            </div>
          ))}
        </div>

        <div className="mt-6 pt-6 border-t border-[#E6F0F8]">
          <DuplexTestSheetCard simpleConfig={simpleConfig} plan={plan} />
        </div>
      </section>

      {/* COST CALCULATOR ESTIMATE FOR THIS JOB */}
      {costInputs && onChangeCostInputs && (
        <CostCalculatorCard
          sourcePageCount={pdfInfo.pageCount}
          simpleConfig={effectiveCalcSimple}
          advancedConfig={advancedConfig}
          sourcePagesMeta={pdfInfo.sourcePagesMeta}
          excludedPages={plan.excludedSourcePages}
          logicalSequence={plan.logicalSequence}
          costInputs={costInputs}
          onChangeCostInputs={onChangeCostInputs}
          onChangeSidedness={(sidedness) => setCalcSidednessOverride(sidedness)}
          hasDocument={true}
        />
      )}

      {/* SECTION C — AFTER PRINTING: CUT AND ARRANGE */}
      <section
        aria-labelledby="section-cut-heading"
        className="rounded-2xl border border-[#D4E4F2] bg-white p-6 sm:p-8"
      >
        <div className="mb-6">
          <span className="text-xs font-bold tracking-wide text-[#0284C7]">
            C. After Printing — Cut and Arrange
          </span>
          <h2
            id="section-cut-heading"
            className="mt-1 flex items-center gap-2 font-display text-2xl font-bold text-[#0F2438]"
          >
            <Scissors className="h-6 w-6 text-[#0284C7]" />
            Visual Cutting &amp; Stacking Guide
          </h2>
          <p className="mt-1 text-sm text-[#47647E]">
            Follow this interactive visual guide built from your actual printed sheets. Step
            through cutting, checking front &amp; back numbers, and stacking for binding.
          </p>
        </div>

        <VisualCuttingGuide plan={plan} pdfInfo={pdfInfo} />
      </section>

      {/* RELEVANT ANIMATED PAPER TUTORIALS */}
      <section aria-labelledby="section-tutorials-heading" className="space-y-5">
        <div>
          <span className="text-xs font-bold tracking-wide text-[#0284C7]">
            Helpful Paper Guides for Your Setup
          </span>
          <h2
            id="section-tutorials-heading"
            className="mt-1 font-display text-2xl font-bold text-[#0F2438]"
          >
            Quick Visual Tutorials
          </h2>
          <p className="mt-1 text-sm text-[#47647E]">
            Showing only the tutorials that apply to your selected paper size and printing mode.
          </p>
        </div>

        <PaperTutorials
          simpleConfig={simpleConfig}
          plan={plan}
          onlyRelevant={true}
        />

        <Suspense
          fallback={
            <div className="rounded-2xl border border-[#D4E4F2] bg-white p-6 text-center text-xs text-[#47647E]">
              Loading Paper Playbook...
            </div>
          }
        >
          <LazyPaperPlaybookAnimator plan={plan} useEducationalPalette={false} />
        </Suspense>
      </section>

      <PageMappingDebugger plan={plan} />
    </div>
  );
};

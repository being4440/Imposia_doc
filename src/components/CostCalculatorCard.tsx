import React, { useMemo } from 'react';
import {
  AlertTriangle,
  Calculator,
  IndianRupee,
  RotateCcw,
} from 'lucide-react';
import type {
  AdvancedConfig,
  LogicalPageEntry,
  PrintSidedness,
  SimpleConfig,
  SourcePageMetric,
} from '../types/imposition';
import type { PricingBasis, PrintCostInputs } from '../types/cost';
import {
  calculatePrintCosts,
  createDefaultCostInputs,
  formatInr,
} from '../utils/costCalculator';

interface CostCalculatorCardProps {
  sourcePageCount: number;
  simpleConfig: SimpleConfig;
  advancedConfig: AdvancedConfig;
  sourcePagesMeta?: SourcePageMetric[];
  excludedPages?: number[];
  logicalSequence?: LogicalPageEntry[];
  costInputs: PrintCostInputs;
  onChangeCostInputs: (next: PrintCostInputs) => void;
  onChangeSidedness: (sidedness: PrintSidedness) => void;
  hasDocument?: boolean;
}

function parseOptionalRate(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

function parseNonNegativeNum(raw: string): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return 0;
  return num;
}

export const CostCalculatorCard: React.FC<CostCalculatorCardProps> = ({
  sourcePageCount,
  simpleConfig,
  advancedConfig,
  sourcePagesMeta,
  excludedPages,
  logicalSequence,
  costInputs,
  onChangeCostInputs,
  onChangeSidedness,
  hasDocument = true,
}) => {
  const result = useMemo(
    () =>
      calculatePrintCosts({
        sourcePageCount,
        simpleConfig,
        advancedConfig,
        inputs: costInputs,
        sourcePagesMeta,
        sequenceOptions:
          logicalSequence && logicalSequence.length > 0
            ? { logicalSequence }
            : excludedPages && excludedPages.length > 0
            ? { excludedPages }
            : undefined,
      }),
    [
      sourcePageCount,
      simpleConfig,
      advancedConfig,
      costInputs,
      sourcePagesMeta,
      excludedPages,
      logicalSequence,
    ]
  );

  const isA4 = simpleConfig.printingPaper === 'A4';
  const sel = result.selectedBreakdown;

  const rateUnitLabel =
    costInputs.pricingBasis === 'per-sheet'
      ? `per ${result.paperSizeLabel} sheet`
      : 'per printed side';

  return (
    <section
      aria-labelledby="cost-calculator-heading"
      className="rounded-2xl border border-[#D4E4F2] bg-white p-6 sm:p-7 space-y-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E6F0F8] pb-4">
        <div>
          <span className="text-xs font-bold tracking-wide text-[#0284C7]">
            Printing Expense Estimator
          </span>
          <h2
            id="cost-calculator-heading"
            className="mt-0.5 flex items-center gap-2 font-display text-xl font-bold text-[#0F2438]"
          >
            <Calculator className="h-5 w-5 text-[#0284C7]" />
            Paper &amp; Printing Cost Calculator
          </h2>
          <p className="mt-1 text-sm text-[#47647E]">
            Live estimates calculated directly from your imposed sheet layout (
            {hasDocument
              ? `${result.activePages} ${result.activePages === 1 ? 'page' : 'pages'}`
              : 'sample 8 pages preview'}
            ).
          </p>
        </div>

        <button
          type="button"
          onClick={() => onChangeCostInputs(createDefaultCostInputs(simpleConfig.printingPaper))}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBDCEB] bg-[#F8FBFE] px-3 py-2 text-xs font-semibold text-[#0F2438] hover:border-[#0284C7] hover:bg-[#EFF8FC] cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="h-3.5 w-3.5 text-[#0284C7]" />
          <span>Reset to indicative defaults</span>
        </button>
      </div>

      {/* Non-A4 Paper Rate Guardrail */}
      {!isA4 && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-3.5 text-xs text-[#92400E]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
          <div>
            <div className="font-bold text-[#78350F]">
              Different rate needed for {result.paperSizeLabel} paper
            </div>
            <p className="mt-0.5 leading-relaxed">
              The indicative ₹3 / ₹5 defaults apply only to standard A4 sheets. Print shops usually charge a different rate for {result.paperSizeLabel} sheets — enter your shop&apos;s rate below to calculate a reliable estimate.
            </p>
          </div>
        </div>
      )}

      {/* Row 1: Printing Mode & Pricing Basis */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div className="space-y-2">
          <div className="text-xs font-bold text-[#0F2438]">Printing mode</div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'single', label: 'Single-sided' },
                { id: 'double', label: 'Double-sided' },
              ] as Array<{ id: PrintSidedness; label: string }>
            ).map((opt) => {
              const active = simpleConfig.sidedness === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeSidedness(opt.id)}
                  className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'border-[#0284C7] bg-[#E0F2FE]/65 text-[#0F2438]'
                      : 'border-[#DCEAF5] bg-[#F8FBFE] text-[#47647E] hover:border-[#7DD3FC]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-bold text-[#0F2438]">How does your print shop charge?</div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'per-sheet', label: 'Rate per physical sheet' },
                { id: 'per-side', label: 'Rate per printed side' },
              ] as Array<{ id: PricingBasis; label: string }>
            ).map((opt) => {
              const active = costInputs.pricingBasis === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    onChangeCostInputs({ ...costInputs, pricingBasis: opt.id })
                  }
                  className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'border-[#0284C7] bg-[#E0F2FE]/65 text-[#0F2438]'
                      : 'border-[#DCEAF5] bg-[#F8FBFE] text-[#47647E] hover:border-[#7DD3FC]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Row 2: Independent Single-sided & Double-sided Rates */}
      <div className="rounded-xl border border-[#DCEAF5] bg-[#F8FBFE] p-4 space-y-3">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="block text-xs font-semibold text-[#0F2438] mb-1">
              Single-sided rate (₹ {rateUnitLabel})
            </span>
            <div className="relative">
              <IndianRupee className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#5B7690]" />
              <input
                type="number"
                min={0}
                step="0.5"
                placeholder={isA4 ? '3' : 'Enter shop rate'}
                value={costInputs.singleSidedRate ?? ''}
                onChange={(e) =>
                  onChangeCostInputs({
                    ...costInputs,
                    singleSidedRate: parseOptionalRate(e.target.value),
                  })
                }
                className="w-full rounded-lg border border-[#CBDCEB] bg-white pl-9 pr-3 py-2 font-mono text-sm tabular-nums text-[#0F2438] focus:border-[#0284C7] focus:outline-none"
              />
            </div>
          </label>

          <label className="block">
            <span className="block text-xs font-semibold text-[#0F2438] mb-1">
              Double-sided rate (₹ {rateUnitLabel})
            </span>
            <div className="relative">
              <IndianRupee className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#5B7690]" />
              <input
                type="number"
                min={0}
                step="0.5"
                placeholder={isA4 ? '5' : 'Enter shop rate'}
                value={costInputs.doubleSidedRate ?? ''}
                onChange={(e) =>
                  onChangeCostInputs({
                    ...costInputs,
                    doubleSidedRate: parseOptionalRate(e.target.value),
                  })
                }
                className="w-full rounded-lg border border-[#CBDCEB] bg-white pl-9 pr-3 py-2 font-mono text-sm tabular-nums text-[#0F2438] focus:border-[#0284C7] focus:outline-none"
              />
            </div>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5B7690]">
          <span>
            Approximate rates — actual prices vary by print shop, paper quality, colour/B&amp;W and order quantity.
          </span>

          {costInputs.pricingBasis === 'per-side' && (
            <label className="inline-flex items-center gap-2 text-xs text-[#334E68] cursor-pointer">
              <input
                type="checkbox"
                checked={costInputs.chargeBlankSides}
                onChange={(e) =>
                  onChangeCostInputs({
                    ...costInputs,
                    chargeBlankSides: e.target.checked,
                  })
                }
                className="h-3.5 w-3.5 rounded border-[#CBDCEB] text-[#0284C7] focus:ring-[#0284C7]"
              />
              <span>Bill blank back sides too</span>
            </label>
          )}
        </div>
      </div>

      {/* Row 3: Wastage & Optional Finishing / Binding / Other Charges */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="block">
          <span className="block text-xs font-medium text-[#47647E] mb-1">
            Extra wastage sheets
          </span>
          <input
            type="number"
            min={0}
            step={1}
            value={costInputs.wastageSheets}
            onChange={(e) =>
              onChangeCostInputs({
                ...costInputs,
                wastageSheets: Math.round(parseNonNegativeNum(e.target.value)),
              })
            }
            className="w-full rounded-lg border border-[#CBDCEB] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#0F2438] focus:border-[#0284C7] focus:outline-none"
          />
        </label>

        <label className="block">
          <span className="block text-xs font-medium text-[#47647E] mb-1">
            Cutting / finishing (₹)
          </span>
          <input
            type="number"
            min={0}
            step="1"
            value={costInputs.finishingCost}
            onChange={(e) =>
              onChangeCostInputs({
                ...costInputs,
                finishingCost: parseNonNegativeNum(e.target.value),
              })
            }
            className="w-full rounded-lg border border-[#CBDCEB] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#0F2438] focus:border-[#0284C7] focus:outline-none"
          />
        </label>

        <label className="block">
          <span className="block text-xs font-medium text-[#47647E] mb-1">
            Binding (₹ optional)
          </span>
          <input
            type="number"
            min={0}
            step="1"
            value={costInputs.bindingCost}
            onChange={(e) =>
              onChangeCostInputs({
                ...costInputs,
                bindingCost: parseNonNegativeNum(e.target.value),
              })
            }
            className="w-full rounded-lg border border-[#CBDCEB] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#0F2438] focus:border-[#0284C7] focus:outline-none"
          />
        </label>

        <label className="block">
          <span className="block text-xs font-medium text-[#47647E] mb-1">
            Other charges (₹)
          </span>
          <input
            type="number"
            min={0}
            step="1"
            value={costInputs.otherCharges}
            onChange={(e) =>
              onChangeCostInputs({
                ...costInputs,
                otherCharges: parseNonNegativeNum(e.target.value),
              })
            }
            className="w-full rounded-lg border border-[#CBDCEB] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#0F2438] focus:border-[#0284C7] focus:outline-none"
          />
        </label>
      </div>

      {/* Row 4: Single-Sided vs Double-Sided Comparison Table + Active Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Comparison Matrix */}
        <div className="lg:col-span-7 space-y-2.5">
          <h3 className="font-display text-sm font-bold text-[#0F2438]">
            Single-sided vs Double-sided Comparison ({result.paperSizeLabel})
          </h3>
          <div className="overflow-x-auto rounded-xl border border-[#D4E4F2]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-[#F2F7FC] text-[#47647E]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Detail</th>
                  <th
                    className={`py-2.5 px-3 text-right font-semibold ${
                      result.selectedMode === 'single'
                        ? 'bg-[#E0F2FE] text-[#0F2438]'
                        : ''
                    }`}
                  >
                    Single-sided {result.selectedMode === 'single' ? '(Selected)' : ''}
                  </th>
                  <th
                    className={`py-2.5 px-3 text-right font-semibold ${
                      result.selectedMode === 'double'
                        ? 'bg-[#E0F2FE] text-[#0F2438]'
                        : ''
                    }`}
                  >
                    Double-sided {result.selectedMode === 'double' ? '(Selected)' : ''}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6F0F8] font-mono tabular-nums text-[#0F2438]">
                <tr>
                  <td className="py-2 px-3 font-sans text-[#47647E]">Pages per physical sheet</td>
                  <td className={`py-2 px-3 text-right ${result.selectedMode === 'single' ? 'bg-[#F5FAFD] font-semibold' : ''}`}>
                    {result.singleSided.pagesPerSheet}
                  </td>
                  <td className={`py-2 px-3 text-right ${result.selectedMode === 'double' ? 'bg-[#F5FAFD] font-semibold' : ''}`}>
                    {result.doubleSided.pagesPerSheet}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-sans text-[#47647E]">Required physical sheets</td>
                  <td className={`py-2 px-3 text-right ${result.selectedMode === 'single' ? 'bg-[#F5FAFD] font-semibold' : ''}`}>
                    {result.singleSided.physicalSheets}
                  </td>
                  <td className={`py-2 px-3 text-right ${result.selectedMode === 'double' ? 'bg-[#F5FAFD] font-semibold' : ''}`}>
                    {result.doubleSided.physicalSheets}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-sans text-[#47647E]">Total sheets (with wastage)</td>
                  <td className={`py-2 px-3 text-right ${result.selectedMode === 'single' ? 'bg-[#F5FAFD] font-semibold' : ''}`}>
                    {result.singleSided.totalEstimatedSheets}
                  </td>
                  <td className={`py-2 px-3 text-right ${result.selectedMode === 'double' ? 'bg-[#F5FAFD] font-semibold' : ''}`}>
                    {result.doubleSided.totalEstimatedSheets}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-sans text-[#47647E]">Billable printed sides</td>
                  <td className={`py-2 px-3 text-right ${result.selectedMode === 'single' ? 'bg-[#F5FAFD] font-semibold' : ''}`}>
                    {result.singleSided.billableSides}
                  </td>
                  <td className={`py-2 px-3 text-right ${result.selectedMode === 'double' ? 'bg-[#F5FAFD] font-semibold' : ''}`}>
                    {result.doubleSided.billableSides}
                    {result.doubleSided.blankPdfSides > 0 && !costInputs.chargeBlankSides
                      ? ` (${result.doubleSided.blankPdfSides} blank excl.)`
                      : ''}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-sans text-[#47647E]">
                    Rate ({costInputs.pricingBasis === 'per-sheet' ? 'per sheet' : 'per side'})
                  </td>
                  <td className={`py-2 px-3 text-right ${result.selectedMode === 'single' ? 'bg-[#F5FAFD] font-semibold' : ''}`}>
                    {formatInr(result.singleSided.rate)}
                  </td>
                  <td className={`py-2 px-3 text-right ${result.selectedMode === 'double' ? 'bg-[#F5FAFD] font-semibold' : ''}`}>
                    {formatInr(result.doubleSided.rate)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-sans font-semibold text-[#0F2438]">Estimated printing cost</td>
                  <td className={`py-2 px-3 text-right font-semibold ${result.selectedMode === 'single' ? 'bg-[#EFF8FC]' : ''}`}>
                    {formatInr(result.singleSided.printingCostWithWastage)}
                  </td>
                  <td className={`py-2 px-3 text-right font-semibold ${result.selectedMode === 'double' ? 'bg-[#EFF8FC]' : ''}`}>
                    {formatInr(result.doubleSided.printingCostWithWastage)}
                  </td>
                </tr>
                <tr className="bg-[#F8FBFE]">
                  <td className="py-2.5 px-3 font-sans font-bold text-[#0F2438]">
                    Total estimated cost
                  </td>
                  <td className={`py-2.5 px-3 text-right font-bold ${result.selectedMode === 'single' ? 'bg-[#E0F2FE] text-[#0369A1]' : ''}`}>
                    {formatInr(result.singleSided.totalEstimatedCost)}
                  </td>
                  <td className={`py-2.5 px-3 text-right font-bold ${result.selectedMode === 'double' ? 'bg-[#E0F2FE] text-[#0369A1]' : ''}`}>
                    {formatInr(result.doubleSided.totalEstimatedCost)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-[11px] leading-relaxed text-[#5B7690]">
            Double-sided printing uses fewer physical sheets than printing the same pages single-sided, though per-sheet shop rates can be higher — always compare both totals before printing.
          </p>
        </div>

        {/* Selected Mode Highlighted Cost Summary */}
        <div className="lg:col-span-5 rounded-xl border border-[#B8D7EC] bg-[#F5FAFD] p-4 space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#0F2438]">
              Selected: {sel.modeLabel}
            </h3>
            <span className="font-mono text-xs text-[#176B91] tabular-nums">
              {costInputs.pricingBasis === 'per-sheet' ? 'Per-sheet rate' : 'Per-side rate'}
            </span>
          </div>

          {result.rateUnavailableReason ? (
            <div className="rounded-lg border border-[#FCD34D] bg-[#FFFBEB] p-3 text-xs text-[#92400E]">
              {result.rateUnavailableReason}
            </div>
          ) : (
            <div className="rounded-lg border border-[#DCEAF5] bg-white px-4 py-3 flex items-baseline justify-between">
              <span className="text-xs font-semibold text-[#47647E]">Total estimated cost</span>
              <span className="font-display text-2xl font-bold text-[#0284C7] tabular-nums">
                {formatInr(sel.totalEstimatedCost)}
              </span>
            </div>
          )}

          <dl className="divide-y divide-[#E2EEF7] text-xs">
            <div className="flex items-center justify-between py-1.5">
              <dt className="text-[#47647E]">Physical sheets / wastage</dt>
              <dd className="font-mono font-semibold text-[#0F2438] tabular-nums">
                {sel.physicalSheets} + {sel.wastageSheets} = {sel.totalEstimatedSheets}
              </dd>
            </div>
            <div className="flex items-center justify-between py-1.5">
              <dt className="text-[#47647E]">Billable printed sides</dt>
              <dd className="font-mono font-semibold text-[#0F2438] tabular-nums">
                {sel.billableSides} (of {sel.outputPdfSides} PDF sides)
              </dd>
            </div>
            <div className="flex items-center justify-between py-1.5">
              <dt className="text-[#47647E]">Base printing charge</dt>
              <dd className="font-mono font-semibold text-[#0F2438] tabular-nums">
                {formatInr(sel.basePrintingCost)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-1.5">
              <dt className="text-[#47647E]">Wastage allowance charge</dt>
              <dd className="font-mono font-semibold text-[#0F2438] tabular-nums">
                {formatInr(sel.wastageCost)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-1.5">
              <dt className="text-[#47647E]">Finishing, binding &amp; other</dt>
              <dd className="font-mono font-semibold text-[#0F2438] tabular-nums">
                {formatInr(sel.extrasCost)}
              </dd>
            </div>
          </dl>

          {result.cheaperMode && result.cheaperMode !== 'equal' && result.costDifferenceInr !== null && (
            <p className="text-[11px] font-medium text-[#176B91]">
              Based on your current rates,{' '}
              <strong>
                {result.cheaperMode === 'double' ? 'double-sided' : 'single-sided'}
              </strong>{' '}
              is lower by {formatInr(result.costDifferenceInr)}.
            </p>
          )}

          <p className="text-[11px] text-[#5B7690] border-t border-[#E2EEF7] pt-2">
            Estimated cost only. Confirm the final rate with your printing shop.
          </p>
        </div>
      </div>
    </section>
  );
};

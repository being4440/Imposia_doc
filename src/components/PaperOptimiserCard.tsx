import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Leaf,
  Sparkles,
} from 'lucide-react';
import type {
  AdvancedConfig,
  ComputedPlan,
  LogicalPageEntry,
  SimpleConfig,
  SourcePageMetric,
} from '../types/imposition';
import type { EvaluatedPaperOption } from '../types/optimiser';
import {
  buildAppliedConfigFromRecommendation,
  evaluatePaperOptimisation,
} from '../utils/paperOptimiser';

interface PaperOptimiserCardProps {
  sourcePageCount: number;
  simpleConfig: SimpleConfig;
  advancedConfig: AdvancedConfig;
  plan: ComputedPlan;
  sourcePagesMeta?: SourcePageMetric[];
  excludedPages?: number[];
  logicalSequence?: LogicalPageEntry[];
  onApplyRecommendation: (
    nextSimple: SimpleConfig,
    nextAdvanced: AdvancedConfig
  ) => void;
}

export const PaperOptimiserCard: React.FC<PaperOptimiserCardProps> = ({
  sourcePageCount,
  simpleConfig,
  advancedConfig,
  plan,
  sourcePagesMeta,
  excludedPages,
  logicalSequence,
  onApplyRecommendation,
}) => {
  const report = useMemo(
    () =>
      evaluatePaperOptimisation({
        sourcePageCount,
        simpleConfig,
        advancedConfig,
        currentPlan: plan,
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
      plan,
      sourcePagesMeta,
      excludedPages,
      logicalSequence,
    ]
  );

  const handleApply = (option: EvaluatedPaperOption) => {
    if (!option.isValid) return;
    const { nextSimple, nextAdvanced } = buildAppliedConfigFromRecommendation(
      option,
      simpleConfig,
      advancedConfig
    );
    onApplyRecommendation(nextSimple, nextAdvanced);
  };

  const rec = report.recommendedOption;

  return (
    <section
      aria-labelledby="paper-optimiser-heading"
      className="rounded-2xl border border-[#D4E4F2] bg-white p-6 sm:p-7 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E6F0F8] pb-4">
        <div>
          <span className="text-xs font-bold tracking-wide text-[#0284C7]">
            Layout &amp; Sheet Efficiency
          </span>
          <h2
            id="paper-optimiser-heading"
            className="mt-0.5 flex items-center gap-2 font-display text-xl font-bold text-[#0F2438]"
          >
            <Leaf className="h-5 w-5 text-[#0284C7]" />
            Paper Waste Optimiser
          </h2>
          <p className="mt-1 text-sm text-[#47647E]">
            Compares valid paper sizes and orientations using your exact finished page size,
            margins, gutters, and duplex rules. Changes are only applied if you approve them.
          </p>
        </div>
      </div>

      {/* Recommendation or Optimal Status Banner */}
      {rec ? (
        <div className="flex flex-col gap-4 rounded-xl border border-[#7DD3FC] bg-[#F0F9FF] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0369A1]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Recommended Configuration</span>
            </div>
            <h3 className="font-display text-base font-bold text-[#0F2438]">
              {report.summaryHeadline}
            </h3>
            <p className="text-xs leading-relaxed text-[#334E68]">
              {report.summaryDetail}
            </p>
            {rec.notes.length > 0 && (
              <p className="text-[11px] font-medium text-[#176B91]">
                Trade-off &amp; notes: {rec.notes.join(' · ')}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleApply(rec)}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-[#0284C7] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#0369A1] cursor-pointer whitespace-nowrap"
          >
            <span>Apply {rec.label}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : report.currentIsInvalid ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-4 text-xs text-[#92400E]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
          <div className="space-y-1">
            <div className="font-bold text-[#78350F]">{report.summaryHeadline}</div>
            <p className="leading-relaxed">{report.summaryDetail}</p>
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-4 text-xs text-[#065F46]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" />
          <div className="space-y-0.5">
            <div className="font-bold">{report.summaryHeadline}</div>
            <p className="leading-relaxed">{report.summaryDetail}</p>
          </div>
        </div>
      )}

      {/* Comparison Table */}
      <div className="overflow-x-auto rounded-xl border border-[#D4E4F2]">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="bg-[#F2F7FC] text-[#47647E]">
            <tr>
              <th className="py-2.5 px-3 font-semibold">Configuration</th>
              <th className="py-2.5 px-3 font-semibold text-right">Grid</th>
              <th className="py-2.5 px-3 font-semibold text-right">Pages / Side</th>
              <th className="py-2.5 px-3 font-semibold text-right">Sheets Needed</th>
              <th className="py-2.5 px-3 font-semibold text-right">Page Scale</th>
              <th className="py-2.5 px-3 font-semibold text-right">Efficiency</th>
              <th className="py-2.5 px-3 font-semibold">Notes &amp; Fit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6F0F8] text-[#0F2438]">
            {report.options.map((opt) => {
              const rowBg = !opt.isValid
                ? 'bg-[#FEF2F2]/40 text-[#6B859D]'
                : opt.isRecommended
                ? 'bg-[#F0F9FF]'
                : opt.isCurrent
                ? 'bg-[#F8FBFE]'
                : 'bg-white';

              return (
                <tr key={opt.id} className={rowBg}>
                  <td className="py-2.5 px-3 font-semibold whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <span>{opt.label}</span>
                      {opt.isCurrent && (
                        <span className="rounded bg-[#E2EEF7] px-1.5 py-0.5 text-[10px] font-semibold text-[#176B91]">
                          Current
                        </span>
                      )}
                      {opt.isRecommended && (
                        <span className="rounded bg-[#0284C7] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          Best
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {opt.cols} × {opt.rows}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {opt.pagesPerSide}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                    {opt.physicalSheets}
                    {opt.isValid && opt.sheetsSavedVsCurrent > 0 && (
                      <span className="ml-1 text-[10px] font-normal text-[#059669]">
                        (-{opt.sheetsSavedVsCurrent})
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {opt.scalePercent}%
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {opt.isValid ? `${opt.jobEfficiencyPercent}%` : 'Invalid'}
                  </td>
                  <td className="py-2.5 px-3 text-[11px] leading-snug max-w-[300px]">
                    {opt.isValid ? (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[#47647E]">{opt.notes.join(' · ')}</span>
                        {!opt.isCurrent && (
                          <button
                            type="button"
                            onClick={() => handleApply(opt)}
                            className="font-semibold text-[#0284C7] hover:underline cursor-pointer whitespace-nowrap"
                          >
                            Use this
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="text-[#B91C1C]">
                        Excluded: {opt.rejectionReason}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};

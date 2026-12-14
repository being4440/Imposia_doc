import React, { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  RotateCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import type { HealthIssue, HealthSeverity, PdfHealthReport } from '../types/health';

interface PdfHealthReportCardProps {
  report: PdfHealthReport | null;
  isChecking?: boolean;
  applyFinishedSizeToAllPages?: boolean;
  onChangeApplyFinishedSize?: (normalizeAll: boolean) => void;
  onCancelAndReviewDocument?: () => void;
  onReviewBlankPages?: (blankPages: number[]) => void;
  onRemoveBlankPages?: (blankPages: number[]) => void;
  blankPagesAlreadyExcluded?: boolean;
}

const SEVERITY_META: Record<
  HealthSeverity,
  { label: string; border: string; bg: string; text: string; icon: typeof Info }
> = {
  error: {
    label: 'Error',
    border: 'border-[#FCA5A5]',
    bg: 'bg-[#FEF2F2]',
    text: 'text-[#B91C1C]',
    icon: AlertOctagon,
  },
  warning: {
    label: 'Warning',
    border: 'border-[#FCD34D]',
    bg: 'bg-[#FFFBEB]',
    text: 'text-[#92400E]',
    icon: AlertTriangle,
  },
  info: {
    label: 'Information',
    border: 'border-[#BAE6FD]',
    bg: 'bg-[#F0F9FF]',
    text: 'text-[#0369A1]',
    icon: Info,
  },
};

export const PdfHealthReportCard: React.FC<PdfHealthReportCardProps> = ({
  report,
  isChecking = false,
  applyFinishedSizeToAllPages = true,
  onChangeApplyFinishedSize,
  onCancelAndReviewDocument,
  onReviewBlankPages,
  onRemoveBlankPages,
  blankPagesAlreadyExcluded = false,
}) => {
  const [expanded, setExpanded] = useState(true);
  const [showUncertainty, setShowUncertainty] = useState(false);

  if (isChecking) {
    return (
      <div className="rounded-xl border border-[#DCEAF5] bg-[#F8FBFE] p-4 text-xs text-[#47647E]">
        Running preflight Smart PDF Health Check across all pages...
      </div>
    );
  }

  if (!report) return null;

  const hasMixed = report.mixedDimensionPages.length > 0;
  const hasBlanks = report.blankPages.length > 0;
  const hasRotated = report.rotatedPages.length > 0;

  const statusHeadline =
    report.overallStatus === 'error'
      ? 'Preflight Error — Cannot proceed safely'
      : report.overallStatus === 'warning'
      ? `${report.warningCount} preflight ${report.warningCount === 1 ? 'warning' : 'warnings'} to review`
      : report.overallStatus === 'info'
      ? `Passed preflight with ${report.infoCount} informational ${report.infoCount === 1 ? 'note' : 'notes'}`
      : 'All preflight checks passed';

  const renderIssueRow = (issue: HealthIssue) => {
    const meta = SEVERITY_META[issue.severity];
    const Icon = meta.icon;

    return (
      <div
        key={issue.id}
        className={`rounded-xl border ${meta.border} ${meta.bg} p-3.5 space-y-2`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0">
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${meta.text}`} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#0F2438]">
                <span className={meta.text}>{meta.label}</span>
                <span aria-hidden="true" className="text-[#9BB6CE]">
                  ·
                </span>
                <span>{issue.title}</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#334E68]">{issue.message}</p>
            </div>
          </div>

          {issue.affectedPages.length > 0 && (
            <span className="font-mono text-[11px] font-semibold text-[#47647E] tabular-nums whitespace-nowrap">
              {issue.affectedPages.length}{' '}
              {issue.affectedPages.length === 1 ? 'page' : 'pages'} affected
            </span>
          )}
        </div>

        <div className="text-[11px] leading-relaxed text-[#47647E] pl-6">
          <strong className="text-[#0F2438]">Suggested action:</strong> {issue.suggestedAction}
          {issue.uncertaintyNote && (
            <span className="block mt-1 text-[#5B7690]">
              Note: {issue.uncertaintyNote}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <section
      aria-label="Smart PDF Health Report"
      className="rounded-xl border border-[#D4E4F2] bg-white overflow-hidden"
    >
      {/* Header Summary */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F8FBFE] px-4 py-3.5 border-b border-[#E6F0F8]">
        <div className="flex items-start gap-2.5 min-w-0">
          {report.overallStatus === 'error' ? (
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]" />
          ) : report.overallStatus === 'warning' ? (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#D97706]" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#059669]" />
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-sm font-bold text-[#0F2438]">
                Smart PDF Health Report
              </h3>
              <span className="font-mono text-[11px] text-[#5B7690] tabular-nums">
                {report.totalPagesInspected} pages inspected
              </span>
            </div>
            <p className="text-xs text-[#47647E] mt-0.5">{statusHeadline}</p>
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
          {report.errorCount > 0 && (
            <span className="font-semibold text-[#B91C1C]">
              {report.errorCount} err
            </span>
          )}
          {report.warningCount > 0 && (
            <span className="font-semibold text-[#B45309]">
              {report.warningCount} warn
            </span>
          )}
          {report.infoCount > 0 && (
            <span className="font-semibold text-[#0369A1]">
              {report.infoCount} info
            </span>
          )}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-[#CBDCEB] bg-white px-2.5 py-1 font-sans text-xs font-semibold text-[#0F2438] hover:border-[#0284C7] cursor-pointer whitespace-nowrap"
          >
            <span>{expanded ? 'Hide details' : 'Show report'}</span>
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="p-4 space-y-4">
          {report.issues.length === 0 ? (
            <p className="text-xs leading-relaxed text-[#334E68]">
              Every page has consistent dimensions, clean margins, upright reading orientation, and no detected blanks or low-resolution warnings.
            </p>
          ) : (
            <div className="space-y-2.5">{report.issues.map(renderIssueRow)}</div>
          )}

          {/* User Decisions for Mixed Page Dimensions */}
          {hasMixed && (onChangeApplyFinishedSize || onCancelAndReviewDocument) && (
            <div className="rounded-xl border border-[#DCEAF5] bg-[#F8FBFE] p-3.5 space-y-2.5">
              <div className="text-xs font-bold text-[#0F2438]">
                How should Imposia Doc handle mixed page sizes?
              </div>
              <div className="flex flex-wrap gap-2">
                {onChangeApplyFinishedSize && (
                  <>
                    <button
                      type="button"
                      onClick={() => onChangeApplyFinishedSize(true)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        applyFinishedSizeToAllPages
                          ? 'border-[#0284C7] bg-[#0284C7] text-white'
                          : 'border-[#CBDCEB] bg-white text-[#0F2438] hover:border-[#0284C7]'
                      }`}
                    >
                      Normalise all pages to finished size
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeApplyFinishedSize(false)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        !applyFinishedSizeToAllPages
                          ? 'border-[#0284C7] bg-[#0284C7] text-white'
                          : 'border-[#CBDCEB] bg-white text-[#0F2438] hover:border-[#0284C7]'
                      }`}
                    >
                      Preserve original sizes where layout permits
                    </button>
                  </>
                )}
                {onCancelAndReviewDocument && (
                  <button
                    type="button"
                    onClick={onCancelAndReviewDocument}
                    className="rounded-lg border border-[#FCA5A5] bg-white px-3 py-1.5 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                  >
                    Cancel &amp; review document
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Explicit Blank Page Review & Removal Action */}
          {hasBlanks && (
            <div className="rounded-xl border border-[#DCEAF5] bg-[#F8FBFE] p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#334E68]">
                <span className="font-bold text-[#0F2438]">Blank page review:</span>{' '}
                Pages {report.blankPages.join(', ')} appear empty.{' '}
                {blankPagesAlreadyExcluded
                  ? 'Currently excluded from your imposition sequence.'
                  : 'Kept in place unless you explicitly choose to exclude them.'}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onReviewBlankPages && (
                  <button
                    type="button"
                    onClick={() => onReviewBlankPages(report.blankPages)}
                    className="rounded-lg border border-[#CBDCEB] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F2438] hover:border-[#0284C7] cursor-pointer whitespace-nowrap"
                  >
                    Review in Page Manager
                  </button>
                )}
                {onRemoveBlankPages && !blankPagesAlreadyExcluded && (
                  <button
                    type="button"
                    onClick={() => onRemoveBlankPages(report.blankPages)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBDCEB] bg-white px-3 py-1.5 text-xs font-semibold text-[#B45309] hover:border-[#D97706] hover:bg-[#FFFBEB] cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Remove Blank Pages ({report.blankPages.length})</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Rotated Pages Metadata Breakdown */}
          {hasRotated && (
            <div className="rounded-xl border border-[#E2EEF7] bg-[#F8FBFE] p-3 text-[11px] text-[#334E68] space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-[#0F2438]">
                <RotateCw className="h-3.5 w-3.5 text-[#0284C7]" />
                <span>Rotation metadata vs raw page dimensions</span>
              </div>
              <p className="leading-relaxed">
                {report.rotatedPages
                  .slice(0, 4)
                  .map(
                    (rp) =>
                      `p.${rp.pageNumber}: raw ${rp.rawOrientation} box + /Rotate ${rp.rotationDeg}° -> visual ${rp.effectiveOrientation}`
                  )
                  .join(' · ')}
                {report.rotatedPages.length > 4
                  ? ` · +${report.rotatedPages.length - 4} more`
                  : ''}
              </p>
            </div>
          )}

          {/* Inspection Scope & Limitations */}
          {report.uncertaintyNotes.length > 0 && (
            <div className="border-t border-[#E6F0F8] pt-2.5">
              <button
                type="button"
                onClick={() => setShowUncertainty((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5B7690] hover:text-[#0F2438] cursor-pointer"
              >
                <Info className="h-3 w-3" />
                <span>
                  {showUncertainty
                    ? 'Hide inspection scope & limitations'
                    : 'View inspection scope & limitations'}
                </span>
              </button>
              {showUncertainty && (
                <ul className="mt-2 space-y-1 text-[11px] leading-relaxed text-[#5B7690] list-disc pl-4">
                  {report.uncertaintyNotes.map((note, idx) => (
                    <li key={idx}>{note}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

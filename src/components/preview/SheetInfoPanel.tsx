import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileCheck2,
  FileText,
  Printer,
  XCircle,
} from 'lucide-react';
import type {
  ComputedPlan,
  PdfValidationReport,
  SideCell,
  SimpleConfig,
} from '../../types/imposition';
import {
  PRINT_INSTRUCTIONS_FILENAME,
  buildPrintPackZipFilename,
  createJobReferenceId,
  generateCompletePrintPackZip,
  generatePrintInstructionsPdf,
  triggerBlobDownload,
} from '../../utils/printPackGenerator';
import {
  buildDuplexTestFilename,
  createDuplexTestOptionsFromPlan,
  generateDuplexTestSheetPdf,
} from '../../utils/duplexTestGenerator';
import type { OutputPageDescriptor } from './PreviewThumbnailSidebar';

interface SheetInfoPanelProps {
  sourceFileName: string;
  outputPdfBytes: Uint8Array;
  plan: ComputedPlan;
  simpleConfig: SimpleConfig;
  descriptor: OutputPageDescriptor;
  activeCells: SideCell[];
  validationReport: PdfValidationReport | null;
  isValidating: boolean;
  isStale: boolean;
  downloadFilename: string;
  downloadConfirmed: boolean;
  onDownloadPdf: () => void;
  onViewPrintInstructions: () => void;
  onInspectCell?: (slotIndex: number) => void;
}

export const SheetInfoPanel: React.FC<SheetInfoPanelProps> = ({
  sourceFileName,
  outputPdfBytes,
  plan,
  simpleConfig,
  descriptor,
  activeCells,
  validationReport,
  isValidating,
  isStale,
  downloadFilename,
  downloadConfirmed,
  onDownloadPdf,
  onViewPrintInstructions,
  onInspectCell,
}) => {
  const [checksExpanded, setChecksExpanded] = useState(false);
  const [mobileCollapsed, setMobileCollapsed] = useState(false);
  const [packBusy, setPackBusy] = useState<'instructions' | 'pack' | 'duplex' | null>(null);
  const [packFeedback, setPackFeedback] = useState<string | null>(null);

  const jobRefId = useMemo(
    () => createJobReferenceId(sourceFileName, plan),
    [sourceFileName, plan]
  );

  const hasErrors = validationReport?.overallStatus === 'error';
  const hasWarnings = validationReport?.overallStatus === 'warning';
  const isReady = validationReport?.overallStatus === 'ready';

  const handleDownloadTicket = async () => {
    setPackBusy('instructions');
    setPackFeedback(null);
    try {
      const bytes = await generatePrintInstructionsPdf({
        fileName: sourceFileName,
        simpleConfig,
        plan,
        jobRefId,
      });
      triggerBlobDownload(bytes, PRINT_INSTRUCTIONS_FILENAME, 'application/pdf');
      setPackFeedback(`Downloaded ${PRINT_INSTRUCTIONS_FILENAME}`);
      window.setTimeout(() => setPackFeedback(null), 4000);
    } finally {
      setPackBusy(null);
    }
  };

  const handleDownloadPack = async () => {
    setPackBusy('pack');
    setPackFeedback(null);
    try {
      const ticketBytes = await generatePrintInstructionsPdf({
        fileName: sourceFileName,
        simpleConfig,
        plan,
        jobRefId,
      });
      const zipBytes = await generateCompletePrintPackZip({
        imposedPdfBytes: outputPdfBytes,
        imposedFilename: downloadFilename,
        instructionsPdfBytes: ticketBytes,
        jobRefId,
      });
      const zipName = buildPrintPackZipFilename(jobRefId);
      triggerBlobDownload(zipBytes, zipName, 'application/zip');
      setPackFeedback(`Downloaded ${zipName}`);
      window.setTimeout(() => setPackFeedback(null), 4500);
    } finally {
      setPackBusy(null);
    }
  };

  const handleDownloadDuplexTest = async () => {
    setPackBusy('duplex');
    setPackFeedback(null);
    try {
      const opts = createDuplexTestOptionsFromPlan(simpleConfig, plan);
      const bytes = await generateDuplexTestSheetPdf(opts);
      const fname = buildDuplexTestFilename(opts);
      triggerBlobDownload(bytes, fname, 'application/pdf');
      setPackFeedback(`Downloaded ${fname}`);
      window.setTimeout(() => setPackFeedback(null), 4500);
    } finally {
      setPackBusy(null);
    }
  };

  const finishedSizeText =
    simpleConfig.finalPageSize === 'custom'
      ? `Custom (${Math.round(plan.targetPageWidthMm)} × ${Math.round(plan.targetPageHeightMm)} mm)`
      : `${simpleConfig.finalPageSize} (${Math.round(plan.targetPageWidthMm)} × ${Math.round(plan.targetPageHeightMm)} mm)`;

  const sideText =
    descriptor.side === 'front'
      ? 'Front side'
      : descriptor.side === 'back'
      ? 'Back side'
      : 'Single-sided';

  const sourceNumbersOnSide = activeCells
    .map((c) => c.sourcePageNumber)
    .filter((n): n is number => n !== null);

  return (
    <aside
      aria-label="Sheet details, validation, and document summary"
      className="w-full lg:w-[328px] xl:w-[348px] shrink-0 space-y-4"
    >
      {/* Mobile Collapsible Header */}
      <div className="lg:hidden flex items-center justify-between rounded-xl border border-[#D4E4F2] bg-white px-4 py-3">
        <span className="font-display text-sm font-bold text-[#102D46]">
          Sheet Info &amp; Validation
        </span>
        <button
          type="button"
          onClick={() => setMobileCollapsed((c) => !c)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#176B91] cursor-pointer"
        >
          <span>{mobileCollapsed ? 'Show Details' : 'Hide Details'}</span>
          {mobileCollapsed ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronUp className="h-4 w-4" />
          )}
        </button>
      </div>

      <div className={`${mobileCollapsed ? 'hidden lg:block' : 'block'} space-y-4`}>
        {/* 1. Validation Status Card */}
        <section className="rounded-2xl border border-[#D4E4F2] bg-white p-4 sm:p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              {isValidating ? (
                <FileCheck2 className="mt-0.5 h-5 w-5 shrink-0 text-[#176B91]" />
              ) : hasErrors ? (
                <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]" />
              ) : hasWarnings ? (
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#D97706]" />
              ) : isReady ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#059669]" />
              ) : (
                <FileCheck2 className="mt-0.5 h-5 w-5 shrink-0 text-[#176B91]" />
              )}
              <div>
                <h2 className="font-display text-sm font-bold text-[#102D46]">
                  {isValidating
                    ? 'Verifying output PDF...'
                    : validationReport?.headline ?? 'Validation pending'}
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-[#47647E]">
                  {isValidating
                    ? 'Checking page count, sheet size, placement bounds, and pairing.'
                    : validationReport?.summaryMessage ??
                      'Waiting for generated PDF verification.'}
                </p>
              </div>
            </div>

            {validationReport && (
              <button
                type="button"
                onClick={() => setChecksExpanded((v) => !v)}
                className="text-xs font-semibold text-[#176B91] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                {checksExpanded ? 'Hide checks' : 'All checks'}
              </button>
            )}
          </div>

          {validationReport && validationReport.warnings.length > 0 && (
            <div className="rounded-xl border border-[#FCD34D] bg-[#FFFBEB] px-3 py-2.5 text-xs leading-relaxed text-[#92400E]">
              {validationReport.warnings.map((w, i) => (
                <p key={i}>{w}</p>
              ))}
            </div>
          )}

          {validationReport && validationReport.errors.length > 0 && (
            <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2.5 text-xs leading-relaxed text-[#991B1B]">
              {validationReport.errors.map((err, i) => (
                <p key={i}>{err}</p>
              ))}
            </div>
          )}

          {checksExpanded && validationReport && (
            <ul className="divide-y divide-[#EEF5FB] border-t border-[#E6F0F8] pt-2 text-xs">
              {validationReport.checks.map((chk) => (
                <li key={chk.id} className="py-2 flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-[#102D46]">{chk.label}</div>
                    <div className="text-[11px] text-[#5B7690]">{chk.detail}</div>
                  </div>
                  <span
                    className={`font-mono text-[11px] font-semibold uppercase shrink-0 ${
                      chk.status === 'ready'
                        ? 'text-[#059669]'
                        : chk.status === 'warning'
                        ? 'text-[#D97706]'
                        : 'text-[#DC2626]'
                    }`}
                  >
                    {chk.status === 'ready'
                      ? 'Pass'
                      : chk.status === 'warning'
                      ? 'Note'
                      : 'Fail'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 2. Download & Print Instructions Actions */}
        <section className="rounded-2xl border border-[#A9DFE8] bg-[#EFF8FC]/55 p-4 sm:p-5 space-y-3">
          <button
            type="button"
            disabled={isValidating || hasErrors}
            onClick={onDownloadPdf}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#176B91] px-5 py-3.5 font-display text-sm font-bold text-white transition-colors hover:bg-[#102D46] disabled:cursor-not-allowed disabled:bg-[#9FB4C7] cursor-pointer whitespace-nowrap"
          >
            <Download className="h-4 w-4 shrink-0" />
            <span>Download Print-Ready PDF</span>
          </button>

          <p className="font-mono text-[11px] text-[#47647E] truncate" title={downloadFilename}>
            File: {downloadFilename}
          </p>

          {isStale && (
            <p className="text-[11px] font-medium text-[#B45309]">
              Settings changed since generation — regenerate to reflect your latest choices.
            </p>
          )}

          {downloadConfirmed && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2 text-xs font-semibold text-[#065F46]"
            >
              <Check className="h-4 w-4 shrink-0" />
              <span>Print-ready PDF downloaded cleanly.</span>
            </div>
          )}

          <button
            type="button"
            disabled={isValidating || hasErrors || packBusy !== null}
            onClick={handleDownloadTicket}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#CBDCEB] bg-white px-4 py-2.5 text-xs font-semibold text-[#102D46] transition-colors hover:border-[#35A9C8] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <FileText className="h-4 w-4 text-[#176B91]" />
            <span>
              {packBusy === 'instructions'
                ? 'Building Print Instructions...'
                : 'Download Print Instructions'}
            </span>
          </button>

          <button
            type="button"
            disabled={isValidating || hasErrors || packBusy !== null}
            onClick={handleDownloadPack}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#176B91]/40 bg-white px-4 py-2.5 text-xs font-bold text-[#102D46] transition-colors hover:border-[#176B91] hover:bg-[#EFF8FC] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Archive className="h-4 w-4 text-[#176B91]" />
            <span>
              {packBusy === 'pack'
                ? 'Bundling Complete Pack...'
                : 'Download Complete Print Pack'}
            </span>
          </button>

          <button
            type="button"
            disabled={packBusy !== null}
            onClick={handleDownloadDuplexTest}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#CBDCEB] bg-white px-4 py-2.5 text-xs font-semibold text-[#102D46] transition-colors hover:border-[#35A9C8] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Printer className="h-4 w-4 text-[#176B91]" />
            <span>
              {packBusy === 'duplex'
                ? 'Generating Test Sheet...'
                : 'Download Duplex Test Sheet'}
            </span>
          </button>

          {packFeedback && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2 text-[11px] font-semibold text-[#065F46]"
            >
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{packFeedback}</span>
            </div>
          )}

          <button
            type="button"
            onClick={onViewPrintInstructions}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#CBDCEB] bg-white px-4 py-2.5 text-xs font-semibold text-[#102D46] transition-colors hover:border-[#35A9C8] hover:bg-white cursor-pointer whitespace-nowrap"
          >
            <BookOpen className="h-4 w-4 text-[#176B91]" />
            <span>View Print Instructions &amp; Cutting Guide</span>
          </button>
        </section>

        {/* 3. Selected Sheet Page Information */}
        <section className="rounded-2xl border border-[#D4E4F2] bg-white p-4 sm:p-5 space-y-3">
          <div className="flex items-baseline justify-between gap-2 border-b border-[#E6F0F8] pb-2.5">
            <h2 className="font-display text-sm font-bold text-[#102D46]">
              {descriptor.label}
            </h2>
            <span className="font-mono text-xs text-[#5B7690] tabular-nums">
              Output PDF p.{descriptor.outputPageNumber}
            </span>
          </div>

          <dl className="divide-y divide-[#EFF5FB] text-xs">
            <div className="flex items-center justify-between py-2 gap-3">
              <dt className="text-[#5B7690]">Physical sheet</dt>
              <dd className="font-mono font-semibold text-[#102D46] tabular-nums">
                Sheet {descriptor.sheetNumber} · {sideText}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2 gap-3">
              <dt className="text-[#5B7690]">Paper &amp; orientation</dt>
              <dd className="font-semibold text-[#102D46]">
                {plan.printerInstructions.paperSizeLabel} · {plan.printerInstructions.orientationLabel}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2 gap-3">
              <dt className="text-[#5B7690]">Layout dimensions</dt>
              <dd className="font-mono font-semibold text-[#102D46] tabular-nums">
                {plan.rows} {plan.rows === 1 ? 'row' : 'rows'} × {plan.cols}{' '}
                {plan.cols === 1 ? 'col' : 'cols'} ({plan.pagesPerSide}/side)
              </dd>
            </div>
            <div className="flex items-center justify-between py-2 gap-3">
              <dt className="text-[#5B7690]">Source pages here</dt>
              <dd className="font-mono font-semibold text-[#176B91] tabular-nums text-right">
                {sourceNumbersOnSide.length > 0
                  ? sourceNumbersOnSide.join(', ')
                  : 'Blank'}
              </dd>
            </div>
          </dl>

          {/* Exact cell-by-cell source mapping on this side */}
          <div className="pt-1">
            <div className="mb-1.5 text-[11px] font-semibold text-[#5B7690]">
              Cell positions on this side
            </div>
            <div className="divide-y divide-[#EFF5FB] rounded-xl border border-[#E6F0F8] bg-[#F5FAFD]">
              {activeCells.map((cell) => (
                <button
                  key={`${cell.row}-${cell.col}`}
                  type="button"
                  onClick={() => onInspectCell?.(cell.slotIndex)}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-[#EFF8FC] transition-colors cursor-pointer"
                >
                  <span className="font-medium text-[#334E68]">
                    {cell.positionLabel}
                  </span>
                  <span className="font-mono font-semibold text-[#102D46] tabular-nums">
                    {cell.sourcePageNumber !== null
                      ? `Source page ${cell.sourcePageNumber}`
                      : 'Blank slot'}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* 4. Compact Document Summary */}
        <section className="rounded-2xl border border-[#D4E4F2] bg-white p-4 sm:p-5 space-y-2.5">
          <h2 className="font-display text-sm font-bold text-[#102D46] border-b border-[#E6F0F8] pb-2">
            Document Summary
          </h2>

          <dl className="divide-y divide-[#EFF5FB] text-xs">
            <div className="flex items-center justify-between py-1.5 gap-3">
              <dt className="text-[#5B7690]">Original PDF pages</dt>
              <dd className="font-mono font-semibold text-[#102D46] tabular-nums">
                {plan.sourcePageCount}
              </dd>
            </div>
            <div className="flex items-center justify-between py-1.5 gap-3">
              <dt className="text-[#5B7690]">Output PDF pages</dt>
              <dd className="font-mono font-semibold text-[#102D46] tabular-nums">
                {plan.pdfSides}
              </dd>
            </div>
            <div className="flex items-center justify-between py-1.5 gap-3">
              <dt className="text-[#5B7690]">Physical paper sheets</dt>
              <dd className="font-mono font-semibold text-[#102D46] tabular-nums">
                {plan.physicalSheets}
              </dd>
            </div>
            <div className="flex items-center justify-between py-1.5 gap-3">
              <dt className="text-[#5B7690]">Finished page size</dt>
              <dd className="font-semibold text-[#102D46] text-right">
                {finishedSizeText}
              </dd>
            </div>
            <div className="flex items-center justify-between py-1.5 gap-3">
              <dt className="text-[#5B7690]">Printing paper</dt>
              <dd className="font-semibold text-[#102D46]">
                {plan.printerInstructions.paperSizeLabel} ({plan.sheetWidthMm} × {plan.sheetHeightMm} mm)
              </dd>
            </div>
            <div className="flex items-center justify-between py-1.5 gap-3">
              <dt className="text-[#5B7690]">Printing mode</dt>
              <dd className="font-semibold text-[#102D46]">
                {simpleConfig.sidedness === 'double' ? 'Double-sided' : 'Single-sided'}
              </dd>
            </div>
            <div className="flex items-center justify-between py-1.5 gap-3">
              <dt className="text-[#5B7690]">Imposed pages per side</dt>
              <dd className="font-mono font-semibold text-[#102D46] tabular-nums">
                {plan.pagesPerSide} ({plan.cols} × {plan.rows})
              </dd>
            </div>
            <div className="flex items-center justify-between py-1.5 gap-3">
              <dt className="text-[#5B7690]">Blank padding slots</dt>
              <dd className="font-mono font-semibold text-[#102D46] tabular-nums">
                {plan.blankSlotCount}
              </dd>
            </div>
            <div className="flex items-center justify-between py-1.5 gap-3">
              <dt className="text-[#5B7690]">Final individual pages</dt>
              <dd className="font-mono font-semibold text-[#176B91] tabular-nums">
                {plan.finalPageCount}
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </aside>
  );
};

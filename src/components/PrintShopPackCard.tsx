import React, { useMemo, useState } from 'react';
import { Archive, Check, Download, FileText } from 'lucide-react';
import type { ComputedPlan, SimpleConfig, UploadedPdfInfo } from '../types/imposition';
import {
  PRINT_INSTRUCTIONS_FILENAME,
  buildPrintPackZipFilename,
  createJobReferenceId,
  generateCompletePrintPackZip,
  generatePrintInstructionsPdf,
  triggerBlobDownload,
} from '../utils/printPackGenerator';

interface PrintShopPackCardProps {
  pdfInfo: UploadedPdfInfo;
  simpleConfig: SimpleConfig;
  plan: ComputedPlan;
  outputPdfBytes: Uint8Array;
  downloadFilename: string;
  onDownloadImposedPdf: () => void;
  disabled?: boolean;
}

export const PrintShopPackCard: React.FC<PrintShopPackCardProps> = ({
  pdfInfo,
  simpleConfig,
  plan,
  outputPdfBytes,
  downloadFilename,
  onDownloadImposedPdf,
  disabled = false,
}) => {
  const [busyAction, setBusyAction] = useState<'instructions' | 'pack' | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const jobRefId = useMemo(
    () => createJobReferenceId(pdfInfo.fileName, plan),
    [pdfInfo.fileName, plan]
  );

  const fileSizeMb = (outputPdfBytes.byteLength / (1024 * 1024)).toFixed(2);
  const fileSizeLabel =
    outputPdfBytes.byteLength < 1024 * 1024
      ? `${Math.max(1, Math.round(outputPdfBytes.byteLength / 1024))} KB`
      : `${fileSizeMb} MB`;

  const handleDownloadInstructions = async () => {
    if (disabled) return;
    setBusyAction('instructions');
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const ticketBytes = await generatePrintInstructionsPdf({
        fileName: pdfInfo.fileName,
        simpleConfig,
        plan,
        jobRefId,
      });
      triggerBlobDownload(ticketBytes, PRINT_INSTRUCTIONS_FILENAME, 'application/pdf');
      setStatusMessage(`Downloaded ${PRINT_INSTRUCTIONS_FILENAME} (Job ${jobRefId}).`);
      window.setTimeout(() => setStatusMessage(null), 4500);
    } catch {
      setErrorMessage('Could not build Print_Instructions.pdf. Please try again.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadCompletePack = async () => {
    if (disabled) return;
    setBusyAction('pack');
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const ticketBytes = await generatePrintInstructionsPdf({
        fileName: pdfInfo.fileName,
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
      setStatusMessage(
        `Downloaded Complete Print Pack (${zipName}) containing both PDFs.`
      );
      window.setTimeout(() => setStatusMessage(null), 5000);
    } catch {
      setErrorMessage('Could not create the Complete Print Pack ZIP. Please try again.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#47647E]">
        <span>
          Job Reference: <strong className="font-mono text-[#0F2438]">{jobRefId}</strong> ·{' '}
          Includes exact configuration ticket for print shops
        </span>
        <span className="font-mono tabular-nums text-[#5B7690]">
          {plan.physicalSheets} {plan.physicalSheets === 1 ? 'sheet' : 'sheets'} ·{' '}
          {plan.printerInstructions.orientationLabel}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <button
          type="button"
          disabled={disabled || busyAction !== null}
          onClick={onDownloadImposedPdf}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0284C7] px-4 py-3.5 font-display text-sm font-bold text-white transition-colors hover:bg-[#0369A1] disabled:cursor-not-allowed disabled:bg-[#9FB4C7] cursor-pointer whitespace-nowrap"
        >
          <Download className="h-4 w-4 shrink-0" />
          <span>Download Print-Ready PDF ({fileSizeLabel})</span>
        </button>

        <button
          type="button"
          disabled={disabled || busyAction !== null}
          onClick={handleDownloadInstructions}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#CBDCEB] bg-white px-4 py-3.5 font-display text-sm font-bold text-[#0F2438] transition-colors hover:border-[#0284C7] hover:bg-[#F8FBFE] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer whitespace-nowrap"
        >
          <FileText className="h-4 w-4 shrink-0 text-[#0284C7]" />
          <span>
            {busyAction === 'instructions'
              ? 'Preparing Ticket...'
              : 'Download Print Instructions'}
          </span>
        </button>

        <button
          type="button"
          disabled={disabled || busyAction !== null}
          onClick={handleDownloadCompletePack}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#176B91] bg-[#EFF8FC] px-4 py-3.5 font-display text-sm font-bold text-[#102D46] transition-colors hover:bg-[#E0F2FE] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer whitespace-nowrap"
        >
          <Archive className="h-4 w-4 shrink-0 text-[#176B91]" />
          <span>
            {busyAction === 'pack'
              ? 'Bundling Pack...'
              : 'Download Complete Print Pack'}
          </span>
        </button>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-2.5 text-xs font-semibold text-[#065F46]"
        >
          <Check className="h-4 w-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <p role="alert" className="text-xs font-semibold text-[#DC2626]">
          {errorMessage}
        </p>
      )}
    </div>
  );
};

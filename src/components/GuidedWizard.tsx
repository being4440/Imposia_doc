import React, { Suspense, lazy, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  FileText,
  Layers,
  Printer,
  Scissors,
  ShieldCheck,
  SlidersHorizontal,
  UploadCloud,
} from 'lucide-react';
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
import { MAX_PDF_UPLOAD_MB } from '../services/pdfService';
import { AdvancedSettingsPanel } from './AdvancedSettingsPanel';
import { AboutCreatorSection } from './AboutCreatorSection';
import { DuplexTestSheetCard } from './DuplexTestSheetCard';
import { PdfHealthReportCard } from './PdfHealthReportCard';
import { PageManagerPanel } from './PageManagerPanel';
import type { PdfHealthReport } from '../types/health';
import type { PageSequenceHistory } from '../utils/pageManager';

const LazyImpositionDemoSection = lazy(() =>
  import('./demo/ImpositionDemoSection').then((mod) => ({
    default: mod.ImpositionDemoSection,
  }))
);

interface GuidedWizardProps {
  pdfInfo: UploadedPdfInfo | null;
  isParsingPdf: boolean;
  uploadProgress: number;
  pdfError: string | null;
  simpleConfig: SimpleConfig;
  advancedConfig: AdvancedConfig;
  plan: ComputedPlan;
  isGenerating: boolean;
  hasGeneratedPdf?: boolean;
  isOutputStale?: boolean;
  staleReasons?: string[];
  onUploadFile: (file: File) => void;
  onLoadSamplePdf: () => void;
  onSimpleChange: (next: SimpleConfig) => void;
  onAdvancedChange: (next: AdvancedConfig) => void;
  onGenerate: () => void;
  healthReport?: PdfHealthReport | null;
  isCheckingHealth?: boolean;
  excludedBlankPages?: number[];
  onRemoveBlankPages?: (blankPages: number[]) => void;
  onRestoreBlankPages?: () => void;
  onCancelAndReviewDocument?: () => void;
  onOpenExistingPreview?: () => void;
  onOpenCalculateCost?: () => void;
  onLoadDemoSample?: (bytes: Uint8Array, fileName: string, config: SimpleConfig) => void;
  pageHistory?: PageSequenceHistory;
  onCommitPageSequence?: (next: LogicalPageEntry[]) => void;
  onUndoPageSequence?: () => void;
  onRedoPageSequence?: () => void;
  onResetPageSequence?: () => void;
}

const PAGE_SIZE_OPTIONS: Array<{
  id: PageSizePreset;
  name: string;
  dimensions: string;
  useCase: string;
}> = [
  {
    id: 'A5',
    name: 'A5',
    dimensions: '148 × 210 mm',
    useCase: 'Classic diary, workbook & planner',
  },
  {
    id: 'A6',
    name: 'A6',
    dimensions: '105 × 148 mm',
    useCase: 'Pocket journal & compact notebook',
  },
  {
    id: 'A7',
    name: 'A7',
    dimensions: '74 × 105 mm',
    useCase: 'Mini memo pad & flashcard booklet',
  },
  {
    id: 'custom',
    name: 'Custom',
    dimensions: 'Any mm size',
    useCase: 'Enter your own notebook width & height',
  },
];

const PAPER_OPTIONS: Array<{
  id: PaperSizePreset;
  name: string;
  dimensions: string;
  hint: string;
}> = [
  {
    id: 'A4',
    name: 'A4',
    dimensions: '210 × 297 mm',
    hint: 'Standard home & office printer paper',
  },
  {
    id: 'A3',
    name: 'A3',
    dimensions: '297 × 420 mm',
    hint: 'Large sheet for printing more pages at once',
  },
  {
    id: 'custom',
    name: 'Custom',
    dimensions: 'Any mm size',
    hint: 'US Letter (216 × 279 mm) or specialty sheets',
  },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export const GuidedWizard: React.FC<GuidedWizardProps> = ({
  pdfInfo,
  isParsingPdf,
  uploadProgress,
  pdfError,
  simpleConfig,
  advancedConfig,
  plan,
  isGenerating,
  hasGeneratedPdf = false,
  isOutputStale = false,
  staleReasons = [],
  onUploadFile,
  onLoadSamplePdf,
  onSimpleChange,
  onAdvancedChange,
  onGenerate,
  healthReport = null,
  isCheckingHealth = false,
  excludedBlankPages = [],
  onRemoveBlankPages,
  onRestoreBlankPages,
  onCancelAndReviewDocument,
  onOpenExistingPreview,
  onOpenCalculateCost,
  onLoadDemoSample,
  pageHistory,
  onCommitPageSequence,
  onUndoPageSequence,
  onRedoPageSequence,
  onResetPageSequence,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showDuplexTest, setShowDuplexTest] = useState(false);

  const completedSteps = pdfInfo ? 4 : 0;

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onUploadFile(file);
  };

  const firstSheet = plan.sheets[0];
  const sheetAspect = plan.sheetWidthMm / plan.sheetHeightMm;

  return (
    <div className="mx-auto max-w-[1240px] px-6 py-8 md:py-10">
      {/* Hero Headline & Guided Progress Strip */}
      <div className="mb-8 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <h1
            className="font-display text-3xl font-bold tracking-tight text-[#0F2438] sm:text-4xl"
            style={{ textWrap: 'balance' }}
          >
            Turn any PDF into ready-to-print notebook &amp; planner pages
          </h1>
          <p className="mt-2.5 text-base leading-relaxed text-[#47647E]">
            Upload your document, choose your finished booklet size, and get a print-ready PDF
            with exact printer settings and visual cutting instructions.
          </p>
        </div>

        {/* 4-Step Progress Bar */}
        <div className="flex items-center gap-3 self-start rounded-xl border border-[#D4E4F2] bg-white px-4 py-3 text-xs font-medium text-[#47647E] lg:self-auto">
          {[
            { num: 1, label: 'Upload', done: Boolean(pdfInfo) },
            { num: 2, label: 'Page Size', done: Boolean(pdfInfo) },
            { num: 3, label: 'Paper', done: Boolean(pdfInfo) },
            { num: 4, label: 'Sides', done: Boolean(pdfInfo) },
          ].map((s, idx) => (
            <React.Fragment key={s.num}>
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <span
                  className={`inline-flex h-5 w-5 items-center justify-center rounded-full font-mono text-[11px] font-semibold tabular-nums ${
                    s.done
                      ? 'bg-[#0284C7] text-white'
                      : s.num === 1
                      ? 'border border-[#0284C7] text-[#0284C7]'
                      : 'border border-[#CBDCEB] text-[#6B859D]'
                  }`}
                >
                  {s.done ? <Check className="h-3 w-3" /> : s.num}
                </span>
                <span className={s.done || s.num === 1 ? 'text-[#0F2438]' : 'text-[#6B859D]'}>
                  {s.label}
                </span>
              </div>
              {idx < 3 && <span className="text-[#CBDCEB]">/</span>}
            </React.Fragment>
          ))}
        </div>
      </div>

      {/* Main 2-Column Studio Grid */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        {/* Left Column: 4 Guided Steps */}
        <div className="lg:col-span-7 space-y-6">
          {/* STEP 1 — Upload your PDF */}
          <section className="rounded-2xl border border-[#D4E4F2] bg-white p-6">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div>
                <span className="text-xs font-semibold tracking-wide text-[#0284C7]">
                  Step 1 of 4
                </span>
                <h2 className="font-display text-xl font-bold text-[#0F2438]">
                  Upload your PDF
                </h2>
              </div>
              {pdfInfo && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-xs font-semibold text-[#0284C7] hover:underline cursor-pointer whitespace-nowrap"
                >
                  Change PDF
                </button>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadFile(file);
                e.target.value = '';
              }}
            />

            {!pdfInfo ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
                  isDragging
                    ? 'border-[#0284C7] bg-[#E0F2FE]/50'
                    : 'border-[#C5D9EB] bg-[#F8FBFE] hover:border-[#7DD3FC]'
                }`}
              >
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[#E0F2FE] text-[#0284C7]">
                  <UploadCloud className="h-6 w-6" />
                </div>
                <p className="font-display text-base font-semibold text-[#0F2438]">
                  {isParsingPdf
                    ? 'Reading your PDF pages locally...'
                    : 'Drop your diary, planner, or workbook PDF here'}
                </p>
                <p className="mt-1 text-sm text-[#47647E]">
                  Processed 100% on your device — maximum {MAX_PDF_UPLOAD_MB} MB per PDF, unencrypted PDFs only.
                </p>

                {isParsingPdf && (
                  <div className="mx-auto mt-4 max-w-sm space-y-1.5 text-left">
                    <div className="flex items-center justify-between text-xs font-medium text-[#334E68]">
                      <span>Validating &amp; reading PDF...</span>
                      <span className="font-mono tabular-nums">{uploadProgress}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#DCEAF5]">
                      <div
                        className="h-full rounded-full bg-[#0284C7] transition-all duration-150"
                        style={{ width: `${Math.max(10, uploadProgress)}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    disabled={isParsingPdf}
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-lg bg-[#0284C7] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0369A1] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    Choose PDF File
                  </button>
                  <button
                    type="button"
                    disabled={isParsingPdf}
                    onClick={onLoadSamplePdf}
                    className="rounded-lg border border-[#CBDCEB] bg-white px-4 py-2.5 text-sm font-semibold text-[#0F2438] transition-colors hover:bg-[#F0F7FC] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    Try Sample 8-Page Journal
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-4 rounded-xl border border-[#D4E4F2] bg-[#F8FBFE] p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3.5 min-w-0">
                  {pdfInfo.thumbnails[0] ? (
                    <img
                      src={pdfInfo.thumbnails[0]}
                      alt="First page preview"
                      loading="lazy"
                      decoding="async"
                      className="h-16 w-12 shrink-0 rounded border border-[#CBDCEB] object-cover bg-white"
                    />
                  ) : (
                    <div className="flex h-16 w-12 shrink-0 items-center justify-center rounded border border-[#CBDCEB] bg-white text-[#0284C7]">
                      <FileText className="h-6 w-6" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="truncate font-display text-base font-semibold text-[#0F2438]">
                      {pdfInfo.fileName}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#47647E] font-mono tabular-nums">
                      <span>{pdfInfo.pageCount} pages</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {pdfInfo.firstPageWidthMm} × {pdfInfo.firstPageHeightMm} mm
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatBytes(pdfInfo.fileSizeBytes)}</span>
                    </div>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#059669] whitespace-nowrap shrink-0">
                  <Check className="h-4 w-4" />
                  Ready
                </span>
              </div>
            )}

            {pdfError && (
              <p className="mt-3 text-sm font-medium text-[#DC2626]" role="alert">
                {pdfError}
              </p>
            )}

            {pdfInfo && (
              <div className="mt-4 space-y-2.5">
                <PdfHealthReportCard
                  report={healthReport}
                  isChecking={isCheckingHealth}
                  applyFinishedSizeToAllPages={simpleConfig.applyFinishedSizeToAllPages !== false}
                  onChangeApplyFinishedSize={(normalizeAll) =>
                    onSimpleChange({
                      ...simpleConfig,
                      applyFinishedSizeToAllPages: normalizeAll,
                    })
                  }
                  onCancelAndReviewDocument={onCancelAndReviewDocument}
                  onRemoveBlankPages={onRemoveBlankPages}
                  blankPagesAlreadyExcluded={excludedBlankPages.length > 0}
                />
                {excludedBlankPages.length > 0 && onRestoreBlankPages && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#BAE6FD] bg-[#F0F9FF] px-3.5 py-2 text-xs text-[#0369A1]">
                    <span>
                      Excluded {excludedBlankPages.length} blank{' '}
                      {excludedBlankPages.length === 1 ? 'page' : 'pages'} ({excludedBlankPages.join(', ')}) from imposition. Original PDF file is untouched.
                    </span>
                    <button
                      type="button"
                      onClick={onRestoreBlankPages}
                      className="font-semibold text-[#0284C7] hover:underline cursor-pointer"
                    >
                      Restore blank pages
                    </button>
                  </div>
                )}

                {pageHistory &&
                  onCommitPageSequence &&
                  onUndoPageSequence &&
                  onRedoPageSequence &&
                  onResetPageSequence && (
                    <PageManagerPanel
                      pdfInfo={pdfInfo}
                      sequence={pageHistory.present}
                      canUndo={pageHistory.past.length > 0}
                      canRedo={pageHistory.future.length > 0}
                      onCommitSequence={onCommitPageSequence}
                      onUndo={onUndoPageSequence}
                      onRedo={onRedoPageSequence}
                      onReset={onResetPageSequence}
                    />
                  )}
              </div>
            )}
          </section>

          {/* STEP 2 — Select final page size */}
          <section className="rounded-2xl border border-[#D4E4F2] bg-white p-6">
            <span className="text-xs font-semibold tracking-wide text-[#0284C7]">
              Step 2 of 4
            </span>
            <h2 className="font-display text-xl font-bold text-[#0F2438]">
              Select final page size
            </h2>
            <p className="mt-1 text-sm text-[#47647E]">
              How big do you want each finished page to be after cutting?
            </p>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {PAGE_SIZE_OPTIONS.map((opt) => {
                const active = simpleConfig.finalPageSize === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onSimpleChange({ ...simpleConfig, finalPageSize: opt.id })
                    }
                    className={`flex flex-col items-start rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[#0284C7] bg-[#E0F2FE]/55'
                        : 'border-[#DCEAF5] bg-white hover:border-[#7DD3FC] hover:bg-[#F8FBFE]'
                    }`}
                  >
                    <div className="flex w-full items-baseline justify-between gap-2">
                      <span className="font-display text-lg font-bold text-[#0F2438]">
                        {opt.name}
                      </span>
                      <span className="font-mono text-xs text-[#47647E] tabular-nums">
                        {opt.dimensions}
                      </span>
                    </div>
                    <span className="mt-1 text-xs text-[#47647E]">{opt.useCase}</span>
                  </button>
                );
              })}
            </div>

            {simpleConfig.finalPageSize === 'custom' && (
              <div className="mt-4 grid grid-cols-2 gap-4 rounded-xl border border-[#DCEAF5] bg-[#F8FBFE] p-4">
                <label className="block">
                  <span className="block text-xs font-semibold text-[#334E68] mb-1">
                    Width (mm)
                  </span>
                  <input
                    type="number"
                    min={20}
                    max={400}
                    value={simpleConfig.customPageSizeMm.width}
                    onChange={(e) =>
                      onSimpleChange({
                        ...simpleConfig,
                        customPageSizeMm: {
                          ...simpleConfig.customPageSizeMm,
                          width: Number(e.target.value) || 100,
                        },
                      })
                    }
                    className="w-full rounded-lg border border-[#CBDCEB] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#0F2438] focus:border-[#0284C7] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-semibold text-[#334E68] mb-1">
                    Height (mm)
                  </span>
                  <input
                    type="number"
                    min={20}
                    max={500}
                    value={simpleConfig.customPageSizeMm.height}
                    onChange={(e) =>
                      onSimpleChange({
                        ...simpleConfig,
                        customPageSizeMm: {
                          ...simpleConfig.customPageSizeMm,
                          height: Number(e.target.value) || 140,
                        },
                      })
                    }
                    className="w-full rounded-lg border border-[#CBDCEB] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#0F2438] focus:border-[#0284C7] focus:outline-none"
                  />
                </label>
              </div>
            )}

            {/* Mixed Page Dimension Alert + Apply-to-All Consistency Control */}
            {plan.hasMixedSourceDimensions && plan.sourceDimensionSummary && (
              <div
                role="status"
                className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-3.5 text-xs text-[#92400E]"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
                <div className="space-y-1">
                  <div className="font-bold text-[#78350F]">
                    Mixed page sizes detected in your uploaded PDF
                  </div>
                  <p className="leading-relaxed">
                    Found {plan.sourceDimensionSummary.distinctSizesMm.length} distinct sizes:{' '}
                    {plan.sourceDimensionSummary.distinctSizesMm
                      .map((s) => `${s.labelMm} (${s.pageCount} ${s.pageCount === 1 ? 'page' : 'pages'})`)
                      .join(', ')}
                    .{' '}
                    {simpleConfig.applyFinishedSizeToAllPages !== false
                      ? `All pages will be normalized proportionally to ${Math.round(plan.targetPageWidthMm)} × ${Math.round(plan.targetPageHeightMm)} mm.`
                      : 'Pages keep their relative physical sizes centered inside each finished page slot.'}
                  </p>
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-col gap-2 border-t border-[#E6F0F8] pt-4">
              <label className="flex items-start gap-2.5 text-xs text-[#334E68] cursor-pointer">
                <input
                  type="checkbox"
                  checked={simpleConfig.applyFinishedSizeToAllPages !== false}
                  onChange={(e) =>
                    onSimpleChange({
                      ...simpleConfig,
                      applyFinishedSizeToAllPages: e.target.checked,
                    })
                  }
                  className="mt-0.5 h-4 w-4 rounded border-[#CBDCEB] text-[#0284C7] focus:ring-[#0284C7]"
                />
                <span>
                  <strong className="text-[#0F2438]">Apply this size to all pages</strong>
                  <span className="block text-[11px] text-[#5B7690]">
                    Finished page size is the cut size of each booklet page you hold ({Math.round(plan.targetPageWidthMm)} × {Math.round(plan.targetPageHeightMm)} mm), separate from your printer sheet.
                  </span>
                </span>
              </label>
            </div>
          </section>

          {/* STEP 3 — Select physical paper size & orientation */}
          <section className="rounded-2xl border border-[#D4E4F2] bg-white p-6">
            <span className="text-xs font-semibold tracking-wide text-[#0284C7]">
              Step 3 of 4
            </span>
            <h2 className="font-display text-xl font-bold text-[#0F2438]">
              Select printing paper &amp; orientation
            </h2>
            <p className="mt-1 text-sm text-[#47647E]">
              Choose the blank physical paper loaded in your printer tray (different from your finished page size above).
            </p>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {PAPER_OPTIONS.map((opt) => {
                const active = simpleConfig.printingPaper === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onSimpleChange({ ...simpleConfig, printingPaper: opt.id })
                    }
                    className={`flex flex-col items-start rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[#0284C7] bg-[#E0F2FE]/55'
                        : 'border-[#DCEAF5] bg-white hover:border-[#7DD3FC] hover:bg-[#F8FBFE]'
                    }`}
                  >
                    <span className="font-display text-lg font-bold text-[#0F2438]">
                      {opt.name}
                    </span>
                    <span className="mt-0.5 font-mono text-xs text-[#47647E] tabular-nums">
                      {opt.dimensions}
                    </span>
                    <span className="mt-1.5 text-xs text-[#47647E]">{opt.hint}</span>
                  </button>
                );
              })}
            </div>

            {simpleConfig.printingPaper === 'custom' && (
              <div className="mt-4 grid grid-cols-2 gap-4 rounded-xl border border-[#DCEAF5] bg-[#F8FBFE] p-4">
                <label className="block">
                  <span className="block text-xs font-semibold text-[#334E68] mb-1">
                    Paper Width (mm)
                  </span>
                  <input
                    type="number"
                    min={50}
                    max={1000}
                    value={simpleConfig.customPaperSizeMm.width}
                    onChange={(e) =>
                      onSimpleChange({
                        ...simpleConfig,
                        customPaperSizeMm: {
                          ...simpleConfig.customPaperSizeMm,
                          width: Number(e.target.value) || 216,
                        },
                      })
                    }
                    className="w-full rounded-lg border border-[#CBDCEB] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#0F2438] focus:border-[#0284C7] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-semibold text-[#334E68] mb-1">
                    Paper Height (mm)
                  </span>
                  <input
                    type="number"
                    min={50}
                    max={1200}
                    value={simpleConfig.customPaperSizeMm.height}
                    onChange={(e) =>
                      onSimpleChange({
                        ...simpleConfig,
                        customPaperSizeMm: {
                          ...simpleConfig.customPaperSizeMm,
                          height: Number(e.target.value) || 279,
                        },
                      })
                    }
                    className="w-full rounded-lg border border-[#CBDCEB] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#0F2438] focus:border-[#0284C7] focus:outline-none"
                  />
                </label>
              </div>
            )}

            {/* Physical Paper Orientation Selector */}
            <div className="mt-5 border-t border-[#E6F0F8] pt-5 space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#0F2438]">
                    Physical paper orientation
                  </h3>
                  <p className="text-xs text-[#5B7690]">
                    Auto picks the orientation that fits the most finished pages cleanly; manual Portrait or Landscape is strictly locked.
                  </p>
                </div>
                <span className="font-mono text-xs text-[#176B91] tabular-nums">
                  Active: {plan.printerInstructions.orientationLabel}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {(
                  [
                    {
                      id: 'auto',
                      label: 'Auto (recommended)',
                      sub: `Chooses ${plan.sheetOrientation} for best fit`,
                    },
                    {
                      id: 'portrait',
                      label: 'Portrait',
                      sub: `${Math.min(plan.sheetWidthMm, plan.sheetHeightMm)} × ${Math.max(plan.sheetWidthMm, plan.sheetHeightMm)} mm upright`,
                    },
                    {
                      id: 'landscape',
                      label: 'Landscape',
                      sub: `${Math.max(plan.sheetWidthMm, plan.sheetHeightMm)} × ${Math.min(plan.sheetWidthMm, plan.sheetHeightMm)} mm wide`,
                    },
                  ] as Array<{ id: SheetOrientationOption; label: string; sub: string }>
                ).map((opt) => {
                  const active = advancedConfig.orientation === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onAdvancedChange({ ...advancedConfig, orientation: opt.id })
                      }
                      className={`rounded-xl border px-3.5 py-3 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-[#0284C7] bg-[#E0F2FE]/55'
                          : 'border-[#DCEAF5] bg-white hover:border-[#7DD3FC] hover:bg-[#F8FBFE]'
                      }`}
                    >
                      <div className="text-xs font-bold text-[#0F2438]">{opt.label}</div>
                      <div className="mt-0.5 text-[11px] text-[#5B7690] font-mono tabular-nums">
                        {opt.sub}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Consistency Controls for Physical Sheets */}
              <div className="grid grid-cols-1 gap-2 pt-2 sm:grid-cols-2">
                <label className="flex items-start gap-2 text-xs text-[#334E68] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={simpleConfig.applyPaperSizeToAllSheets !== false}
                    onChange={(e) =>
                      onSimpleChange({
                        ...simpleConfig,
                        applyPaperSizeToAllSheets: e.target.checked,
                      })
                    }
                    className="mt-0.5 h-4 w-4 rounded border-[#CBDCEB] text-[#0284C7] focus:ring-[#0284C7]"
                  />
                  <span>Apply selected paper size to all output sheets</span>
                </label>
                <label className="flex items-start gap-2 text-xs text-[#334E68] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={simpleConfig.applyOrientationToAllSheets !== false}
                    onChange={(e) =>
                      onSimpleChange({
                        ...simpleConfig,
                        applyOrientationToAllSheets: e.target.checked,
                      })
                    }
                    className="mt-0.5 h-4 w-4 rounded border-[#CBDCEB] text-[#0284C7] focus:ring-[#0284C7]"
                  />
                  <span>Apply selected paper orientation to all output sheets</span>
                </label>
              </div>
            </div>
          </section>

          {/* STEP 4 — Single-sided or Double-sided */}
          <section className="rounded-2xl border border-[#D4E4F2] bg-white p-6">
            <span className="text-xs font-semibold tracking-wide text-[#0284C7]">
              Step 4 of 4
            </span>
            <h2 className="font-display text-xl font-bold text-[#0F2438]">
              Choose printing sides
            </h2>
            <p className="mt-1 text-sm text-[#47647E]">
              Do you want pages printed on one side of each sheet or both sides like a book?
            </p>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(
                [
                  {
                    id: 'double',
                    title: 'Double-sided',
                    desc: 'Prints front & back so pages line up back-to-back. Saves half the paper.',
                    icon: BookOpen,
                  },
                  {
                    id: 'single',
                    title: 'Single-sided',
                    desc: 'Prints on the front side only. Great for tear-off pads or thick marker paper.',
                    icon: Layers,
                  },
                ] as Array<{
                  id: PrintSidedness;
                  title: string;
                  desc: string;
                  icon: typeof BookOpen;
                }>
              ).map((opt) => {
                const active = simpleConfig.sidedness === opt.id;
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onSimpleChange({ ...simpleConfig, sidedness: opt.id })
                    }
                    className={`flex items-start gap-3.5 rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[#0284C7] bg-[#E0F2FE]/55'
                        : 'border-[#DCEAF5] bg-white hover:border-[#7DD3FC] hover:bg-[#F8FBFE]'
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                        active
                          ? 'bg-[#0284C7] text-white'
                          : 'bg-[#EEF5FB] text-[#47647E]'
                      }`}
                    >
                      <Icon className="h-4.5 w-4.5" />
                    </div>
                    <div>
                      <div className="font-display text-base font-bold text-[#0F2438]">
                        {opt.title}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-[#47647E]">
                        {opt.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Discreet Advanced Settings Toggle */}
            <div className="mt-6 border-t border-[#E6F0F8] pt-4">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="inline-flex items-center gap-2 text-xs font-semibold text-[#47647E] hover:text-[#0F2438] cursor-pointer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Advanced settings</span>
                {showAdvanced ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              {showAdvanced && (
                <AdvancedSettingsPanel
                  advanced={advancedConfig}
                  plan={plan}
                  isDoubleSided={simpleConfig.sidedness === 'double'}
                  onChange={onAdvancedChange}
                />
              )}
            </div>

            {/* Duplex Test Sheet Calibration Tool */}
            <div className="mt-4 border-t border-[#E6F0F8] pt-4">
              <button
                type="button"
                onClick={() => setShowDuplexTest((v) => !v)}
                className="inline-flex items-center gap-2 text-xs font-semibold text-[#176B91] hover:text-[#0F2438] cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Test printer duplex flip with a 1-sheet test PDF</span>
                {showDuplexTest ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              {showDuplexTest && (
                <div className="mt-4">
                  <DuplexTestSheetCard simpleConfig={simpleConfig} plan={plan} compact />
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Right Column: Sticky Automatic Preview & Generate CTA */}
        <aside className="lg:col-span-5 lg:sticky lg:top-24 space-y-5">
          <div className="rounded-2xl border border-[#D4E4F2] bg-white p-6">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h3 className="font-display text-lg font-bold text-[#0F2438]">
                Your Automatic Print Plan
              </h3>
              <span className="font-mono text-xs text-[#47647E] tabular-nums">
                {plan.printerInstructions.orientationLabel}
              </span>
            </div>

            {/* Live Scaled Sheet Preview */}
            <div className="rounded-xl border border-[#DCEAF5] bg-[#F2F7FC] p-5 flex flex-col items-center">
              <div className="mb-3 flex w-full items-center justify-between text-xs text-[#47647E]">
                <span>Sheet 1 · Front side preview</span>
                <span className="font-mono tabular-nums">
                  {plan.pagesPerSide} {plan.pagesPerSide === 1 ? 'page' : 'pages'} per side
                </span>
              </div>

              <div
                className="relative w-full max-w-[290px] rounded border border-[#9BB6CE] bg-white shadow-sm"
                style={{ aspectRatio: `${sheetAspect}` }}
              >
                <div
                  className="grid h-full w-full p-1.5 gap-1.5"
                  style={{
                    gridTemplateColumns: `repeat(${plan.cols}, minmax(0, 1fr))`,
                    gridTemplateRows: `repeat(${plan.rows}, minmax(0, 1fr))`,
                  }}
                >
                  {firstSheet?.frontCells.map((cell, idx) => {
                    const thumb =
                      cell.sourcePageNumber && pdfInfo?.thumbnails[cell.sourcePageNumber - 1];
                    return (
                      <div
                        key={idx}
                        className="relative flex flex-col items-center justify-center overflow-hidden rounded-sm border border-[#D7E6F3] bg-[#F8FBFE] p-1"
                      >
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={`Page ${cell.sourcePageNumber}`}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-contain opacity-90"
                            style={{
                              transform:
                                (cell.extraRotationCW ?? 0) - cell.rotationDeg !== 0
                                  ? `rotate(${(cell.extraRotationCW ?? 0) - cell.rotationDeg}deg)`
                                  : undefined,
                            }}
                          />
                        ) : (
                          <span className="font-mono text-[11px] text-[#6B859D] tabular-nums">
                            {cell.sourcePageNumber
                              ? `p.${cell.sourcePageNumber}`
                              : cell.isUserInsertedBlank
                              ? 'Added Blank'
                              : 'Blank'}
                          </span>
                        )}
                        {cell.sourcePageNumber && (
                          <span className="absolute bottom-1 right-1 rounded bg-[#0F2438]/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white tabular-nums">
                            p.{cell.sourcePageNumber}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Cut lines overlay preview */}
                {plan.cuttingLines.map((line, i) =>
                  line.axis === 'vertical' ? (
                    <div
                      key={i}
                      className="pointer-events-none absolute top-0 bottom-0 border-l border-dashed border-[#0284C7]/60"
                      style={{ left: `${line.percent}%` }}
                    />
                  ) : (
                    <div
                      key={i}
                      className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-[#0284C7]/60"
                      style={{ top: `${line.percent}%` }}
                    />
                  )
                )}
              </div>

              <div className="mt-3 flex items-center gap-2 text-xs text-[#47647E]">
                <Scissors className="h-3.5 w-3.5 text-[#0284C7]" />
                <span>
                  {plan.cuttingLines.length === 0
                    ? 'No cutting required — full sheet size'
                    : `${plan.cuttingLines.length} straight ${
                        plan.cuttingLines.length === 1 ? 'cut' : 'cuts'
                      } after printing`}
                </span>
              </div>
            </div>

            {/* Key Numbers Table (clean unboxed tabular rows) */}
            <dl className="mt-5 divide-y divide-[#E8F1F8] text-sm">
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-[#47647E]">Pages on each printed side</dt>
                <dd className="font-mono font-semibold text-[#0F2438] tabular-nums">
                  {plan.pagesPerSide} ({plan.cols} × {plan.rows})
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-[#47647E]">Blank sheets you need</dt>
                <dd className="font-mono font-semibold text-[#0F2438] tabular-nums">
                  {pdfInfo
                    ? `${plan.physicalSheets} ${plan.physicalSheets === 1 ? 'sheet' : 'sheets'}`
                    : 'Upload PDF to calculate'}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-[#47647E]">Printer flip setting</dt>
                <dd className="font-semibold text-[#0F2438]">
                  {plan.printerInstructions.flipEdgeLabel}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-[#47647E]">After cutting</dt>
                <dd className="font-semibold text-[#0F2438]">
                  Stack {plan.stackPiles.length === 1 ? 'directly' : `${plan.stackPiles.length} piles in order`}
                </dd>
              </div>
            </dl>

            {hasGeneratedPdf && isOutputStale && (
              <div
                role="status"
                className="mt-5 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-3.5 text-xs text-[#92400E] space-y-2"
              >
                <div className="font-semibold text-[#78350F]">
                  Settings changed since your last PDF was generated
                </div>
                <p className="leading-relaxed">
                  Updated: {staleReasons.join(', ') || 'print settings'}. Generate a fresh preview
                  before downloading, or open your previous preview to review.
                </p>
                {onOpenExistingPreview && (
                  <button
                    type="button"
                    onClick={onOpenExistingPreview}
                    className="font-semibold text-[#176B91] hover:underline cursor-pointer"
                  >
                    Open previous preview version
                  </button>
                )}
              </div>
            )}

            {/* Primary Generate CTA */}
            <button
              type="button"
              disabled={!pdfInfo || isGenerating || completedSteps < 4}
              onClick={onGenerate}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-[#0284C7] px-6 py-4 font-display text-base font-bold text-white transition-colors hover:bg-[#0369A1] disabled:cursor-not-allowed disabled:bg-[#B8D4E8] cursor-pointer"
            >
              {isGenerating ? (
                <span>Preparing Print-Ready PDF...</span>
              ) : !pdfInfo ? (
                <span>Upload a PDF in Step 1 to Continue</span>
              ) : isOutputStale ? (
                <>
                  <span>Regenerate &amp; Preview Print-Ready PDF</span>
                  <ArrowRight className="h-5 w-5" />
                </>
              ) : (
                <>
                  <span>Preview Your Print-Ready PDF</span>
                  <ArrowRight className="h-5 w-5" />
                </>
              )}
            </button>

            {hasGeneratedPdf && !isOutputStale && onOpenExistingPreview && (
              <button
                type="button"
                onClick={onOpenExistingPreview}
                className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl border border-[#CBDCEB] bg-[#F8FBFE] px-5 py-2.5 text-xs font-semibold text-[#102D46] hover:border-[#35A9C8] hover:bg-[#EFF8FC] cursor-pointer"
              >
                <span>Open Current Print Preview Studio</span>
              </button>
            )}

            {onOpenCalculateCost && (
              <button
                type="button"
                onClick={onOpenCalculateCost}
                className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl border border-[#DCEAF5] bg-white px-5 py-2.5 text-xs font-semibold text-[#0284C7] hover:border-[#7DD3FC] hover:bg-[#F0F9FF] cursor-pointer"
              >
                <Calculator className="h-3.5 w-3.5" />
                <span>Calculate Print Cost &amp; Paper Savings</span>
              </button>
            )}
          </div>

          {/* Local Privacy Promise */}
          <div
            id="privacy-promise"
            className="flex items-start gap-3 rounded-xl border border-[#DCEAF5] bg-white px-4 py-3.5 text-xs leading-relaxed text-[#47647E]"
          >
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" />
            <div>
              <span className="font-semibold text-[#0F2438]">
                100% Browser-Local &amp; No Sign-Up Required.
              </span>{' '}
              Your PDF is arranged right inside your browser memory. Nothing is uploaded to any server.
            </div>
          </div>
        </aside>
      </div>

      {/* Landing Page Interactive 16-Page Demonstration & Paper Playbook (On-Demand) */}
      <Suspense
        fallback={
          <div className="mt-14 border-t border-[#DCEAF5] pt-10 text-xs text-[#47647E]">
            Loading interactive demonstration section...
          </div>
        }
      >
        <LazyImpositionDemoSection onTrySampleInStudio={onLoadDemoSample} />
      </Suspense>

      {/* Creator Story / About Me Section */}
      <AboutCreatorSection />
    </div>
  );
};

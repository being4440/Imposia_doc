import React from 'react';
import { AlertTriangle, ArrowRight, BookOpen, CheckCircle2, Layers } from 'lucide-react';
import type {
  PageSizePreset,
  PaperSizePreset,
  PrintSidedness,
  SheetOrientationOption,
  SimpleConfig,
} from '../../types/imposition';
import type { DocumentInspectionResponse } from '../../types/document';

interface OutputConfigStepProps {
  inspection: DocumentInspectionResponse;
  config: SimpleConfig;
  orientation: SheetOrientationOption;
  isConfirmed: boolean;
  onChange: (next: SimpleConfig) => void;
  onOrientationChange: (next: SheetOrientationOption) => void;
  onContinue: () => void;
  onOpenInPrintStudio?: () => void;
}

const FINAL_PAGE_OPTIONS: Array<{
  id: PageSizePreset;
  title: string;
  dimensions: string;
  explanation: string;
}> = [
  {
    id: 'A5',
    title: 'A5',
    dimensions: '148 × 210 mm',
    explanation: 'Half the size of A4 — ideal for journals, diaries, and study workbooks.',
  },
  {
    id: 'A6',
    title: 'A6',
    dimensions: '105 × 148 mm',
    explanation: 'Quarter of A4 — compact pocket notebooks and travel planners.',
  },
  {
    id: 'A7',
    title: 'A7',
    dimensions: '74 × 105 mm',
    explanation: 'Eighth of A4 — mini memo pads, cue cards, and tiny pocket booklets.',
  },
  {
    id: 'custom',
    title: 'Custom',
    dimensions: 'Your mm size',
    explanation: 'Specify your own width and height in millimetres.',
  },
];

const PAPER_OPTIONS: Array<{
  id: PaperSizePreset;
  title: string;
  dimensions: string;
  explanation: string;
}> = [
  {
    id: 'A4',
    title: 'A4',
    dimensions: '210 × 297 mm',
    explanation: 'Standard home and office printer paper used in most trays.',
  },
  {
    id: 'A3',
    title: 'A3',
    dimensions: '297 × 420 mm',
    explanation: 'Double A4 width — fits twice as many pages per sheet for print shops.',
  },
  {
    id: 'custom',
    title: 'Custom',
    dimensions: 'Your mm size',
    explanation: 'Use US Letter (216 × 279 mm) or another blank sheet dimension.',
  },
];

export const OutputConfigStep: React.FC<OutputConfigStepProps> = ({
  inspection,
  config,
  orientation,
  isConfirmed,
  onChange,
  onOrientationChange,
  onContinue,
  onOpenInPrintStudio,
}) => {
  return (
    <section className="rounded-2xl border border-[#D4E4F2] bg-white p-6 sm:p-7 space-y-8">
      <div>
        <span className="text-xs font-semibold tracking-wide text-[#0284C7]">
          Step 3 · Output Configuration
        </span>
        <h2 className="mt-0.5 font-display text-xl font-bold text-[#0F2438]">
          Choose your finished booklet size &amp; paper
        </h2>
        <p className="mt-1 text-sm text-[#47647E]">
          Tell us what size you want to hold in your hands and what paper goes into your printer.
        </p>
      </div>

      {/* A. Final page size */}
      <div className="space-y-3">
        <h3 className="font-display text-base font-bold text-[#0F2438]">
          A. What final page size do you want?
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {FINAL_PAGE_OPTIONS.map((opt) => {
            const active = config.finalPageSize === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChange({ ...config, finalPageSize: opt.id })}
                className={`flex flex-col items-start rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[#0284C7] bg-[#E0F2FE]/55'
                    : 'border-[#DCEAF5] bg-white hover:border-[#7DD3FC] hover:bg-[#F8FBFE]'
                }`}
              >
                <div className="flex w-full items-baseline justify-between gap-2">
                  <span className="font-display text-lg font-bold text-[#0F2438]">
                    {opt.title}
                  </span>
                  <span className="font-mono text-xs text-[#47647E] tabular-nums">
                    {opt.dimensions}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#47647E]">
                  {opt.explanation}
                </p>
              </button>
            );
          })}
        </div>

        {config.finalPageSize === 'custom' && (
          <div className="grid grid-cols-2 gap-4 rounded-xl border border-[#DCEAF5] bg-[#F8FBFE] p-4 max-w-md">
            <label className="block">
              <span className="block text-xs font-semibold text-[#334E68] mb-1">
                Width (mm)
              </span>
              <input
                type="number"
                min={20}
                max={400}
                value={config.customPageSizeMm.width}
                onChange={(e) =>
                  onChange({
                    ...config,
                    customPageSizeMm: {
                      ...config.customPageSizeMm,
                      width: Number(e.target.value) || 148,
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
                value={config.customPageSizeMm.height}
                onChange={(e) =>
                  onChange({
                    ...config,
                    customPageSizeMm: {
                      ...config.customPageSizeMm,
                      height: Number(e.target.value) || 210,
                    },
                  })
                }
                className="w-full rounded-lg border border-[#CBDCEB] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#0F2438] focus:border-[#0284C7] focus:outline-none"
              />
            </label>
          </div>
        )}

        {inspection.has_mixed_dimensions && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-3.5 text-xs text-[#92400E]"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
            <div>
              <div className="font-bold text-[#78350F]">Mixed source page dimensions detected</div>
              <p className="mt-0.5 leading-relaxed">
                {inspection.mixed_size_warning ||
                  'Your PDF has mixed page sizes. Enable "Apply this size to all pages" below to normalize every page uniformly.'}
              </p>
            </div>
          </div>
        )}

        <label className="flex items-start gap-2.5 pt-1 text-xs text-[#334E68] cursor-pointer">
          <input
            type="checkbox"
            checked={config.applyFinishedSizeToAllPages !== false}
            onChange={(e) =>
              onChange({ ...config, applyFinishedSizeToAllPages: e.target.checked })
            }
            className="mt-0.5 h-4 w-4 rounded border-[#CBDCEB] text-[#0284C7] focus:ring-[#0284C7]"
          />
          <span>
            <strong className="text-[#0F2438]">Apply this size to all pages</strong> — normalizes all uploaded pages to your finished booklet size (separate from your printer paper size).
          </span>
        </label>
      </div>

      {/* B. Printing paper */}
      <div className="space-y-3 border-t border-[#E6F0F8] pt-6">
        <h3 className="font-display text-base font-bold text-[#0F2438]">
          B. What printing paper will you use?
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {PAPER_OPTIONS.map((opt) => {
            const active = config.printingPaper === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChange({ ...config, printingPaper: opt.id })}
                className={`flex flex-col items-start rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[#0284C7] bg-[#E0F2FE]/55'
                    : 'border-[#DCEAF5] bg-white hover:border-[#7DD3FC] hover:bg-[#F8FBFE]'
                }`}
              >
                <div className="flex w-full items-baseline justify-between gap-2">
                  <span className="font-display text-lg font-bold text-[#0F2438]">
                    {opt.title}
                  </span>
                  <span className="font-mono text-xs text-[#47647E] tabular-nums">
                    {opt.dimensions}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#47647E]">
                  {opt.explanation}
                </p>
              </button>
            );
          })}
        </div>

        {config.printingPaper === 'custom' && (
          <div className="grid grid-cols-2 gap-4 rounded-xl border border-[#DCEAF5] bg-[#F8FBFE] p-4 max-w-md">
            <label className="block">
              <span className="block text-xs font-semibold text-[#334E68] mb-1">
                Paper Width (mm)
              </span>
              <input
                type="number"
                min={50}
                max={1000}
                value={config.customPaperSizeMm.width}
                onChange={(e) =>
                  onChange({
                    ...config,
                    customPaperSizeMm: {
                      ...config.customPaperSizeMm,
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
                value={config.customPaperSizeMm.height}
                onChange={(e) =>
                  onChange({
                    ...config,
                    customPaperSizeMm: {
                      ...config.customPaperSizeMm,
                      height: Number(e.target.value) || 279,
                    },
                  })
                }
                className="w-full rounded-lg border border-[#CBDCEB] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#0F2438] focus:border-[#0284C7] focus:outline-none"
              />
            </label>
          </div>
        )}

        <div className="pt-3 space-y-3">
          <h4 className="font-display text-sm font-bold text-[#0F2438]">
            Physical paper orientation
          </h4>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 max-w-2xl">
            {(
              [
                { id: 'auto', label: 'Auto (recommended)', hint: 'Best automatic fit' },
                { id: 'portrait', label: 'Portrait', hint: 'Vertical paper sheets' },
                { id: 'landscape', label: 'Landscape', hint: 'Horizontal paper sheets' },
              ] as Array<{ id: SheetOrientationOption; label: string; hint: string }>
            ).map((opt) => {
              const active = orientation === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onOrientationChange(opt.id)}
                  className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-[#0284C7] bg-[#E0F2FE]/55'
                      : 'border-[#DCEAF5] bg-white hover:border-[#7DD3FC]'
                  }`}
                >
                  <div className="text-xs font-bold text-[#0F2438]">{opt.label}</div>
                  <div className="text-[11px] text-[#5B7690]">{opt.hint}</div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-5 pt-1 text-xs text-[#334E68]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.applyPaperSizeToAllSheets !== false}
                onChange={(e) =>
                  onChange({ ...config, applyPaperSizeToAllSheets: e.target.checked })
                }
                className="h-4 w-4 rounded border-[#CBDCEB] text-[#0284C7] focus:ring-[#0284C7]"
              />
              <span>Apply selected paper size to all output sheets</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.applyOrientationToAllSheets !== false}
                onChange={(e) =>
                  onChange({ ...config, applyOrientationToAllSheets: e.target.checked })
                }
                className="h-4 w-4 rounded border-[#CBDCEB] text-[#0284C7] focus:ring-[#0284C7]"
              />
              <span>Apply selected paper orientation to all output sheets</span>
            </label>
          </div>
        </div>
      </div>

      {/* C. Printing method */}
      <div className="space-y-3 border-t border-[#E6F0F8] pt-6">
        <h3 className="font-display text-base font-bold text-[#0F2438]">
          C. What printing method?
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {(
            [
              {
                id: 'single',
                title: 'Single-sided',
                explanation:
                  'Prints only on the front of each sheet. Best for tear-off pads, thick paper, or coloring sheets.',
                icon: Layers,
              },
              {
                id: 'double',
                title: 'Double-sided',
                explanation:
                  'Prints on both front and back so pages face each other like a real book or planner.',
                icon: BookOpen,
              },
            ] as Array<{
              id: PrintSidedness;
              title: string;
              explanation: string;
              icon: typeof Layers;
            }>
          ).map((opt) => {
            const active = config.sidedness === opt.id;
            const Icon = opt.icon;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChange({ ...config, sidedness: opt.id })}
                className={`flex items-start gap-3.5 rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[#0284C7] bg-[#E0F2FE]/55'
                    : 'border-[#DCEAF5] bg-white hover:border-[#7DD3FC] hover:bg-[#F8FBFE]'
                }`}
              >
                <div
                  className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                    active ? 'bg-[#0284C7] text-white' : 'bg-[#EEF5FB] text-[#47647E]'
                  }`}
                >
                  <Icon className="h-4.5 w-4.5" />
                </div>
                <div>
                  <div className="font-display text-base font-bold text-[#0F2438]">
                    {opt.title}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#47647E]">
                    {opt.explanation}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Continue / Confirmed Summary */}
      <div className="border-t border-[#E6F0F8] pt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm text-[#47647E]">
          {isConfirmed ? (
            <span className="inline-flex items-center gap-2 font-semibold text-[#059669]">
              <CheckCircle2 className="h-4.5 w-4.5" />
              Configuration saved for {inspection.file_name} ({inspection.page_count} pages →{' '}
              {config.finalPageSize} on {config.printingPaper},{' '}
              {config.sidedness === 'double' ? 'Double-sided' : 'Single-sided'})
            </span>
          ) : (
            <span>
              Next: confirm your choices to prepare this document for layout calculation.
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {!isConfirmed ? (
            <button
              type="button"
              onClick={onContinue}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0284C7] px-6 py-3 font-display text-sm font-bold text-white transition-colors hover:bg-[#0369A1] cursor-pointer whitespace-nowrap"
            >
              <span>Continue to Next Step</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            onOpenInPrintStudio && (
              <button
                type="button"
                onClick={onOpenInPrintStudio}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0284C7] px-5 py-3 font-display text-sm font-bold text-white transition-colors hover:bg-[#0369A1] cursor-pointer whitespace-nowrap"
              >
                <span>Open in Print Studio</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )
          )}
        </div>
      </div>
    </section>
  );
};

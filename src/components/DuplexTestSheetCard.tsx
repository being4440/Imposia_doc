import React, { useEffect, useState } from 'react';
import { Check, Download, FlipHorizontal2, FlipVertical2, Printer } from 'lucide-react';
import type { ComputedPlan, PrintSidedness, SimpleConfig } from '../types/imposition';
import {
  buildDuplexTestFilename,
  createDuplexTestOptionsFromPlan,
  generateDuplexTestSheetPdf,
} from '../utils/duplexTestGenerator';
import { triggerBlobDownload } from '../utils/printPackGenerator';

interface DuplexTestSheetCardProps {
  simpleConfig: SimpleConfig;
  plan: ComputedPlan;
  compact?: boolean;
}

export const DuplexTestSheetCard: React.FC<DuplexTestSheetCardProps> = ({
  simpleConfig,
  plan,
  compact = false,
}) => {
  const planRecommendedFlip: 'long-edge' | 'short-edge' =
    plan.duplexFlip === 'short-edge' ? 'short-edge' : 'long-edge';

  const [selectedFlip, setSelectedFlip] = useState<'long-edge' | 'short-edge'>(
    planRecommendedFlip
  );
  const [testSidedness, setTestSidedness] = useState<PrintSidedness>(
    simpleConfig.sidedness
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [downloadedName, setDownloadedName] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setSelectedFlip(planRecommendedFlip);
  }, [planRecommendedFlip]);

  useEffect(() => {
    setTestSidedness(simpleConfig.sidedness);
  }, [simpleConfig.sidedness]);

  const handleDownloadTestSheet = async () => {
    setIsGenerating(true);
    setErrorMsg(null);
    setDownloadedName(null);

    try {
      const options = createDuplexTestOptionsFromPlan(
        simpleConfig,
        plan,
        selectedFlip,
        testSidedness
      );
      const pdfBytes = await generateDuplexTestSheetPdf(options);
      const filename = buildDuplexTestFilename(options);
      triggerBlobDownload(pdfBytes, filename, 'application/pdf');
      setDownloadedName(filename);
      window.setTimeout(() => setDownloadedName(null), 5000);
    } catch {
      setErrorMsg('Could not generate the duplex test sheet PDF. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  const activeModeLabel =
    testSidedness === 'single'
      ? 'Single-sided alignment sheet (1 page)'
      : selectedFlip === 'long-edge'
      ? '2-sided · Flip on Long Edge'
      : '2-sided · Flip on Short Edge';

  return (
    <div className="rounded-2xl border border-[#D4E4F2] bg-white p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E6F0F8] pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0284C7]">
            <Printer className="h-3.5 w-3.5" />
            <span>Independent Printer Calibration</span>
          </div>
          <h3 className="font-display text-lg font-bold text-[#0F2438]">
            Duplex Test Sheet
          </h3>
          <p className="max-w-2xl text-xs leading-relaxed text-[#47647E]">
            Verify your printer&apos;s front-to-back flip direction on a single sheet of{' '}
            <strong className="text-[#0F2438]">
              {plan.printerInstructions.paperSizeLabel} ({plan.printerInstructions.orientationLabel})
            </strong>{' '}
            before printing your document. Never modifies your PDF.
          </p>
        </div>

        <button
          type="button"
          disabled={isGenerating}
          onClick={handleDownloadTestSheet}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#176B91] px-4 py-2.5 font-display text-xs font-bold text-white transition-colors hover:bg-[#102D46] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="h-4 w-4" />
          <span>{isGenerating ? 'Building Test Sheet...' : 'Download Duplex Test Sheet'}</span>
        </button>
      </div>

      {/* Flip Mode & Sidedness Selection */}
      <div className={`grid grid-cols-1 gap-5 ${compact ? '' : 'lg:grid-cols-12'}`}>
        <div className={`${compact ? '' : 'lg:col-span-7'} space-y-4`}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                setTestSidedness('double');
                setSelectedFlip('long-edge');
              }}
              className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                testSidedness === 'double' && selectedFlip === 'long-edge'
                  ? 'border-[#0284C7] bg-[#E0F2FE]/55'
                  : 'border-[#DCEAF5] bg-[#F8FBFE] hover:border-[#7DD3FC]'
              }`}
            >
              <FlipHorizontal2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0284C7]" />
              <div>
                <div className="text-xs font-bold text-[#0F2438]">
                  Long-Edge Flip Test
                  {plan.duplexFlip === 'long-edge' && ' (Recommended)'}
                </div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[#47647E]">
                  Turns over the long side of the paper (standard book turn for Portrait sheets).
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setTestSidedness('double');
                setSelectedFlip('short-edge');
              }}
              className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                testSidedness === 'double' && selectedFlip === 'short-edge'
                  ? 'border-[#0284C7] bg-[#E0F2FE]/55'
                  : 'border-[#DCEAF5] bg-[#F8FBFE] hover:border-[#7DD3FC]'
              }`}
            >
              <FlipVertical2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0284C7]" />
              <div>
                <div className="text-xs font-bold text-[#0F2438]">
                  Short-Edge Flip Test
                  {plan.duplexFlip === 'short-edge' && ' (Recommended)'}
                </div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[#47647E]">
                  Turns over the short side of the paper (standard book turn for Landscape sheets).
                </p>
              </div>
            </button>
          </div>

          {simpleConfig.sidedness === 'single' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCEAF5] bg-[#F8FBFE] px-3.5 py-2.5 text-xs text-[#47647E]">
              <span>
                Your current job is Single-sided. Choose a 1-sided alignment check or test 2-sided flip:
              </span>
              <button
                type="button"
                onClick={() =>
                  setTestSidedness((prev) => (prev === 'single' ? 'double' : 'single'))
                }
                className="font-semibold text-[#0284C7] hover:underline cursor-pointer whitespace-nowrap"
              >
                {testSidedness === 'single'
                  ? 'Switch to 2-sided flip test'
                  : 'Use 1-sided alignment sheet'}
              </button>
            </div>
          )}

          {/* Visual Long-Edge vs Short-Edge Explanation */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-[#E6F0F8] pt-3.5">
            <div className="flex items-center gap-3 text-xs text-[#47647E]">
              <svg
                viewBox="0 0 64 48"
                className="h-11 w-14 shrink-0 text-[#0284C7]"
                aria-hidden="true"
              >
                <rect x="8" y="6" width="22" height="36" rx="2" fill="#EFF8FC" stroke="#176B91" strokeWidth="1.5" />
                <rect x="34" y="6" width="22" height="36" rx="2" fill="#FFFFFF" stroke="#0284C7" strokeWidth="1.5" strokeDasharray="3 2" />
                <line x1="32" y1="3" x2="32" y2="45" stroke="#0F2438" strokeWidth="1.5" />
                <path d="M25 24 C29 18, 35 18, 39 24" fill="none" stroke="#0284C7" strokeWidth="1.5" />
              </svg>
              <div>
                <div className="font-semibold text-[#0F2438]">Long-Edge Flip</div>
                <div className="text-[11px] leading-snug">
                  Flips across the long edge (vertical spine on Portrait).
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 text-xs text-[#47647E]">
              <svg
                viewBox="0 0 64 48"
                className="h-11 w-14 shrink-0 text-[#0284C7]"
                aria-hidden="true"
              >
                <rect x="10" y="6" width="44" height="16" rx="2" fill="#EFF8FC" stroke="#176B91" strokeWidth="1.5" />
                <rect x="10" y="26" width="44" height="16" rx="2" fill="#FFFFFF" stroke="#0284C7" strokeWidth="1.5" strokeDasharray="3 2" />
                <line x1="6" y1="24" x2="58" y2="24" stroke="#0F2438" strokeWidth="1.5" />
                <path d="M32 16 C39 20, 39 28, 32 32" fill="none" stroke="#0284C7" strokeWidth="1.5" />
              </svg>
              <div>
                <div className="font-semibold text-[#0F2438]">Short-Edge Flip</div>
                <div className="text-[11px] leading-snug">
                  Flips across the short edge (horizontal flip for Landscape sheets).
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Step-by-Step Verification Instructions */}
        <div
          className={`${
            compact ? '' : 'lg:col-span-5'
          } rounded-xl border border-[#E6F0F8] bg-[#F8FBFE] p-4 space-y-2.5`}
        >
          <div className="text-xs font-bold text-[#0F2438]">
            How to check your printer ({activeModeLabel})
          </div>
          <ol className="space-y-1.5 text-[11.5px] leading-relaxed text-[#47647E] list-decimal list-inside">
            <li>Download the independent test sheet PDF above.</li>
            <li>Print it at 100% / Actual Size using your chosen duplex flip setting.</li>
            <li>Hold the printed sheet up to light or turn it like a page.</li>
            <li>
              Check that <strong className="text-[#0F2438]">TOP</strong>,{' '}
              <strong className="text-[#0F2438]">LEFT</strong>,{' '}
              <strong className="text-[#0F2438]">RIGHT</strong>, corner crosses, and{' '}
              <strong className="text-[#0F2438]">CENTER</strong> align as expected.
            </li>
            <li>
              If the back prints upside down, switch between Long-Edge and Short-Edge in your
              printer dialog before printing your full book.
            </li>
          </ol>

          <div className="pt-1 text-[11px] font-mono text-[#5B7690] tabular-nums">
            Paper: {Math.round(plan.sheetWidthMm)} × {Math.round(plan.sheetHeightMm)} mm ·{' '}
            {plan.printerInstructions.orientationLabel}
          </div>
        </div>
      </div>

      {downloadedName && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-2.5 text-xs font-semibold text-[#065F46]"
        >
          <Check className="h-4 w-4 shrink-0" />
          <span>Downloaded {downloadedName} (your original PDF was not changed).</span>
        </div>
      )}

      {errorMsg && (
        <p role="alert" className="text-xs font-semibold text-[#DC2626]">
          {errorMsg}
        </p>
      )}
    </div>
  );
};

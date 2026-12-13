import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import type { ComputedPlan } from '../../types/imposition';
import type { GeneratedPdfViewerSession } from '../../services/pdfPreviewEngine';

export interface OutputPageDescriptor {
  outputPageNumber: number; // 1-based PDF page index
  sheetNumber: number; // 1-based physical sheet
  side: 'front' | 'back' | 'single';
  label: string;
  subLabel: string;
}

export function buildOutputPageDescriptors(plan: ComputedPlan): OutputPageDescriptor[] {
  const descriptors: OutputPageDescriptor[] = [];
  let outputPageNumber = 1;
  const isDuplex = plan.duplexFlip !== 'none';

  for (const sheet of plan.sheets) {
    const frontPages = sheet.frontCells
      .map((c) => c.sourcePageNumber)
      .filter((n): n is number => n !== null);

    descriptors.push({
      outputPageNumber: outputPageNumber++,
      sheetNumber: sheet.sheetNumber,
      side: isDuplex ? 'front' : 'single',
      label: isDuplex ? `Sheet ${sheet.sheetNumber} — Front` : `Sheet ${sheet.sheetNumber}`,
      subLabel:
        frontPages.length > 0 ? `Pages ${frontPages.join(', ')}` : 'Blank side',
    });

    if (isDuplex && sheet.backCells) {
      const backPages = sheet.backCells
        .map((c) => c.sourcePageNumber)
        .filter((n): n is number => n !== null);

      descriptors.push({
        outputPageNumber: outputPageNumber++,
        sheetNumber: sheet.sheetNumber,
        side: 'back',
        label: `Sheet ${sheet.sheetNumber} — Back`,
        subLabel:
          backPages.length > 0 ? `Pages ${backPages.join(', ')}` : 'Blank side',
      });
    }
  }

  return descriptors;
}

interface LazyThumbnailCardProps {
  descriptor: OutputPageDescriptor;
  isSelected: boolean;
  isHorizontal?: boolean;
  viewerSession: GeneratedPdfViewerSession | null;
  aspectRatio: number;
  onSelect: (pageNumber: number) => void;
}

const LazyThumbnailCard: React.FC<LazyThumbnailCardProps> = ({
  descriptor,
  isSelected,
  isHorizontal = false,
  viewerSession,
  aspectRatio,
  onSelect,
}) => {
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    setThumbUrl(null);
    setLoadFailed(false);
  }, [viewerSession]);

  useEffect(() => {
    const el = buttonRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '140px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [descriptor.outputPageNumber]);

  useEffect(() => {
    if (!viewerSession || (!isVisible && !isSelected) || thumbUrl) return;
    let cancelled = false;

    viewerSession
      .renderThumbnail(descriptor.outputPageNumber, isHorizontal ? 140 : 196)
      .then((url) => {
        if (!cancelled && url) {
          setThumbUrl(url);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [viewerSession, isVisible, isSelected, descriptor.outputPageNumber, isHorizontal, thumbUrl]);

  useEffect(() => {
    if (isSelected && buttonRef.current) {
      buttonRef.current.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [isSelected]);

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={() => onSelect(descriptor.outputPageNumber)}
      aria-current={isSelected ? 'page' : undefined}
      className={`group text-left transition-colors cursor-pointer rounded-xl border p-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#176B91] ${
        isHorizontal ? 'w-36 shrink-0' : 'w-full'
      } ${
        isSelected
          ? 'border-[#176B91] bg-[#EFF8FC]'
          : 'border-[#DCEAF5] bg-white hover:border-[#35A9C8]'
      }`}
    >
      <div
        className="relative w-full overflow-hidden rounded-lg border border-[#D4E4F2] bg-white flex items-center justify-center"
        style={{ aspectRatio: `${aspectRatio}` }}
      >
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt={descriptor.label}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-contain"
          />
        ) : loadFailed ? (
          <span className="text-[11px] text-[#9A3412] px-2 text-center">
            Preview unavailable
          </span>
        ) : (
          <span className="font-mono text-[11px] text-[#6B859D] tabular-nums">
            PDF p.{descriptor.outputPageNumber}
          </span>
        )}
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 text-xs">
        <span
          className={`font-semibold truncate ${
            isSelected ? 'text-[#102D46]' : 'text-[#334E68]'
          }`}
        >
          {descriptor.label}
        </span>
        <span className="font-mono text-[11px] text-[#5B7690] tabular-nums shrink-0">
          #{descriptor.outputPageNumber}
        </span>
      </div>
      <div className="mt-0.5 text-[11px] text-[#5B7690] truncate font-mono tabular-nums">
        {descriptor.subLabel}
      </div>
    </button>
  );
};

interface PreviewThumbnailSidebarProps {
  descriptors: OutputPageDescriptor[];
  currentPage: number;
  viewerSession: GeneratedPdfViewerSession | null;
  aspectRatio: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelectPage: (pageNumber: number) => void;
}

export const PreviewThumbnailSidebar: React.FC<PreviewThumbnailSidebarProps> = ({
  descriptors,
  currentPage,
  viewerSession,
  aspectRatio,
  collapsed,
  onToggleCollapse,
  onSelectPage,
}) => {
  const total = descriptors.length;

  return (
    <>
      {/* Mobile / Small-Tablet Horizontal Thumbnail Strip */}
      <div className="lg:hidden rounded-xl border border-[#D4E4F2] bg-white p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <span className="font-display text-xs font-bold text-[#102D46]">
            Output PDF Pages ({total})
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => onSelectPage(Math.max(1, currentPage - 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-[#CBDCEB] bg-[#F5FAFD] px-2.5 py-1.5 text-xs font-semibold text-[#102D46] disabled:opacity-40 cursor-pointer whitespace-nowrap"
              aria-label="Previous PDF page"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={currentPage >= total}
              onClick={() => onSelectPage(Math.min(total, currentPage + 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-[#CBDCEB] bg-[#F5FAFD] px-2.5 py-1.5 text-xs font-semibold text-[#102D46] disabled:opacity-40 cursor-pointer whitespace-nowrap"
              aria-label="Next PDF page"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="flex gap-2.5 overflow-x-auto pb-1">
          {descriptors.map((desc) => (
            <LazyThumbnailCard
              key={desc.outputPageNumber}
              descriptor={desc}
              isSelected={currentPage === desc.outputPageNumber}
              isHorizontal={true}
              viewerSession={viewerSession}
              aspectRatio={aspectRatio}
              onSelect={onSelectPage}
            />
          ))}
        </div>
      </div>

      {/* Desktop Left Sidebar */}
      <aside
        aria-label="Generated PDF page thumbnails"
        className={`hidden lg:flex flex-col shrink-0 rounded-2xl border border-[#D4E4F2] bg-white transition-all ${
          collapsed ? 'w-14 items-center py-3' : 'w-[254px] max-h-[calc(100vh-190px)]'
        }`}
      >
        {collapsed ? (
          <div className="flex flex-col items-center gap-3">
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Expand page thumbnails"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#DCEAF5] bg-[#F5FAFD] text-[#102D46] hover:border-[#35A9C8] cursor-pointer"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
            <span className="font-mono text-[11px] font-semibold text-[#5B7690] tabular-nums [writing-mode:vertical-rl]">
              {currentPage} / {total}
            </span>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2 border-b border-[#E6F0F8] px-4 py-3">
              <div>
                <h2 className="font-display text-xs font-bold text-[#102D46]">
                  Generated Sheets
                </h2>
                <p className="font-mono text-[11px] text-[#5B7690] tabular-nums">
                  {total} output {total === 1 ? 'page' : 'pages'}
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleCollapse}
                title="Collapse sidebar"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#47647E] hover:bg-[#EFF8FC] hover:text-[#102D46] cursor-pointer"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {descriptors.map((desc) => (
                <LazyThumbnailCard
                  key={desc.outputPageNumber}
                  descriptor={desc}
                  isSelected={currentPage === desc.outputPageNumber}
                  viewerSession={viewerSession}
                  aspectRatio={aspectRatio}
                  onSelect={onSelectPage}
                />
              ))}
            </div>

            <div className="border-t border-[#E6F0F8] p-2.5 flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => onSelectPage(Math.max(1, currentPage - 1))}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-[#CBDCEB] bg-[#F5FAFD] px-2.5 py-2 text-xs font-semibold text-[#102D46] hover:bg-[#EFF8FC] disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={currentPage >= total}
                onClick={() => onSelectPage(Math.min(total, currentPage + 1))}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-[#CBDCEB] bg-[#F5FAFD] px-2.5 py-2 text-xs font-semibold text-[#102D46] hover:bg-[#EFF8FC] disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </>
        )}
      </aside>
    </>
  );
};

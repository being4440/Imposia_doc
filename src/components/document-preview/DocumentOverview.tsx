import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  FileSearch,
  Layers,
  Maximize2,
  RotateCw,
} from 'lucide-react';
import type { DocumentInspectionResponse } from '../../types/document';
import type { PdfPreviewSession } from '../../services/pdfService';

interface DocumentOverviewProps {
  inspection: DocumentInspectionResponse;
  previewSession: PdfPreviewSession | null;
}

const THUMB_WINDOW_SIZE = 12;

export const DocumentOverview: React.FC<DocumentOverviewProps> = ({
  inspection,
  previewSession,
}) => {
  const [selectedPageNum, setSelectedPageNum] = useState(1);
  const [renderedThumbs, setRenderedThumbs] = useState<Record<number, string>>({});
  const [keyPreviews, setKeyPreviews] = useState<Record<number, string>>({});
  const [thumbPageOffset, setThumbPageOffset] = useState(0);

  const pageCount = inspection.page_count;
  const firstPage = 1;
  const middlePage = pageCount > 2 ? Math.ceil(pageCount / 2) : pageCount === 2 ? 2 : 1;
  const lastPage = pageCount;

  // Compute distinct key preview pages (First, Middle, Last)
  const keyPageSlots = useMemo(() => {
    const slots: Array<{ label: string; pageNumber: number }> = [
      { label: 'First page', pageNumber: firstPage },
    ];
    if (pageCount >= 3) {
      slots.push({ label: 'Middle page', pageNumber: middlePage });
    }
    if (pageCount >= 2) {
      slots.push({ label: 'Last page', pageNumber: lastPage });
    }
    return slots;
  }, [firstPage, middlePage, lastPage, pageCount]);

  // Render First, Middle, Last page previews cleanly
  useEffect(() => {
    if (!previewSession) return;
    let cancelled = false;

    const loadKeyPages = async () => {
      for (const slot of keyPageSlots) {
        const url = await previewSession.renderPageToDataUrl(slot.pageNumber, 360);
        if (!cancelled && url) {
          setKeyPreviews((prev) => ({ ...prev, [slot.pageNumber]: url }));
        }
      }
    };

    loadKeyPages();
    return () => {
      cancelled = true;
    };
  }, [previewSession, keyPageSlots]);

  // Render visible thumbnail strip window + selected page
  useEffect(() => {
    if (!previewSession) return;
    let cancelled = false;

    const start = thumbPageOffset + 1;
    const end = Math.min(pageCount, thumbPageOffset + THUMB_WINDOW_SIZE);

    const loadWindow = async () => {
      if (selectedPageNum >= 1 && selectedPageNum <= pageCount) {
        const selUrl = await previewSession.renderPageToDataUrl(selectedPageNum, 420);
        if (!cancelled && selUrl) {
          setRenderedThumbs((prev) => ({ ...prev, [selectedPageNum]: selUrl }));
        }
      }

      for (let p = start; p <= end; p++) {
        if (cancelled) break;
        const url = await previewSession.renderPageToDataUrl(p, 180);
        if (!cancelled && url) {
          setRenderedThumbs((prev) => ({ ...prev, [p]: url }));
        }
      }
    };

    loadWindow();
    return () => {
      cancelled = true;
    };
  }, [previewSession, thumbPageOffset, pageCount, selectedPageNum]);

  // Keep selectedPageNum valid when document changes
  useEffect(() => {
    setSelectedPageNum(1);
    setThumbPageOffset(0);
    setRenderedThumbs({});
    setKeyPreviews({});
  }, [inspection.file_name, inspection.page_count]);

  const activePage =
    inspection.pages[Math.max(0, Math.min(pageCount - 1, selectedPageNum - 1))];

  const orientationDisplay =
    inspection.dominant_orientation === 'mixed'
      ? `Mixed (${inspection.portrait_count} portrait, ${inspection.landscape_count} landscape)`
      : inspection.dominant_orientation.charAt(0).toUpperCase() +
        inspection.dominant_orientation.slice(1);

  const visibleStart = thumbPageOffset + 1;
  const visibleEnd = Math.min(pageCount, thumbPageOffset + THUMB_WINDOW_SIZE);

  return (
    <section className="rounded-2xl border border-[#D4E4F2] bg-white p-6 sm:p-7 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <span className="text-xs font-semibold tracking-wide text-[#0284C7]">
            Step 2 · Document Inspection Results
          </span>
          <h2 className="mt-0.5 flex items-center gap-2 font-display text-xl font-bold text-[#0F2438]">
            <FileSearch className="h-5 w-5 text-[#0284C7]" />
            Document Overview
          </h2>
          <p className="mt-1 text-sm text-[#47647E]">
            Inspected directly from your PDF. Dimensions are shown in millimetres (with internal PDF points).
          </p>
        </div>
      </div>

      {/* Mixed-Size Warning Banner */}
      {inspection.has_mixed_dimensions && inspection.mixed_size_warning && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] px-4 py-3.5 text-sm text-[#92400E]"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#D97706]" />
          <div>
            <div className="font-semibold text-[#78350F]">
              Mixed page sizes detected
            </div>
            <p className="mt-0.5 text-xs leading-relaxed">
              {inspection.mixed_size_warning}
            </p>
          </div>
        </div>
      )}

      {/* Key Metrics Row */}
      <dl className="grid grid-cols-1 gap-4 rounded-xl border border-[#E2EEF7] bg-[#F8FBFE] p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <dt className="text-xs font-medium text-[#5B7690]">Total pages</dt>
          <dd className="mt-1 font-display text-2xl font-bold text-[#0F2438] tabular-nums">
            {inspection.page_count}
          </dd>
        </div>

        <div>
          <dt className="text-xs font-medium text-[#5B7690]">Document dimensions</dt>
          <dd className="mt-1 font-display text-lg font-bold text-[#0F2438] tabular-nums">
            {inspection.primary_width_mm} × {inspection.primary_height_mm} mm
          </dd>
          <dd className="font-mono text-[11px] text-[#5B7690] tabular-nums">
            {inspection.primary_width_pt} × {inspection.primary_height_pt} pt
          </dd>
        </div>

        <div>
          <dt className="text-xs font-medium text-[#5B7690]">Page orientation</dt>
          <dd className="mt-1 font-display text-lg font-bold text-[#0F2438]">
            {orientationDisplay}
          </dd>
          {inspection.has_rotated_pages && (
            <dd className="text-[11px] text-[#47647E] flex items-center gap-1 mt-0.5">
              <RotateCw className="h-3 w-3 text-[#0284C7]" />
              Includes rotated page metadata
            </dd>
          )}
        </div>

        <div>
          <dt className="text-xs font-medium text-[#5B7690]">Distinct page sizes</dt>
          <dd className="mt-1 font-display text-lg font-bold text-[#0F2438] tabular-nums">
            {inspection.distinct_sizes.length}{' '}
            {inspection.distinct_sizes.length === 1 ? 'uniform size' : 'different sizes'}
          </dd>
          <dd className="text-[11px] text-[#47647E]">
            {inspection.distinct_sizes[0]?.label_mm}
          </dd>
        </div>
      </dl>

      {/* First, Middle & Last Page Previews */}
      <div className="space-y-3">
        <h3 className="font-display text-sm font-bold text-[#0F2438]">
          Key Page Previews
        </h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {keyPageSlots.map((slot) => {
            const pageMeta = inspection.pages[slot.pageNumber - 1];
            const imgSrc = keyPreviews[slot.pageNumber];
            return (
              <button
                key={slot.pageNumber}
                type="button"
                onClick={() => {
                  setSelectedPageNum(slot.pageNumber);
                  const newOffset =
                    Math.floor((slot.pageNumber - 1) / THUMB_WINDOW_SIZE) *
                    THUMB_WINDOW_SIZE;
                  setThumbPageOffset(newOffset);
                }}
                className={`flex flex-col rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                  selectedPageNum === slot.pageNumber
                    ? 'border-[#0284C7] bg-[#E0F2FE]/35'
                    : 'border-[#DCEAF5] bg-[#F8FBFE] hover:border-[#7DD3FC]'
                }`}
              >
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#0F2438]">{slot.label}</span>
                  <span className="font-mono text-[#47647E] tabular-nums">
                    Page {slot.pageNumber}
                  </span>
                </div>
                <div className="flex h-44 w-full items-center justify-center overflow-hidden rounded-lg border border-[#DCEAF5] bg-white p-2">
                  {imgSrc ? (
                    <img
                      src={imgSrc}
                      alt={`${slot.label} (Page ${slot.pageNumber})`}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <span className="text-xs text-[#6B859D]">Rendering preview...</span>
                  )}
                </div>
                {pageMeta && (
                  <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-[#5B7690] tabular-nums">
                    <span>
                      {pageMeta.width_mm} × {pageMeta.height_mm} mm
                    </span>
                    <span className="capitalize font-sans">{pageMeta.orientation}</span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Thumbnail Strip & Individual Page Inspector */}
      <div className="border-t border-[#E6F0F8] pt-5 grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#0F2438] flex items-center gap-1.5">
              <Layers className="h-4 w-4 text-[#0284C7]" />
              Browse Page Thumbnails ({visibleStart}–{visibleEnd} of {pageCount})
            </h3>

            {pageCount > THUMB_WINDOW_SIZE && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={thumbPageOffset === 0}
                  onClick={() =>
                    setThumbPageOffset((o) => Math.max(0, o - THUMB_WINDOW_SIZE))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[#CBDCEB] bg-white px-2.5 py-1 text-xs font-semibold text-[#0F2438] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={visibleEnd >= pageCount}
                  onClick={() =>
                    setThumbPageOffset((o) =>
                      o + THUMB_WINDOW_SIZE < pageCount ? o + THUMB_WINDOW_SIZE : o
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[#CBDCEB] bg-white px-2.5 py-1 text-xs font-semibold text-[#0F2438] disabled:opacity-40 cursor-pointer"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-6">
            {Array.from(
              { length: visibleEnd - visibleStart + 1 },
              (_, i) => visibleStart + i
            ).map((pageNum) => {
              const active = selectedPageNum === pageNum;
              const thumb = renderedThumbs[pageNum];
              return (
                <button
                  key={pageNum}
                  type="button"
                  onClick={() => setSelectedPageNum(pageNum)}
                  className={`flex flex-col items-center rounded-lg border p-1.5 transition-colors cursor-pointer ${
                    active
                      ? 'border-[#0284C7] bg-[#E0F2FE]/55'
                      : 'border-[#DCEAF5] bg-[#F8FBFE] hover:border-[#7DD3FC]'
                  }`}
                >
                  <div className="flex h-20 w-full items-center justify-center overflow-hidden rounded bg-white border border-[#E6F0F8]">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={`Thumbnail page ${pageNum}`}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <span className="font-mono text-[10px] text-[#8CA3B8]">
                        p.{pageNum}
                      </span>
                    )}
                  </div>
                  <span className="mt-1 font-mono text-[11px] font-semibold text-[#0F2438] tabular-nums">
                    {pageNum}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Page Technical Boxes Inspector */}
        {activePage && (
          <div className="lg:col-span-5 rounded-xl border border-[#DCEAF5] bg-[#F8FBFE] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-display text-sm font-bold text-[#0F2438] flex items-center gap-1.5">
                <Maximize2 className="h-4 w-4 text-[#0284C7]" />
                Page {activePage.page_number} Details
              </h4>
              <span className="text-xs font-medium capitalize text-[#47647E]">
                {activePage.orientation} · {activePage.rotation}° rotation
              </span>
            </div>

            <dl className="divide-y divide-[#E2EEF7] text-xs">
              <div className="flex items-center justify-between py-2">
                <dt className="text-[#5B7690]">Visible size (mm)</dt>
                <dd className="font-mono font-semibold text-[#0F2438] tabular-nums">
                  {activePage.width_mm} × {activePage.height_mm} mm
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-[#5B7690]">Visible size (PDF points)</dt>
                <dd className="font-mono text-[#334E68] tabular-nums">
                  {activePage.width_pt} × {activePage.height_pt} pt
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-[#5B7690]">MediaBox</dt>
                <dd className="font-mono text-[#334E68] tabular-nums">
                  {activePage.media_box.width_mm} × {activePage.media_box.height_mm} mm (
                  {activePage.media_box.width_pt} × {activePage.media_box.height_pt} pt)
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-[#5B7690]">CropBox</dt>
                <dd className="font-mono text-[#334E68] tabular-nums">
                  {activePage.crop_box.width_mm} × {activePage.crop_box.height_mm} mm (
                  {activePage.crop_box.width_pt} × {activePage.crop_box.height_pt} pt)
                </dd>
              </div>
            </dl>
          </div>
        )}
      </div>
    </section>
  );
};

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  FilePlus2,
  GripVertical,
  Layers,
  Redo2,
  RotateCcw,
  RotateCw,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { LogicalPageEntry, UploadedPdfInfo } from '../types/imposition';
import { PT_TO_MM, applyExtraRotationCW } from '../utils/impositionEngine';
import {
  type PdfPreviewSession,
  createPdfPreviewSession,
} from '../services/pdfService';
import {
  applyPageRangeFilterToSequence,
  hasSequenceModifications,
  insertBlankPageAt,
  parsePageRangeInput,
  removeLogicalPages,
  reorderLogicalPage,
  rotateLogicalPage,
  rotateSelectedLogicalPages,
} from '../utils/pageManager';

interface PageManagerPanelProps {
  pdfInfo: UploadedPdfInfo;
  sequence: LogicalPageEntry[];
  canUndo: boolean;
  canRedo: boolean;
  isExpanded?: boolean;
  onToggleExpanded?: () => void;
  onCommitSequence: (next: LogicalPageEntry[]) => void;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
}

export const PageManagerPanel: React.FC<PageManagerPanelProps> = ({
  pdfInfo,
  sequence,
  canUndo,
  canRedo,
  isExpanded: controlledExpanded,
  onToggleExpanded,
  onCommitSequence,
  onUndo,
  onRedo,
  onReset,
}) => {
  const [internalExpanded, setInternalExpanded] = useState(false);
  const expanded = controlledExpanded ?? internalExpanded;
  const toggleExpanded =
    onToggleExpanded ?? (() => setInternalExpanded((v) => !v));

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [rangeInput, setRangeInput] = useState('');
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [actionWarning, setActionWarning] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  // Lazy thumbnail rendering cache per uploaded PDF
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  const thumbsRef = useRef<Record<number, string>>({});
  const sessionRef = useRef<PdfPreviewSession | null>(null);
  const visibleQueueRef = useRef<Set<number>>(new Set());
  const isRenderingRef = useRef(false);

  const isModified = useMemo(
    () => hasSequenceModifications(sequence, pdfInfo.pageCount),
    [sequence, pdfInfo.pageCount]
  );

  // Reset thumbnails and selection when document changes
  useEffect(() => {
    setThumbs({});
    thumbsRef.current = {};
    setSelectedIds(new Set());
    setRangeError(null);
    setActionWarning(null);
    sessionRef.current?.destroy();
    sessionRef.current = null;
  }, [pdfInfo.bytes, pdfInfo.fileName]);

  // Prune stale selected IDs when sequence updates (e.g. after remove/undo)
  useEffect(() => {
    const validIds = new Set(sequence.map((e) => e.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (validIds.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [sequence]);

  // Pre-warm visible thumbnails ONLY when panel is expanded
  const pumpThumbnailQueue = async () => {
    if (isRenderingRef.current || !expanded) return;
    isRenderingRef.current = true;

    try {
      if (!sessionRef.current) {
        sessionRef.current = await createPdfPreviewSession(pdfInfo.bytes);
      }
      const session = sessionRef.current;

      while (visibleQueueRef.current.size > 0 && expanded) {
        const nextPage = visibleQueueRef.current.values().next().value as number;
        visibleQueueRef.current.delete(nextPage);
        if (thumbsRef.current[nextPage]) continue;

        try {
          const url = await session.renderPageToDataUrl(nextPage, 160);
          thumbsRef.current[nextPage] = url;
          setThumbs((prev) => ({ ...prev, [nextPage]: url }));
        } catch {
          // Skip transient thumbnail errors gracefully
        }
      }
    } catch {
      // Ignore if session closed mid-render
    } finally {
      isRenderingRef.current = false;
    }
  };

  useEffect(() => {
    if (!expanded) return;
    // Queue first batch of source pages when opened
    sequence.slice(0, 16).forEach((entry) => {
      if (
        entry.kind === 'source' &&
        entry.sourcePageNumber !== null &&
        !thumbsRef.current[entry.sourcePageNumber]
      ) {
        visibleQueueRef.current.add(entry.sourcePageNumber);
      }
    });
    void pumpThumbnailQueue();
  }, [expanded, pdfInfo.bytes]);

  useEffect(() => {
    return () => {
      sessionRef.current?.destroy();
      sessionRef.current = null;
    };
  }, []);

  const requestThumbnail = (sourcePageNumber: number | null) => {
    if (!expanded || sourcePageNumber === null) return;
    if (thumbsRef.current[sourcePageNumber]) return;
    visibleQueueRef.current.add(sourcePageNumber);
    void pumpThumbnailQueue();
  };

  const toggleSelect = (id: string) => {
    setActionWarning(null);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectRange = () => {
    setActionWarning(null);
    const parsed = parsePageRangeInput(rangeInput, pdfInfo.pageCount);
    if (parsed.ok === false) {
      setRangeError(parsed.error);
      return;
    }
    setRangeError(null);
    const targetPages = new Set(parsed.pageNumbers);
    const matchingIds = new Set(
      sequence
        .filter(
          (e) =>
            e.kind === 'source' &&
            e.sourcePageNumber !== null &&
            targetPages.has(e.sourcePageNumber)
        )
        .map((e) => e.id)
    );
    if (matchingIds.size === 0) {
      setRangeError(
        'None of the pages in that range are currently active in the sequence.'
      );
      return;
    }
    setSelectedIds(matchingIds);
  };

  const handleKeepOnlyRange = () => {
    setActionWarning(null);
    const res = applyPageRangeFilterToSequence(
      sequence,
      rangeInput,
      pdfInfo.pageCount
    );
    if (res.ok === false) {
      setRangeError(res.error);
      return;
    }
    setRangeError(null);
    onCommitSequence(res.next);
    setSelectedIds(new Set());
  };

  const handleRemoveSelected = () => {
    const res = removeLogicalPages(sequence, selectedIds);
    if (res.blockedReason) {
      setActionWarning(res.blockedReason);
      return;
    }
    setActionWarning(null);
    onCommitSequence(res.next);
    setSelectedIds(new Set());
  };

  const handleRotateSelected = () => {
    setActionWarning(null);
    const next = rotateSelectedLogicalPages(sequence, selectedIds, 90);
    onCommitSequence(next);
  };

  const handleInsertBlankBeforeSelected = () => {
    setActionWarning(null);
    let insertIdx = sequence.length;
    if (selectedIds.size > 0) {
      const firstIdx = sequence.findIndex((e) => selectedIds.has(e.id));
      if (firstIdx >= 0) insertIdx = firstIdx;
    }
    const { next } = insertBlankPageAt(sequence, insertIdx);
    onCommitSequence(next);
  };

  const insertedBlanksCount = sequence.filter((e) => e.kind === 'blank').length;
  const removedCount = Math.max(
    0,
    pdfInfo.pageCount - (sequence.length - insertedBlanksCount)
  );
  const rotatedCount = sequence.filter((e) => e.extraRotationCW !== 0).length;

  return (
    <div
      id="page-manager-panel"
      className="mt-4 rounded-xl border border-[#D4E4F2] bg-[#F8FBFE]"
    >
      {/* Compact Header Bar */}
      <button
        type="button"
        onClick={toggleExpanded}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left cursor-pointer hover:bg-[#F0F7FC] rounded-xl transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Layers className="h-4 w-4 shrink-0 text-[#0284C7]" />
          <div className="min-w-0">
            <div className="font-display text-sm font-bold text-[#0F2438]">
              Organise Pages Before Imposition
            </div>
            <div className="text-[11px] text-[#47647E] font-mono tabular-nums truncate">
              {sequence.length} active {sequence.length === 1 ? 'page' : 'pages'}
              {removedCount > 0 ? ` · ${removedCount} removed` : ''}
              {insertedBlanksCount > 0 ? ` · ${insertedBlanksCount} blank added` : ''}
              {rotatedCount > 0 ? ` · ${rotatedCount} rotated` : ''}
              {!isModified ? ' · Original order' : ''}
            </div>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0284C7] shrink-0">
          <span>{expanded ? 'Hide pages' : 'Reorder, rotate or add blanks'}</span>
          {expanded ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </span>
      </button>

      {expanded && (
        <div className="border-t border-[#D4E4F2] p-4 space-y-4">
          {/* Page Range Filter & Selection */}
          <div className="rounded-xl border border-[#DCEAF5] bg-white p-3.5 space-y-2.5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <label className="flex-1">
                <span className="sr-only">Page range</span>
                <input
                  type="text"
                  value={rangeInput}
                  onChange={(e) => {
                    setRangeInput(e.target.value);
                    if (rangeError) setRangeError(null);
                  }}
                  placeholder={`Select range (e.g. 1–${Math.min(10, pdfInfo.pageCount)}, or 1, 3, 5)`}
                  className="w-full rounded-lg border border-[#CBDCEB] bg-[#F8FBFE] px-3 py-1.5 font-mono text-xs text-[#0F2438] placeholder:text-[#7A94AB] focus:border-[#0284C7] focus:bg-white focus:outline-none"
                />
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleSelectRange}
                  className="rounded-lg border border-[#CBDCEB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F2438] hover:border-[#0284C7] hover:bg-[#F0F9FF] cursor-pointer whitespace-nowrap"
                >
                  Select range
                </button>
                <button
                  type="button"
                  onClick={handleKeepOnlyRange}
                  className="rounded-lg bg-[#0284C7] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0369A1] cursor-pointer whitespace-nowrap"
                >
                  Keep only range
                </button>
              </div>
            </div>
            {rangeError && (
              <p className="text-xs font-medium text-[#DC2626]" role="alert">
                {rangeError}
              </p>
            )}
          </div>

          {/* Bulk Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (selectedIds.size === sequence.length) {
                    setSelectedIds(new Set());
                  } else {
                    setSelectedIds(new Set(sequence.map((e) => e.id)));
                  }
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#CBDCEB] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0F2438] hover:bg-[#F0F7FC] cursor-pointer"
              >
                <CheckSquare className="h-3.5 w-3.5 text-[#0284C7]" />
                <span>
                  {selectedIds.size === sequence.length ? 'Deselect all' : 'Select all'}
                </span>
              </button>

              <button
                type="button"
                disabled={selectedIds.size === 0}
                onClick={handleRotateSelected}
                className="inline-flex items-center gap-1 rounded-lg border border-[#CBDCEB] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0F2438] hover:bg-[#F0F7FC] disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
              >
                <RotateCw className="h-3.5 w-3.5 text-[#0284C7]" />
                <span>Rotate 90° ({selectedIds.size})</span>
              </button>

              <button
                type="button"
                onClick={handleInsertBlankBeforeSelected}
                className="inline-flex items-center gap-1 rounded-lg border border-[#CBDCEB] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0F2438] hover:bg-[#F0F7FC] cursor-pointer"
              >
                <FilePlus2 className="h-3.5 w-3.5 text-[#0284C7]" />
                <span>
                  {selectedIds.size > 0 ? 'Insert blank before' : 'Add blank page'}
                </span>
              </button>

              <button
                type="button"
                disabled={selectedIds.size === 0}
                onClick={handleRemoveSelected}
                className="inline-flex items-center gap-1 rounded-lg border border-[#FECACA] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Remove ({selectedIds.size})</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!canUndo}
                onClick={onUndo}
                title="Undo last page change"
                className="inline-flex items-center gap-1 rounded-lg border border-[#CBDCEB] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0F2438] hover:bg-[#F0F7FC] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span>Undo</span>
              </button>
              <button
                type="button"
                disabled={!canRedo}
                onClick={onRedo}
                title="Redo page change"
                className="inline-flex items-center gap-1 rounded-lg border border-[#CBDCEB] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0F2438] hover:bg-[#F0F7FC] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                <Redo2 className="h-3.5 w-3.5" />
                <span>Redo</span>
              </button>
              <button
                type="button"
                disabled={!isModified}
                onClick={() => {
                  setActionWarning(null);
                  setSelectedIds(new Set());
                  onReset();
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#CBDCEB] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0F2438] hover:bg-[#F0F7FC] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          {actionWarning && (
            <p className="text-xs font-medium text-[#B45309]" role="status">
              {actionWarning}
            </p>
          )}

          {/* Page Thumbnail Grid */}
          <div className="grid max-h-[420px] grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3 md:grid-cols-4">
            {sequence.map((entry, idx) => {
              const selected = selectedIds.has(entry.id);
              const thumbUrl =
                entry.kind === 'source' && entry.sourcePageNumber !== null
                  ? thumbs[entry.sourcePageNumber]
                  : undefined;

              const baseMetric =
                entry.kind === 'source' &&
                entry.sourcePageNumber !== null &&
                pdfInfo.sourcePagesMeta?.[entry.sourcePageNumber - 1]
                  ? applyExtraRotationCW(
                      pdfInfo.sourcePagesMeta[entry.sourcePageNumber - 1],
                      entry.extraRotationCW
                    )
                  : null;

              const wMm = baseMetric
                ? Math.round(baseMetric.visualWidthPt * PT_TO_MM)
                : pdfInfo.firstPageWidthMm;
              const hMm = baseMetric
                ? Math.round(baseMetric.visualHeightPt * PT_TO_MM)
                : pdfInfo.firstPageHeightMm;
              const orientLabel = wMm > hMm ? 'Landscape' : 'Portrait';

              return (
                <LazyPageTile
                  key={entry.id}
                  entry={entry}
                  index={idx}
                  totalCount={sequence.length}
                  selected={selected}
                  isDragOver={dragOverIndex === idx && dragIndex !== idx}
                  thumbUrl={thumbUrl}
                  dimensionsLabel={`${wMm}×${hMm} mm · ${orientLabel}`}
                  onVisible={() => requestThumbnail(entry.sourcePageNumber)}
                  onToggleSelect={() => toggleSelect(entry.id)}
                  onRotate={() => {
                    setActionWarning(null);
                    onCommitSequence(rotateLogicalPage(sequence, entry.id, 90));
                  }}
                  onMoveLeft={() => {
                    setActionWarning(null);
                    onCommitSequence(reorderLogicalPage(sequence, idx, idx - 1));
                  }}
                  onMoveRight={() => {
                    setActionWarning(null);
                    onCommitSequence(reorderLogicalPage(sequence, idx, idx + 1));
                  }}
                  onInsertBlankAfter={() => {
                    setActionWarning(null);
                    const { next } = insertBlankPageAt(sequence, idx + 1);
                    onCommitSequence(next);
                  }}
                  onRemove={() => {
                    const res = removeLogicalPages(sequence, new Set([entry.id]));
                    if (res.blockedReason) {
                      setActionWarning(res.blockedReason);
                    } else {
                      setActionWarning(null);
                      onCommitSequence(res.next);
                    }
                  }}
                  onDragStart={() => setDragIndex(idx)}
                  onDragEnter={() => setDragOverIndex(idx)}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  onDrop={() => {
                    if (dragIndex !== null && dragIndex !== idx) {
                      onCommitSequence(reorderLogicalPage(sequence, dragIndex, idx));
                    }
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                />
              );
            })}
          </div>

          <p className="text-[11px] text-[#5B7690]">
            Drag any page card (or use the arrow buttons) to reorder. Your original uploaded PDF bytes remain untouched — these sequence adjustments apply only to the generated output.
          </p>
        </div>
      )}
    </div>
  );
};

interface LazyPageTileProps {
  entry: LogicalPageEntry;
  index: number;
  totalCount: number;
  selected: boolean;
  isDragOver: boolean;
  thumbUrl?: string;
  dimensionsLabel: string;
  onVisible: () => void;
  onToggleSelect: () => void;
  onRotate: () => void;
  onMoveLeft: () => void;
  onMoveRight: () => void;
  onInsertBlankAfter: () => void;
  onRemove: () => void;
  onDragStart: () => void;
  onDragEnter: () => void;
  onDragEnd: () => void;
  onDrop: () => void;
}

const LazyPageTile: React.FC<LazyPageTileProps> = ({
  entry,
  index,
  totalCount,
  selected,
  isDragOver,
  thumbUrl,
  dimensionsLabel,
  onVisible,
  onToggleSelect,
  onRotate,
  onMoveLeft,
  onMoveRight,
  onInsertBlankAfter,
  onRemove,
  onDragStart,
  onDragEnter,
  onDragEnd,
  onDrop,
}) => {
  const tileRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (entry.kind === 'blank' || thumbUrl) return;
    const node = tileRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      onVisible();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          onVisible();
          observer.disconnect();
        }
      },
      { rootMargin: '120px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [entry.kind, entry.sourcePageNumber, thumbUrl]);

  return (
    <div
      ref={tileRef}
      draggable
      onDragStart={onDragStart}
      onDragOver={(e) => {
        e.preventDefault();
        onDragEnter();
      }}
      onDrop={(e) => {
        e.preventDefault();
        onDrop();
      }}
      onDragEnd={onDragEnd}
      className={`group flex flex-col rounded-xl border p-2 transition-colors ${
        isDragOver
          ? 'border-[#0284C7] bg-[#E0F2FE]'
          : selected
          ? 'border-[#0284C7] bg-[#F0F9FF]'
          : 'border-[#D4E4F2] bg-white hover:border-[#7DD3FC]'
      }`}
    >
      {/* Top Row: Position + Drag Handle + Select Checkbox */}
      <div className="mb-1.5 flex items-center justify-between gap-1">
        <div className="flex items-center gap-1 font-mono text-[11px] font-bold text-[#0F2438] tabular-nums">
          <GripVertical className="h-3.5 w-3.5 text-[#8AA3B8] cursor-grab" />
          <span>#{index + 1}</span>
          {entry.extraRotationCW !== 0 && (
            <span className="rounded bg-[#E0F2FE] px-1 text-[10px] text-[#0369A1]">
              +{entry.extraRotationCW}°
            </span>
          )}
        </div>

        <input
          type="checkbox"
          checked={selected}
          onChange={onToggleSelect}
          aria-label={`Select sequence slot ${index + 1}`}
          className="h-3.5 w-3.5 rounded border-[#CBDCEB] text-[#0284C7] focus:ring-[#0284C7] cursor-pointer"
        />
      </div>

      {/* Thumbnail Surface */}
      <div
        onClick={onToggleSelect}
        className="relative flex h-28 items-center justify-center overflow-hidden rounded-lg border border-[#E2EEF7] bg-[#F8FBFE] cursor-pointer"
      >
        {entry.kind === 'blank' ? (
          <div className="flex flex-col items-center justify-center px-2 text-center">
            <span className="rounded border border-dashed border-[#9BB6CE] px-2 py-1 text-[10px] font-semibold text-[#5B7690]">
              Inserted Blank
            </span>
          </div>
        ) : thumbUrl ? (
          <img
            src={thumbUrl}
            alt={`Original page ${entry.sourcePageNumber}`}
            loading="lazy"
            decoding="async"
            className="max-h-24 max-w-full object-contain transition-transform duration-150"
            style={{
              transform:
                entry.extraRotationCW !== 0
                  ? `rotate(${entry.extraRotationCW}deg)`
                  : undefined,
            }}
          />
        ) : (
          <span className="font-mono text-xs text-[#6B859D] tabular-nums">
            Orig p.{entry.sourcePageNumber}
          </span>
        )}
      </div>

      {/* Metadata Label */}
      <div className="mt-1.5 space-y-0.5 text-[10px]">
        <div className="font-semibold text-[#0F2438] truncate">
          {entry.kind === 'blank'
            ? 'Blank spacer page'
            : `Original page ${entry.sourcePageNumber}`}
        </div>
        <div className="font-mono text-[#5B7690] tabular-nums truncate">
          {entry.kind === 'blank' ? 'Matches finished page' : dimensionsLabel}
        </div>
      </div>

      {/* Quick Per-Card Controls */}
      <div className="mt-2 flex items-center justify-between gap-1 border-t border-[#EDF4FA] pt-1.5">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            disabled={index === 0}
            onClick={onMoveLeft}
            title="Move earlier"
            className="rounded p-1 text-[#47647E] hover:bg-[#EFF8FC] hover:text-[#0F2438] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowLeft className="h-3 w-3" />
          </button>
          <button
            type="button"
            disabled={index >= totalCount - 1}
            onClick={onMoveRight}
            title="Move later"
            className="rounded p-1 text-[#47647E] hover:bg-[#EFF8FC] hover:text-[#0F2438] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowRight className="h-3 w-3" />
          </button>
          {entry.kind === 'source' && (
            <button
              type="button"
              onClick={onRotate}
              title="Rotate 90° clockwise"
              className="rounded p-1 text-[#0284C7] hover:bg-[#EFF8FC] cursor-pointer"
            >
              <RotateCw className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            onClick={onInsertBlankAfter}
            title="Insert blank page after"
            className="rounded p-1 text-[#47647E] hover:bg-[#EFF8FC] hover:text-[#0284C7] cursor-pointer"
          >
            <FilePlus2 className="h-3 w-3" />
          </button>
        </div>

        <button
          type="button"
          onClick={onRemove}
          title="Remove from sequence"
          className="rounded p-1 text-[#94A3B8] hover:bg-[#FEF2F2] hover:text-[#DC2626] cursor-pointer"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
};

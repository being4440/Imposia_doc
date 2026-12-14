import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Download,
  Eye,
  Grid2x2,
  Maximize2,
  Minimize2,
  RefreshCw,
  Scissors,
  Square,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  ComputedPlan,
  PdfValidationReport,
  SideCell,
  SimpleConfig,
  UploadedPdfInfo,
} from '../../types/imposition';
import {
  type GeneratedPdfViewerSession,
  createGeneratedPdfViewerSession,
} from '../../services/pdfPreviewEngine';
import {
  PreviewThumbnailSidebar,
  buildOutputPageDescriptors,
} from './PreviewThumbnailSidebar';
import { SheetInfoPanel } from './SheetInfoPanel';

type ZoomMode = 'fit-width' | 'fit-page' | 'actual' | 'custom';
type PreviewMode = 'sheet' | 'cell';
type DuplexInspectMode = 'single' | 'compare';

interface PrintPreviewStudioProps {
  pdfInfo: UploadedPdfInfo;
  simpleConfig: SimpleConfig;
  plan: ComputedPlan;
  outputPdfBytes: Uint8Array;
  validationReport: PdfValidationReport | null;
  isValidating: boolean;
  isRegenerating: boolean;
  isStale: boolean;
  staleReasons: string[];
  keptPreviousVersion: boolean;
  downloadFilename: string;
  downloadConfirmed: boolean;
  onDownloadPdf: () => void;
  onBackToSettings: () => void;
  onViewPrintInstructions: () => void;
  onRegenerate: () => void;
  onKeepPreviousVersion: () => void;
}

export const PrintPreviewStudio: React.FC<PrintPreviewStudioProps> = ({
  pdfInfo,
  simpleConfig,
  plan,
  outputPdfBytes,
  validationReport,
  isValidating,
  isRegenerating,
  isStale,
  staleReasons,
  keptPreviousVersion,
  downloadFilename,
  downloadConfirmed,
  onDownloadPdf,
  onBackToSettings,
  onViewPrintInstructions,
  onRegenerate,
  onKeepPreviousVersion,
}) => {
  const studioRootRef = useRef<HTMLDivElement | null>(null);
  const viewportContainerRef = useRef<HTMLDivElement | null>(null);
  const primaryCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const compareFrontCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const compareBackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderCounterRef = useRef(0);

  const [viewerSession, setViewerSession] = useState<GeneratedPdfViewerSession | null>(
    null
  );
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [isRenderingPage, setIsRenderingPage] = useState(false);

  const [currentPage, setCurrentPage] = useState(1);
  const [pageInputValue, setPageInputValue] = useState('1');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [zoomMode, setZoomMode] = useState<ZoomMode>('fit-page');
  const [customScale, setCustomScale] = useState(1);
  const [containerSize, setContainerSize] = useState({ width: 760, height: 560 });

  const [previewMode, setPreviewMode] = useState<PreviewMode>('sheet');
  const [selectedSlotIndex, setSelectedSlotIndex] = useState(0);
  const [duplexInspectMode, setDuplexInspectMode] =
    useState<DuplexInspectMode>('single');

  const [showPageOverlay, setShowPageOverlay] = useState(true);
  const [showCuttingOverlay, setShowCuttingOverlay] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const descriptors = useMemo(() => buildOutputPageDescriptors(plan), [plan]);
  const totalPages = Math.max(1, descriptors.length);
  const isDuplex = plan.duplexFlip !== 'none';

  // Clamp currentPage when plan changes
  useEffect(() => {
    setCurrentPage((prev) => Math.max(1, Math.min(totalPages, prev)));
  }, [totalPages]);

  useEffect(() => {
    setPageInputValue(String(currentPage));
  }, [currentPage]);

  // Open real PDF.js viewer session from generated PDF bytes & clean up on unmount
  useEffect(() => {
    let mounted = true;
    let createdSession: GeneratedPdfViewerSession | null = null;
    setSessionError(null);
    setViewerSession(null);

    createGeneratedPdfViewerSession(outputPdfBytes)
      .then((session) => {
        if (!mounted) {
          session.destroy().catch(() => undefined);
          return;
        }
        createdSession = session;
        setViewerSession(session);
      })
      .catch(() => {
        if (mounted) {
          setSessionError(
            'Could not open the generated PDF in the preview engine. Try regenerating the file.'
          );
        }
      });

    return () => {
      mounted = false;
      if (createdSession) {
        createdSession.destroy().catch(() => undefined);
      }
    };
  }, [outputPdfBytes]);

  // Measure central viewing area for fit-to-width / fit-to-page math
  useEffect(() => {
    const el = viewportContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setContainerSize({
          width: Math.max(260, rect.width - 40),
          height: Math.max(260, rect.height - 40),
        });
      }
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [sidebarCollapsed, isFullscreen, duplexInspectMode]);

  // Fullscreen state listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const currentDescriptor =
    descriptors[Math.max(0, Math.min(descriptors.length - 1, currentPage - 1))] ?? {
      outputPageNumber: 1,
      sheetNumber: 1,
      side: isDuplex ? 'front' : 'single',
      label: isDuplex ? 'Sheet 1 — Front' : 'Sheet 1',
      subLabel: '',
    };

  const activeSheet =
    plan.sheets[Math.max(0, Math.min(plan.sheets.length - 1, currentDescriptor.sheetNumber - 1))];

  const activeCells: SideCell[] = useMemo(() => {
    if (!activeSheet) return [];
    if (currentDescriptor.side === 'back' && activeSheet.backCells) {
      return activeSheet.backCells;
    }
    return activeSheet.frontCells;
  }, [activeSheet, currentDescriptor.side]);

  const selectedCell: SideCell | undefined = useMemo(() => {
    return (
      activeCells.find((c) => c.slotIndex === selectedSlotIndex) ?? activeCells[0]
    );
  }, [activeCells, selectedSlotIndex]);

  // Compute target PDF.js scale based on zoomMode & active mode
  const effectiveScale = useMemo(() => {
    if (zoomMode === 'actual') return 1;
    if (zoomMode === 'custom') return customScale;

    if (previewMode === 'cell' && selectedCell) {
      const cw = Math.max(1, selectedCell.cellBoxPt.width);
      const ch = Math.max(1, selectedCell.cellBoxPt.height);
      if (zoomMode === 'fit-width') {
        return Math.max(0.4, Math.min(3, (containerSize.width * 0.72) / cw));
      }
      return Math.max(
        0.4,
        Math.min(3, Math.min((containerSize.width * 0.78) / cw, (containerSize.height * 0.85) / ch))
      );
    }

    const pw = Math.max(1, plan.sheetWidthPt);
    const ph = Math.max(1, plan.sheetHeightPt);

    if (duplexInspectMode === 'compare' && isDuplex) {
      const perSideAvailW = Math.max(180, (containerSize.width - 28) / 2);
      if (zoomMode === 'fit-width') {
        return Math.max(0.25, Math.min(2.5, perSideAvailW / pw));
      }
      return Math.max(
        0.25,
        Math.min(2.5, Math.min(perSideAvailW / pw, containerSize.height / ph))
      );
    }

    if (zoomMode === 'fit-width') {
      return Math.max(0.25, Math.min(3, containerSize.width / pw));
    }
    return Math.max(
      0.25,
      Math.min(3, Math.min(containerSize.width / pw, containerSize.height / ph))
    );
  }, [
    zoomMode,
    customScale,
    previewMode,
    selectedCell,
    containerSize.width,
    containerSize.height,
    plan.sheetWidthPt,
    plan.sheetHeightPt,
    duplexInspectMode,
    isDuplex,
  ]);

  // Render active PDF page(s) directly onto HiDPI canvas using PDF.js
  useEffect(() => {
    if (!viewerSession) return;

    const myRenderId = ++renderCounterRef.current;
    setIsRenderingPage(true);
    setRenderError(null);

    const runRender = async () => {
      try {
        if (previewMode === 'sheet' && duplexInspectMode === 'compare' && isDuplex && activeSheet) {
          const frontPdfPage = (activeSheet.sheetNumber - 1) * 2 + 1;
          const backPdfPage = frontPdfPage + 1;
          const fCanvas = compareFrontCanvasRef.current;
          const bCanvas = compareBackCanvasRef.current;

          if (fCanvas) {
            await viewerSession.renderPageToCanvas({
              pageNumber: frontPdfPage,
              canvas: fCanvas,
              scale: effectiveScale,
              renderIdRef: renderCounterRef,
              renderId: myRenderId,
            });
          }
          if (bCanvas && backPdfPage <= viewerSession.pageCount) {
            await viewerSession.renderPageToCanvas({
              pageNumber: backPdfPage,
              canvas: bCanvas,
              scale: effectiveScale,
              renderIdRef: renderCounterRef,
              renderId: myRenderId,
            });
          }
        } else {
          const canvas = primaryCanvasRef.current;
          if (!canvas) return;

          const cropBoxPt =
            previewMode === 'cell' && selectedCell ? selectedCell.cellBoxPt : undefined;

          await viewerSession.renderPageToCanvas({
            pageNumber: currentPage,
            canvas,
            scale: effectiveScale,
            cropBoxPt,
            renderIdRef: renderCounterRef,
            renderId: myRenderId,
          });
        }
      } catch {
        if (renderCounterRef.current === myRenderId) {
          setRenderError('Failed to render this PDF page. Try zooming or reloading.');
        }
      } finally {
        if (renderCounterRef.current === myRenderId) {
          setIsRenderingPage(false);
        }
      }
    };

    runRender();
  }, [
    viewerSession,
    currentPage,
    effectiveScale,
    previewMode,
    selectedCell,
    duplexInspectMode,
    isDuplex,
    activeSheet,
  ]);

  const handleZoomIn = useCallback(() => {
    const next = Math.min(3, Math.round((effectiveScale + 0.2) * 100) / 100);
    setCustomScale(next);
    setZoomMode('custom');
  }, [effectiveScale]);

  const handleZoomOut = useCallback(() => {
    const next = Math.max(0.25, Math.round((effectiveScale - 0.2) * 100) / 100);
    setCustomScale(next);
    setZoomMode('custom');
  }, [effectiveScale]);

  const handleToggleFullscreen = async () => {
    const el = studioRootRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement && el.requestFullscreen) {
        await el.requestFullscreen();
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      } else {
        setIsFullscreen((prev) => !prev);
      }
    } catch {
      setIsFullscreen((prev) => !prev);
    }
  };

  const stepDelta = previewMode === 'sheet' && duplexInspectMode === 'compare' && isDuplex ? 2 : 1;

  const goPrevPage = useCallback(() => {
    setCurrentPage((p) => {
      if (stepDelta === 2) {
        const sheetStart = Math.max(1, ((currentDescriptor.sheetNumber - 2) * 2) + 1);
        return sheetStart;
      }
      return Math.max(1, p - 1);
    });
  }, [stepDelta, currentDescriptor.sheetNumber]);

  const goNextPage = useCallback(() => {
    setCurrentPage((p) => {
      if (stepDelta === 2) {
        const nextSheetStart = currentDescriptor.sheetNumber * 2 + 1;
        return Math.min(totalPages, nextSheetStart);
      }
      return Math.min(totalPages, p + 1);
    });
  }, [stepDelta, currentDescriptor.sheetNumber, totalPages]);

  const handleViewerKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      goNextPage();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      goPrevPage();
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      handleZoomIn();
    } else if (e.key === '-') {
      e.preventDefault();
      handleZoomOut();
    }
  };

  const switchSideOnCurrentSheet = (targetSide: 'front' | 'back') => {
    if (!isDuplex || !activeSheet) return;
    const frontPdfPage = (activeSheet.sheetNumber - 1) * 2 + 1;
    setCurrentPage(targetSide === 'front' ? frontPdfPage : frontPdfPage + 1);
    setDuplexInspectMode('single');
  };

  const commitPageInput = () => {
    const parsed = Number(pageInputValue);
    if (Number.isFinite(parsed)) {
      const clamped = Math.max(1, Math.min(totalPages, Math.round(parsed)));
      setCurrentPage(clamped);
      setPageInputValue(String(clamped));
    } else {
      setPageInputValue(String(currentPage));
    }
  };

  const sheetAspectRatio =
    plan.sheetWidthPt / Math.max(1, plan.sheetHeightPt);

  const renderCellOverlayAndCutGuides = (cells: SideCell[]) => (
    <>
      {/* Viewer-Only Page Number / Margin Mapping Overlay */}
      {showPageOverlay &&
        cells.map((cell) => {
          const leftPct = (cell.cellBoxPt.x / plan.sheetWidthPt) * 100;
          const bottomPct = (cell.cellBoxPt.y / plan.sheetHeightPt) * 100;
          const widthPct = (cell.cellBoxPt.width / plan.sheetWidthPt) * 100;
          const heightPct = (cell.cellBoxPt.height / plan.sheetHeightPt) * 100;

          return (
            <button
              key={`ov-${cell.row}-${cell.col}`}
              type="button"
              onClick={() => {
                setSelectedSlotIndex(cell.slotIndex);
                setPreviewMode('cell');
              }}
              title={`Click to inspect ${cell.positionLabel} (${
                cell.sourcePageNumber !== null ? `Page ${cell.sourcePageNumber}` : 'Blank'
              })`}
              style={{
                left: `${leftPct}%`,
                bottom: `${bottomPct}%`,
                width: `${widthPct}%`,
                height: `${heightPct}%`,
              }}
              className="group absolute border border-dashed border-[#35A9C8]/75 bg-[#EFF8FC]/15 hover:bg-[#35A9C8]/12 transition-colors cursor-pointer flex items-start justify-start p-1.5 text-left"
            >
              <span className="rounded bg-[#102D46]/88 px-2 py-0.5 font-mono text-[11px] font-semibold text-white shadow-xs tabular-nums">
                {cell.sourcePageNumber !== null ? `Page ${cell.sourcePageNumber}` : 'Blank'}
              </span>
            </button>
          );
        })}

      {/* Viewer-Only Cutting Coordinates Overlay */}
      {showCuttingOverlay &&
        plan.cuttingLines.map((line, idx) =>
          line.axis === 'vertical' ? (
            <div
              key={`cut-v-${idx}`}
              style={{ left: `${line.percent}%` }}
              className="pointer-events-none absolute top-0 bottom-0 border-l-2 border-dashed border-[#0284C7]"
            >
              <span className="absolute top-1.5 -translate-x-1/2 rounded bg-[#0284C7] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white whitespace-nowrap tabular-nums">
                Cut {Math.round(line.positionMm)}mm
              </span>
            </div>
          ) : (
            <div
              key={`cut-h-${idx}`}
              style={{ top: `${line.percent}%` }}
              className="pointer-events-none absolute left-0 right-0 border-t-2 border-dashed border-[#0284C7]"
            >
              <span className="absolute left-2 -translate-y-1/2 rounded bg-[#0284C7] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white whitespace-nowrap tabular-nums">
                Cut {Math.round(line.positionMm)}mm
              </span>
            </div>
          )
        )}
    </>
  );

  return (
    <div
      ref={studioRootRef}
      className={`${
        isFullscreen
          ? 'fixed inset-0 z-50 overflow-y-auto bg-[#F5FAFD] p-4 sm:p-6'
          : 'mx-auto max-w-[1440px] px-4 sm:px-6 py-5 sm:py-7'
      } space-y-4`}
    >
      {/* Outdated / Stale Config Banner */}
      {isStale && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FCD34D] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E]"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
            <div>
              <span className="font-bold text-[#78350F]">
                {keptPreviousVersion
                  ? 'Viewing retained previous PDF version.'
                  : 'Configuration changed — preview is out of date.'}
              </span>{' '}
              <span>
                Changed: {staleReasons.join(', ') || 'print settings'}. Regenerate to apply your latest settings.
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!keptPreviousVersion && (
              <button
                type="button"
                onClick={onKeepPreviousVersion}
                className="rounded-lg border border-[#F59E0B]/50 bg-white px-3 py-1.5 font-semibold text-[#78350F] hover:bg-[#FEF3C7] cursor-pointer whitespace-nowrap"
              >
                Keep Previous Version
              </button>
            )}
            <button
              type="button"
              disabled={isRegenerating}
              onClick={onRegenerate}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D97706] px-3.5 py-1.5 font-semibold text-white hover:bg-[#B45309] disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRegenerating ? 'animate-spin' : ''}`} />
              <span>{isRegenerating ? 'Regenerating...' : 'Regenerate PDF'}</span>
            </button>
          </div>
        </div>
      )}

      {/* A. Preview Toolbar */}
      <header className="rounded-2xl border border-[#D4E4F2] bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        {/* Left: Back to Settings + Document Identity */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToSettings}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBDCEB] bg-[#F5FAFD] px-3 py-2 text-xs font-semibold text-[#102D46] hover:border-[#35A9C8] hover:bg-[#EFF8FC] cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Settings</span>
          </button>

          <div className="min-w-0">
            <h1 className="font-display text-sm font-bold text-[#102D46] truncate max-w-[240px] sm:max-w-[320px]">
              {pdfInfo.fileName}
            </h1>
            <p className="text-[11px] text-[#5B7690] font-mono tabular-nums whitespace-nowrap">
              {totalPages} output PDF {totalPages === 1 ? 'page' : 'pages'} ·{' '}
              {plan.physicalSheets} {plan.physicalSheets === 1 ? 'sheet' : 'sheets'}
            </p>
          </div>
        </div>

        {/* Center: Page Jump + Zoom Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Page Navigation */}
          <div className="flex items-center rounded-lg border border-[#D4E4F2] bg-[#F5FAFD] p-0.5">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={goPrevPage}
              title="Previous page (Left Arrow)"
              className="flex h-8 w-8 items-center justify-center rounded-md text-[#102D46] hover:bg-white disabled:opacity-35 cursor-pointer"
              aria-label="Previous PDF page"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                commitPageInput();
              }}
              className="flex items-center gap-1 px-1.5 text-xs font-mono text-[#102D46] tabular-nums"
            >
              <input
                type="text"
                inputMode="numeric"
                value={pageInputValue}
                onChange={(e) => setPageInputValue(e.target.value)}
                onBlur={commitPageInput}
                aria-label="Current PDF page number"
                className="w-9 rounded border border-[#CBDCEB] bg-white px-1 py-0.5 text-center text-xs font-semibold text-[#102D46]"
              />
              <span className="text-[#5B7690]">/ {totalPages}</span>
            </form>

            <button
              type="button"
              disabled={
                stepDelta === 2
                  ? currentDescriptor.sheetNumber >= plan.physicalSheets
                  : currentPage >= totalPages
              }
              onClick={goNextPage}
              title="Next page (Right Arrow)"
              className="flex h-8 w-8 items-center justify-center rounded-md text-[#102D46] hover:bg-white disabled:opacity-35 cursor-pointer"
              aria-label="Next PDF page"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Zoom Controls */}
          <div className="flex items-center rounded-lg border border-[#D4E4F2] bg-[#F5FAFD] p-0.5">
            <button
              type="button"
              onClick={handleZoomOut}
              title="Zoom out"
              className="flex h-8 w-8 items-center justify-center rounded-md text-[#102D46] hover:bg-white cursor-pointer"
              aria-label="Zoom out"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <span className="w-12 text-center font-mono text-xs font-semibold text-[#102D46] tabular-nums">
              {Math.round(effectiveScale * 100)}%
            </span>
            <button
              type="button"
              onClick={handleZoomIn}
              title="Zoom in"
              className="flex h-8 w-8 items-center justify-center rounded-md text-[#102D46] hover:bg-white cursor-pointer"
              aria-label="Zoom in"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
          </div>

          {/* Fit Presets */}
          <div className="hidden sm:flex items-center rounded-lg border border-[#D4E4F2] bg-[#F5FAFD] p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setZoomMode('fit-width')}
              className={`rounded-md px-2.5 py-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                zoomMode === 'fit-width'
                  ? 'bg-white font-semibold text-[#176B91] shadow-xs'
                  : 'text-[#47647E] hover:text-[#102D46]'
              }`}
            >
              Fit Width
            </button>
            <button
              type="button"
              onClick={() => setZoomMode('fit-page')}
              className={`rounded-md px-2.5 py-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                zoomMode === 'fit-page'
                  ? 'bg-white font-semibold text-[#176B91] shadow-xs'
                  : 'text-[#47647E] hover:text-[#102D46]'
              }`}
            >
              Fit Page
            </button>
            <button
              type="button"
              onClick={() => setZoomMode('actual')}
              className={`rounded-md px-2.5 py-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                zoomMode === 'actual'
                  ? 'bg-white font-semibold text-[#176B91] shadow-xs'
                  : 'text-[#47647E] hover:text-[#102D46]'
              }`}
            >
              Actual Size
            </button>
          </div>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            title={isFullscreen ? 'Exit full screen' : 'Full-screen preview'}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#D4E4F2] bg-[#F5FAFD] text-[#102D46] hover:border-[#35A9C8] hover:bg-[#EFF8FC] cursor-pointer"
            aria-label={isFullscreen ? 'Exit full screen' : 'Enter full screen'}
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Right: Primary Download CTA */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isValidating || validationReport?.overallStatus === 'error'}
            onClick={onDownloadPdf}
            className="inline-flex items-center gap-2 rounded-xl bg-[#176B91] px-4 py-2 font-display text-xs font-bold text-white transition-colors hover:bg-[#102D46] disabled:cursor-not-allowed disabled:bg-[#9FB4C7] cursor-pointer whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            <span>Download PDF</span>
          </button>
        </div>
      </header>

      {/* Main 3-Pane Responsive Workspace */}
      <div className="flex flex-col lg:flex-row items-start gap-4">
        {/* Left: Thumbnail Sidebar (Desktop) / Strip (Mobile) */}
        <PreviewThumbnailSidebar
          descriptors={descriptors}
          currentPage={currentPage}
          viewerSession={viewerSession}
          aspectRatio={sheetAspectRatio}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          onSelectPage={(pageNum) => setCurrentPage(pageNum)}
        />

        {/* Center: PDF Page Viewing Area */}
        <section
          aria-label="PDF inspection stage"
          className="flex-1 w-full min-w-0 rounded-2xl border border-[#D4E4F2] bg-white overflow-hidden flex flex-col"
        >
          {/* Inspection Sub-bar: Mode A/B + Front/Back + Overlays */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E6F0F8] bg-[#F5FAFD] px-4 py-2.5">
            {/* Mode A vs Mode B */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center rounded-lg border border-[#D4E4F2] bg-white p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setPreviewMode('sheet')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    previewMode === 'sheet'
                      ? 'bg-[#EFF8FC] font-semibold text-[#176B91]'
                      : 'text-[#47647E] hover:text-[#102D46]'
                  }`}
                >
                  <Grid2x2 className="h-3.5 w-3.5" />
                  <span>Sheet Preview</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('cell')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    previewMode === 'cell'
                      ? 'bg-[#EFF8FC] font-semibold text-[#176B91]'
                      : 'text-[#47647E] hover:text-[#102D46]'
                  }`}
                >
                  <Square className="h-3.5 w-3.5" />
                  <span>Inspect Individual Page</span>
                </button>
              </div>

              {/* Front / Back / Compare Control for Duplex */}
              {isDuplex && previewMode === 'sheet' && (
                <div className="flex items-center rounded-lg border border-[#D4E4F2] bg-white p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => switchSideOnCurrentSheet('front')}
                    className={`rounded-md px-2.5 py-1.5 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      duplexInspectMode === 'single' && currentDescriptor.side === 'front'
                        ? 'bg-[#EFF8FC] font-semibold text-[#176B91]'
                        : 'text-[#47647E] hover:text-[#102D46]'
                    }`}
                  >
                    Front
                  </button>
                  <button
                    type="button"
                    onClick={() => switchSideOnCurrentSheet('back')}
                    className={`rounded-md px-2.5 py-1.5 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      duplexInspectMode === 'single' && currentDescriptor.side === 'back'
                        ? 'bg-[#EFF8FC] font-semibold text-[#176B91]'
                        : 'text-[#47647E] hover:text-[#102D46]'
                    }`}
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDuplexInspectMode((m) => (m === 'compare' ? 'single' : 'compare'))
                    }
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      duplexInspectMode === 'compare'
                        ? 'bg-[#176B91] font-semibold text-white'
                        : 'text-[#47647E] hover:text-[#102D46]'
                    }`}
                  >
                    <Columns2 className="h-3.5 w-3.5" />
                    <span>Compare Side-by-Side</span>
                  </button>
                </div>
              )}
            </div>

            {/* Viewer-Only Overlays */}
            {previewMode === 'sheet' && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  aria-pressed={showPageOverlay}
                  onClick={() => setShowPageOverlay((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    showPageOverlay
                      ? 'border-[#35A9C8] bg-[#EFF8FC] text-[#102D46]'
                      : 'border-[#D4E4F2] bg-white text-[#47647E] hover:text-[#102D46]'
                  }`}
                >
                  <Eye className="h-3.5 w-3.5 text-[#176B91]" />
                  <span>Show Page Numbers</span>
                </button>
                {plan.cuttingLines.length > 0 && (
                  <button
                    type="button"
                    aria-pressed={showCuttingOverlay}
                    onClick={() => setShowCuttingOverlay((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      showCuttingOverlay
                        ? 'border-[#35A9C8] bg-[#EFF8FC] text-[#102D46]'
                        : 'border-[#D4E4F2] bg-white text-[#47647E] hover:text-[#102D46]'
                    }`}
                  >
                    <Scissors className="h-3.5 w-3.5 text-[#176B91]" />
                    <span>Show Cutting Guides</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Mode B Cell Selector Strip */}
          {previewMode === 'cell' && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6F0F8] bg-white px-4 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-[#5B7690] mr-1">
                  Inspecting cell on {currentDescriptor.label}:
                </span>
                {activeCells.map((cell) => {
                  const isActive = selectedCell?.slotIndex === cell.slotIndex;
                  return (
                    <button
                      key={`pick-${cell.slotIndex}`}
                      type="button"
                      onClick={() => setSelectedSlotIndex(cell.slotIndex)}
                      className={`rounded-lg border px-2.5 py-1 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        isActive
                          ? 'border-[#176B91] bg-[#EFF8FC] font-semibold text-[#102D46]'
                          : 'border-[#DCEAF5] bg-[#F5FAFD] text-[#47647E] hover:border-[#35A9C8]'
                      }`}
                    >
                      {cell.positionLabel} ·{' '}
                      {cell.sourcePageNumber !== null ? `p.${cell.sourcePageNumber}` : 'Blank'}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setPreviewMode('sheet')}
                className="font-semibold text-[#176B91] hover:underline whitespace-nowrap cursor-pointer"
              >
                Return to Full Sheet
              </button>
            </div>
          )}

          {/* Central Canvas Stage */}
          <div
            ref={viewportContainerRef}
            tabIndex={0}
            onKeyDown={handleViewerKeyDown}
            aria-label="Generated PDF page viewer. Use Left and Right arrow keys to change pages."
            className={`relative overflow-auto bg-[#EFF8FC] p-5 sm:p-6 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#176B91] flex flex-col items-center justify-start ${
              isFullscreen ? 'min-h-[calc(100vh-195px)]' : 'min-h-[540px] max-h-[calc(100vh-240px)]'
            }`}
          >
            {sessionError || renderError ? (
              <div className="my-auto max-w-md rounded-xl border border-[#FCA5A5] bg-white p-6 text-center space-y-3">
                <AlertTriangle className="mx-auto h-7 w-7 text-[#DC2626]" />
                <h3 className="font-display text-sm font-bold text-[#102D46]">
                  Preview could not render
                </h3>
                <p className="text-xs text-[#47647E]">{sessionError || renderError}</p>
              </div>
            ) : !viewerSession ? (
              <div className="my-auto text-sm font-medium text-[#47647E]">
                Opening generated PDF document...
              </div>
            ) : previewMode === 'sheet' &&
              duplexInspectMode === 'compare' &&
              isDuplex &&
              activeSheet ? (
              /* Side-by-Side Front & Back Comparison from Real Generated PDF */
              <div className="w-full space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#334E68]">
                  <span>
                    Comparing <strong className="text-[#102D46]">Sheet {activeSheet.sheetNumber}</strong>{' '}
                    Front &amp; Back · Printer flip: <strong className="text-[#102D46]">{plan.printerInstructions.flipEdgeLabel}</strong>
                  </span>
                  <span className="font-mono text-[11px] text-[#5B7690]">
                    {plan.duplexTransformSummary}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start justify-items-center">
                  {/* Front Canvas */}
                  <div className="flex flex-col items-center space-y-2 max-w-full">
                    <div className="text-xs font-semibold text-[#102D46]">
                      Sheet {activeSheet.sheetNumber} — Front (PDF p.{(activeSheet.sheetNumber - 1) * 2 + 1})
                    </div>
                    <div className="relative inline-block border border-[#9BB6CE] bg-white shadow-md">
                      <canvas ref={compareFrontCanvasRef} className="block" />
                      {renderCellOverlayAndCutGuides(activeSheet.frontCells)}
                    </div>
                  </div>

                  {/* Back Canvas */}
                  <div className="flex flex-col items-center space-y-2 max-w-full">
                    <div className="text-xs font-semibold text-[#102D46]">
                      Sheet {activeSheet.sheetNumber} — Back (PDF p.{(activeSheet.sheetNumber - 1) * 2 + 2})
                    </div>
                    <div className="relative inline-block border border-[#9BB6CE] bg-white shadow-md">
                      <canvas ref={compareBackCanvasRef} className="block" />
                      {activeSheet.backCells &&
                        renderCellOverlayAndCutGuides(activeSheet.backCells)}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* Single Sheet Side OR Mode B Individual Cell Inspection */
              <div className="relative inline-block border border-[#9BB6CE] bg-white shadow-md">
                <canvas ref={primaryCanvasRef} className="block" />
                {previewMode === 'sheet' && renderCellOverlayAndCutGuides(activeCells)}

                {isRenderingPage && (
                  <div className="pointer-events-none absolute top-2 right-2 rounded bg-[#102D46]/80 px-2 py-0.5 text-[11px] font-medium text-white">
                    Rendering...
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Honest Viewer Footnote */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6F0F8] bg-white px-4 py-2 text-[11px] text-[#5B7690]">
            <span>
              Rendered directly from your generated print-ready PDF ·{' '}
              {plan.cutMarks === 'none'
                ? 'No cut marks are embedded in the PDF (reference overlays are viewer-only).'
                : plan.cutMarks === 'edge-ticks'
                ? 'Edge crop ticks are embedded in the generated PDF.'
                : 'Dashed cut lines are embedded in the generated PDF.'}
            </span>
            <span className="font-mono tabular-nums">
              Focus preview + Left/Right arrows to flip pages
            </span>
          </div>
        </section>

        {/* Right: Sheet Info, Validation & Document Summary */}
        <SheetInfoPanel
          sourceFileName={pdfInfo.fileName}
          outputPdfBytes={outputPdfBytes}
          plan={plan}
          simpleConfig={simpleConfig}
          descriptor={currentDescriptor}
          activeCells={activeCells}
          validationReport={validationReport}
          isValidating={isValidating}
          isStale={isStale}
          downloadFilename={downloadFilename}
          downloadConfirmed={downloadConfirmed}
          onDownloadPdf={onDownloadPdf}
          onViewPrintInstructions={onViewPrintInstructions}
          onInspectCell={(slotIdx) => {
            setSelectedSlotIndex(slotIdx);
            setPreviewMode('cell');
          }}
        />
      </div>
    </div>
  );
};

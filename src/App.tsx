import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { TopBar, type AppView } from './components/TopBar';
import { GuidedWizard } from './components/GuidedWizard';
import { ResultsView } from './components/ResultsView';
import { PaperTutorials } from './components/PaperTutorials';
import { CalculateCostView } from './components/CalculateCostView';
import { PrintPreviewStudio } from './components/preview/PrintPreviewStudio';
import { Workspace } from './pages/Workspace';
import {
  MAX_PDF_UPLOAD_BYTES,
  MAX_PDF_UPLOAD_MB,
  formatMb,
  validatePdfFileBeforeUpload,
} from './services/pdfService';
import type {
  AdvancedConfig,
  ComputedPlan,
  ImpositionConfigSnapshot,
  LogicalPageEntry,
  PdfValidationReport,
  SimpleConfig,
  UploadedPdfInfo,
} from './types/imposition';
import type { PdfHealthReport } from './types/health';
import type { PrintCostInputs } from './types/cost';
import {
  INDICATIVE_A4_DOUBLE_SHEET_RATE,
  INDICATIVE_A4_SINGLE_SHEET_RATE,
  createDefaultCostInputs,
} from './utils/costCalculator';
import {
  type PageSequenceHistory,
  commitPageSequence,
  createPageSequenceHistory,
  getExcludedSourcePages,
  hasSequenceModifications,
  hydratePageSequenceHistory,
  redoPageSequence,
  removeBlankSourcePagesFromSequence,
  resetPageSequenceHistory,
  undoPageSequence,
} from './utils/pageManager';
import { runPdfHealthCheck } from './utils/pdfHealthCheck';
import {
  DEFAULT_ADVANCED_CONFIG,
  computeImpositionPlan,
  createSamplePlannerPdf,
  extractSourcePageMetrics,
  generateImposedPdfWithPlan,
} from './utils/impositionEngine';
import {
  LocalPdfValidationError,
  inspectPdfMetadataFast,
} from './utils/pdfThumbnails';
import {
  buildDownloadFilename,
  getConfigDiffReasons,
  validateImposedPdf,
} from './utils/pdfValidation';
import {
  loadStudioSession,
  saveStudioSession,
} from './utils/sessionStorage';

const LazyImpositionDemoSection = lazy(() =>
  import('./components/demo/ImpositionDemoSection').then((mod) => ({
    default: mod.ImpositionDemoSection,
  }))
);

const INITIAL_SIMPLE_CONFIG: SimpleConfig = {
  finalPageSize: 'A5',
  customPageSizeMm: { width: 148, height: 210 },
  printingPaper: 'A4',
  customPaperSizeMm: { width: 210, height: 297 },
  sidedness: 'double',
  applyFinishedSizeToAllPages: true,
  applyPaperSizeToAllSheets: true,
  applyOrientationToAllSheets: true,
};

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('wizard');
  const [simpleConfig, setSimpleConfig] = useState<SimpleConfig>(INITIAL_SIMPLE_CONFIG);
  const [advancedConfig, setAdvancedConfig] = useState<AdvancedConfig>(
    DEFAULT_ADVANCED_CONFIG
  );

  const [pdfInfo, setPdfInfo] = useState<UploadedPdfInfo | null>(null);
  const [isParsingPdf, setIsParsingPdf] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const [isGenerating, setIsGenerating] = useState(false);
  const [isValidating, setIsValidating] = useState(false);
  const [outputPdfBytes, setOutputPdfBytes] = useState<Uint8Array | null>(null);
  const [generatedPlan, setGeneratedPlan] = useState<ComputedPlan | null>(null);
  const [generatedConfigSnapshot, setGeneratedConfigSnapshot] =
    useState<ImpositionConfigSnapshot | null>(null);
  const [validationReport, setValidationReport] =
    useState<PdfValidationReport | null>(null);
  const [keptPreviousVersion, setKeptPreviousVersion] = useState(false);
  const [downloadConfirmed, setDownloadConfirmed] = useState(false);
  const [sessionHydrated, setSessionHydrated] = useState(false);

  const [healthReport, setHealthReport] = useState<PdfHealthReport | null>(null);
  const [isCheckingHealth, setIsCheckingHealth] = useState(false);
  const [pageHistory, setPageHistory] = useState<PageSequenceHistory>(() =>
    createPageSequenceHistory(8)
  );
  const [costInputs, setCostInputs] = useState<PrintCostInputs>(() =>
    createDefaultCostInputs(INITIAL_SIMPLE_CONFIG.printingPaper)
  );

  const logicalSequence = pdfInfo ? pageHistory.present : undefined;
  const excludedBlankPages = useMemo(() => {
    if (!pdfInfo || !healthReport) return [];
    const excluded = new Set(getExcludedSourcePages(pageHistory.present, pdfInfo.pageCount));
    return healthReport.blankPages.filter((p) => excluded.has(p));
  }, [pdfInfo, healthReport, pageHistory.present]);

  const plan = useMemo(
    () =>
      computeImpositionPlan(
        pdfInfo?.pageCount ?? 8,
        simpleConfig,
        advancedConfig,
        pdfInfo?.sourcePagesMeta,
        logicalSequence ? { logicalSequence } : undefined
      ),
    [pdfInfo?.pageCount, pdfInfo?.sourcePagesMeta, simpleConfig, advancedConfig, logicalSequence]
  );

  // Run preflight Smart PDF Health Check whenever document or target finished size changes
  useEffect(() => {
    if (!pdfInfo) {
      setHealthReport(null);
      setIsCheckingHealth(false);
      return;
    }

    let cancelled = false;
    setIsCheckingHealth(true);
    const timer = window.setTimeout(() => {
      runPdfHealthCheck({
        pdfBytes: pdfInfo.bytes,
        simpleConfig,
        fileName: pdfInfo.fileName,
      })
        .then((report) => {
          if (!cancelled) setHealthReport(report);
        })
        .catch(() => {
          if (!cancelled) setHealthReport(null);
        })
        .finally(() => {
          if (!cancelled) setIsCheckingHealth(false);
        });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    pdfInfo,
    simpleConfig.finalPageSize,
    simpleConfig.customPageSizeMm.width,
    simpleConfig.customPageSizeMm.height,
  ]);

  const staleReasons = useMemo(() => {
    if (!outputPdfBytes || !generatedConfigSnapshot || !pdfInfo) return [];
    const reasons = getConfigDiffReasons(
      generatedConfigSnapshot,
      simpleConfig,
      advancedConfig,
      logicalSequence
    );
    if (
      generatedConfigSnapshot.sourceFileName !== pdfInfo.fileName ||
      generatedConfigSnapshot.sourcePageCount !== pdfInfo.pageCount
    ) {
      reasons.unshift('Uploaded PDF document');
    }
    return reasons;
  }, [
    outputPdfBytes,
    generatedConfigSnapshot,
    pdfInfo,
    simpleConfig,
    advancedConfig,
    logicalSequence,
  ]);

  const isOutputStale = Boolean(outputPdfBytes && staleReasons.length > 0);

  // Restore studio session (source PDF + generated preview PDF + plan) across browser refresh
  useEffect(() => {
    let cancelled = false;

    const hydrate = async () => {
      try {
        const saved = await loadStudioSession();
        if (!saved || cancelled) {
          setSessionHydrated(true);
          return;
        }

        const sourceBytes =
          saved.sourceBytes instanceof Uint8Array
            ? saved.sourceBytes
            : new Uint8Array(saved.sourceBytes);

        const [parsed, sourceMetrics] = await Promise.all([
          inspectPdfMetadataFast(sourceBytes),
          saved.sourcePagesMeta
            ? Promise.resolve(saved.sourcePagesMeta)
            : extractSourcePageMetrics(sourceBytes),
        ]);

        if (cancelled) return;

        setSimpleConfig(saved.simpleConfig);
        setAdvancedConfig(saved.advancedConfig);
        if (saved.costInputs) {
          setCostInputs(saved.costInputs);
        } else {
          setCostInputs(createDefaultCostInputs(saved.simpleConfig.printingPaper));
        }
        const loadedPageCount = saved.sourcePageCount || parsed.pageCount;
        if (saved.logicalSequence && saved.logicalSequence.length > 0) {
          setPageHistory(hydratePageSequenceHistory(saved.logicalSequence));
        } else {
          setPageHistory(createPageSequenceHistory(loadedPageCount));
        }
        setPdfInfo({
          fileName: saved.sourceFileName,
          fileSizeBytes: saved.sourceFileSizeBytes,
          pageCount: loadedPageCount,
          firstPageWidthMm: saved.firstPageWidthMm || parsed.firstPageWidthMm,
          firstPageHeightMm: saved.firstPageHeightMm || parsed.firstPageHeightMm,
          bytes: sourceBytes,
          thumbnails: parsed.thumbnails,
          sourcePagesMeta: sourceMetrics,
          isSample: saved.isSample,
        });

        if (saved.outputPdfBytes && saved.generatedPlan) {
          const outBytes =
            saved.outputPdfBytes instanceof Uint8Array
              ? saved.outputPdfBytes
              : new Uint8Array(saved.outputPdfBytes);

          setOutputPdfBytes(outBytes);
          setGeneratedPlan(saved.generatedPlan);
          setGeneratedConfigSnapshot(saved.generatedConfigSnapshot);
          setKeptPreviousVersion(saved.keptPreviousVersion);

          if (saved.validationReport) {
            setValidationReport(saved.validationReport);
          } else {
            const freshReport = await validateImposedPdf(outBytes, saved.generatedPlan);
            if (!cancelled) setValidationReport(freshReport);
          }

          setActiveView(
            saved.activeView === 'preview' ||
              saved.activeView === 'results' ||
              saved.activeView === 'cost'
              ? saved.activeView
              : 'preview'
          );
        } else {
          setActiveView(
            saved.activeView === 'tutorials' || saved.activeView === 'cost'
              ? saved.activeView
              : 'wizard'
          );
        }
      } catch {
        // Ignore corrupt/incomplete stored session cleanly
      } finally {
        if (!cancelled) setSessionHydrated(true);
      }
    };

    hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist current studio session locally in IndexedDB
  useEffect(() => {
    if (!sessionHydrated || !pdfInfo) return;

    const timer = window.setTimeout(() => {
      saveStudioSession({
        activeView,
        sourceFileName: pdfInfo.fileName,
        sourceFileSizeBytes: pdfInfo.fileSizeBytes,
        sourcePageCount: pdfInfo.pageCount,
        firstPageWidthMm: pdfInfo.firstPageWidthMm,
        firstPageHeightMm: pdfInfo.firstPageHeightMm,
        sourceBytes: pdfInfo.bytes,
        sourcePagesMeta: pdfInfo.sourcePagesMeta,
        isSample: pdfInfo.isSample,
        simpleConfig,
        advancedConfig,
        costInputs,
        logicalSequence:
          logicalSequence && hasSequenceModifications(logicalSequence, pdfInfo.pageCount)
            ? logicalSequence
            : undefined,
        outputPdfBytes,
        generatedPlan,
        generatedConfigSnapshot,
        validationReport,
        keptPreviousVersion,
        savedAtIso: new Date().toISOString(),
      }).catch(() => undefined);
    }, 250);

    return () => window.clearTimeout(timer);
  }, [
    sessionHydrated,
    activeView,
    pdfInfo,
    simpleConfig,
    advancedConfig,
    costInputs,
    logicalSequence,
    outputPdfBytes,
    generatedPlan,
    generatedConfigSnapshot,
    validationReport,
    keptPreviousVersion,
  ]);

  const loadPdfBytes = async (
    bytes: Uint8Array,
    fileName: string,
    isSample = false
  ) => {
    setIsParsingPdf(true);
    setUploadProgress((p) => Math.max(p, 85));
    setPdfError(null);
    setOutputPdfBytes(null);
    setGeneratedPlan(null);
    setGeneratedConfigSnapshot(null);
    setValidationReport(null);
    setKeptPreviousVersion(false);
    setDownloadConfirmed(false);
    setHealthReport(null);

    try {
      if (bytes.byteLength > MAX_PDF_UPLOAD_BYTES) {
        throw new LocalPdfValidationError(
          'FILE_TOO_LARGE',
          `This file is ${formatMb(bytes.byteLength)}, which exceeds the ${MAX_PDF_UPLOAD_MB} MB upload limit.`
        );
      }

      const [parsed, sourcePagesMeta] = await Promise.all([
        inspectPdfMetadataFast(bytes),
        extractSourcePageMetrics(bytes),
      ]);
      if (parsed.pageCount < 1) {
        throw new LocalPdfValidationError('PDF_CORRUPTED', 'This PDF has no pages.');
      }

      setUploadProgress(100);
      setPageHistory(createPageSequenceHistory(parsed.pageCount));
      setPdfInfo({
        fileName,
        fileSizeBytes: bytes.byteLength,
        pageCount: parsed.pageCount,
        firstPageWidthMm: parsed.firstPageWidthMm,
        firstPageHeightMm: parsed.firstPageHeightMm,
        bytes,
        thumbnails: parsed.thumbnails,
        sourcePagesMeta,
        isSample,
      });
    } catch (err) {
      if (err instanceof LocalPdfValidationError) {
        setPdfError(err.message);
      } else {
        const msg =
          err instanceof Error
            ? err.message.toLowerCase()
            : 'invalid pdf';
        setPdfError(
          msg.includes('password') || msg.includes('encrypted')
            ? 'Password-protected or encrypted PDFs are not supported. Please upload a normal, unencrypted PDF.'
            : 'Could not open this file as a valid PDF. It may be damaged or use an unsupported format.'
        );
      }
    } finally {
      setIsParsingPdf(false);
      setUploadProgress(0);
    }
  };

  const readFileWithProgress = (file: File): Promise<Uint8Array> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onprogress = (ev) => {
        if (ev.lengthComputable) {
          const pct = Math.min(85, Math.round((ev.loaded / ev.total) * 85));
          setUploadProgress(pct);
        }
      };
      reader.onload = () => {
        if (reader.result instanceof ArrayBuffer) {
          setUploadProgress(85);
          resolve(new Uint8Array(reader.result));
        } else {
          reject(new Error('Could not read file contents.'));
        }
      };
      reader.onerror = () => reject(new Error('Could not read file contents.'));
      reader.readAsArrayBuffer(file);
    });

  const handleUploadFile = async (file: File) => {
    const precheck = validatePdfFileBeforeUpload(file);
    if (precheck.ok === false) {
      setPdfError(precheck.message);
      return;
    }

    setIsParsingPdf(true);
    setUploadProgress(5);
    setPdfError(null);
    try {
      const bytes = await readFileWithProgress(file);
      await loadPdfBytes(bytes, file.name, false);
    } catch {
      setPdfError('Could not read this PDF file. Please check the file and try again.');
      setIsParsingPdf(false);
      setUploadProgress(0);
    }
  };

  const handleLoadSamplePdf = async () => {
    setIsParsingPdf(true);
    setUploadProgress(50);
    setPdfError(null);
    try {
      const sampleBytes = await createSamplePlannerPdf();
      await loadPdfBytes(sampleBytes, 'sample-weekly-journal.pdf', true);
    } catch {
      setPdfError('Could not create the sample PDF. Please try uploading your own PDF.');
      setIsParsingPdf(false);
      setUploadProgress(0);
    }
  };

  const handleGenerate = async () => {
    if (!pdfInfo) return;
    setIsGenerating(true);
    setIsValidating(true);
    setPdfError(null);
    setDownloadConfirmed(false);

    try {
      const { pdfBytes, plan: resolvedPlan } = await generateImposedPdfWithPlan(
        pdfInfo.bytes,
        simpleConfig,
        advancedConfig,
        logicalSequence ? { logicalSequence } : undefined
      );
      const report = await validateImposedPdf(pdfBytes, resolvedPlan);

      setGeneratedPlan(resolvedPlan);
      setOutputPdfBytes(pdfBytes);
      setValidationReport(report);
      setGeneratedConfigSnapshot({
        sourceFileName: pdfInfo.fileName,
        sourcePageCount: pdfInfo.pageCount,
        simpleConfig: structuredClone(simpleConfig),
        advancedConfig: structuredClone(advancedConfig),
        logicalSequence: logicalSequence ? structuredClone(logicalSequence) : undefined,
      });
      setKeptPreviousVersion(false);
      setActiveView('preview');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setPdfError(
        'Something went wrong while arranging this PDF. Try a different file or reset Advanced settings.'
      );
    } finally {
      setIsGenerating(false);
      setIsValidating(false);
    }
  };

  const handleSimpleConfigChange = (next: SimpleConfig) => {
    setSimpleConfig((prev) => {
      if (next.printingPaper !== prev.printingPaper) {
        setCostInputs((curr) => {
          if (next.printingPaper === 'A4') {
            return {
              ...curr,
              singleSidedRate:
                curr.singleSidedRate ??
                (curr.pricingBasis === 'per-sheet'
                  ? INDICATIVE_A4_SINGLE_SHEET_RATE
                  : null),
              doubleSidedRate:
                curr.doubleSidedRate ??
                (curr.pricingBasis === 'per-sheet'
                  ? INDICATIVE_A4_DOUBLE_SHEET_RATE
                  : null),
            };
          }
          // Non-A4 paper preset (A3 / custom): clear indicative A4 defaults so ₹3/₹5 never carry over
          return {
            ...curr,
            singleSidedRate: null,
            doubleSidedRate: null,
          };
        });
      }
      return next;
    });
    setKeptPreviousVersion(false);
    setDownloadConfirmed(false);
  };

  const activeGeneratedPlan = generatedPlan ?? plan;
  const activeSnapshotSimple =
    generatedConfigSnapshot?.simpleConfig ?? simpleConfig;
  const activeSnapshotAdvanced =
    generatedConfigSnapshot?.advancedConfig ?? advancedConfig;
  const downloadFilename = buildDownloadFilename(
    activeSnapshotSimple,
    activeGeneratedPlan
  );

  const handleDownloadPdf = () => {
    if (!outputPdfBytes || !pdfInfo) return;
    if (validationReport?.overallStatus === 'error') return;

    // Download the exact generated PDF bytes without regenerating
    const copyForBlob = new Uint8Array(outputPdfBytes);
    const blob = new Blob([copyForBlob], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = downloadFilename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);

    setDownloadConfirmed(true);
    window.setTimeout(() => setDownloadConfirmed(false), 4500);
  };

  const handleStartImposing = () => {
    setActiveView('workspace');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigateAbout = () => {
    setActiveView('wizard');
    window.setTimeout(() => {
      const el = document.getElementById('about-creator');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 60);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5FAFD] text-[#0F2438]">
      <TopBar
        activeView={activeView}
        hasResults={Boolean(outputPdfBytes && pdfInfo)}
        onNavigate={(view) => {
          setActiveView(view);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onNavigateAbout={handleNavigateAbout}
        onStartImposing={handleStartImposing}
      />

      <main className="flex-1">
        {activeView === 'wizard' && (
          <GuidedWizard
            pdfInfo={pdfInfo}
            isParsingPdf={isParsingPdf}
            uploadProgress={uploadProgress}
            pdfError={pdfError}
            simpleConfig={simpleConfig}
            advancedConfig={advancedConfig}
            plan={plan}
            isGenerating={isGenerating}
            hasGeneratedPdf={Boolean(outputPdfBytes && generatedPlan)}
            isOutputStale={isOutputStale}
            staleReasons={staleReasons}
            onUploadFile={handleUploadFile}
            onLoadSamplePdf={handleLoadSamplePdf}
            onSimpleChange={handleSimpleConfigChange}
            onAdvancedChange={(next) => {
              setAdvancedConfig(next);
              setKeptPreviousVersion(false);
              setDownloadConfirmed(false);
            }}
            onGenerate={handleGenerate}
            pageHistory={pageHistory}
            onCommitPageSequence={(nextSeq: LogicalPageEntry[]) => {
              setPageHistory((prev) => commitPageSequence(prev, nextSeq));
              setKeptPreviousVersion(false);
              setDownloadConfirmed(false);
            }}
            onUndoPageSequence={() => {
              setPageHistory((prev) => undoPageSequence(prev));
              setKeptPreviousVersion(false);
            }}
            onRedoPageSequence={() => {
              setPageHistory((prev) => redoPageSequence(prev));
              setKeptPreviousVersion(false);
            }}
            onResetPageSequence={() => {
              if (!pdfInfo) return;
              setPageHistory((prev) => resetPageSequenceHistory(prev, pdfInfo.pageCount));
              setKeptPreviousVersion(false);
            }}
            healthReport={healthReport}
            isCheckingHealth={isCheckingHealth}
            excludedBlankPages={excludedBlankPages}
            onRemoveBlankPages={(blanks) => {
              if (!pdfInfo) return;
              const res = removeBlankSourcePagesFromSequence(pageHistory.present, blanks);
              if (res.blockedReason) {
                setPdfError(res.blockedReason);
                return;
              }
              setPageHistory((prev) => commitPageSequence(prev, res.next));
              setKeptPreviousVersion(false);
            }}
            onRestoreBlankPages={() => {
              if (!pdfInfo) return;
              setPageHistory((prev) => resetPageSequenceHistory(prev, pdfInfo.pageCount));
              setKeptPreviousVersion(false);
            }}
            onCancelAndReviewDocument={() => {
              setPdfInfo(null);
              setHealthReport(null);
              setPageHistory(createPageSequenceHistory(8));
              setOutputPdfBytes(null);
              setGeneratedPlan(null);
              setGeneratedConfigSnapshot(null);
              setValidationReport(null);
              setPdfError(null);
            }}
            onOpenExistingPreview={() => {
              setActiveView('preview');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenCalculateCost={() => {
              setActiveView('cost');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onLoadDemoSample={async (bytes, fileName, config) => {
              handleSimpleConfigChange(config);
              await loadPdfBytes(bytes, fileName, true);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {activeView === 'workspace' && (
          <Workspace
            initialConfig={simpleConfig}
            initialOrientation={advancedConfig.orientation}
            onBackToLanding={() => {
              setActiveView('wizard');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onHandoffToStudio={async ({ file, bytes, config, orientation }) => {
              handleSimpleConfigChange(config);
              if (orientation) {
                setAdvancedConfig((prev) => ({ ...prev, orientation }));
              }
              await loadPdfBytes(bytes, file.name, false);
              setActiveView('wizard');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {activeView === 'preview' && pdfInfo && outputPdfBytes && (
          <PrintPreviewStudio
            pdfInfo={pdfInfo}
            simpleConfig={activeSnapshotSimple}
            plan={activeGeneratedPlan}
            outputPdfBytes={outputPdfBytes}
            validationReport={validationReport}
            isValidating={isValidating}
            isRegenerating={isGenerating}
            isStale={isOutputStale}
            staleReasons={staleReasons}
            keptPreviousVersion={keptPreviousVersion}
            downloadFilename={downloadFilename}
            downloadConfirmed={downloadConfirmed}
            onDownloadPdf={handleDownloadPdf}
            onBackToSettings={() => {
              setActiveView('wizard');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onViewPrintInstructions={() => {
              setActiveView('results');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onRegenerate={handleGenerate}
            onKeepPreviousVersion={() => setKeptPreviousVersion(true)}
          />
        )}

        {activeView === 'results' && pdfInfo && outputPdfBytes && (
          <ResultsView
            pdfInfo={pdfInfo}
            simpleConfig={activeSnapshotSimple}
            advancedConfig={activeSnapshotAdvanced}
            plan={activeGeneratedPlan}
            outputPdfBytes={outputPdfBytes}
            downloadFilename={downloadFilename}
            costInputs={costInputs}
            onChangeCostInputs={setCostInputs}
            onDownloadPdf={handleDownloadPdf}
            onBackToPreview={() => {
              setActiveView('preview');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onBackToStudio={() => {
              setActiveView('wizard');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {activeView === 'tutorials' && (
          <div className="mx-auto max-w-[1240px] px-6 py-8 md:py-10 space-y-6">
            <div>
              <button
                type="button"
                onClick={() =>
                  setActiveView(outputPdfBytes ? 'preview' : 'wizard')
                }
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0284C7] hover:underline cursor-pointer mb-2"
              >
                <ArrowLeft className="h-4 w-4" />
                {outputPdfBytes
                  ? 'Back to Print Preview Studio'
                  : 'Back to Print Studio'}
              </button>
              <h1 className="font-display text-3xl font-bold tracking-tight text-[#0F2438]">
                Visual Paper-Handling Tutorials
              </h1>
              <p className="mt-1.5 max-w-2xl text-base text-[#47647E]">
                Short animated guides demonstrating duplex flipping, cutting A4 sheets into A5, A6,
                or A7 pages, checking front-back alignment, and stacking for binding.
              </p>
            </div>

            <PaperTutorials
              simpleConfig={activeSnapshotSimple}
              plan={activeGeneratedPlan}
              onlyRelevant={false}
            />

            <Suspense
              fallback={
                <div className="rounded-xl border border-[#DCEAF5] bg-white p-6 text-xs text-[#47647E]">
                  Loading interactive demonstration...
                </div>
              }
            >
              <LazyImpositionDemoSection
                onTrySampleInStudio={async (bytes, fileName, config) => {
                  setSimpleConfig(config);
                  await loadPdfBytes(bytes, fileName, true);
                  setActiveView('wizard');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            </Suspense>
          </div>
        )}

        {activeView === 'cost' && (
          <CalculateCostView
            pdfInfo={pdfInfo}
            simpleConfig={simpleConfig}
            advancedConfig={advancedConfig}
            costInputs={costInputs}
            logicalSequence={logicalSequence}
            excludedBlankPages={excludedBlankPages}
            onSimpleChange={handleSimpleConfigChange}
            onAdvancedChange={(next) => {
              setAdvancedConfig(next);
              setKeptPreviousVersion(false);
              setDownloadConfirmed(false);
            }}
            onApplyOptimisation={(nextSimple, nextAdvanced) => {
              handleSimpleConfigChange(nextSimple);
              setAdvancedConfig(nextAdvanced);
            }}
            onChangeCostInputs={setCostInputs}
            onBackToStudio={() => {
              setActiveView('wizard');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}
      </main>

      <footer className="border-t border-[#DCEAF5] bg-white py-6 mt-12">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-4 px-6 text-xs text-[#5B7690]">
          <span>Imposia Doc · Guided PDF-to-Print Studio</span>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="#about-creator"
              onClick={(e) => {
                e.preventDefault();
                handleNavigateAbout();
              }}
              className="font-medium text-[#176B91] hover:underline"
            >
              About Shruti Awasthi
            </a>
            <span aria-hidden="true">·</span>
            <span>Zero account required · Documents are never stored permanently</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

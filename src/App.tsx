import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { TopBar, type AppView } from './components/TopBar';
import { GuidedWizard } from './components/GuidedWizard';
import { ResultsView } from './components/ResultsView';
import { PaperTutorials } from './components/PaperTutorials';
import { PrintPreviewStudio } from './components/preview/PrintPreviewStudio';
import { ImpositionDemoSection } from './components/demo/ImpositionDemoSection';
import { Workspace } from './pages/Workspace';
import type {
  AdvancedConfig,
  ComputedPlan,
  ImpositionConfigSnapshot,
  PdfValidationReport,
  SimpleConfig,
  UploadedPdfInfo,
} from './types/imposition';
import {
  DEFAULT_ADVANCED_CONFIG,
  computeImpositionPlan,
  createSamplePlannerPdf,
  extractSourcePageMetrics,
  generateImposedPdfWithPlan,
} from './utils/impositionEngine';
import { inspectAndRenderThumbnails } from './utils/pdfThumbnails';
import {
  buildDownloadFilename,
  getConfigDiffReasons,
  validateImposedPdf,
} from './utils/pdfValidation';
import {
  loadStudioSession,
  saveStudioSession,
} from './utils/sessionStorage';

const INITIAL_SIMPLE_CONFIG: SimpleConfig = {
  finalPageSize: 'A5',
  customPageSizeMm: { width: 148, height: 210 },
  printingPaper: 'A4',
  customPaperSizeMm: { width: 210, height: 297 },
  sidedness: 'double',
};

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('wizard');
  const [simpleConfig, setSimpleConfig] = useState<SimpleConfig>(INITIAL_SIMPLE_CONFIG);
  const [advancedConfig, setAdvancedConfig] = useState<AdvancedConfig>(
    DEFAULT_ADVANCED_CONFIG
  );

  const [pdfInfo, setPdfInfo] = useState<UploadedPdfInfo | null>(null);
  const [isParsingPdf, setIsParsingPdf] = useState(false);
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

  const plan = useMemo(
    () =>
      computeImpositionPlan(
        pdfInfo?.pageCount ?? 8,
        simpleConfig,
        advancedConfig,
        pdfInfo?.sourcePagesMeta
      ),
    [pdfInfo?.pageCount, pdfInfo?.sourcePagesMeta, simpleConfig, advancedConfig]
  );

  const staleReasons = useMemo(() => {
    if (!outputPdfBytes || !generatedConfigSnapshot || !pdfInfo) return [];
    const reasons = getConfigDiffReasons(
      generatedConfigSnapshot,
      simpleConfig,
      advancedConfig
    );
    if (
      generatedConfigSnapshot.sourceFileName !== pdfInfo.fileName ||
      generatedConfigSnapshot.sourcePageCount !== pdfInfo.pageCount
    ) {
      reasons.unshift('Uploaded PDF document');
    }
    return reasons;
  }, [outputPdfBytes, generatedConfigSnapshot, pdfInfo, simpleConfig, advancedConfig]);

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
          inspectAndRenderThumbnails(sourceBytes, 32),
          saved.sourcePagesMeta
            ? Promise.resolve(saved.sourcePagesMeta)
            : extractSourcePageMetrics(sourceBytes),
        ]);

        if (cancelled) return;

        setSimpleConfig(saved.simpleConfig);
        setAdvancedConfig(saved.advancedConfig);
        setPdfInfo({
          fileName: saved.sourceFileName,
          fileSizeBytes: saved.sourceFileSizeBytes,
          pageCount: saved.sourcePageCount || parsed.pageCount,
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
            saved.activeView === 'preview' || saved.activeView === 'results'
              ? saved.activeView
              : 'preview'
          );
        } else {
          setActiveView(saved.activeView === 'tutorials' ? 'tutorials' : 'wizard');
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
    setPdfError(null);
    setOutputPdfBytes(null);
    setGeneratedPlan(null);
    setGeneratedConfigSnapshot(null);
    setValidationReport(null);
    setKeptPreviousVersion(false);
    setDownloadConfirmed(false);

    try {
      const [parsed, sourcePagesMeta] = await Promise.all([
        inspectAndRenderThumbnails(bytes, 32),
        extractSourcePageMetrics(bytes),
      ]);
      if (parsed.pageCount < 1) {
        throw new Error('This PDF has no pages.');
      }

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
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not read this PDF file. Please try another PDF.';
      setPdfError(
        msg.includes('password') || msg.includes('encrypted')
          ? 'This PDF appears to be password-protected. Please upload an unlocked PDF.'
          : 'Could not open this file as a valid PDF. Please check the file and try again.'
      );
    } finally {
      setIsParsingPdf(false);
    }
  };

  const handleUploadFile = async (file: File) => {
    if (
      file.type &&
      file.type !== 'application/pdf' &&
      !file.name.toLowerCase().endsWith('.pdf')
    ) {
      setPdfError('Please choose a PDF (.pdf) file.');
      return;
    }
    const buffer = await file.arrayBuffer();
    await loadPdfBytes(new Uint8Array(buffer), file.name, false);
  };

  const handleLoadSamplePdf = async () => {
    setIsParsingPdf(true);
    setPdfError(null);
    try {
      const sampleBytes = await createSamplePlannerPdf();
      await loadPdfBytes(sampleBytes, 'sample-weekly-journal.pdf', true);
    } catch {
      setPdfError('Could not create the sample PDF. Please try uploading your own PDF.');
      setIsParsingPdf(false);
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
        advancedConfig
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

  const activeGeneratedPlan = generatedPlan ?? plan;
  const activeSnapshotSimple =
    generatedConfigSnapshot?.simpleConfig ?? simpleConfig;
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

  return (
    <div className="min-h-screen flex flex-col bg-[#F5FAFD] text-[#0F2438]">
      <TopBar
        activeView={activeView}
        hasResults={Boolean(outputPdfBytes && pdfInfo)}
        onNavigate={(view) => {
          setActiveView(view);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onStartImposing={handleStartImposing}
      />

      <main className="flex-1">
        {activeView === 'wizard' && (
          <GuidedWizard
            pdfInfo={pdfInfo}
            isParsingPdf={isParsingPdf}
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
            onSimpleChange={(next) => {
              setSimpleConfig(next);
              setKeptPreviousVersion(false);
              setDownloadConfirmed(false);
            }}
            onAdvancedChange={(next) => {
              setAdvancedConfig(next);
              setKeptPreviousVersion(false);
              setDownloadConfirmed(false);
            }}
            onGenerate={handleGenerate}
            onOpenExistingPreview={() => {
              setActiveView('preview');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onLoadDemoSample={async (bytes, fileName, config) => {
              setSimpleConfig(config);
              await loadPdfBytes(bytes, fileName, true);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {activeView === 'workspace' && (
          <Workspace
            initialConfig={simpleConfig}
            onBackToLanding={() => {
              setActiveView('wizard');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onHandoffToStudio={async ({ file, bytes, config }) => {
              setSimpleConfig(config);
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
            plan={activeGeneratedPlan}
            outputPdfBytes={outputPdfBytes}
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

            <ImpositionDemoSection
              onTrySampleInStudio={async (bytes, fileName, config) => {
                setSimpleConfig(config);
                await loadPdfBytes(bytes, fileName, true);
                setActiveView('wizard');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </div>
        )}
      </main>

      <footer className="border-t border-[#DCEAF5] bg-white py-6 mt-12">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-4 px-6 text-xs text-[#5B7690]">
          <span>Imposia Doc · Guided PDF-to-Print Studio</span>
          <span>Zero account required · Documents are never stored permanently</span>
        </div>
      </footer>
    </div>
  );
}

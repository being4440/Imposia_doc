import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check } from 'lucide-react';
import type { DocumentInspectionResponse, InspectionLimits } from '../types/document';
import type { SheetOrientationOption, SimpleConfig } from '../types/imposition';
import {
  DEFAULT_MAX_PDF_PAGES,
  MAX_PDF_UPLOAD_BYTES,
  MAX_PDF_UPLOAD_MB,
  PdfUploadServiceError,
  type PdfPreviewSession,
  createPdfPreviewSession,
  fetchInspectionLimits,
  uploadAndInspectPdf,
  validatePdfFileBeforeUpload,
} from '../services/pdfService';
import { PdfUploadZone, type UploadStage } from '../components/upload/PdfUploadZone';
import { DocumentOverview } from '../components/document-preview/DocumentOverview';
import { OutputConfigStep } from '../components/configuration/OutputConfigStep';
import { PdfHealthReportCard } from '../components/PdfHealthReportCard';
import type { PdfHealthReport } from '../types/health';
import { runPdfHealthCheck } from '../utils/pdfHealthCheck';

interface WorkspaceProps {
  initialConfig: SimpleConfig;
  initialOrientation?: SheetOrientationOption;
  onBackToLanding: () => void;
  onHandoffToStudio: (payload: {
    file: File;
    bytes: Uint8Array;
    inspection: DocumentInspectionResponse;
    config: SimpleConfig;
    orientation?: SheetOrientationOption;
  }) => void;
}

export const Workspace: React.FC<WorkspaceProps> = ({
  initialConfig,
  initialOrientation = 'auto',
  onBackToLanding,
  onHandoffToStudio,
}) => {
  const [limits, setLimits] = useState<InspectionLimits>({
    max_file_size_bytes: MAX_PDF_UPLOAD_BYTES,
    max_file_size_mb: MAX_PDF_UPLOAD_MB,
    max_pages: DEFAULT_MAX_PDF_PAGES,
  });
  const [stage, setStage] = useState<UploadStage>('idle');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileBytes, setFileBytes] = useState<Uint8Array | null>(null);
  const [inspection, setInspection] = useState<DocumentInspectionResponse | null>(null);
  const [previewSession, setPreviewSession] = useState<PdfPreviewSession | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [config, setConfig] = useState<SimpleConfig>(initialConfig);
  const [orientation, setOrientation] = useState<SheetOrientationOption>(initialOrientation);
  const [isConfigConfirmed, setIsConfigConfirmed] = useState(false);
  const [healthReport, setHealthReport] = useState<PdfHealthReport | null>(null);
  const [isCheckingHealth, setIsCheckingHealth] = useState(false);

  const previewRef = useRef<PdfPreviewSession | null>(null);

  useEffect(() => {
    fetchInspectionLimits().then(setLimits);
    return () => {
      previewRef.current?.destroy().catch(() => undefined);
    };
  }, []);

  const destroyPreview = async () => {
    if (previewRef.current) {
      await previewRef.current.destroy().catch(() => undefined);
      previewRef.current = null;
    }
    setPreviewSession(null);
  };

  const runUploadAndInspect = async (file: File) => {
    // Client-side pre-validation before any upload begins
    const precheck = validatePdfFileBeforeUpload(file, limits);
    if (precheck.ok === false) {
      await destroyPreview();
      setSelectedFile(file);
      setFileBytes(null);
      setStage('error');
      setInspection(null);
      setUploadProgress(0);
      setErrorMessage(precheck.message);
      return;
    }

    await destroyPreview();
    setSelectedFile(file);
    setInspection(null);
    setIsConfigConfirmed(false);
    setErrorMessage(null);
    setUploadProgress(0);
    setStage('uploading');

    try {
      const [result, rawBuffer] = await Promise.all([
        uploadAndInspectPdf(file, {
          limits,
          onProgress: (pct) => setUploadProgress(pct),
          onAnalyzing: () => setStage('analyzing'),
        }),
        file.arrayBuffer(),
      ]);

      const bytes = new Uint8Array(rawBuffer);
      const session = await createPdfPreviewSession(bytes);
      previewRef.current = session;

      setFileBytes(bytes);
      setPreviewSession(session);
      setInspection(result);
      setStage('ready');

      setIsCheckingHealth(true);
      runPdfHealthCheck({ pdfBytes: bytes, simpleConfig: config, fileName: file.name })
        .then(setHealthReport)
        .catch(() => setHealthReport(null))
        .finally(() => setIsCheckingHealth(false));
    } catch (err) {
      setStage('error');
      setFileBytes(null);
      setHealthReport(null);
      if (err instanceof PdfUploadServiceError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Could not inspect this PDF file. Please try another unencrypted PDF.');
      }
    }
  };

  const handleRemoveDocument = async () => {
    await destroyPreview();
    setSelectedFile(null);
    setFileBytes(null);
    setInspection(null);
    setHealthReport(null);
    setErrorMessage(null);
    setIsConfigConfirmed(false);
    setUploadProgress(0);
    setStage('idle');
  };

  const activeStep = isConfigConfirmed
    ? 5
    : inspection
    ? 4
    : stage === 'analyzing' || stage === 'uploading'
    ? 2
    : 1;

  const progressSteps = [
    { num: 1, label: 'Upload PDF' },
    { num: 2, label: 'Analyze' },
    { num: 3, label: 'Review Info' },
    { num: 4, label: 'Output Size' },
    { num: 5, label: 'Continue' },
  ];

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-8 md:py-10 space-y-8">
      {/* Header & 5-Step Progress Indicator */}
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between border-b border-[#DCEAF5] pb-6">
        <div>
          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0284C7] hover:underline cursor-pointer mb-2"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Print Studio
          </button>
          <h1
            className="font-display text-2xl font-bold tracking-tight text-[#0F2438] sm:text-3xl"
            style={{ textWrap: 'balance' }}
          >
            Upload, Inspect &amp; Configure Your Document
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#47647E]">
            Upload any unencrypted PDF up to {limits.max_file_size_mb} MB to inspect its exact dimensions,
            orientation, and page previews before choosing your finished notebook size.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[#D4E4F2] bg-white px-4 py-3 text-xs font-medium">
          {progressSteps.map((step, idx) => {
            const done =
              (step.num === 1 && Boolean(selectedFile) && stage !== 'error') ||
              (step.num === 2 && Boolean(inspection)) ||
              (step.num === 3 && Boolean(inspection)) ||
              (step.num === 4 && isConfigConfirmed) ||
              (step.num === 5 && isConfigConfirmed);
            const current = activeStep === step.num;

            return (
              <React.Fragment key={step.num}>
                <div className="flex items-center gap-1.5 whitespace-nowrap">
                  <span
                    className={`inline-flex h-5 w-5 items-center justify-center rounded-full font-mono text-[11px] font-semibold tabular-nums ${
                      done
                        ? 'bg-[#0284C7] text-white'
                        : current
                        ? 'border border-[#0284C7] text-[#0284C7]'
                        : 'border border-[#CBDCEB] text-[#6B859D]'
                    }`}
                  >
                    {done ? <Check className="h-3 w-3" /> : step.num}
                  </span>
                  <span
                    className={
                      done || current ? 'text-[#0F2438] font-semibold' : 'text-[#6B859D]'
                    }
                  >
                    {step.label}
                  </span>
                </div>
                {idx < progressSteps.length - 1 && (
                  <span className="text-[#CBDCEB]">/</span>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Step 1: Upload Zone */}
      <PdfUploadZone
        stage={stage}
        uploadProgress={uploadProgress}
        limits={limits}
        selectedFile={selectedFile}
        inspection={inspection}
        errorMessage={errorMessage}
        onSelectFile={(file) => runUploadAndInspect(file)}
        onRemoveDocument={handleRemoveDocument}
      />

      {/* Step 2 & 3: Document Overview, Smart PDF Health Check & Real Previews */}
      {inspection && (
        <>
          <PdfHealthReportCard
            report={healthReport}
            isChecking={isCheckingHealth}
            applyFinishedSizeToAllPages={config.applyFinishedSizeToAllPages !== false}
            onChangeApplyFinishedSize={(normalizeAll) => {
              setConfig({ ...config, applyFinishedSizeToAllPages: normalizeAll });
              setIsConfigConfirmed(false);
            }}
            onCancelAndReviewDocument={handleRemoveDocument}
          />
          <DocumentOverview
            inspection={inspection}
            previewSession={previewSession}
          />
        </>
      )}

      {/* Step 4 & 5: Initial Output Configuration */}
      {inspection && (
        <OutputConfigStep
          inspection={inspection}
          config={config}
          orientation={orientation}
          isConfirmed={isConfigConfirmed}
          onChange={(next) => {
            setConfig(next);
            setIsConfigConfirmed(false);
          }}
          onOrientationChange={(nextOrient) => {
            setOrientation(nextOrient);
            setIsConfigConfirmed(false);
          }}
          onContinue={() => setIsConfigConfirmed(true)}
          onOpenInPrintStudio={() => {
            if (selectedFile && fileBytes && inspection) {
              onHandoffToStudio({
                file: selectedFile,
                bytes: fileBytes,
                inspection,
                config,
                orientation,
              });
            }
          }}
        />
      )}
    </div>
  );
};

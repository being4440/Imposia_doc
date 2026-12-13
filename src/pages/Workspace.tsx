import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check } from 'lucide-react';
import type { DocumentInspectionResponse, InspectionLimits } from '../types/document';
import type { SimpleConfig } from '../types/imposition';
import {
  PdfUploadServiceError,
  type PdfPreviewSession,
  createPdfPreviewSession,
  fetchInspectionLimits,
  uploadAndInspectPdf,
} from '../services/pdfService';
import { PdfUploadZone, type UploadStage } from '../components/upload/PdfUploadZone';
import { DocumentOverview } from '../components/document-preview/DocumentOverview';
import { OutputConfigStep } from '../components/configuration/OutputConfigStep';

interface WorkspaceProps {
  initialConfig: SimpleConfig;
  onBackToLanding: () => void;
  onHandoffToStudio: (payload: {
    file: File;
    bytes: Uint8Array;
    inspection: DocumentInspectionResponse;
    config: SimpleConfig;
  }) => void;
}

export const Workspace: React.FC<WorkspaceProps> = ({
  initialConfig,
  onBackToLanding,
  onHandoffToStudio,
}) => {
  const [limits, setLimits] = useState<InspectionLimits>({
    max_file_size_bytes: 50 * 1024 * 1024,
    max_file_size_mb: 50,
    max_pages: 500,
  });
  const [stage, setStage] = useState<UploadStage>('idle');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileBytes, setFileBytes] = useState<Uint8Array | null>(null);
  const [inspection, setInspection] = useState<DocumentInspectionResponse | null>(null);
  const [previewSession, setPreviewSession] = useState<PdfPreviewSession | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [needsPassword, setNeedsPassword] = useState(false);

  const [config, setConfig] = useState<SimpleConfig>(initialConfig);
  const [isConfigConfirmed, setIsConfigConfirmed] = useState(false);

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

  const runUploadAndInspect = async (file: File, password?: string) => {
    // Client-side pre-validation
    const isPdfExt = file.name.toLowerCase().endsWith('.pdf');
    const isPdfMime =
      !file.type ||
      file.type === 'application/pdf' ||
      file.type === 'application/x-pdf' ||
      file.type === 'application/octet-stream';

    if (!isPdfExt && !isPdfMime) {
      setSelectedFile(file);
      setStage('error');
      setInspection(null);
      setErrorMessage('Only PDF (.pdf) documents are supported. Please choose a PDF file.');
      return;
    }

    if (file.size === 0) {
      setSelectedFile(file);
      setStage('error');
      setInspection(null);
      setErrorMessage('The selected file is empty (0 bytes). Please choose a valid PDF.');
      return;
    }

    if (file.size > limits.max_file_size_bytes) {
      setSelectedFile(file);
      setStage('error');
      setInspection(null);
      setErrorMessage(
        `This file exceeds the ${limits.max_file_size_mb} MB limit. Please upload a smaller PDF.`
      );
      return;
    }

    await destroyPreview();
    setSelectedFile(file);
    setInspection(null);
    setIsConfigConfirmed(false);
    setErrorMessage(null);
    setNeedsPassword(false);
    setUploadProgress(0);
    setStage('uploading');

    try {
      const [result, rawBuffer] = await Promise.all([
        uploadAndInspectPdf(file, {
          password,
          onProgress: (pct) => setUploadProgress(pct),
          onAnalyzing: () => setStage('analyzing'),
        }),
        file.arrayBuffer(),
      ]);

      const bytes = new Uint8Array(rawBuffer);
      const session = await createPdfPreviewSession(bytes, password);
      previewRef.current = session;

      setFileBytes(bytes);
      setPreviewSession(session);
      setInspection(result);
      setStage('ready');
    } catch (err) {
      setStage('error');
      if (err instanceof PdfUploadServiceError) {
        if (err.code === 'PDF_ENCRYPTED' || err.code === 'PDF_INVALID_PASSWORD') {
          setNeedsPassword(true);
        }
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Could not inspect this PDF file. Please try another document.');
      }
    }
  };

  const handleRemoveDocument = async () => {
    await destroyPreview();
    setSelectedFile(null);
    setFileBytes(null);
    setInspection(null);
    setErrorMessage(null);
    setNeedsPassword(false);
    setIsConfigConfirmed(false);
    setUploadProgress(0);
    setStage('idle');
  };

  // Determine 5-step progress index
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
            Upload any PDF to inspect its exact dimensions, orientation, and page previews before
            choosing your finished notebook size.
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
        needsPassword={needsPassword}
        onSelectFile={(file) => runUploadAndInspect(file)}
        onSubmitPassword={(pw) => {
          if (selectedFile) runUploadAndInspect(selectedFile, pw);
        }}
        onRemoveDocument={handleRemoveDocument}
      />

      {/* Step 2 & 3: Document Overview & Real Previews */}
      {inspection && (
        <DocumentOverview
          inspection={inspection}
          previewSession={previewSession}
        />
      )}

      {/* Step 4 & 5: Initial Output Configuration */}
      {inspection && (
        <OutputConfigStep
          inspection={inspection}
          config={config}
          isConfirmed={isConfigConfirmed}
          onChange={(next) => {
            setConfig(next);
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
              });
            }
          }}
        />
      )}
    </div>
  );
};

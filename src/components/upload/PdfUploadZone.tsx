import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  RefreshCw,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import type { DocumentInspectionResponse, InspectionLimits } from '../../types/document';

export type UploadStage = 'idle' | 'uploading' | 'analyzing' | 'ready' | 'error';

interface PdfUploadZoneProps {
  stage: UploadStage;
  uploadProgress: number;
  limits: InspectionLimits;
  selectedFile: File | null;
  inspection: DocumentInspectionResponse | null;
  errorMessage: string | null;
  onSelectFile: (file: File) => void;
  onRemoveDocument: () => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export const PdfUploadZone: React.FC<PdfUploadZoneProps> = ({
  stage,
  uploadProgress,
  limits,
  selectedFile,
  inspection,
  errorMessage,
  onSelectFile,
  onRemoveDocument,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFilePicked = (file: File | undefined) => {
    if (!file) return;
    onSelectFile(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    handleFilePicked(file);
  };

  const isBusy = stage === 'uploading' || stage === 'analyzing';

  return (
    <section className="rounded-2xl border border-[#D4E4F2] bg-white p-6 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
        <div>
          <span className="text-xs font-semibold tracking-wide text-[#0284C7]">
            Step 1 · Document Upload
          </span>
          <h2 className="font-display text-xl font-bold text-[#0F2438] mt-0.5">
            Upload your PDF document
          </h2>
          <p className="mt-1 text-sm text-[#47647E]">
            Maximum file size: <strong className="font-semibold text-[#0F2438]">{limits.max_file_size_mb} MB</strong> per PDF · Up to{' '}
            {limits.max_pages} pages · Unencrypted PDFs only · No account needed.
          </p>
        </div>

        {selectedFile && !isBusy && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBDCEB] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F2438] hover:bg-[#F0F7FC] cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[#0284C7]" />
              Replace PDF
            </button>
            <button
              type="button"
              onClick={onRemoveDocument}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5C9C9] bg-white px-3.5 py-2 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove
            </button>
          </div>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          handleFilePicked(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Empty Dropzone */}
      {!selectedFile && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-xl border-2 border-dashed p-8 sm:p-10 text-center transition-colors ${
            isDragging
              ? 'border-[#0284C7] bg-[#E0F2FE]/55'
              : 'border-[#C2D8EB] bg-[#F8FBFE] hover:border-[#7DD3FC]'
          }`}
        >
          <div className="mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-xl bg-[#E0F2FE] text-[#0284C7]">
            <UploadCloud className="h-6 w-6" />
          </div>
          <p className="font-display text-base font-semibold text-[#0F2438]">
            Drag and drop your PDF file here
          </p>
          <p className="mt-1 text-sm text-[#47647E]">
            Works with diaries, journals, planners, textbooks, and multi-page PDFs.
          </p>
          <p className="mt-1 text-xs text-[#5B7690]">
            Max file size: {limits.max_file_size_mb} MB · Normal, unencrypted PDFs (.pdf)
          </p>

          <div className="mt-5 flex justify-center">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="rounded-lg bg-[#0284C7] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0369A1] cursor-pointer whitespace-nowrap"
            >
              Browse files
            </button>
          </div>
        </div>
      )}

      {/* Selected File Card + Live Upload / Analysis Progress */}
      {selectedFile && (
        <div className="rounded-xl border border-[#D4E4F2] bg-[#F8FBFE] p-4 sm:p-5 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#E0F2FE] text-[#0284C7]">
                <FileText className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="truncate font-display text-base font-semibold text-[#0F2438]">
                  {selectedFile.name}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#47647E] font-mono tabular-nums">
                  <span>{formatFileSize(selectedFile.size)}</span>
                  {inspection && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{inspection.page_count} pages</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {inspection.primary_width_mm} × {inspection.primary_height_mm} mm
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {stage === 'ready' && (
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#059669] whitespace-nowrap shrink-0">
                <CheckCircle2 className="h-4 w-4" />
                Inspected
              </div>
            )}
          </div>

          {/* Progress Bar while uploading or analyzing */}
          {isBusy && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-[#334E68]">
                <span>
                  {stage === 'uploading'
                    ? 'Uploading your PDF safely for inspection...'
                    : 'Analyzing page dimensions, orientation, and boxes...'}
                </span>
                <span className="font-mono tabular-nums">{uploadProgress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#DCEAF5]">
                <div
                  className="h-full rounded-full bg-[#0284C7] transition-all duration-200"
                  style={{
                    width: `${stage === 'analyzing' ? 100 : Math.max(8, uploadProgress)}%`,
                  }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Helpful Error Message */}
      {errorMessage && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
        >
          <AlertCircle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#DC2626]" />
          <div>{errorMessage}</div>
        </div>
      )}
    </section>
  );
};

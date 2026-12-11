"use client";

import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { Loader2, Sparkles, UploadCloud } from "lucide-react";
import type { SupportedCurrency } from "@/types/expense";
import { getSupportedMimeType } from "@/lib/files";

interface ReceiptUploadZoneProps {
  targetCurrency: SupportedCurrency;
  processingCount: number;
  isLoadingDemoPack: boolean;
  onFilesSelected: (files: File[]) => void;
  onDemoPackClick: () => void;
}

const ACCEPTED_INPUT =
  ".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf";

export function ReceiptUploadZone({
  targetCurrency,
  processingCount,
  isLoadingDemoPack,
  onFilesSelected,
  onDemoPackClick,
}: ReceiptUploadZoneProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleIncomingFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;

    const validFiles: File[] = [];
    const rejectedNames: string[] = [];

    Array.from(fileList).forEach((file) => {
      if (getSupportedMimeType(file)) {
        validFiles.push(file);
      } else {
        rejectedNames.push(file.name);
      }
    });

    if (rejectedNames.length > 0) {
      setValidationError(
        `Skipped unsupported file(s): ${rejectedNames.join(
          ", "
        )}. Please upload JPG, PNG, WEBP, or PDF files.`
      );
    } else {
      setValidationError(null);
    }

    if (validFiles.length > 0) {
      onFilesSelected(validFiles);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    handleIncomingFiles(e.dataTransfer.files);
  };

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    handleIncomingFiles(e.target.files);
    // Reset input value so the same file can be re-selected if needed
    e.target.value = "";
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`rounded-xl border-2 border-dashed p-7 text-center transition ${
        isDragging
          ? "border-emerald-500 bg-emerald-50/70"
          : "border-slate-300 bg-white hover:border-emerald-400 hover:bg-emerald-50/20"
      }`}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={ACCEPTED_INPUT}
        onChange={handleInputChange}
        className="hidden"
        aria-label="Upload receipt files"
      />

      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
        {processingCount > 0 ? (
          <Loader2 className="h-6 w-6 animate-spin" />
        ) : (
          <UploadCloud className="h-6 w-6" />
        )}
      </div>

      <h2 className="mt-3.5 text-base font-semibold text-slate-900">
        {isDragging
          ? "Drop receipts to extract immediately"
          : "Drop multi-currency receipts or PDF invoices"}
      </h2>
      <p className="mx-auto mt-1 max-w-lg text-sm text-slate-600">
        Batch upload <span className="font-medium text-slate-800">JPG, PNG, WEBP, or PDF</span>{" "}
        files in any language. Gemini 2.5 Flash extracts structured fields and
        converts totals to{" "}
        <span className="font-semibold text-slate-900">{targetCurrency}</span>{" "}
        using historical Frankfurter FX rates.
      </p>

      <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white shadow-2xs transition hover:bg-emerald-700"
        >
          <UploadCloud className="h-4 w-4" />
          Select Receipts
        </button>

        <button
          type="button"
          onClick={onDemoPackClick}
          disabled={isLoadingDemoPack || processingCount > 0}
          className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isLoadingDemoPack ? (
            <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
          ) : (
            <Sparkles className="h-4 w-4 text-emerald-600" />
          )}
          {isLoadingDemoPack ? "Loading Demo Pack..." : "Load Demo Pack"}
        </button>

        {processingCount > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Extracting {processingCount}{" "}
            {processingCount === 1 ? "file" : "files"}...
          </span>
        )}
      </div>

      {validationError && (
        <p className="mt-4 text-xs font-medium text-rose-600">
          {validationError}
        </p>
      )}
    </div>
  );
}

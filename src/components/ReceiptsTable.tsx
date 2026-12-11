"use client";

import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileText,
  Info,
  Loader2,
  Trash2,
} from "lucide-react";
import type {
  ConfidenceLevel,
  Receipt,
  SupportedCurrency,
} from "@/types/expense";

interface ReceiptsTableProps {
  receipts: Receipt[];
  targetCurrency: SupportedCurrency;
  currencySymbol: string;
  isRecalculatingFx: boolean;
  onRemoveReceipt: (id: string) => void;
  onClearAll: () => void;
}

function confidenceDotClass(confidence: ConfidenceLevel): string {
  if (confidence === "high") return "bg-emerald-500";
  if (confidence === "medium") return "bg-amber-400";
  return "bg-rose-500";
}

function formatNumber(amount: number): string {
  return amount.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatRate(rate: number): string {
  if (rate === 1) return "1";
  if (rate < 0.01) return rate.toFixed(6);
  if (rate < 1) return rate.toFixed(4);
  return rate.toFixed(4);
}

export function ReceiptsTable({
  receipts,
  targetCurrency,
  currencySymbol,
  isRecalculatingFx,
  onRemoveReceipt,
  onClearAll,
}: ReceiptsTableProps) {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Expense Ledger
          </h3>
          <p className="text-xs text-slate-500">
            Confidence-scored AI extraction &amp; historical FX normalization
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {isRecalculatingFx && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Updating FX rates...
            </span>
          )}
          <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
            {receipts.length} {receipts.length === 1 ? "item" : "items"}
          </span>
          {receipts.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="cursor-pointer rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
            >
              Clear All
            </button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-4 py-3">File</th>
              <th className="px-4 py-3">Merchant</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3 text-right">Original</th>
              <th className="px-4 py-3 text-right">
                Converted ({targetCurrency})
              </th>
              <th className="px-4 py-3">Status</th>
              <th className="w-10 px-3 py-3 text-right">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100">
            {receipts.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-5 py-12 text-center text-sm text-slate-500"
                >
                  <FileText className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                  No receipts uploaded yet. Drop files above or click{" "}
                  <span className="font-medium text-slate-700">
                    Select Receipts
                  </span>{" "}
                  to start extracting.
                </td>
              </tr>
            ) : (
              receipts.map((receipt) => {
                const isImage =
                  receipt.fileType.startsWith("image/") &&
                  receipt.fileDataUrl.length > 0;
                const fromCurrency = receipt.currency.value;
                const fxTooltip =
                  fromCurrency &&
                  receipt.exchangeRate !== null &&
                  receipt.exchangeRateDate
                    ? `1 ${fromCurrency} = ${formatRate(
                        receipt.exchangeRate
                      )} ${targetCurrency} on ${
                        receipt.exchangeRateDate
                      } via Frankfurter API`
                    : null;

                return (
                  <tr
                    key={receipt.id}
                    className="align-middle transition hover:bg-slate-50/70"
                  >
                    {/* File / Thumbnail */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                          {isImage ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={receipt.fileDataUrl}
                              alt={receipt.fileName}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <FileText className="h-5 w-5 text-rose-500" />
                          )}
                        </div>
                        <div className="min-w-0 max-w-[170px]">
                          <p
                            className="truncate text-sm font-medium text-slate-900"
                            title={receipt.fileName}
                          >
                            {receipt.fileName}
                          </p>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                            <span>
                              {receipt.fileType === "application/pdf"
                                ? "PDF"
                                : "Image"}
                            </span>
                            {receipt.status === "ready" && receipt.language && (
                              <>
                                <span>&bull;</span>
                                <span>{receipt.language}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Merchant */}
                    <td className="px-4 py-3">
                      {receipt.status === "processing" ? (
                        <div className="h-4 w-28 animate-pulse rounded bg-slate-200" />
                      ) : (
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-2">
                            <span
                              title={`Confidence: ${receipt.merchant.confidence}`}
                              className={`h-2 w-2 shrink-0 rounded-full ${confidenceDotClass(
                                receipt.merchant.confidence
                              )}`}
                            />
                            <span
                              className={`font-medium ${
                                receipt.merchant.value
                                  ? "text-slate-900"
                                  : "italic text-slate-400"
                              }`}
                            >
                              {receipt.merchant.value ?? "Missing"}
                            </span>
                          </div>
                          {receipt.isUnreadable && (
                            <span className="inline-flex w-fit items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">
                              <AlertTriangle className="h-3 w-3" />
                              Unreadable document
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Date */}
                    <td className="px-4 py-3 whitespace-nowrap">
                      {receipt.status === "processing" ? (
                        <div className="h-4 w-20 animate-pulse rounded bg-slate-200" />
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <span
                            title={`Confidence: ${receipt.date.confidence}`}
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${confidenceDotClass(
                              receipt.date.confidence
                            )}`}
                          />
                          <span
                            className={`font-mono text-xs ${
                              receipt.date.value
                                ? "text-slate-700"
                                : "italic text-slate-400"
                            }`}
                          >
                            {receipt.date.value ?? "—"}
                          </span>
                        </div>
                      )}
                    </td>

                    {/* Category */}
                    <td className="px-4 py-3 whitespace-nowrap">
                      {receipt.status === "processing" ? (
                        <div className="h-5 w-20 animate-pulse rounded-full bg-slate-200" />
                      ) : receipt.category.value ? (
                        <span className="inline-flex rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                          {receipt.category.value}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>

                    {/* Original Amount */}
                    <td className="px-4 py-3 text-right whitespace-nowrap font-mono text-sm">
                      {receipt.status === "processing" ? (
                        <div className="ml-auto h-4 w-20 animate-pulse rounded bg-slate-200" />
                      ) : receipt.total.value !== null ? (
                        <span className="text-slate-800">
                          {fromCurrency ? `${fromCurrency} ` : ""}
                          {formatNumber(receipt.total.value)}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    {/* Converted Amount + FX Tooltip */}
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {receipt.status === "processing" ? (
                        <div className="ml-auto h-4 w-20 animate-pulse rounded bg-slate-200" />
                      ) : receipt.convertedTotal !== null ? (
                        <div
                          className="group relative inline-flex items-center justify-end gap-1.5"
                          title={fxTooltip ?? undefined}
                        >
                          <span className="font-mono text-sm font-semibold text-slate-900">
                            {currencySymbol}
                            {formatNumber(receipt.convertedTotal)}
                          </span>
                          {fxTooltip && (
                            <>
                              <Info className="h-3.5 w-3.5 cursor-help text-slate-400 transition group-hover:text-emerald-600" />
                              <div className="pointer-events-none absolute right-0 bottom-full z-20 mb-2 hidden w-max max-w-xs rounded-lg bg-slate-900 px-3 py-1.5 text-left font-sans text-xs font-medium text-white shadow-lg group-hover:block">
                                {fxTooltip}
                              </div>
                            </>
                          )}
                        </div>
                      ) : (
                        <span
                          className="font-mono text-xs text-slate-400"
                          title={
                            receipt.status === "ready"
                              ? "Unable to convert without numeric total and supported currency"
                              : undefined
                          }
                        >
                          —
                        </span>
                      )}
                    </td>

                    {/* Status Badge */}
                    <td className="px-4 py-3 whitespace-nowrap">
                      {receipt.status === "processing" && (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-700">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Processing
                        </span>
                      )}
                      {receipt.status === "ready" && !receipt.isUnreadable && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" />
                          Ready
                        </span>
                      )}
                      {receipt.status === "ready" && receipt.isUnreadable && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                          <AlertTriangle className="h-3 w-3" />
                          Unreadable
                        </span>
                      )}
                      {receipt.status === "error" && (
                        <span
                          title={receipt.notes ?? "Extraction failed"}
                          className="inline-flex cursor-help items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700"
                        >
                          <AlertCircle className="h-3 w-3" />
                          Error
                        </span>
                      )}
                    </td>

                    {/* Remove Action */}
                    <td className="px-3 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onRemoveReceipt(receipt.id)}
                        aria-label={`Remove ${receipt.fileName}`}
                        className="cursor-pointer rounded-md p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

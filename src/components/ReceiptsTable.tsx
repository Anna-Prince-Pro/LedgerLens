"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileText,
  Info,
  Loader2,
  Trash2,
} from "lucide-react";
import type {
  ConfidenceLevel,
  Receipt,
  ReceiptFlag,
  ReceiptFlagType,
  SupportedCurrency,
} from "@/types/expense";

type ReceiptFilter = "all" | "flagged" | "clean";

interface ReceiptsTableProps {
  receipts: Receipt[];
  targetCurrency: SupportedCurrency;
  currencySymbol: string;
  isRecalculatingFx: boolean;
  onInspectReceipt: (receipt: Receipt) => void;
  onRemoveReceipt: (id: string) => void;
  onClearAll: () => void;
}

const FLAG_META: Record<
  ReceiptFlagType,
  { label: string; isError: boolean }
> = {
  duplicate: { label: "Duplicate", isError: true },
  unreadable: { label: "Unreadable", isError: true },
  missing_field: { label: "Missing Fields", isError: false },
  math_mismatch: { label: "Math Mismatch", isError: false },
  policy_violation: { label: "Policy", isError: false },
};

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

function groupFlagsByType(
  flags: ReceiptFlag[]
): { type: ReceiptFlagType; count: number; messages: string[]; isError: boolean }[] {
  const map = new Map<
    ReceiptFlagType,
    { messages: string[]; isError: boolean }
  >();

  for (const flag of flags) {
    const existing = map.get(flag.type);
    if (existing) {
      existing.messages.push(flag.message);
      if (flag.severity === "error") existing.isError = true;
    } else {
      map.set(flag.type, {
        messages: [flag.message],
        isError: flag.severity === "error" || FLAG_META[flag.type].isError,
      });
    }
  }

  return Array.from(map.entries()).map(([type, data]) => ({
    type,
    count: data.messages.length,
    messages: data.messages,
    isError: data.isError,
  }));
}

export function ReceiptsTable({
  receipts,
  targetCurrency,
  currencySymbol,
  isRecalculatingFx,
  onInspectReceipt,
  onRemoveReceipt,
  onClearAll,
}: ReceiptsTableProps) {
  const [filter, setFilter] = useState<ReceiptFilter>("all");

  const flaggedCount = useMemo(
    () => receipts.filter((r) => r.flags.length > 0).length,
    [receipts]
  );

  const cleanCount = useMemo(
    () => receipts.filter((r) => r.status === "ready" && r.flags.length === 0).length,
    [receipts]
  );

  const filteredReceipts = useMemo(() => {
    if (filter === "flagged") {
      return receipts.filter((r) => r.flags.length > 0);
    }
    if (filter === "clean") {
      return receipts.filter(
        (r) => r.status === "ready" && r.flags.length === 0
      );
    }
    return receipts;
  }, [receipts, filter]);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Expense Ledger
          </h3>
          <p className="text-xs text-slate-500">
            Click any receipt row to inspect the original file, verify
            confidence scores, or edit fields
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Quick Filter Bar */}
          <div
            role="group"
            aria-label="Filter receipts"
            className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-medium"
          >
            <button
              type="button"
              onClick={() => setFilter("all")}
              className={`cursor-pointer rounded-md px-2.5 py-1 transition ${
                filter === "all"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              All ({receipts.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter("flagged")}
              className={`cursor-pointer rounded-md px-2.5 py-1 transition ${
                filter === "flagged"
                  ? "bg-white text-rose-700 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Flagged Only ({flaggedCount})
            </button>
            <button
              type="button"
              onClick={() => setFilter("clean")}
              className={`cursor-pointer rounded-md px-2.5 py-1 transition ${
                filter === "clean"
                  ? "bg-white text-emerald-700 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Clean ({cleanCount})
            </button>
          </div>

          {isRecalculatingFx && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Updating FX...
            </span>
          )}

          {receipts.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
            >
              <Trash2 className="h-3.5 w-3.5" />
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
              <th className="px-4 py-3">Status &amp; Flags</th>
              <th className="px-3 py-3 text-right">Actions</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100">
            {filteredReceipts.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-5 py-12 text-center text-sm text-slate-500"
                >
                  <FileText className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                  {receipts.length === 0 ? (
                    <>
                      No receipts uploaded yet. Drop files above or click{" "}
                      <span className="font-medium text-slate-700">
                        Select Receipts
                      </span>{" "}
                      to start extracting.
                    </>
                  ) : (
                    <>
                      No receipts match the{" "}
                      <span className="font-medium text-slate-700">
                        {filter === "flagged" ? "Flagged Only" : "Clean"}
                      </span>{" "}
                      filter.
                    </>
                  )}
                </td>
              </tr>
            ) : (
              filteredReceipts.map((receipt) => {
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
                const groupedFlags = groupFlagsByType(receipt.flags);

                return (
                  <tr
                    key={receipt.id}
                    onClick={() => onInspectReceipt(receipt)}
                    className="cursor-pointer align-middle transition hover:bg-slate-50/90"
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
                        <div className="min-w-0 max-w-[160px]">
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

                    {/* Status & Flag Badges */}
                    <td className="px-4 py-3">
                      {receipt.status === "processing" && (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-700">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Processing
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

                      {receipt.status === "ready" &&
                        groupedFlags.length === 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" />
                            Clean
                          </span>
                        )}

                      {receipt.status === "ready" &&
                        groupedFlags.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {groupedFlags.map((group) => (
                              <span
                                key={group.type}
                                title={group.messages.join(" • ")}
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                                  group.isError
                                    ? "border-rose-200 bg-rose-50 text-rose-700"
                                    : "border-amber-200 bg-amber-50 text-amber-800"
                                }`}
                              >
                                {group.isError ? (
                                  <AlertCircle className="h-3 w-3 shrink-0" />
                                ) : (
                                  <AlertTriangle className="h-3 w-3 shrink-0" />
                                )}
                                <span>
                                  {FLAG_META[group.type].label}
                                  {group.count > 1 ? ` (${group.count})` : ""}
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                    </td>

                    {/* Inspect / Edit + Remove Actions */}
                    <td
                      className="px-3 py-3 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onInspectReceipt(receipt)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>Inspect</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveReceipt(receipt.id)}
                          aria-label={`Remove ${receipt.fileName}`}
                          className="cursor-pointer rounded-md p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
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

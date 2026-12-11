"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileText,
  Loader2,
  Save,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type {
  ConfidenceLevel,
  Receipt,
  SupportedCurrency,
} from "@/types/expense";

const EXPENSE_CATEGORIES = [
  "Meals",
  "Travel",
  "Lodging",
  "Office Supplies",
  "Software",
  "Utilities",
  "Entertainment",
  "Other",
] as const;

const COMMON_CURRENCIES = [
  "USD",
  "EUR",
  "INR",
  "GBP",
  "JPY",
  "CAD",
  "AUD",
  "CHF",
  "SGD",
  "MXN",
  "KRW",
  "CNY",
];

interface ReceiptInspectorProps {
  receipt: Receipt;
  targetCurrency: SupportedCurrency;
  currencySymbol: string;
  onClose: () => void;
  onSave: (
    updatedReceipt: Receipt,
    needsFxRecalc: boolean
  ) => Promise<void>;
  onDelete: (id: string) => void;
}

function ConfidenceBadge({ confidence }: { confidence: ConfidenceLevel }) {
  if (confidence === "high") {
    return (
      <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
        High
      </span>
    );
  }
  if (confidence === "medium") {
    return (
      <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
        Medium
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
      Low — Verify
    </span>
  );
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

export function ReceiptInspector({
  receipt,
  targetCurrency,
  currencySymbol,
  onClose,
  onSave,
  onDelete,
}: ReceiptInspectorProps) {
  const [isZoomed, setIsZoomed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [merchant, setMerchant] = useState(receipt.merchant.value ?? "");
  const [date, setDate] = useState(receipt.date.value ?? "");
  const [total, setTotal] = useState(
    receipt.total.value !== null ? String(receipt.total.value) : ""
  );
  const [tax, setTax] = useState(
    receipt.tax.value !== null ? String(receipt.tax.value) : ""
  );
  const [currency, setCurrency] = useState(receipt.currency.value ?? "");
  const [category, setCategory] = useState(receipt.category.value ?? "");
  const [paidBy, setPaidBy] = useState(receipt.paidBy || "Me");
  const [notes, setNotes] = useState(receipt.notes ?? "");

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSaving) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, isSaving]);

  const isImage =
    receipt.fileType.startsWith("image/") && receipt.fileDataUrl.length > 0;
  const isPdf =
    receipt.fileType === "application/pdf" && receipt.fileDataUrl.length > 0;

  const numericLineItems = receipt.lineItems.filter(
    (item) => typeof item.amount === "number" && Number.isFinite(item.amount)
  );
  const lineItemsSum = numericLineItems.reduce(
    (sum, item) => sum + (item.amount as number),
    0
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setIsSaving(true);

    try {
      const nextMerchant = merchant.trim() || null;
      const nextDate = date.trim() || null;
      const nextTotal = parseOptionalNumber(total);
      const nextTax = parseOptionalNumber(tax);
      const nextCurrency = currency.trim().toUpperCase() || null;
      const nextCategory = category.trim() || null;
      const nextPaidBy = paidBy.trim() || "Me";
      const nextNotes = notes.trim() || undefined;

      const merchantChanged = nextMerchant !== receipt.merchant.value;
      const dateChanged = nextDate !== receipt.date.value;
      const totalChanged = nextTotal !== receipt.total.value;
      const taxChanged = nextTax !== receipt.tax.value;
      const currencyChanged = nextCurrency !== receipt.currency.value;
      const categoryChanged = nextCategory !== receipt.category.value;

      const coreFieldsFilled = Boolean(
        nextMerchant && nextDate && nextTotal !== null && nextCurrency
      );

      const updatedReceipt: Receipt = {
        ...receipt,
        status: receipt.status === "error" && coreFieldsFilled ? "ready" : receipt.status,
        isUnreadable: coreFieldsFilled ? false : receipt.isUnreadable,
        merchant: {
          value: nextMerchant,
          confidence: merchantChanged
            ? nextMerchant
              ? "high"
              : "low"
            : receipt.merchant.confidence,
        },
        date: {
          value: nextDate,
          confidence: dateChanged
            ? nextDate
              ? "high"
              : "low"
            : receipt.date.confidence,
        },
        total: {
          value: nextTotal,
          confidence: totalChanged
            ? nextTotal !== null
              ? "high"
              : "low"
            : receipt.total.confidence,
        },
        tax: {
          value: nextTax,
          confidence: taxChanged
            ? nextTax !== null
              ? "high"
              : "low"
            : receipt.tax.confidence,
        },
        currency: {
          value: nextCurrency,
          confidence: currencyChanged
            ? nextCurrency
              ? "high"
              : "low"
            : receipt.currency.confidence,
        },
        category: {
          value: nextCategory,
          confidence: categoryChanged
            ? nextCategory
              ? "high"
              : "low"
            : receipt.category.confidence,
        },
        paidBy: nextPaidBy,
        notes: nextNotes,
      };

      const needsFxRecalc =
        totalChanged ||
        currencyChanged ||
        dateChanged ||
        (updatedReceipt.convertedTotal === null &&
          nextTotal !== null &&
          nextCurrency !== null);

      await onSave(updatedReceipt, needsFxRecalc);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = () => {
    onDelete(receipt.id);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-xs sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="inspector-title"
      onClick={() => {
        if (!isSaving) onClose();
      }}
    >
      <div
        className="flex h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3.5">
          <div className="min-w-0">
            <h2
              id="inspector-title"
              className="truncate text-base font-semibold text-slate-900"
            >
              Inspect &amp; Edit Receipt
            </h2>
            <p className="truncate text-xs text-slate-500">
              {receipt.fileName}
              {receipt.language ? ` • ${receipt.language}` : ""}
              {receipt.convertedTotal !== null
                ? ` • Converted: ${currencySymbol}${receipt.convertedTotal.toFixed(
                    2
                  )} ${targetCurrency}`
                : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close inspector"
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Split-View Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
          {/* Left Pane: Original Receipt Preview */}
          <div className="flex min-h-[280px] flex-col border-b border-slate-200 bg-slate-100 lg:col-span-6 lg:min-h-0 lg:border-r lg:border-b-0">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Original Document
              </span>
              {isImage && (
                <button
                  type="button"
                  onClick={() => setIsZoomed((z) => !z)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  {isZoomed ? (
                    <>
                      <ZoomOut className="h-3.5 w-3.5" />
                      Fit to Pane
                    </>
                  ) : (
                    <>
                      <ZoomIn className="h-3.5 w-3.5" />
                      Zoom 175%
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="flex-1 overflow-auto p-4">
              {isImage ? (
                <div className="flex min-h-full items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={receipt.fileDataUrl}
                    alt={receipt.fileName}
                    className={`rounded-lg border border-slate-200 bg-white shadow-sm transition-all ${
                      isZoomed
                        ? "w-[175%] max-w-none cursor-zoom-out"
                        : "max-h-full max-w-full cursor-zoom-in object-contain"
                    }`}
                    onClick={() => setIsZoomed((z) => !z)}
                  />
                </div>
              ) : isPdf ? (
                <iframe
                  src={receipt.fileDataUrl}
                  title={receipt.fileName}
                  className="h-full min-h-[380px] w-full rounded-lg border border-slate-200 bg-white"
                />
              ) : (
                <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center">
                  <FileText className="h-10 w-10 text-slate-300" />
                  <p className="mt-2 text-sm font-medium text-slate-700">
                    Original preview unavailable
                  </p>
                  <p className="mt-1 max-w-xs text-xs text-slate-500">
                    The file payload was omitted from local storage due to
                    browser storage quota. Extracted metadata remains editable
                    on the right.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Right Pane: Flags Banner + Editable Fields */}
          <form
            onSubmit={handleSubmit}
            className="flex min-h-0 flex-col bg-white lg:col-span-6"
          >
            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {/* Active Flags Alert Banner */}
              {receipt.flags.length > 0 ? (
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Active Audit Flags ({receipt.flags.length})
                  </p>
                  <div className="space-y-2">
                    {receipt.flags.map((flag, idx) => {
                      const isError = flag.severity === "error";
                      return (
                        <div
                          key={`${flag.type}-${idx}`}
                          className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 text-xs font-medium ${
                            isError
                              ? "border-rose-200 bg-rose-50 text-rose-800"
                              : "border-amber-200 bg-amber-50 text-amber-900"
                          }`}
                        >
                          {isError ? (
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                          ) : (
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                          )}
                          <span>{flag.message}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>All automated audit and policy checks passed.</span>
                </div>
              )}

              {/* Editable Extracted Fields */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* Merchant */}
                <div className="sm:col-span-2">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="inspect-merchant"
                      className="text-xs font-semibold text-slate-700"
                    >
                      Merchant
                    </label>
                    <ConfidenceBadge confidence={receipt.merchant.confidence} />
                  </div>
                  <input
                    id="inspect-merchant"
                    type="text"
                    value={merchant}
                    onChange={(e) => setMerchant(e.target.value)}
                    placeholder="Enter merchant name"
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>

                {/* Date */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="inspect-date"
                      className="text-xs font-semibold text-slate-700"
                    >
                      Date (YYYY-MM-DD)
                    </label>
                    <ConfidenceBadge confidence={receipt.date.confidence} />
                  </div>
                  <input
                    id="inspect-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>

                {/* Currency */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="inspect-currency"
                      className="text-xs font-semibold text-slate-700"
                    >
                      Currency (ISO 4217)
                    </label>
                    <ConfidenceBadge confidence={receipt.currency.confidence} />
                  </div>
                  <input
                    id="inspect-currency"
                    type="text"
                    list="ledgerlens-iso-currencies"
                    maxLength={3}
                    value={currency}
                    onChange={(e) =>
                      setCurrency(e.target.value.toUpperCase())
                    }
                    placeholder="e.g. USD, EUR, JPY"
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm uppercase text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                  <datalist id="ledgerlens-iso-currencies">
                    {COMMON_CURRENCIES.map((code) => (
                      <option key={code} value={code} />
                    ))}
                  </datalist>
                </div>

                {/* Total */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="inspect-total"
                      className="text-xs font-semibold text-slate-700"
                    >
                      Total Amount
                    </label>
                    <ConfidenceBadge confidence={receipt.total.confidence} />
                  </div>
                  <input
                    id="inspect-total"
                    type="number"
                    step="0.01"
                    value={total}
                    onChange={(e) => setTotal(e.target.value)}
                    placeholder="0.00"
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>

                {/* Tax */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="inspect-tax"
                      className="text-xs font-semibold text-slate-700"
                    >
                      Tax / VAT
                    </label>
                    <ConfidenceBadge confidence={receipt.tax.confidence} />
                  </div>
                  <input
                    id="inspect-tax"
                    type="number"
                    step="0.01"
                    value={tax}
                    onChange={(e) => setTax(e.target.value)}
                    placeholder="0.00"
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>

                {/* Category */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="inspect-category"
                      className="text-xs font-semibold text-slate-700"
                    >
                      Category
                    </label>
                    <ConfidenceBadge confidence={receipt.category.confidence} />
                  </div>
                  <select
                    id="inspect-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="h-9 w-full cursor-pointer rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  >
                    <option value="">Unassigned</option>
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Paid By */}
                <div>
                  <label
                    htmlFor="inspect-paidby"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    Paid By (Cost Splitting)
                  </label>
                  <input
                    id="inspect-paidby"
                    type="text"
                    value={paidBy}
                    onChange={(e) => setPaidBy(e.target.value)}
                    placeholder="e.g. Me, Alex, Priya"
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>

                {/* Notes */}
                <div className="sm:col-span-2">
                  <label
                    htmlFor="inspect-notes"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    Notes
                  </label>
                  <textarea
                    id="inspect-notes"
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Add context, client name, or justification..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>
              </div>

              {/* Extracted Line Items Breakdown */}
              {receipt.lineItems.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                      Extracted Line Items ({receipt.lineItems.length})
                    </span>
                    {numericLineItems.length > 0 && (
                      <span className="font-mono text-xs font-semibold text-slate-700">
                        Sum: {lineItemsSum.toFixed(2)}
                      </span>
                    )}
                  </div>
                  <ul className="divide-y divide-slate-200/70 text-xs">
                    {receipt.lineItems.map((item, idx) => (
                      <li
                        key={`${item.description}-${idx}`}
                        className="flex items-center justify-between gap-3 py-1.5"
                      >
                        <span className="text-slate-700">
                          {item.description || "Unnamed item"}
                        </span>
                        <span className="shrink-0 font-mono text-slate-900">
                          {item.amount !== null ? item.amount.toFixed(2) : "—"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Footer Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
              <button
                type="button"
                onClick={handleDelete}
                disabled={isSaving}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3.5 text-sm font-medium text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                Delete Receipt
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSaving}
                  className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white shadow-2xs transition hover:bg-emerald-700 disabled:opacity-60"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4" />
                      Save Changes
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

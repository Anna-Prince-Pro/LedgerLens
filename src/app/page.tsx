"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Globe,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  ReceiptText,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import type {
  ExtractionResponse,
  PolicyRule,
  Receipt,
  SupportedCurrency,
  WorkspaceTab,
} from "@/types/expense";
import { convertCurrency } from "@/lib/currency";
import {
  computeFileHash,
  getSupportedMimeType,
  readFileAsDataUrl,
} from "@/lib/files";
import { evaluateReceiptFlags } from "@/lib/flags";
import { exportReceiptsToCSV, exportReceiptsToPDF } from "@/lib/export";
import { ReceiptUploadZone } from "@/components/ReceiptUploadZone";
import { ReceiptsTable } from "@/components/ReceiptsTable";
import { ReceiptInspector } from "@/components/ReceiptInspector";
import { ChatDrawer } from "@/components/ChatDrawer";
import { AnalyticsTab } from "@/components/AnalyticsTab";
import { SplitCostsTab } from "@/components/SplitCostsTab";

const STORAGE_KEYS = {
  receipts: "ledgerlens:receipts:v1",
  targetCurrency: "ledgerlens:targetCurrency:v1",
  policyRules: "ledgerlens:policyRules:v1",
  participants: "ledgerlens:participants:v1",
} as const;

const DEFAULT_POLICY_RULES: PolicyRule = {
  maxMealAmount: 75,
  blockAlcohol: true,
  maxSingleExpense: 500,
};

const DEFAULT_PARTICIPANTS = ["Me"];

const MAX_CONCURRENT_EXTRACTIONS = 2;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchExtractWithRetry(body: {
  fileDataUrl: string;
  fileName: string;
  fileType: string;
}): Promise<ExtractionResponse> {
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const extractRes = await fetch("/api/extract", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    const payload = (await extractRes.json()) as ExtractionResponse & {
      error?: string;
    };

    if (extractRes.ok) {
      return payload;
    }

    const isRetryable =
      extractRes.status === 429 ||
      extractRes.status === 503 ||
      extractRes.status === 504;

    if (isRetryable && attempt < maxAttempts) {
      await delay(1500 * attempt);
      continue;
    }

    throw new Error(
      payload.error || `Extraction failed (HTTP ${extractRes.status}).`
    );
  }

  throw new Error("Extraction failed after multiple retries.");
}

const DEMO_SAMPLE_FILES = [
  "01-tokyo-cafe-jpy.pdf",
  "02-berlin-hotel-eur.pdf",
  "03-nyc-bistro-usd-alcohol.pdf",
  "04-berlin-hotel-eur-duplicate.pdf",
  "05-unreadable-cropped.pdf",
] as const;

const CURRENCIES: { code: SupportedCurrency; symbol: string; label: string }[] =
  [
    { code: "USD", symbol: "$", label: "USD ($)" },
    { code: "EUR", symbol: "€", label: "EUR (€)" },
    { code: "INR", symbol: "₹", label: "INR (₹)" },
    { code: "GBP", symbol: "£", label: "GBP (£)" },
    { code: "JPY", symbol: "¥", label: "JPY (¥)" },
    { code: "CAD", symbol: "C$", label: "CAD (C$)" },
    { code: "AUD", symbol: "A$", label: "AUD (A$)" },
  ];

const VALID_CURRENCY_SET = new Set<string>(CURRENCIES.map((c) => c.code));

const TABS: {
  id: WorkspaceTab;
  label: string;
  icon: typeof ReceiptText;
}[] = [
  { id: "receipts", label: "Receipts", icon: ReceiptText },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "split", label: "Split Costs", icon: Users },
  { id: "policy", label: "Policy Rules", icon: ShieldCheck },
];

function createProcessingReceipt(params: {
  id: string;
  fileName: string;
  fileHash: string;
  fileType: string;
  fileDataUrl: string;
}): Receipt {
  return {
    id: params.id,
    fileName: params.fileName,
    fileHash: params.fileHash,
    fileType: params.fileType,
    fileDataUrl: params.fileDataUrl,
    uploadedAt: new Date().toISOString(),
    status: "processing",
    isUnreadable: false,
    merchant: { value: null, confidence: "low" },
    date: { value: null, confidence: "low" },
    total: { value: null, confidence: "low" },
    tax: { value: null, confidence: "low" },
    currency: { value: null, confidence: "low" },
    category: { value: null, confidence: "low" },
    language: "",
    lineItems: [],
    convertedTotal: null,
    exchangeRate: null,
    exchangeRateDate: null,
    paidBy: "Me",
    flags: [],
  };
}

function generateReceiptId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `rcpt-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function saveReceiptsSafely(receipts: Receipt[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.receipts, JSON.stringify(receipts));
  } catch {
    try {
      const compact = receipts.map((r) => ({ ...r, fileDataUrl: "" }));
      localStorage.setItem(STORAGE_KEYS.receipts, JSON.stringify(compact));
    } catch {
      // Ignore storage quota / privacy mode errors gracefully
    }
  }
}

export default function Home() {
  const [targetCurrency, setTargetCurrency] =
    useState<SupportedCurrency>("USD");
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("receipts");
  const [isAiDrawerOpen, setIsAiDrawerOpen] = useState<boolean>(true);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [participants, setParticipants] =
    useState<string[]>(DEFAULT_PARTICIPANTS);
  const [inspectedReceiptId, setInspectedReceiptId] = useState<string | null>(
    null
  );
  const [isRecalculatingFx, setIsRecalculatingFx] = useState<boolean>(false);
  const [isLoadingDemoPack, setIsLoadingDemoPack] = useState<boolean>(false);
  const [policyRules, setPolicyRules] =
    useState<PolicyRule>(DEFAULT_POLICY_RULES);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const hasHydratedRef = useRef(false);
  const targetCurrencyRef = useRef<SupportedCurrency>(targetCurrency);
  const receiptsRef = useRef<Receipt[]>(receipts);
  const policyRulesRef = useRef<PolicyRule>(policyRules);
  const fxSequenceRef = useRef<number>(0);

  useEffect(() => {
    targetCurrencyRef.current = targetCurrency;
  }, [targetCurrency]);

  useEffect(() => {
    receiptsRef.current = receipts;
  }, [receipts]);

  useEffect(() => {
    policyRulesRef.current = policyRules;
  }, [policyRules]);

  // Hydrate persisted state from localStorage on mount
  useEffect(() => {
    let cancelled = false;

    const hydrateFromStorage = async () => {
      await Promise.resolve();
      if (cancelled) return;

      try {
        let hydratedCurrency: SupportedCurrency = "USD";
        const savedCurrency = localStorage.getItem(STORAGE_KEYS.targetCurrency);
        if (savedCurrency && VALID_CURRENCY_SET.has(savedCurrency)) {
          hydratedCurrency = savedCurrency as SupportedCurrency;
          targetCurrencyRef.current = hydratedCurrency;
          setTargetCurrency(hydratedCurrency);
        }

        let hydratedPolicy: PolicyRule = DEFAULT_POLICY_RULES;
        const savedPolicyRaw = localStorage.getItem(STORAGE_KEYS.policyRules);
        if (savedPolicyRaw) {
          const parsedPolicy = JSON.parse(savedPolicyRaw) as Partial<PolicyRule>;
          if (parsedPolicy && typeof parsedPolicy === "object") {
            hydratedPolicy = {
              maxMealAmount:
                typeof parsedPolicy.maxMealAmount === "number" &&
                Number.isFinite(parsedPolicy.maxMealAmount)
                  ? parsedPolicy.maxMealAmount
                  : parsedPolicy.maxMealAmount === null
                  ? null
                  : DEFAULT_POLICY_RULES.maxMealAmount,
              blockAlcohol:
                typeof parsedPolicy.blockAlcohol === "boolean"
                  ? parsedPolicy.blockAlcohol
                  : DEFAULT_POLICY_RULES.blockAlcohol,
              maxSingleExpense:
                typeof parsedPolicy.maxSingleExpense === "number" &&
                Number.isFinite(parsedPolicy.maxSingleExpense)
                  ? parsedPolicy.maxSingleExpense
                  : parsedPolicy.maxSingleExpense === null
                  ? null
                  : DEFAULT_POLICY_RULES.maxSingleExpense,
            };
            policyRulesRef.current = hydratedPolicy;
            setPolicyRules(hydratedPolicy);
          }
        }

        const savedParticipantsRaw = localStorage.getItem(
          STORAGE_KEYS.participants
        );
        if (savedParticipantsRaw) {
          const parsedParticipants = JSON.parse(savedParticipantsRaw) as unknown;
          if (Array.isArray(parsedParticipants)) {
            const cleaned = parsedParticipants
              .filter((p): p is string => typeof p === "string")
              .map((p) => p.trim())
              .filter(Boolean);
            if (cleaned.length > 0) {
              setParticipants(Array.from(new Set(cleaned)));
            }
          }
        }

        const savedReceiptsRaw = localStorage.getItem(STORAGE_KEYS.receipts);
        if (savedReceiptsRaw) {
          const parsed = JSON.parse(savedReceiptsRaw) as unknown;
          if (Array.isArray(parsed)) {
            const normalized = (parsed as Receipt[]).map((r) =>
              r.status === "processing"
                ? {
                    ...r,
                    status: "error" as const,
                    notes:
                      "Extraction interrupted before completion. Please re-upload.",
                  }
                : r
            );
            const evaluated = evaluateReceiptFlags(
              normalized,
              hydratedPolicy,
              hydratedCurrency
            );
            receiptsRef.current = evaluated;
            setReceipts(evaluated);
          }
        }
      } catch {
        // Ignore malformed storage or restricted browser storage
      } finally {
        hasHydratedRef.current = true;
      }
    };

    void hydrateFromStorage();

    return () => {
      cancelled = true;
    };
  }, []);

  // Persist receipts whenever they change after hydration
  useEffect(() => {
    if (!hasHydratedRef.current) return;
    saveReceiptsSafely(receipts);
  }, [receipts]);

  // Persist targetCurrency whenever it changes after hydration
  useEffect(() => {
    if (!hasHydratedRef.current) return;
    try {
      localStorage.setItem(STORAGE_KEYS.targetCurrency, targetCurrency);
    } catch {
      // Ignore storage errors gracefully
    }
  }, [targetCurrency]);

  // Persist policyRules whenever they change after hydration
  useEffect(() => {
    if (!hasHydratedRef.current) return;
    try {
      localStorage.setItem(
        STORAGE_KEYS.policyRules,
        JSON.stringify(policyRules)
      );
    } catch {
      // Ignore storage errors gracefully
    }
  }, [policyRules]);

  // Persist participants whenever they change after hydration
  useEffect(() => {
    if (!hasHydratedRef.current) return;
    try {
      localStorage.setItem(
        STORAGE_KEYS.participants,
        JSON.stringify(participants)
      );
    } catch {
      // Ignore storage errors gracefully
    }
  }, [participants]);

  const currencySymbol =
    CURRENCIES.find((c) => c.code === targetCurrency)?.symbol ?? "$";

  const handleExportCSV = () => {
    const ok = exportReceiptsToCSV(receipts, targetCurrency);
    if (!ok) {
      setActionNotice(
        "Upload at least one processed receipt before exporting CSV."
      );
    } else {
      setActionNotice(null);
    }
  };

  const handleExportPDF = () => {
    const ok = exportReceiptsToPDF(receipts, targetCurrency);
    if (!ok) {
      setActionNotice(
        "Upload at least one processed receipt before exporting PDF."
      );
    } else {
      setActionNotice(null);
    }
  };

  const recalculateAllReceiptsForCurrency = async (
    nextCurrency: SupportedCurrency
  ) => {
    const currentReceipts = receiptsRef.current;
    const convertible = currentReceipts.filter(
      (r) =>
        r.status === "ready" &&
        r.total.value !== null &&
        r.currency.value !== null
    );

    if (convertible.length === 0) {
      setReceipts((prev) =>
        evaluateReceiptFlags(prev, policyRulesRef.current, nextCurrency)
      );
      return;
    }

    const seq = ++fxSequenceRef.current;
    setIsRecalculatingFx(true);

    const updates = new Map<
      string,
      {
        convertedTotal: number | null;
        exchangeRate: number | null;
        exchangeRateDate: string | null;
      }
    >();

    await Promise.all(
      convertible.map(async (receipt) => {
        try {
          const result = await convertCurrency(
            receipt.total.value as number,
            receipt.currency.value as string,
            nextCurrency,
            receipt.date.value
          );
          updates.set(receipt.id, {
            convertedTotal: result.convertedAmount,
            exchangeRate: result.rate,
            exchangeRateDate: result.rateDate,
          });
        } catch {
          updates.set(receipt.id, {
            convertedTotal: null,
            exchangeRate: null,
            exchangeRateDate: null,
          });
        }
      })
    );

    if (fxSequenceRef.current !== seq) return;

    setReceipts((prev) => {
      const updated = prev.map((r) => {
        const fx = updates.get(r.id);
        return fx ? { ...r, ...fx } : r;
      });
      return evaluateReceiptFlags(
        updated,
        policyRulesRef.current,
        nextCurrency
      );
    });
    setIsRecalculatingFx(false);
  };

  const handleTargetCurrencyChange = (nextCurrency: SupportedCurrency) => {
    setTargetCurrency(nextCurrency);
    targetCurrencyRef.current = nextCurrency;
    void recalculateAllReceiptsForCurrency(nextCurrency);
  };

  const handlePolicyChange = (updater: (prev: PolicyRule) => PolicyRule) => {
    const nextPolicy = updater(policyRulesRef.current);
    policyRulesRef.current = nextPolicy;
    setPolicyRules(nextPolicy);
    setReceipts((prev) =>
      evaluateReceiptFlags(prev, nextPolicy, targetCurrencyRef.current)
    );
  };

  const handleAddParticipant = (name: string) => {
    const cleaned = name.trim();
    if (!cleaned || cleaned === "Unassigned") return;
    setParticipants((prev) =>
      prev.some((p) => p.toLowerCase() === cleaned.toLowerCase())
        ? prev
        : [...prev, cleaned]
    );
  };

  const handleRemoveParticipant = (name: string) => {
    setParticipants((prev) => {
      const next = prev.filter((p) => p !== name);
      return next.length > 0 ? next : ["Me"];
    });
  };

  const handleAssignPayer = (receiptId: string, paidBy: string) => {
    setReceipts((prev) =>
      prev.map((r) => (r.id === receiptId ? { ...r, paidBy } : r))
    );
  };

  const extractPreparedReceipt = async (prepared: {
    id: string;
    fileName: string;
    fileType: string;
    fileDataUrl: string;
  }) => {
    try {
      const payload = await fetchExtractWithRetry({
        fileDataUrl: prepared.fileDataUrl,
        fileName: prepared.fileName,
        fileType: prepared.fileType,
      });

      let convertedTotal: number | null = null;
      let exchangeRate: number | null = null;
      let exchangeRateDate: string | null = null;
      let fxNote: string | undefined;

      if (payload.total.value !== null && payload.currency.value) {
        try {
          const conversion = await convertCurrency(
            payload.total.value,
            payload.currency.value,
            targetCurrencyRef.current,
            payload.date.value
          );
          convertedTotal = conversion.convertedAmount;
          exchangeRate = conversion.rate;
          exchangeRateDate = conversion.rateDate;
        } catch (fxError: unknown) {
          fxNote =
            fxError instanceof Error
              ? fxError.message
              : "Currency conversion unavailable for this currency.";
        }
      }

      setReceipts((prev) => {
        const merged = prev.map((item) =>
          item.id === prepared.id
            ? {
                ...item,
                status: "ready" as const,
                isUnreadable: payload.isUnreadable,
                merchant: payload.merchant,
                date: payload.date,
                total: payload.total,
                tax: payload.tax,
                currency: payload.currency,
                category: payload.category,
                language: payload.language,
                lineItems: payload.lineItems,
                containsAlcohol: payload.containsAlcohol,
                convertedTotal,
                exchangeRate,
                exchangeRateDate,
                notes: fxNote,
              }
            : item
        );
        return evaluateReceiptFlags(
          merged,
          policyRulesRef.current,
          targetCurrencyRef.current
        );
      });
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : "Unexpected error during extraction.";
      setReceipts((prev) =>
        prev.map((item) =>
          item.id === prepared.id
            ? {
                ...item,
                status: "error",
                notes: errorMessage,
              }
            : item
        )
      );
    }
  };

  const handleFilesSelected = async (files: File[]) => {
    setActionNotice(null);

    const preparedQueue: {
      id: string;
      fileName: string;
      fileType: string;
      fileDataUrl: string;
    }[] = [];
    const newReceipts: Receipt[] = [];

    for (const file of files) {
      const mimeType = getSupportedMimeType(file);
      if (!mimeType) continue;

      const id = generateReceiptId();
      try {
        const [fileHash, fileDataUrl] = await Promise.all([
          computeFileHash(file),
          readFileAsDataUrl(file),
        ]);
        newReceipts.push(
          createProcessingReceipt({
            id,
            fileName: file.name,
            fileHash,
            fileType: mimeType,
            fileDataUrl,
          })
        );
        preparedQueue.push({
          id,
          fileName: file.name,
          fileType: mimeType,
          fileDataUrl,
        });
      } catch (error: unknown) {
        newReceipts.push({
          ...createProcessingReceipt({
            id,
            fileName: file.name,
            fileHash: "",
            fileType: mimeType,
            fileDataUrl: "",
          }),
          status: "error",
          notes:
            error instanceof Error
              ? error.message
              : "Failed to read uploaded file.",
        });
      }
    }

    if (newReceipts.length > 0) {
      setReceipts((prev) => [...newReceipts, ...prev]);
    }

    // Controlled concurrency worker pool (2 at a time) to avoid Gemini burst 429s
    let cursor = 0;
    const workerCount = Math.min(
      MAX_CONCURRENT_EXTRACTIONS,
      preparedQueue.length
    );

    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (cursor < preparedQueue.length) {
          const item = preparedQueue[cursor];
          cursor += 1;
          await extractPreparedReceipt(item);
        }
      })
    );
  };

  const handleLoadDemoPack = async () => {
    if (isLoadingDemoPack) return;
    setActiveTab("receipts");
    setActionNotice(null);
    setIsLoadingDemoPack(true);

    try {
      const files = await Promise.all(
        DEMO_SAMPLE_FILES.map(async (fileName) => {
          const response = await fetch(`/sample-receipts/${fileName}`);
          if (!response.ok) {
            throw new Error(
              `Failed to load sample receipt "${fileName}" (HTTP ${response.status}).`
            );
          }
          const blob = await response.blob();
          return new File([blob], fileName, { type: "application/pdf" });
        })
      );

      await handleFilesSelected(files);
    } catch (error: unknown) {
      setActionNotice(
        error instanceof Error
          ? error.message
          : "Failed to load the demo receipt pack."
      );
    } finally {
      setIsLoadingDemoPack(false);
    }
  };

  const handleSaveInspectedReceipt = async (
    updatedReceipt: Receipt,
    needsFxRecalc: boolean
  ) => {
    let finalReceipt = updatedReceipt;

    if (needsFxRecalc) {
      if (
        updatedReceipt.total.value !== null &&
        updatedReceipt.currency.value
      ) {
        try {
          const fx = await convertCurrency(
            updatedReceipt.total.value,
            updatedReceipt.currency.value,
            targetCurrencyRef.current,
            updatedReceipt.date.value
          );
          finalReceipt = {
            ...updatedReceipt,
            convertedTotal: fx.convertedAmount,
            exchangeRate: fx.rate,
            exchangeRateDate: fx.rateDate,
          };
        } catch {
          finalReceipt = {
            ...updatedReceipt,
            convertedTotal: null,
            exchangeRate: null,
            exchangeRateDate: null,
          };
        }
      } else {
        finalReceipt = {
          ...updatedReceipt,
          convertedTotal: null,
          exchangeRate: null,
          exchangeRateDate: null,
        };
      }
    }

    if (finalReceipt.paidBy && finalReceipt.paidBy !== "Unassigned") {
      handleAddParticipant(finalReceipt.paidBy);
    }

    setReceipts((prev) => {
      const next = prev.map((r) =>
        r.id === finalReceipt.id ? finalReceipt : r
      );
      return evaluateReceiptFlags(
        next,
        policyRulesRef.current,
        targetCurrencyRef.current
      );
    });
  };

  const handleRemoveReceipt = (id: string) => {
    setReceipts((prev) => {
      const remaining = prev.filter((r) => r.id !== id);
      return evaluateReceiptFlags(
        remaining,
        policyRulesRef.current,
        targetCurrencyRef.current
      );
    });
    if (inspectedReceiptId === id) {
      setInspectedReceiptId(null);
    }
  };

  const handleClearAllReceipts = () => {
    setReceipts([]);
    setInspectedReceiptId(null);
    setActionNotice(null);
  };

  const inspectedReceipt = useMemo(
    () => receipts.find((r) => r.id === inspectedReceiptId) ?? null,
    [receipts, inspectedReceiptId]
  );

  const processingCount = useMemo(
    () => receipts.filter((r) => r.status === "processing").length,
    [receipts]
  );

  const readyCount = useMemo(
    () => receipts.filter((r) => r.status === "ready").length,
    [receipts]
  );

  const totalSpend = useMemo(() => {
    const sum = receipts.reduce(
      (acc, r) => acc + (r.status === "ready" ? r.convertedTotal ?? 0 : 0),
      0
    );
    return Math.round(sum * 100) / 100;
  }, [receipts]);

  const flaggedCount = useMemo(
    () => receipts.filter((r) => r.flags.length > 0).length,
    [receipts]
  );

  const policyViolationReceiptCount = useMemo(
    () =>
      receipts.filter((r) =>
        r.flags.some((f) => f.type === "policy_violation")
      ).length,
    [receipts]
  );

  const currenciesDetected = useMemo(() => {
    const set = new Set<string>();
    receipts.forEach((r) => {
      if (r.currency.value) {
        set.add(r.currency.value.toUpperCase());
      }
    });
    return Array.from(set).sort();
  }, [receipts]);

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      {/* Top SaaS Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between gap-4 px-4 sm:px-6">
          {/* Brand Logo */}
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-xs">
              <ScanLine className="h-5 w-5" />
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-slate-900">
                  LedgerLens
                </span>
                <span className="hidden rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 sm:inline-block">
                  AI Expense Hub
                </span>
              </div>
              <span className="hidden text-xs text-slate-500 md:inline">
                Multi-currency receipt intelligence
              </span>
            </div>
          </div>

          {/* Right Header Controls */}
          <div className="flex items-center gap-2 sm:gap-2.5">
            {/* Target Currency Selector */}
            <label className="relative flex items-center">
              <span className="sr-only">Target Currency</span>
              <Globe className="pointer-events-none absolute left-2.5 h-4 w-4 text-slate-500" />
              <select
                aria-label="Target Currency"
                value={targetCurrency}
                onChange={(e) =>
                  handleTargetCurrencyChange(
                    e.target.value as SupportedCurrency
                  )
                }
                className="h-9 cursor-pointer rounded-lg border border-slate-300 bg-white pl-8 pr-3 text-sm font-medium text-slate-800 shadow-2xs transition hover:border-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              >
                {CURRENCIES.map((currency) => (
                  <option key={currency.code} value={currency.code}>
                    {currency.label}
                  </option>
                ))}
              </select>
            </label>

            {/* Load Demo Pack */}
            <button
              type="button"
              onClick={() => void handleLoadDemoPack()}
              disabled={isLoadingDemoPack || processingCount > 0}
              className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-sm font-medium text-emerald-800 transition hover:border-emerald-300 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isLoadingDemoPack ? (
                <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
              ) : (
                <Sparkles className="h-4 w-4 text-emerald-600" />
              )}
              <span className="hidden sm:inline">
                {isLoadingDemoPack ? "Loading Demo..." : "Load Demo Pack"}
              </span>
            </button>

            {/* Export CSV */}
            <button
              type="button"
              onClick={handleExportCSV}
              className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50 hover:text-slate-900"
            >
              <FileSpreadsheet className="h-4 w-4 text-slate-500" />
              <span className="hidden md:inline">Export CSV</span>
            </button>

            {/* Export PDF */}
            <button
              type="button"
              onClick={handleExportPDF}
              className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3 text-sm font-medium text-white shadow-2xs transition hover:bg-slate-800"
            >
              <Download className="h-4 w-4" />
              <span className="hidden md:inline">Export PDF</span>
            </button>

            {/* Ask AI Drawer Toggle */}
            <button
              type="button"
              onClick={() => setIsAiDrawerOpen((open) => !open)}
              aria-expanded={isAiDrawerOpen}
              className={`inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-sm font-medium transition ${
                isAiDrawerOpen
                  ? "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700"
                  : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
              }`}
            >
              {isAiDrawerOpen ? (
                <PanelRightClose className="h-4 w-4" />
              ) : (
                <PanelRightOpen className="h-4 w-4 text-emerald-600" />
              )}
              <span>Ask AI</span>
            </button>
          </div>
        </div>

        {/* 4-Tab Workspace Navigation */}
        <div className="border-t border-slate-100 bg-white">
          <div className="mx-auto flex max-w-[1600px] items-center justify-between px-4 sm:px-6">
            <nav
              aria-label="Workspace sections"
              className="-mb-px flex items-center gap-1 overflow-x-auto"
            >
              {TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex cursor-pointer items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium transition ${
                      isActive
                        ? "border-emerald-600 text-emerald-700"
                        : "border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900"
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 ${
                        isActive ? "text-emerald-600" : "text-slate-400"
                      }`}
                    />
                    <span>{tab.label}</span>
                    {tab.id === "receipts" && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                          isActive
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {receipts.length}
                      </span>
                    )}
                    {tab.id === "policy" && policyViolationReceiptCount > 0 && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                        {policyViolationReceiptCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="hidden items-center gap-2 text-xs font-medium text-slate-500 lg:flex">
              <span>Reporting Currency:</span>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono font-semibold text-slate-800">
                {targetCurrency}
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Workspace + Collapsible Ask AI Drawer */}
      <div className="mx-auto flex w-full max-w-[1600px] flex-1 min-h-0">
        {/* Primary Content Column */}
        <main className="min-w-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
          {actionNotice && (
            <div className="mb-6 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
              <span>{actionNotice}</span>
              <button
                type="button"
                onClick={() => setActionNotice(null)}
                className="cursor-pointer text-xs font-semibold text-emerald-700 hover:text-emerald-900"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* KPI Summary Bar */}
          <section
            aria-label="Expense summary"
            className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Total Spend ({targetCurrency})
              </p>
              <p className="mt-2 font-mono text-2xl font-bold text-slate-900">
                {currencySymbol}
                {totalSpend.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Historical FX via Frankfurter API
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Receipt Count
              </p>
              <p className="mt-2 font-mono text-2xl font-bold text-slate-900">
                {receipts.length}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {processingCount > 0
                  ? `${readyCount} ready • ${processingCount} processing`
                  : `${readyCount} extracted & verified`}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Flagged Count
              </p>
              <div className="mt-2 flex items-center gap-2">
                <p
                  className={`font-mono text-2xl font-bold ${
                    flaggedCount > 0 ? "text-rose-600" : "text-slate-900"
                  }`}
                >
                  {flaggedCount}
                </p>
                {flaggedCount > 0 ? (
                  <AlertTriangle className="h-5 w-5 text-amber-500" />
                ) : (
                  readyCount > 0 && (
                    <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                  )
                )}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {flaggedCount > 0
                  ? `${policyViolationReceiptCount} with policy alerts`
                  : "Duplicates, math & policy checks"}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Currencies Detected
              </p>
              <p className="mt-2 font-mono text-2xl font-bold text-emerald-700">
                {currenciesDetected.length}
              </p>
              <p
                className="mt-1 truncate text-xs text-slate-500"
                title={currenciesDetected.join(", ") || "None yet"}
              >
                {currenciesDetected.length > 0
                  ? currenciesDetected.join(" • ")
                  : "Upload receipts to detect"}
              </p>
            </div>
          </section>

          {/* Active Workspace Tab Panel */}
          {activeTab === "receipts" && (
            <section className="space-y-6">
              <ReceiptUploadZone
                targetCurrency={targetCurrency}
                processingCount={processingCount}
                isLoadingDemoPack={isLoadingDemoPack}
                onFilesSelected={(files) => {
                  void handleFilesSelected(files);
                }}
                onDemoPackClick={() => {
                  void handleLoadDemoPack();
                }}
              />

              <ReceiptsTable
                receipts={receipts}
                targetCurrency={targetCurrency}
                currencySymbol={currencySymbol}
                isRecalculatingFx={isRecalculatingFx}
                onInspectReceipt={(r) => setInspectedReceiptId(r.id)}
                onRemoveReceipt={handleRemoveReceipt}
                onClearAll={handleClearAllReceipts}
              />
            </section>
          )}

          {activeTab === "analytics" && (
            <AnalyticsTab
              receipts={receipts}
              targetCurrency={targetCurrency}
              currencySymbol={currencySymbol}
            />
          )}

          {activeTab === "split" && (
            <SplitCostsTab
              receipts={receipts}
              participants={participants}
              targetCurrency={targetCurrency}
              currencySymbol={currencySymbol}
              onAddParticipant={handleAddParticipant}
              onRemoveParticipant={handleRemoveParticipant}
              onAssignPayer={handleAssignPayer}
            />
          )}

          {activeTab === "policy" && (
            <section className="max-w-2xl space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-2xs">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Live Automated Policy Guardrails
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Changes immediately re-evaluate all receipts in{" "}
                    <span className="font-semibold text-slate-700">
                      {targetCurrency}
                    </span>{" "}
                    and persist automatically.
                  </p>
                </div>

                {policyViolationReceiptCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => setActiveTab("receipts")}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 transition hover:bg-amber-100"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {policyViolationReceiptCount}{" "}
                    {policyViolationReceiptCount === 1
                      ? "receipt flagged"
                      : "receipts flagged"}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    All receipts compliant
                  </span>
                )}
              </div>

              <div className="space-y-5">
                <div>
                  <label
                    htmlFor="max-meal"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Max Meal Amount ({targetCurrency})
                  </label>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Leave blank to disable meal limits.
                  </p>
                  <input
                    id="max-meal"
                    type="number"
                    min={0}
                    step="1"
                    value={policyRules.maxMealAmount ?? ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      handlePolicyChange((prev) => ({
                        ...prev,
                        maxMealAmount: val === "" ? null : Number(val),
                      }));
                    }}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="max-single"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Max Single Expense ({targetCurrency})
                  </label>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Leave blank to disable the single-expense ceiling.
                  </p>
                  <input
                    id="max-single"
                    type="number"
                    min={0}
                    step="1"
                    value={policyRules.maxSingleExpense ?? ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      handlePolicyChange((prev) => ({
                        ...prev,
                        maxSingleExpense: val === "" ? null : Number(val),
                      }));
                    }}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>

                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <div>
                    <span className="block text-sm font-medium text-slate-900">
                      Block Alcohol Line Items
                    </span>
                    <span className="block text-xs text-slate-500">
                      Flag receipts containing beer, wine, whiskey, vodka,
                      cocktails, liquor, champagne, or bar charges
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={policyRules.blockAlcohol}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      handlePolicyChange((prev) => ({
                        ...prev,
                        blockAlcohol: checked,
                      }));
                    }}
                    className="h-4 w-4 accent-emerald-600"
                  />
                </label>
              </div>
            </section>
          )}
        </main>

        {/* Collapsible Right-Hand Ask AI Chat Drawer */}
        {isAiDrawerOpen && (
          <ChatDrawer
            receipts={receipts}
            targetCurrency={targetCurrency}
            currencySymbol={currencySymbol}
            onClose={() => setIsAiDrawerOpen(false)}
            onInspectReceipt={(id) => setInspectedReceiptId(id)}
          />
        )}
      </div>

      {/* Split-View Receipt Inspector Modal */}
      {inspectedReceipt && (
        <ReceiptInspector
          key={inspectedReceipt.id}
          receipt={inspectedReceipt}
          targetCurrency={targetCurrency}
          currencySymbol={currencySymbol}
          onClose={() => setInspectedReceiptId(null)}
          onSave={handleSaveInspectedReceipt}
          onDelete={handleRemoveReceipt}
        />
      )}
    </div>
  );
}

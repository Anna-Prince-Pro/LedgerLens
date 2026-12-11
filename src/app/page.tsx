"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Bot,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Globe,
  PanelRightClose,
  PanelRightOpen,
  ReceiptText,
  ScanLine,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import type {
  ChatMessage,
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
import { ReceiptUploadZone } from "@/components/ReceiptUploadZone";
import { ReceiptsTable } from "@/components/ReceiptsTable";
import { ReceiptInspector } from "@/components/ReceiptInspector";

const STORAGE_KEYS = {
  receipts: "ledgerlens:receipts:v1",
  targetCurrency: "ledgerlens:targetCurrency:v1",
  policyRules: "ledgerlens:policyRules:v1",
} as const;

const DEFAULT_POLICY_RULES: PolicyRule = {
  maxMealAmount: 75,
  blockAlcohol: true,
  maxSingleExpense: 500,
};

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

const SUGGESTED_PROMPTS = [
  "Summarize total spend by category",
  "List any policy violations or flags",
  "Who owes whom in the trip split?",
];

const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: "welcome-1",
    role: "assistant",
    content:
      "Welcome to LedgerLens AI. Upload receipts or load the demo pack to ask questions about totals, multi-currency conversions, policy flags, and cost splits.",
  },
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
  const [inspectedReceiptId, setInspectedReceiptId] = useState<string | null>(
    null
  );
  const [isRecalculatingFx, setIsRecalculatingFx] = useState<boolean>(false);
  const [policyRules, setPolicyRules] =
    useState<PolicyRule>(DEFAULT_POLICY_RULES);
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [chatInput, setChatInput] = useState<string>("");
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

  const currencySymbol =
    CURRENCIES.find((c) => c.code === targetCurrency)?.symbol ?? "$";

  const triggerPlaceholderAction = (label: string) => {
    setActionNotice(`${label} will be wired in the next step.`);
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

  const processSingleFile = async (file: File) => {
    const mimeType = getSupportedMimeType(file);
    if (!mimeType) return;

    const id = generateReceiptId();
    let fileHash = "";
    let fileDataUrl = "";

    try {
      [fileHash, fileDataUrl] = await Promise.all([
        computeFileHash(file),
        readFileAsDataUrl(file),
      ]);
    } catch (error: unknown) {
      const failedReceipt = createProcessingReceipt({
        id,
        fileName: file.name,
        fileHash: "",
        fileType: mimeType,
        fileDataUrl: "",
      });
      setReceipts((prev) => [
        {
          ...failedReceipt,
          status: "error",
          notes:
            error instanceof Error
              ? error.message
              : "Failed to read uploaded file.",
        },
        ...prev,
      ]);
      return;
    }

    const placeholder = createProcessingReceipt({
      id,
      fileName: file.name,
      fileHash,
      fileType: mimeType,
      fileDataUrl,
    });

    setReceipts((prev) => [placeholder, ...prev]);

    try {
      const extractRes = await fetch("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileDataUrl,
          fileName: file.name,
          fileType: mimeType,
        }),
      });

      const payload = (await extractRes.json()) as ExtractionResponse & {
        error?: string;
      };

      if (!extractRes.ok) {
        throw new Error(
          payload.error || `Extraction failed (HTTP ${extractRes.status}).`
        );
      }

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
          item.id === id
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
          item.id === id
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

  const handleFilesSelected = (files: File[]) => {
    setActionNotice(null);
    files.forEach((file) => {
      void processSingleFile(file);
    });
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
  };

  const handleSendMessage = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: trimmed,
    };
    const replyMessage: ChatMessage = {
      id: `assistant-${Date.now() + 1}`,
      role: "assistant",
      content: `AI expense querying is ready to connect to Gemini. Currently tracking ${receipts.length} receipt(s) in ${targetCurrency}.`,
    };

    setMessages((prev) => [...prev, userMessage, replyMessage]);
    setChatInput("");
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
              onClick={() => triggerPlaceholderAction("Load Demo Pack")}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-sm font-medium text-emerald-800 transition hover:border-emerald-300 hover:bg-emerald-100"
            >
              <Sparkles className="h-4 w-4 text-emerald-600" />
              <span className="hidden sm:inline">Load Demo Pack</span>
            </button>

            {/* Export CSV */}
            <button
              type="button"
              onClick={() => triggerPlaceholderAction("Export CSV")}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50 hover:text-slate-900"
            >
              <FileSpreadsheet className="h-4 w-4 text-slate-500" />
              <span className="hidden md:inline">Export CSV</span>
            </button>

            {/* Export PDF */}
            <button
              type="button"
              onClick={() => triggerPlaceholderAction("Export PDF")}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-sm font-medium text-white shadow-2xs transition hover:bg-slate-800"
            >
              <Download className="h-4 w-4" />
              <span className="hidden md:inline">Export PDF</span>
            </button>

            {/* Ask AI Drawer Toggle */}
            <button
              type="button"
              onClick={() => setIsAiDrawerOpen((open) => !open)}
              aria-expanded={isAiDrawerOpen}
              className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition ${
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
        <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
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
                onFilesSelected={handleFilesSelected}
                onDemoPackClick={() =>
                  triggerPlaceholderAction("Load Demo Pack")
                }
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
            <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-2xs">
                <h2 className="text-base font-semibold text-slate-900">
                  Spend by Category ({targetCurrency})
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Visual breakdown across Meals, Travel, Lodging, and Supplies
                </p>
                <div className="mt-6 flex h-64 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-center">
                  <BarChart3 className="h-8 w-8 text-slate-300" />
                  <p className="mt-2 text-sm font-medium text-slate-600">
                    Charts will render once analytics are wired
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-2xs">
                <h2 className="text-base font-semibold text-slate-900">
                  Currency &amp; Tax Breakdown
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Original currencies, applied FX rates, and recoverable tax
                </p>
                <div className="mt-6 flex h-64 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-center">
                  <Globe className="h-8 w-8 text-slate-300" />
                  <p className="mt-2 text-sm font-medium text-slate-600">
                    FX insights will appear here
                  </p>
                </div>
              </div>
            </section>
          )}

          {activeTab === "split" && (
            <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Shared Cost Split &amp; Settlements
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Automatically calculate net balances and minimal transfers
                    in {targetCurrency}
                  </p>
                </div>
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                  Zero-friction settlements
                </span>
              </div>
              <div className="mt-6 flex h-64 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-center">
                <Users className="h-8 w-8 text-slate-300" />
                <p className="mt-2 text-sm font-medium text-slate-600">
                  Assign payers on receipts to generate a settlement plan
                </p>
              </div>
            </section>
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
          <aside
            aria-label="Ask AI chat drawer"
            className="flex w-full max-w-sm shrink-0 flex-col border-l border-slate-200 bg-white lg:w-96"
          >
            {/* Drawer Header */}
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                  <Bot className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Ask AI
                    </h2>
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  </div>
                  <p className="text-xs text-slate-500">
                    Grounded in your receipts
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAiDrawerOpen(false)}
                aria-label="Collapse Ask AI drawer"
                className="cursor-pointer rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <PanelRightClose className="h-4 w-4" />
              </button>
            </div>

            {/* Messages Thread */}
            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${
                    msg.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                      msg.role === "user"
                        ? "bg-slate-900 text-white"
                        : "border border-slate-200 bg-slate-50 text-slate-800"
                    }`}
                  >
                    {msg.content}
                  </div>
                </div>
              ))}

              {/* Quick Prompts */}
              <div className="pt-2">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Suggested questions
                </p>
                <div className="flex flex-col gap-1.5">
                  {SUGGESTED_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => setChatInput(prompt)}
                      className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50/50 hover:text-emerald-900"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Chat Input */}
            <form
              onSubmit={handleSendMessage}
              className="border-t border-slate-200 p-3"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask about receipts, FX, or splits..."
                  className="h-10 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
                <button
                  type="submit"
                  aria-label="Send message"
                  className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-emerald-600 text-white transition hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </form>
          </aside>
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

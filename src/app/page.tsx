"use client";

import { FormEvent, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Bot,
  Download,
  FileSpreadsheet,
  FileText,
  Globe,
  PanelRightClose,
  PanelRightOpen,
  ReceiptText,
  ScanLine,
  Send,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  Users,
} from "lucide-react";
import type {
  ChatMessage,
  PolicyRule,
  Receipt,
  SupportedCurrency,
  WorkspaceTab,
} from "@/types/expense";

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

export default function Home() {
  const [targetCurrency, setTargetCurrency] =
    useState<SupportedCurrency>("USD");
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("receipts");
  const [isAiDrawerOpen, setIsAiDrawerOpen] = useState<boolean>(true);
  const [receipts] = useState<Receipt[]>([]);
  const [policyRules, setPolicyRules] = useState<PolicyRule>({
    maxMealAmount: 75,
    blockAlcohol: true,
    maxSingleExpense: 500,
  });
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [chatInput, setChatInput] = useState<string>("");
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const currencySymbol =
    CURRENCIES.find((c) => c.code === targetCurrency)?.symbol ?? "$";

  const triggerPlaceholderAction = (label: string) => {
    setActionNotice(`${label} will be wired in the next step.`);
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

  const totalSpend = receipts.reduce(
    (sum, r) => sum + (r.convertedTotal ?? 0),
    0
  );
  const flaggedCount = receipts.filter((r) => r.flags.length > 0).length;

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
                  setTargetCurrency(e.target.value as SupportedCurrency)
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

          {/* KPI Summary Strip */}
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
                {totalSpend.toFixed(2)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Normalized via live FX rates
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Receipts Processed
              </p>
              <p className="mt-2 font-mono text-2xl font-bold text-slate-900">
                {receipts.length}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Images &amp; PDFs extracted
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Flags &amp; Audits
              </p>
              <div className="mt-2 flex items-center gap-2">
                <p className="font-mono text-2xl font-bold text-slate-900">
                  {flaggedCount}
                </p>
                {flaggedCount > 0 && (
                  <AlertTriangle className="h-5 w-5 text-amber-500" />
                )}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Duplicates, math &amp; policy checks
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Policy Guardrails
              </p>
              <p className="mt-2 text-2xl font-bold text-emerald-700">Active</p>
              <p className="mt-1 text-xs text-slate-500">
                Meal cap {currencySymbol}
                {policyRules.maxMealAmount ?? "—"} &bull;{" "}
                {policyRules.blockAlcohol ? "No alcohol" : "Alcohol allowed"}
              </p>
            </div>
          </section>

          {/* Active Workspace Tab Panel */}
          {activeTab === "receipts" && (
            <section className="space-y-6">
              {/* Upload Dropzone Shell */}
              <div className="rounded-xl border-2 border-dashed border-slate-300 bg-white p-8 text-center transition hover:border-emerald-400 hover:bg-emerald-50/30">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                  <UploadCloud className="h-6 w-6" />
                </div>
                <h2 className="mt-4 text-base font-semibold text-slate-900">
                  Upload multi-currency receipts
                </h2>
                <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
                  Drop receipt photos or PDF invoices in any language.
                  LedgerLens extracts line items, verifies totals, flags
                  duplicates, and converts to{" "}
                  <span className="font-semibold text-slate-900">
                    {targetCurrency}
                  </span>
                  .
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => triggerPlaceholderAction("File Upload")}
                    className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white shadow-2xs transition hover:bg-emerald-700"
                  >
                    <UploadCloud className="h-4 w-4" />
                    Select Files
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerPlaceholderAction("Load Demo Pack")}
                    className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                  >
                    <Sparkles className="h-4 w-4 text-emerald-600" />
                    Try Demo Pack
                  </button>
                </div>
              </div>

              {/* Receipts Ledger Table Shell */}
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
                <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Expense Ledger
                    </h3>
                    <p className="text-xs text-slate-500">
                      Confidence-scored fields and automated audit flags
                    </p>
                  </div>
                  <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                    0 items
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-5 py-3">Merchant</th>
                        <th className="px-5 py-3">Date</th>
                        <th className="px-5 py-3">Category</th>
                        <th className="px-5 py-3 text-right">Original</th>
                        <th className="px-5 py-3 text-right">
                          Converted ({targetCurrency})
                        </th>
                        <th className="px-5 py-3">Paid By</th>
                        <th className="px-5 py-3">Audit Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td
                          colSpan={7}
                          className="px-5 py-12 text-center text-sm text-slate-500"
                        >
                          <FileText className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                          No receipts uploaded yet. Drop files above or click{" "}
                          <span className="font-medium text-slate-700">
                            Load Demo Pack
                          </span>{" "}
                          to populate your expense report.
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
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
                    Charts will render once receipts are extracted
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
            <section className="max-w-2xl rounded-xl border border-slate-200 bg-white p-6 shadow-2xs">
              <div className="border-b border-slate-200 pb-4">
                <h2 className="text-base font-semibold text-slate-900">
                  Automated Policy Guardrails
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Receipts exceeding these thresholds are automatically flagged
                  for review in {targetCurrency}.
                </p>
              </div>

              <div className="mt-6 space-y-5">
                <div>
                  <label
                    htmlFor="max-meal"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Max Meal Amount ({targetCurrency})
                  </label>
                  <input
                    id="max-meal"
                    type="number"
                    min={0}
                    value={policyRules.maxMealAmount ?? ""}
                    onChange={(e) =>
                      setPolicyRules((prev) => ({
                        ...prev,
                        maxMealAmount:
                          e.target.value === "" ? null : Number(e.target.value),
                      }))
                    }
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="max-single"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Max Single Expense ({targetCurrency})
                  </label>
                  <input
                    id="max-single"
                    type="number"
                    min={0}
                    value={policyRules.maxSingleExpense ?? ""}
                    onChange={(e) =>
                      setPolicyRules((prev) => ({
                        ...prev,
                        maxSingleExpense:
                          e.target.value === "" ? null : Number(e.target.value),
                      }))
                    }
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>

                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <div>
                    <span className="block text-sm font-medium text-slate-900">
                      Block Alcohol Line Items
                    </span>
                    <span className="block text-xs text-slate-500">
                      Flag receipts containing beer, wine, cocktails, or spirits
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={policyRules.blockAlcohol}
                    onChange={(e) =>
                      setPolicyRules((prev) => ({
                        ...prev,
                        blockAlcohol: e.target.checked,
                      }))
                    }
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
    </div>
  );
}

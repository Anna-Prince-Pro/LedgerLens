"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import {
  Bot,
  FileText,
  Loader2,
  PanelRightClose,
  Send,
  Trash2,
} from "lucide-react";
import type {
  ChatMessage,
  Receipt,
  SupportedCurrency,
} from "@/types/expense";

interface ChatDrawerProps {
  receipts: Receipt[];
  targetCurrency: SupportedCurrency;
  currencySymbol: string;
  onClose: () => void;
  onInspectReceipt: (receiptId: string) => void;
}

const SUGGESTED_PROMPTS = [
  "How much did we spend on Meals?",
  "Which receipts have flags or issues?",
  "Summarize spending by currency",
];

const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: "welcome-1",
    role: "assistant",
    content:
      "Ask me anything about your expenses—category totals, policy flags, multi-currency breakdowns, or who paid for what. Click any citation pill to inspect the source receipt.",
  },
];

function buildLightweightReceiptSummaries(receipts: Receipt[]) {
  return receipts
    .filter((r) => r.status === "ready")
    .map((r) => ({
      id: r.id,
      fileName: r.fileName,
      merchant: r.merchant.value,
      date: r.date.value,
      category: r.category.value,
      originalTotal: r.total.value,
      originalCurrency: r.currency.value,
      tax: r.tax.value,
      convertedTotal: r.convertedTotal,
      exchangeRate: r.exchangeRate,
      exchangeRateDate: r.exchangeRateDate,
      paidBy: r.paidBy,
      language: r.language,
      isUnreadable: r.isUnreadable,
      lineItems: r.lineItems,
      flags: r.flags,
      notes: r.notes,
    }));
}

let messageCounter = 0;

function createMessageId(prefix: string): string {
  messageCounter += 1;
  return `${prefix}-${messageCounter}`;
}

export function ChatDrawer({
  receipts,
  targetCurrency,
  currencySymbol,
  onClose,
  onInspectReceipt,
}: ChatDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  const receiptMap = new Map(receipts.map((r) => [r.id, r]));

  const sendQuestion = async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (!question || isLoading) return;

    const userMsg: ChatMessage = {
      id: createMessageId("user"),
      role: "user",
      content: question,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setIsLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question,
          targetCurrency,
          receipts: buildLightweightReceiptSummaries(receipts),
        }),
      });

      const data = (await res.json()) as {
        answer?: string;
        citedReceiptIds?: string[];
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || `Chat error (HTTP ${res.status}).`);
      }

      const assistantMsg: ChatMessage = {
        id: createMessageId("assistant"),
        role: "assistant",
        content:
          data.answer ||
          "I couldn't generate an answer from the available receipts.",
        citedReceiptIds: Array.isArray(data.citedReceiptIds)
          ? data.citedReceiptIds
          : [],
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (error: unknown) {
      const errMsg: ChatMessage = {
        id: createMessageId("error"),
        role: "assistant",
        content:
          error instanceof Error
            ? `Error: ${error.message}`
            : "Something went wrong contacting the AI assistant.",
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendQuestion(input);
  };

  return (
    <aside
      aria-label="Ask AI chat drawer"
      className="flex w-full max-w-sm shrink-0 flex-col border-l border-slate-200 bg-white lg:sticky lg:top-[110px] lg:h-[calc(100vh-110px)] lg:w-96"
    >
      {/* Drawer Header */}
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm font-semibold text-slate-900">Ask AI</h2>
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
            </div>
            <p className="text-xs text-slate-500">
              Grounded Q&amp;A with citations ({targetCurrency})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {messages.length > 1 && (
            <button
              type="button"
              onClick={() => setMessages(INITIAL_MESSAGES)}
              aria-label="Clear chat history"
              title="Clear chat"
              className="cursor-pointer rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Collapse Ask AI drawer"
            className="cursor-pointer rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <PanelRightClose className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Messages Thread */}
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {messages.map((msg) => {
          const validCitations = (msg.citedReceiptIds ?? [])
            .map((id) => receiptMap.get(id))
            .filter((r): r is Receipt => Boolean(r));

          return (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.role === "user" ? "items-end" : "items-start"
              }`}
            >
              <div
                className={`max-w-[90%] whitespace-pre-wrap rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                  msg.role === "user"
                    ? "bg-slate-900 text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-800"
                }`}
              >
                {msg.content}
              </div>

              {/* Clickable Citation Pills */}
              {msg.role === "assistant" && validCitations.length > 0 && (
                <div className="mt-2 flex max-w-[95%] flex-wrap gap-1.5">
                  {validCitations.map((cited) => {
                    const label = cited.merchant.value || cited.fileName;
                    const amountLabel =
                      cited.convertedTotal !== null
                        ? `${currencySymbol}${cited.convertedTotal.toFixed(2)}`
                        : cited.total.value !== null
                        ? `${cited.currency.value ?? ""} ${cited.total.value.toFixed(
                            2
                          )}`.trim()
                        : null;

                    return (
                      <button
                        key={cited.id}
                        type="button"
                        onClick={() => onInspectReceipt(cited.id)}
                        title={`Inspect ${cited.fileName}`}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 transition hover:border-emerald-400 hover:bg-emerald-100"
                      >
                        <FileText className="h-3 w-3 shrink-0 text-emerald-600" />
                        <span className="max-w-[140px] truncate">{label}</span>
                        {amountLabel && (
                          <span className="font-mono text-emerald-700">
                            &middot; {amountLabel}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {isLoading && (
          <div className="flex items-start">
            <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-600">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
              Analyzing receipts...
            </div>
          </div>
        )}

        {/* Quick Suggested Prompts */}
        <div className="pt-2">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Suggested questions
          </p>
          <div className="flex flex-col gap-1.5">
            {SUGGESTED_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={isLoading}
                onClick={() => void sendQuestion(prompt)}
                className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50/50 hover:text-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>

        <div ref={bottomRef} />
      </div>

      {/* Chat Input */}
      <form onSubmit={handleSubmit} className="border-t border-slate-200 p-3">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={isLoading}
            placeholder="Ask about receipts, FX, or flags..."
            className="h-10 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 disabled:bg-slate-50"
          />
          <button
            type="submit"
            disabled={isLoading || !input.trim()}
            aria-label="Send message"
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-emerald-600 text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </button>
        </div>
      </form>
    </aside>
  );
}

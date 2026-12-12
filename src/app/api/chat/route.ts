import { NextRequest, NextResponse } from "next/server";
import { Type, type Schema } from "@google/genai";
import { generateContentWithFallback } from "@/lib/gemini";

export const maxDuration = 60;

interface ChatReceiptSummary {
  id: string;
  fileName: string;
  merchant: string | null;
  date: string | null;
  category: string | null;
  originalTotal: number | null;
  originalCurrency: string | null;
  tax: number | null;
  convertedTotal: number | null;
  exchangeRate: number | null;
  exchangeRateDate: string | null;
  paidBy: string;
  language: string;
  isUnreadable: boolean;
  lineItems: { description: string; amount: number | null }[];
  flags: { type: string; severity: string; message: string }[];
  notes?: string;
}

interface ChatRequestBody {
  question?: unknown;
  receipts?: unknown;
  targetCurrency?: unknown;
}

const chatResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    answer: {
      type: Type.STRING,
      description:
        "Clear, concise answer grounded exclusively in the provided receipt data. Never invent numbers.",
    },
    citedReceiptIds: {
      type: Type.ARRAY,
      description:
        "Exact receipt id strings from the provided receipts array that were used to compute or support the answer.",
      items: {
        type: Type.STRING,
      },
    },
  },
  required: ["answer", "citedReceiptIds"],
};

const SYSTEM_INSTRUCTION = `You are LedgerLens AI, an accurate, audit-grade expense analyst assistant.
You answer user questions strictly using ONLY the provided receipts JSON data.

CRITICAL RULES:
1. NEVER invent, estimate, or hallucinate any numbers, merchants, dates, categories, exchange rates, or line items not present in the provided receipts data.
2. Use the provided convertedTotal values when reporting totals in the targetCurrency, and mention originalCurrency/originalTotal when relevant.
3. If the provided receipts array is empty or does not contain enough information to answer the question, state that clearly and return an empty citedReceiptIds array.
4. Always populate "citedReceiptIds" with the exact "id" string of EVERY receipt used to compute totals, list flags, or support your answer. Do not invent IDs.
5. Keep answers concise, structured, and easy to read (use short bullet points or clear monetary formatting when helpful).`;

export async function POST(request: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "Missing GEMINI_API_KEY environment variable. Add it to .env.local and restart the server.",
        },
        { status: 500 }
      );
    }

    let body: ChatRequestBody;
    try {
      body = (await request.json()) as ChatRequestBody;
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON payload." },
        { status: 400 }
      );
    }

    const question =
      typeof body.question === "string" ? body.question.trim() : "";
    const targetCurrency =
      typeof body.targetCurrency === "string" && body.targetCurrency.trim()
        ? body.targetCurrency.trim().toUpperCase()
        : "USD";
    const receipts = Array.isArray(body.receipts)
      ? (body.receipts as ChatReceiptSummary[])
      : [];

    if (!question) {
      return NextResponse.json(
        { error: "Question cannot be empty." },
        { status: 400 }
      );
    }

    if (receipts.length === 0) {
      return NextResponse.json({
        answer:
          "There are no processed receipts available yet. Upload receipts or load the demo pack, then ask me about totals, categories, flags, currencies, or cost splits.",
        citedReceiptIds: [],
      });
    }

    const validIds = new Set(
      receipts
        .map((r) => (typeof r?.id === "string" ? r.id : ""))
        .filter(Boolean)
    );

    const contextPayload = JSON.stringify(
      {
        targetCurrency,
        receiptCount: receipts.length,
        receipts,
      },
      null,
      2
    );

    const response = await generateContentWithFallback(apiKey, {
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `RECEIPTS DATA:\n${contextPayload}\n\nUSER QUESTION:\n${question}`,
            },
          ],
        },
      ],
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: "application/json",
        responseSchema: chatResponseSchema,
        temperature: 0,
      },
    });

    const rawText = response.text;
    if (!rawText) {
      return NextResponse.json(
        { error: "Gemini returned an empty answer." },
        { status: 502 }
      );
    }

    let parsed: { answer?: unknown; citedReceiptIds?: unknown };
    try {
      parsed = JSON.parse(rawText) as {
        answer?: unknown;
        citedReceiptIds?: unknown;
      };
    } catch {
      return NextResponse.json(
        { error: "Gemini returned malformed JSON." },
        { status: 502 }
      );
    }

    const answer =
      typeof parsed.answer === "string" && parsed.answer.trim().length > 0
        ? parsed.answer.trim()
        : "I could not determine an answer from the provided receipts.";

    const rawIds = Array.isArray(parsed.citedReceiptIds)
      ? parsed.citedReceiptIds
      : [];
    const citedReceiptIds = Array.from(
      new Set(
        rawIds.filter(
          (id): id is string => typeof id === "string" && validIds.has(id)
        )
      )
    );

    return NextResponse.json({ answer, citedReceiptIds }, { status: 200 });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Unexpected error during AI chat.";
    const status =
      typeof error === "object" &&
      error !== null &&
      "status" in error &&
      typeof (error as { status: unknown }).status === "number"
        ? (error as { status: number }).status
        : 500;

    return NextResponse.json(
      { error: `Chat failed: ${message}` },
      { status: status >= 400 && status < 600 ? status : 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { Type, type Schema } from "@google/genai";
import { generateContentWithFallback } from "@/lib/gemini";
import type {
  ConfidenceLevel,
  ExtractedField,
  ExtractionResponse,
  LineItem,
} from "@/types/expense";

export const maxDuration = 60;

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

const ALLOWED_CATEGORIES = [
  "Meals",
  "Travel",
  "Lodging",
  "Office Supplies",
  "Software",
  "Utilities",
  "Entertainment",
  "Other",
] as const;

const CONFIDENCE_LEVELS: ConfidenceLevel[] = ["high", "medium", "low"];

const confidenceSchema: Schema = {
  type: Type.STRING,
  enum: ["high", "medium", "low"],
  description:
    "Extraction confidence: high (clearly legible), medium (partially obscured or inferred format), low (missing, blurry, or illegible).",
};

const extractionResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    merchant: {
      type: Type.OBJECT,
      properties: {
        value: {
          type: Type.STRING,
          nullable: true,
          description: "Merchant or vendor name exactly as printed, or null if illegible.",
        },
        confidence: confidenceSchema,
      },
      required: ["value", "confidence"],
    },
    date: {
      type: Type.OBJECT,
      properties: {
        value: {
          type: Type.STRING,
          nullable: true,
          description: "Receipt date normalized to YYYY-MM-DD, or null if missing or illegible.",
        },
        confidence: confidenceSchema,
      },
      required: ["value", "confidence"],
    },
    total: {
      type: Type.OBJECT,
      properties: {
        value: {
          type: Type.NUMBER,
          nullable: true,
          description: "Final grand total amount as a number without currency symbols, or null if illegible.",
        },
        confidence: confidenceSchema,
      },
      required: ["value", "confidence"],
    },
    tax: {
      type: Type.OBJECT,
      properties: {
        value: {
          type: Type.NUMBER,
          nullable: true,
          description: "Tax / VAT / GST amount as a number, or null if not listed or illegible.",
        },
        confidence: confidenceSchema,
      },
      required: ["value", "confidence"],
    },
    currency: {
      type: Type.OBJECT,
      properties: {
        value: {
          type: Type.STRING,
          nullable: true,
          description: "3-letter uppercase ISO 4217 currency code (e.g., USD, EUR, INR, JPY, GBP), or null if unknown.",
        },
        confidence: confidenceSchema,
      },
      required: ["value", "confidence"],
    },
    category: {
      type: Type.OBJECT,
      properties: {
        value: {
          type: Type.STRING,
          nullable: true,
          enum: [...ALLOWED_CATEGORIES],
          description: "Expense category from the allowed list, or null if unreadable.",
        },
        confidence: confidenceSchema,
      },
      required: ["value", "confidence"],
    },
    language: {
      type: Type.STRING,
      description: "Detected primary language name on the receipt (e.g., English, Japanese, French, German, Hindi, Spanish, Unknown).",
    },
    lineItems: {
      type: Type.ARRAY,
      description: "Individual purchased line items visible on the receipt.",
      items: {
        type: Type.OBJECT,
        properties: {
          description: {
            type: Type.STRING,
            description: "Item description as printed (translate briefly in parentheses only if helpful, or keep original).",
          },
          amount: {
            type: Type.NUMBER,
            nullable: true,
            description: "Item line price as a number, or null if illegible.",
          },
        },
        required: ["description", "amount"],
      },
    },
    containsAlcohol: {
      type: Type.BOOLEAN,
      description: "True if any line item or text clearly indicates alcoholic beverages (beer, wine, cocktails, spirits, sake, etc.).",
    },
    isUnreadable: {
      type: Type.BOOLEAN,
      description: "True if the document is too blurry, cropped, blank, or not a readable receipt/invoice.",
    },
  },
  required: [
    "merchant",
    "date",
    "total",
    "tax",
    "currency",
    "category",
    "language",
    "lineItems",
    "containsAlcohol",
    "isUnreadable",
  ],
};

const SYSTEM_INSTRUCTION = `You are LedgerLens, a strict, forensic-grade financial receipt and invoice extraction engine.
Your job is to extract structured expense data from receipts and invoices in ANY language.

CRITICAL GUARDRAILS — FOLLOW WITHOUT EXCEPTION:
1. NEVER invent, guess, hallucinate, or fabricate any number, date, merchant name, currency, or line item.
2. If any field is blurry, cropped, cut off, missing, or illegible, you MUST set its "value" to null and its "confidence" to "low".
3. If the image or PDF is too blurry, heavily cropped, blank, corrupted, or not a readable receipt/invoice, set "isUnreadable" to true and return null with "low" confidence for unreadable fields.
4. Return "date.value" strictly in YYYY-MM-DD format. If the year, month, or day is missing or ambiguous, return null with "low" confidence.
5. Return "currency.value" strictly as a 3-letter uppercase ISO 4217 code (e.g., USD, EUR, INR, JPY, GBP, CAD, AUD, CHF). Do not guess if no currency symbol, code, or unambiguous country indicator is visible.
6. Return "total.value" and "tax.value" as pure numeric values (no currency symbols, no commas). Do NOT compute or invent tax if it is not printed on the receipt—set tax.value to null with "low" confidence.
7. Classify "category.value" strictly as one of: Meals, Travel, Lodging, Office Supplies, Software, Utilities, Entertainment, Other (or null if unreadable).
8. Extract visible line items into "lineItems" with { description, amount } (set amount to null if illegible). Do not invent line items.
9. Set "containsAlcohol" to true ONLY if alcoholic beverages (beer, wine, cocktails, liquor, sake, champagne, spirits, etc.) are explicitly present on the receipt; otherwise false.
10. Set "language" to the detected language name (e.g., "English", "Japanese", "French", "German", "Hindi", "Spanish"), or "Unknown" if unreadable.`;

interface ExtractRequestBody {
  fileDataUrl?: unknown;
  fileName?: unknown;
  fileType?: unknown;
}

function normalizeMimeType(rawMime: string): string {
  const lower = rawMime.trim().toLowerCase();
  if (lower === "image/jpg") return "image/jpeg";
  return lower;
}

function parseDataUrl(
  dataUrl: string,
  fallbackMimeType?: string
): { mimeType: string; base64Data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,([\s\S]+)$/);
  if (match) {
    const mimeType = normalizeMimeType(match[1]);
    const base64Data = match[2].replace(/\s+/g, "");
    if (!base64Data) return null;
    return { mimeType, base64Data };
  }

  if (fallbackMimeType) {
    const mimeType = normalizeMimeType(fallbackMimeType);
    const base64Data = dataUrl.replace(/\s+/g, "");
    if (!base64Data) return null;
    return { mimeType, base64Data };
  }

  return null;
}

function sanitizeConfidence(value: unknown): ConfidenceLevel {
  if (
    typeof value === "string" &&
    CONFIDENCE_LEVELS.includes(value as ConfidenceLevel)
  ) {
    return value as ConfidenceLevel;
  }
  return "low";
}

function sanitizeStringField(raw: unknown): ExtractedField<string> {
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    const rawVal = obj.value;
    const value =
      typeof rawVal === "string" && rawVal.trim().length > 0
        ? rawVal.trim()
        : null;
    return {
      value,
      confidence: value === null ? "low" : sanitizeConfidence(obj.confidence),
    };
  }
  return { value: null, confidence: "low" };
}

function sanitizeNumberField(raw: unknown): ExtractedField<number> {
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    const rawVal = obj.value;
    const parsed =
      typeof rawVal === "number" && Number.isFinite(rawVal) ? rawVal : null;
    return {
      value: parsed,
      confidence: parsed === null ? "low" : sanitizeConfidence(obj.confidence),
    };
  }
  return { value: null, confidence: "low" };
}

function sanitizeExtraction(raw: unknown): ExtractionResponse {
  const data = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;

  const merchant = sanitizeStringField(data.merchant);
  const dateField = sanitizeStringField(data.date);
  if (dateField.value && !/^\d{4}-\d{2}-\d{2}$/.test(dateField.value)) {
    dateField.value = null;
    dateField.confidence = "low";
  }

  const total = sanitizeNumberField(data.total);
  const tax = sanitizeNumberField(data.tax);

  const currency = sanitizeStringField(data.currency);
  if (currency.value) {
    const upper = currency.value.toUpperCase();
    if (/^[A-Z]{3}$/.test(upper)) {
      currency.value = upper;
    } else {
      currency.value = null;
      currency.confidence = "low";
    }
  }

  const category = sanitizeStringField(data.category);
  if (
    category.value &&
    !(ALLOWED_CATEGORIES as readonly string[]).includes(category.value)
  ) {
    category.value = "Other";
  }

  const language =
    typeof data.language === "string" && data.language.trim().length > 0
      ? data.language.trim()
      : "Unknown";

  const rawItems = Array.isArray(data.lineItems) ? data.lineItems : [];
  const lineItems: LineItem[] = rawItems
    .filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
    .map((item) => ({
      description:
        typeof item.description === "string" ? item.description.trim() : "",
      amount:
        typeof item.amount === "number" && Number.isFinite(item.amount)
          ? item.amount
          : null,
    }))
    .filter((item) => item.description.length > 0 || item.amount !== null);

  const containsAlcohol = Boolean(data.containsAlcohol);
  const isUnreadable = Boolean(data.isUnreadable);

  return {
    merchant,
    date: dateField,
    total,
    tax,
    currency,
    category,
    language,
    lineItems,
    containsAlcohol,
    isUnreadable,
  };
}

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

    let body: ExtractRequestBody;
    try {
      body = (await request.json()) as ExtractRequestBody;
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON payload." },
        { status: 400 }
      );
    }

    const fileDataUrl =
      typeof body.fileDataUrl === "string" ? body.fileDataUrl : "";
    const fileName =
      typeof body.fileName === "string" ? body.fileName : "receipt";
    const fileType =
      typeof body.fileType === "string" ? body.fileType : undefined;

    if (!fileDataUrl) {
      return NextResponse.json(
        { error: "Missing required field: fileDataUrl." },
        { status: 400 }
      );
    }

    const parsed = parseDataUrl(fileDataUrl, fileType);
    if (!parsed) {
      return NextResponse.json(
        { error: "Malformed base64 fileDataUrl." },
        { status: 400 }
      );
    }

    if (!ALLOWED_MIME_TYPES.has(parsed.mimeType)) {
      return NextResponse.json(
        {
          error: `Unsupported file MIME type "${parsed.mimeType}". Supported types: image/jpeg, image/png, image/webp, application/pdf.`,
        },
        { status: 400 }
      );
    }

    const response = await generateContentWithFallback(apiKey, {
      contents: [
        {
          role: "user",
          parts: [
            {
              inlineData: {
                mimeType: parsed.mimeType,
                data: parsed.base64Data,
              },
            },
            {
              text: `Extract all receipt fields for file "${fileName}". Remember: never guess or invent values—use null and "low" confidence for any missing or illegible field.`,
            },
          ],
        },
      ],
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: "application/json",
        responseSchema: extractionResponseSchema,
        temperature: 0,
      },
    });

    const rawText = response.text;
    if (!rawText) {
      return NextResponse.json(
        { error: "Gemini returned an empty response for this receipt." },
        { status: 502 }
      );
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      return NextResponse.json(
        { error: "Gemini returned malformed JSON." },
        { status: 502 }
      );
    }

    const sanitized = sanitizeExtraction(parsedJson);
    return NextResponse.json(sanitized, { status: 200 });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Unexpected error during receipt extraction.";

    const status =
      typeof error === "object" &&
      error !== null &&
      "status" in error &&
      typeof (error as { status: unknown }).status === "number"
        ? (error as { status: number }).status
        : 500;

    return NextResponse.json(
      { error: `Extraction failed: ${message}` },
      { status: status >= 400 && status < 600 ? status : 500 }
    );
  }
}

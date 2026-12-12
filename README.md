# LedgerLens

**AI-powered multi-currency receipt-to-expense-report intelligence.**

LedgerLens turns messy piles of international receipts and PDF invoices—across any language and currency—into clean, audit-ready expense reports normalized to your target currency using real historical exchange rates.

---

## Live App & Demo Video

- **Live Deployed App**: [https://ledger-lens-wheat.vercel.app/](https://ledger-lens-wheat.vercel.app/)
- **Demo Video**: `[Add Demo Video URL here]`

---

## Sample Receipts for Testing

Judges can test LedgerLens in **one click** by pressing **"Load Demo Pack"** in the top header (which loads all 5 synthetic PDFs below through the live SHA-256, Gemini Flash extraction, Frankfurter FX, and flagging pipeline), or by uploading any of the files manually from [`public/sample-receipts/`](./public/sample-receipts/). Use **"Clear All"** in the ledger toolbar to reset the workspace cleanly between tests.

| Sample File | Merchant & Details | What It Tests |
| --- | --- | --- |
| `01-tokyo-cafe-jpy.pdf` | **カフェ東京 / Cafe Tokyo** — `2026-11-12`, `¥2,450 JPY` (Matcha Latte `¥650`, Ramen Set `¥1,600`, Tax `¥200`) | Multi-language (Japanese + English) multimodal OCR & historical `JPY` FX conversion |
| `02-berlin-hotel-eur.pdf` | **Hotel Mitte Berlin GmbH** — `2026-11-14`, `€185.00 EUR` (Übernachtung `€165.00`, Frühstück `€20.00`, inkl. MwSt `€12.10`) | German-language PDF extraction, VAT-inclusive math verification, & `EUR` FX conversion |
| `03-nyc-bistro-usd-alcohol.pdf` | **SoHo Bistro & Bar** — `2026-11-15`, `$94.50 USD` (Salmon, Craft Beer, House Wine, Pasta + Tax `$8.00`) | Live Policy Rules engine: triggers both **Alcohol restriction** and **Meal limit (`$75`)** flags |
| `04-berlin-hotel-eur-duplicate.pdf` | Exact byte-for-byte copy of `02-berlin-hotel-eur.pdf` | Deterministic **SHA-256 + metadata duplicate detection** (`Duplicate` error flag) |
| `05-unreadable-cropped.pdf` | Heavily cropped/damaged scan (`...TRADING CO...`, `[cut off]`, `[illegible]`) | Anti-hallucination guardrail: sets `isUnreadable: true`, `null` fields, and `Low — Verify` confidence instead of guessing |

*(All sample receipts are 100% synthetic and reproducible via `node scripts/generate-samples.mjs`.)*

---

## How LedgerLens Meets Every Requirement & Bonus Feature

### Core Requirements (7 / 7)
- [x] **1. Multi-Format Batch Upload**: Drag-and-drop or multi-select `JPG`, `PNG`, `WEBP`, and `PDF` files with live per-file extraction progress and `localStorage` persistence.
- [x] **2. Structured Multimodal Extraction**: Gemini 3.5 Flash Lite (with automatic fallback to Gemini 3.5 Flash) extracts `merchant`, `date`, `total`, `tax`, `currency`, `category`, `language`, `lineItems`, `containsAlcohol`, and `isUnreadable` in strict JSON schema format across languages.
- [x] **3. Real Historical Multi-Currency Conversion**: Converts every receipt to the user's selected reporting currency (`USD`, `EUR`, `INR`, `GBP`, `JPY`, `CAD`, `AUD`) via the Frankfurter API with live hover provenance tooltips (`1 {from} = {rate} {to} on {rateDate} via Frankfurter API`) and instant recalculation when switching currencies.
- [x] **4. Automated Audit & Flagging Engine**: Deterministic TypeScript checks for **Unreadable** documents, **Duplicates** (SHA-256 hash + fuzzy merchant/date/total match), **Missing Fields**, **Line-Item Math Mismatches**, and **Policy Violations**, plus quick table filters (`All`, `Flagged Only`, `Clean`).
- [x] **5. Split-View Receipt Inspector & Manual Verification**: Side-by-side original document viewer (zoomable image / embedded PDF) paired with per-field confidence badges (`High`, `Medium`, `Low — Verify`) and live editing that recalculates FX and re-evaluates flags immediately.
- [x] **6. Grounded Spending Q&A with Clickable Citations**: Collapsible `Ask AI` drawer backed by `/api/chat` that answers natural-language spending questions strictly from extracted receipt data and attaches clickable citation pills opening the exact source receipt in the inspector.
- [x] **7. Executive CSV & PDF Report Exports**: One-click `Export CSV` (RFC-escaped with `TOTAL` row) and `Export PDF` (landscape executive summary with KPI cards, FX provenance table, audit flags, and bold `GRAND TOTAL` footer).

### Bonus Features Implemented (3 / 3)
- [x] **Live Policy Rules Engine**: Configurable `Max Meal Amount`, `Max Single Expense`, and `Block Alcohol Line Items` rules persisted in `localStorage` that re-evaluate all receipts instantly.
- [x] **Interactive Analytics Charts**: Live-updating Recharts visualizations for **Spending by Category** (donut chart + breakdown) and **Spending by Week** (Monday-grouped bar chart) in the selected reporting currency.
- [x] **Cost Splitter ("Who Owes Whom")**: Participant manager, inline per-receipt payer assignment, exact cent-level net balances, and a greedy **minimal-transfer settlement plan**.

---

## Guardrails & Architecture

- **No Invented Numbers (Anti-Hallucination)**: `/api/extract` runs Gemini 3.5 Flash Lite (`gemini-3.5-flash` fallback) at `temperature: 0` with `responseMimeType: "application/json"` and a strict `responseSchema`. Every core field returns `{ value, confidence }`. Blurry, cropped, or missing values must return `null` with `"low"` confidence, and unreadable documents set `isUnreadable: true`.
- **Deterministic Financial Math & Real FX in Code**: All exchange rates are fetched from the [Frankfurter API](https://api.frankfurter.dev/) (European Central Bank historical reference rates by receipt date, falling back to `latest`, cached in memory in `src/lib/currency.ts`). Every multiplication, rounding (`Math.round(amount * rate * 100) / 100`), grand total, and cost-split settlement is computed strictly in TypeScript—never by an LLM.
- **Dual-Layer Duplicate Detection**: Every uploaded file is hashed client-side with Web Crypto SHA-256 (`crypto.subtle.digest`) to catch exact re-uploads, paired with normalized `(merchant, date, total ± 0.01)` matching in `src/lib/flags.ts` to catch re-photographed duplicates.
- **Grounded Chat Citations**: `/api/chat` sends lightweight receipt summaries (excluding base64 payloads), enforces strict JSON `{ answer, citedReceiptIds }`, and validates returned IDs server-side before rendering clickable citation pills.

---

## Setup & Run Locally

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Configure environment variables**

   Create a `.env.local` file in the project root (ignored by Git):

   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   ```

3. **Start the development server**

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000) in your browser and click **"Load Demo Pack"** to try all 5 synthetic receipts immediately.

4. **Regenerate sample receipts (optional)**

   ```bash
   node scripts/generate-samples.mjs
   ```

5. **Lint & production build**

   ```bash
   npm run lint
   npm run build
   ```

---

## AI & Open-Source Disclosure

- **Google Gemini (`@google/genai`, `gemini-3.5-flash-lite` with `gemini-3.5-flash` fallback)**: Used at runtime in `/api/extract` for multimodal OCR and structured receipt field extraction, and in `/api/chat` for grounded natural-language spending Q&A with receipt citations. All exchange rates, currency conversions, flagging rules, totals, and settlement transfers are executed deterministically in TypeScript.
- **Frankfurter API**: Open-source currency conversion API backed by European Central Bank historical reference rates.
- **Open-Source Frameworks & Libraries**: Next.js (App Router), React, TypeScript, Tailwind CSS, Recharts, jsPDF, `jspdf-autotable`, and `lucide-react`.
- **AI Coding Assistant**: **Antigravity** was used during hackathon development to assist with scaffolding, API implementation, UI components, and verification.

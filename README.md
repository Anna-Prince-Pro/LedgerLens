# LedgerLens

**AI-powered multi-currency receipt-to-expense-report intelligence.**

LedgerLens turns messy piles of international receipts and PDF invoices—across any language and currency—into clean, audit-ready expense reports normalized to your reporting currency using verified historical exchange rates.

---

## The Problem

Travelers, remote teams, and finance ops spend hours manually transcribing paper receipts, decoding foreign languages, guessing exchange rates from the transaction date, and catching duplicate or non-compliant expenses. General-purpose AI tools often hallucinate blurry totals or invent outdated exchange rates.

**LedgerLens solves this by separating multimodal extraction from deterministic financial math:**
- **Gemini 2.5 Flash** extracts structured receipt fields with per-field confidence scores and strict anti-hallucination guardrails.
- **TypeScript + Frankfurter API** fetches real historical ECB exchange rates for each receipt's exact date and performs all currency arithmetic strictly in code.

---

## Core Features & Guardrails

- **Multi-Format Batch Upload**: Drag-and-drop multiple `JPG`, `PNG`, `WEBP`, and `PDF` receipts simultaneously with live per-file extraction status and browser-side SHA-256 hashing (`crypto.subtle.digest`).
- **Strict Anti-Hallucination Extraction**: Uses Gemini 2.5 Flash with `responseMimeType: "application/json"` and a strict `responseSchema`. Every core field (`merchant`, `date`, `total`, `tax`, `currency`, `category`) returns `{ value, confidence }`. Blurry, cropped, or missing fields are returned as `null` with `"low"` confidence—**numbers and text are never invented**.
- **Real Historical FX Conversion (Never via LLM)**: Queries the free [Frankfurter API](https://api.frankfurter.dev/) for the receipt's exact transaction date (with automatic fallback to `latest` and in-memory caching). All multiplication and rounding happen strictly in TypeScript, with full rate provenance tooltips (`1 {from} = {rate} {to} on {rateDate} via Frankfurter API`).
- **Instant Currency Switching**: Change the target reporting currency (`USD`, `EUR`, `INR`, `GBP`, `JPY`, `CAD`, `AUD`) at any time to automatically recalculate every receipt in code.
- **SaaS Expense Workspace**: 4-tab layout (`Receipts`, `Analytics`, `Split Costs`, `Policy Rules`), live KPI summary bar, collapsible `Ask AI` drawer, and resilient `localStorage` persistence.

---

## Tech Stack

- **Framework**: Next.js (App Router), React, TypeScript
- **Styling & Icons**: Tailwind CSS, `lucide-react`
- **Multimodal AI**: Google Gemini 2.5 Flash via `@google/genai`
- **Historical FX**: [Frankfurter API](https://api.frankfurter.dev/) (European Central Bank reference rates)
- **Charts & Reporting (installed for upcoming tabs)**: `recharts`, `jspdf`, `jspdf-autotable`

---

## Local Setup

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Configure environment variables**

   Create a `.env.local` file in the project root (ignored by Git):

   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   ```

3. **Run the development server**

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000) in your browser.

4. **Production build check**

   ```bash
   npm run lint
   npm run build
   ```

---

## AI & Tools Disclosure

- **Gemini 2.5 Flash (`@google/genai`)**: Used at runtime in `/api/extract` for multimodal OCR, multilingual receipt understanding, structured JSON extraction, and confidence scoring under strict schema and no-hallucination prompt guardrails. All currency conversion and arithmetic are executed deterministically in TypeScript using the Frankfurter API rather than an LLM.
- **Antigravity**: Used as the AI coding assistant during hackathon development to scaffold the Next.js application, TypeScript interfaces, API routes, and UI components.

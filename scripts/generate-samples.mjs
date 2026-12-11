import fs from "node:fs";
import path from "node:path";
import { jsPDF } from "jspdf";

const OUTPUT_DIR = path.resolve(process.cwd(), "public", "sample-receipts");
fs.mkdirSync(OUTPUT_DIR, { recursive: true });

function savePdf(doc, filename) {
  const arrayBuffer = doc.output("arraybuffer");
  const fullPath = path.join(OUTPUT_DIR, filename);
  fs.writeFileSync(fullPath, Buffer.from(arrayBuffer));
  return fullPath;
}

/**
 * Draws crisp vector strokes for "カフェ東京" so the PDF remains tiny (~3 KB)
 * without embedding a multi-megabyte CJK font while staying visually legible
 * to both human reviewers and multimodal AI models.
 */
function drawCafeTokyoKatakanaKanji(doc, startX, startY, size = 14) {
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(1.35);

  const step = size * 1.15;

  // 1. カ (Ka)
  {
    const x = startX;
    const y = startY;
    doc.line(x + 1, y + 4, x + size - 1, y + 4);
    doc.line(x + size - 1, y + 4, x + size - 2.5, y + size - 1);
    doc.line(x + size - 2.5, y + size - 1, x + size - 5.5, y + size - 2.5);
    doc.line(x + size * 0.48, y + 0.5, x + size * 0.42, y + size * 0.58);
    doc.line(x + size * 0.42, y + size * 0.58, x + 1, y + size - 0.5);
  }

  // 2. フ (Fu)
  {
    const x = startX + step;
    const y = startY;
    doc.line(x + 1, y + 3, x + size - 1, y + 3);
    doc.line(x + size - 1, y + 3, x + size * 0.65, y + size * 0.72);
    doc.line(x + size * 0.65, y + size * 0.72, x + 2, y + size - 0.5);
  }

  // 3. ェ (small e)
  {
    const x = startX + step * 2;
    const y = startY + 3.5;
    const s = size * 0.72;
    doc.line(x + 1.5, y + 2, x + s - 1.5, y + 2);
    doc.line(x + s * 0.5, y + 2, x + s * 0.5, y + s - 1);
    doc.line(x + 0.5, y + s - 1, x + s - 0.5, y + s - 1);
  }

  // 4. 東 (Higashi / Tokyo first kanji)
  {
    const x = startX + step * 3;
    const y = startY;
    const cx = x + size * 0.5;
    // Top bar
    doc.line(x + 1.5, y + 2.5, x + size - 1.5, y + 2.5);
    // Middle box (日)
    doc.rect(x + 2.5, y + 4.8, size - 5, 4.6);
    doc.line(x + 2.5, y + 7.1, x + size - 2.5, y + 7.1);
    // Center vertical spine
    doc.line(cx, y + 0.3, cx, y + size);
    // Left & right legs
    doc.line(cx, y + 9.4, x + 1, y + size - 0.4);
    doc.line(cx, y + 9.4, x + size - 1, y + size - 0.4);
  }

  // 5. 京 (Kyo / Tokyo second kanji)
  {
    const x = startX + step * 4;
    const y = startY;
    const cx = x + size * 0.5;
    // Top dot & lid
    doc.line(cx, y + 0.4, cx, y + 2.5);
    doc.line(x + 0.8, y + 2.8, x + size - 0.8, y + 2.8);
    // Small box (口)
    doc.rect(x + 3, y + 5, size - 6, 3.8);
    // Bottom center hook
    doc.line(cx, y + 8.8, cx, y + size - 0.3);
    doc.line(cx, y + size - 0.3, cx - 2.2, y + size - 1.4);
    // Left & right dots
    doc.line(x + 3.2, y + 10.6, x + 1.4, y + size - 0.8);
    doc.line(x + size - 3.2, y + 10.6, x + size - 1.4, y + size - 0.8);
  }
}

function drawReceiptShell(doc, width, height) {
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, width, height, "F");
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.75);
  doc.rect(14, 14, width - 28, height - 28);
}

function drawDashedLine(doc, x1, y, x2) {
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.6);
  for (let x = x1; x < x2; x += 6) {
    doc.line(x, y, Math.min(x + 3, x2), y);
  }
}

// 1. 01-tokyo-cafe-jpy.pdf — Japanese & English receipt
function generateTokyoCafePdf() {
  const doc = new jsPDF({ unit: "pt", format: [260, 410] });
  drawReceiptShell(doc, 260, 410);

  // Drawn Japanese title "カフェ東京"
  drawCafeTokyoKatakanaKanji(doc, 90, 28, 14);

  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("Cafe Tokyo", 130, 58, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text("Shibuya-ku, Tokyo 150-0002, Japan", 130, 72, { align: "center" });
  doc.text("TEL: +81-3-5550-0192  |  RYOUSHUUSHO (RECEIPT)", 130, 84, {
    align: "center",
  });

  drawDashedLine(doc, 26, 98, 234);

  doc.setFont("courier", "normal");
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text("Date: 2026-11-12  12:42 JST", 28, 116);
  doc.text("Receipt #: TK-2026-0814", 28, 130);
  doc.text("Currency: JPY (Japanese Yen)", 28, 144);

  drawDashedLine(doc, 26, 156, 234);

  doc.setFont("courier", "bold");
  doc.text("ITEM", 28, 174);
  doc.text("AMOUNT", 232, 174, { align: "right" });

  doc.setFont("courier", "normal");
  doc.text("1x Matcha Latte", 28, 196);
  doc.text("JPY 650", 232, 196, { align: "right" });

  doc.text("1x Ramen Set", 28, 214);
  doc.text("JPY 1,600", 232, 214, { align: "right" });

  drawDashedLine(doc, 26, 232, 234);

  doc.text("Subtotal", 28, 250);
  doc.text("JPY 2,250", 232, 250, { align: "right" });

  doc.text("Consumption Tax", 28, 266);
  doc.text("JPY 200", 232, 266, { align: "right" });

  drawDashedLine(doc, 26, 280, 234);

  doc.setFont("courier", "bold");
  doc.setFontSize(11.5);
  doc.text("TOTAL", 28, 302);
  doc.text("JPY 2,450", 232, 302, { align: "right" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text("Paid via IC Card (Suica) - Approved", 130, 336, { align: "center" });
  doc.text("Arigatou Gozaimashita / Thank you!", 130, 352, { align: "center" });
  doc.text("Synthetic Sample Receipt (Japanese / English)", 130, 376, {
    align: "center",
  });

  return savePdf(doc, "01-tokyo-cafe-jpy.pdf");
}

// 2. 02-berlin-hotel-eur.pdf — German receipt
function generateBerlinHotelPdf() {
  const doc = new jsPDF({ unit: "pt", format: [300, 440] });
  drawReceiptShell(doc, 300, 440);

  doc.setFillColor(15, 23, 42);
  doc.rect(14, 14, 272, 48, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("Hotel Mitte Berlin GmbH", 150, 36, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text("Friedrichstrasse 118, 10117 Berlin, Deutschland", 150, 51, {
    align: "center",
  });

  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("RECHNUNG / HOTEL INVOICE", 28, 86);

  doc.setFont("courier", "normal");
  doc.setFontSize(9);
  doc.text("Rechnungsdatum (Date): 2026-11-14", 28, 108);
  doc.text("Rechnungs-Nr.:         HMB-2026-4419", 28, 122);
  doc.text("USt-IdNr.:             DE294810552", 28, 136);
  doc.text("Waehrung (Currency):   EUR", 28, 150);

  drawDashedLine(doc, 28, 166, 272);

  doc.setFont("courier", "bold");
  doc.text("LEISTUNG / BESCHREIBUNG", 28, 184);
  doc.text("BETRAG (EUR)", 272, 184, { align: "right" });

  doc.setFont("courier", "normal");
  doc.text("Übernachtung 1 Nacht", 28, 206);
  doc.text("EUR 165.00", 272, 206, { align: "right" });

  doc.text("Frühstück", 28, 226);
  doc.text("EUR 20.00", 272, 226, { align: "right" });

  drawDashedLine(doc, 28, 246, 272);

  doc.text("Enthaltene MwSt (Tax)", 28, 266);
  doc.text("EUR 12.10", 272, 266, { align: "right" });

  drawDashedLine(doc, 28, 282, 272);

  doc.setFont("courier", "bold");
  doc.setFontSize(12);
  doc.text("GESAMTBETRAG (TOTAL)", 28, 306);
  doc.text("EUR 185.00", 272, 306, { align: "right" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text("Zahlungsart: Firmenkreditkarte (Bezahlt / Paid)", 28, 340);
  doc.text("Vielen Dank für Ihren Aufenthalt in Berlin!", 150, 376, {
    align: "center",
  });
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text("Synthetic Sample Receipt (German / EUR)", 150, 404, {
    align: "center",
  });

  return savePdf(doc, "02-berlin-hotel-eur.pdf");
}

// 3. 03-nyc-bistro-usd-alcohol.pdf — US Meals + Alcohol + Meal Limit Violation
function generateNycBistroPdf() {
  const doc = new jsPDF({ unit: "pt", format: [260, 430] });
  drawReceiptShell(doc, 260, 430);

  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13.5);
  doc.text("SoHo Bistro & Bar", 130, 42, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text("142 Mercer Street, New York, NY 10012", 130, 57, { align: "center" });
  doc.text("(212) 555-0148  |  DINNER CHECK", 130, 70, { align: "center" });

  drawDashedLine(doc, 26, 84, 234);

  doc.setFont("courier", "normal");
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text("Date: 2026-11-15  20:18 EST", 28, 102);
  doc.text("Server: Jordan  |  Table: 14", 28, 116);
  doc.text("Check #: SB-9921  |  Currency: USD", 28, 130);

  drawDashedLine(doc, 26, 142, 234);

  doc.setFont("courier", "bold");
  doc.text("QTY ITEM", 28, 160);
  doc.text("PRICE", 232, 160, { align: "right" });

  doc.setFont("courier", "normal");
  doc.text("1 Grilled Salmon", 28, 182);
  doc.text("$42.00", 232, 182, { align: "right" });

  doc.text("1 Craft Beer", 28, 200);
  doc.text("$14.00", 232, 200, { align: "right" });

  doc.text("1 House Wine", 28, 218);
  doc.text("$18.00", 232, 218, { align: "right" });

  doc.text("1 Pasta", 28, 236);
  doc.text("$12.50", 232, 236, { align: "right" });

  drawDashedLine(doc, 26, 254, 234);

  doc.text("Subtotal", 28, 272);
  doc.text("$86.50", 232, 272, { align: "right" });

  doc.text("NY Sales Tax", 28, 288);
  doc.text("$8.00", 232, 288, { align: "right" });

  drawDashedLine(doc, 26, 302, 234);

  doc.setFont("courier", "bold");
  doc.setFontSize(12);
  doc.text("TOTAL (USD)", 28, 326);
  doc.text("$94.50", 232, 326, { align: "right" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text("VISA **** 4821 - AUTH 884210", 130, 358, { align: "center" });
  doc.text("Thank you for dining in SoHo!", 130, 374, { align: "center" });
  doc.text("Synthetic Sample Receipt (USD / Policy Test)", 130, 398, {
    align: "center",
  });

  return savePdf(doc, "03-nyc-bistro-usd-alcohol.pdf");
}

// 5. 05-unreadable-cropped.pdf — Simulated heavily cropped / illegible receipt
function generateUnreadableCroppedPdf() {
  const doc = new jsPDF({ unit: "pt", format: [260, 220] });

  // Noisy dark-gray background simulating bad scan / torn paper
  doc.setFillColor(226, 232, 240);
  doc.rect(0, 0, 260, 220, "F");

  // Torn paper strip
  doc.setFillColor(248, 250, 252);
  doc.rect(18, 12, 180, 160, "F");

  // Faint, partially clipped receipt text
  doc.setFont("courier", "normal");
  doc.setFontSize(11);
  doc.setTextColor(175, 185, 198);
  doc.text("...TRADING CO...", 24, 34);

  doc.setFontSize(9);
  doc.setTextColor(160, 170, 184);
  doc.text("Date: [cut off]", 24, 62);
  doc.text("Item: ### blur ###", 24, 86);
  doc.text("Tax:  [smudged]", 24, 108);
  doc.text("Total: [illegible]", 24, 134);

  // Heavy dark smudge / torn occlusion bands simulating cropped / damaged scan
  doc.setFillColor(100, 116, 139);
  doc.rect(142, 46, 118, 174, "F");
  doc.setFillColor(148, 163, 184);
  doc.rect(10, 148, 240, 72, "F");

  doc.setFont("helvetica", "italic");
  doc.setFontSize(8);
  doc.setTextColor(241, 245, 249);
  doc.text("DAMAGED / HEAVILY CROPPED SCAN", 130, 188, { align: "center" });

  return savePdf(doc, "05-unreadable-cropped.pdf");
}

const file1 = generateTokyoCafePdf();
const file2 = generateBerlinHotelPdf();
const file3 = generateNycBistroPdf();

// 4. Exact byte-for-byte duplicate of 02-berlin-hotel-eur.pdf
const file4 = path.join(OUTPUT_DIR, "04-berlin-hotel-eur-duplicate.pdf");
fs.copyFileSync(file2, file4);

const file5 = generateUnreadableCroppedPdf();

console.log("Generated 5 synthetic sample receipts:");
[file1, file2, file3, file4, file5].forEach((f) => {
  const size = fs.statSync(f).size;
  console.log(` - ${path.relative(process.cwd(), f)} (${size} bytes)`);
});

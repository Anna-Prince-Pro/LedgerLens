import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { Receipt } from "@/types/expense";

function todayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatAmount(value: number): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportReceiptsToCSV(
  receipts: Receipt[],
  targetCurrency: string
): boolean {
  const readyReceipts = receipts.filter((r) => r.status === "ready");
  if (readyReceipts.length === 0) {
    return false;
  }

  const headers = [
    "Merchant",
    "Date",
    "Category",
    "Original Amount",
    "Original Currency",
    "Tax",
    "Exchange Rate",
    "Rate Date",
    `Converted Amount (${targetCurrency})`,
    "Paid By",
    "Flags",
    "Notes",
  ];

  const rows: string[][] = readyReceipts.map((r) => [
    escapeCsvCell(r.merchant.value ?? ""),
    escapeCsvCell(r.date.value ?? ""),
    escapeCsvCell(r.category.value ?? ""),
    escapeCsvCell(r.total.value !== null ? r.total.value.toFixed(2) : ""),
    escapeCsvCell(r.currency.value ?? ""),
    escapeCsvCell(r.tax.value !== null ? r.tax.value.toFixed(2) : ""),
    escapeCsvCell(r.exchangeRate !== null ? r.exchangeRate : ""),
    escapeCsvCell(r.exchangeRateDate ?? ""),
    escapeCsvCell(
      r.convertedTotal !== null ? r.convertedTotal.toFixed(2) : ""
    ),
    escapeCsvCell(r.paidBy || "Me"),
    escapeCsvCell(r.flags.map((f) => f.message).join("; ")),
    escapeCsvCell(r.notes ?? ""),
  ]);

  const grandTotal = roundTwo(
    readyReceipts.reduce((sum, r) => sum + (r.convertedTotal ?? 0), 0)
  );

  rows.push([
    "TOTAL",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    escapeCsvCell(grandTotal.toFixed(2)),
    "",
    "",
    "",
  ]);

  const csvContent =
    "\uFEFF" +
    [headers.map(escapeCsvCell).join(","), ...rows.map((row) => row.join(","))].join(
      "\r\n"
    );

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `ledgerlens-expense-report-${todayDateString()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}

export function exportReceiptsToPDF(
  receipts: Receipt[],
  targetCurrency: string
): boolean {
  const readyReceipts = receipts.filter((r) => r.status === "ready");
  if (readyReceipts.length === 0) {
    return false;
  }

  const generatedDate = todayDateString();
  const grandTotal = roundTwo(
    readyReceipts.reduce((sum, r) => sum + (r.convertedTotal ?? 0), 0)
  );
  const flaggedCount = readyReceipts.filter((r) => r.flags.length > 0).length;

  const doc = new jsPDF({
    orientation: "landscape",
    unit: "pt",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 36;

  // Executive header band
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 72, "F");

  doc.setFillColor(5, 150, 105); // emerald-600 accent bar
  doc.rect(0, 72, pageWidth, 4, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("LedgerLens Expense Report", marginX, 34);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(203, 213, 225); // slate-300
  doc.text(
    `Generated: ${generatedDate}   |   Reporting Currency: ${targetCurrency}   |   FX Source: Frankfurter API`,
    marginX,
    54
  );

  // Summary KPI Cards
  const kpiTop = 94;
  const kpiGap = 14;
  const kpiWidth = (pageWidth - marginX * 2 - kpiGap * 2) / 3;
  const kpiHeight = 56;

  const kpis = [
    {
      label: `TOTAL SPEND (${targetCurrency})`,
      value: `${targetCurrency} ${formatAmount(grandTotal)}`,
      accent: [5, 150, 105] as [number, number, number],
    },
    {
      label: "RECEIPT COUNT",
      value: String(readyReceipts.length),
      accent: [15, 23, 42] as [number, number, number],
    },
    {
      label: "FLAGGED RECEIPTS",
      value: String(flaggedCount),
      accent:
        flaggedCount > 0
          ? ([190, 18, 60] as [number, number, number])
          : ([5, 150, 105] as [number, number, number]),
    },
  ];

  kpis.forEach((kpi, index) => {
    const x = marginX + index * (kpiWidth + kpiGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, kpiTop, kpiWidth, kpiHeight, 6, 6, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, x + 12, kpiTop + 20);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.setTextColor(kpi.accent[0], kpi.accent[1], kpi.accent[2]);
    doc.text(kpi.value, x + 12, kpiTop + 42);
  });

  // Expense Table
  const tableBody = readyReceipts.map((r) => {
    const originalStr =
      r.total.value !== null
        ? `${r.currency.value ?? ""} ${formatAmount(r.total.value)}`.trim()
        : "—";

    const fxStr =
      r.exchangeRate !== null && r.exchangeRateDate
        ? `${r.exchangeRate.toFixed(4)} (${r.exchangeRateDate})`
        : "—";

    const convertedStr =
      r.convertedTotal !== null
        ? `${targetCurrency} ${formatAmount(r.convertedTotal)}`
        : "—";

    const flagsStr =
      r.flags.length > 0
        ? r.flags.map((f) => f.message).join(" | ")
        : "Clean";

    return [
      r.merchant.value ?? "Missing",
      r.date.value ?? "—",
      r.category.value ?? "—",
      originalStr,
      fxStr,
      convertedStr,
      r.paidBy || "Me",
      flagsStr,
    ];
  });

  autoTable(doc, {
    startY: kpiTop + kpiHeight + 18,
    margin: { left: marginX, right: marginX },
    head: [
      [
        "Merchant",
        "Date",
        "Category",
        "Original",
        "FX Rate / Date",
        `Converted (${targetCurrency})`,
        "Paid By",
        "Audit Flags",
      ],
    ],
    body: tableBody,
    foot: [
      [
        "GRAND TOTAL",
        "",
        "",
        "",
        "",
        `${targetCurrency} ${formatAmount(grandTotal)}`,
        "",
        `${readyReceipts.length} receipt(s)`,
      ],
    ],
    theme: "striped",
    styles: {
      fontSize: 8.5,
      cellPadding: 6,
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.5,
      overflow: "linebreak",
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: "bold",
    },
    footStyles: {
      fillColor: [236, 253, 245], // emerald-50
      textColor: [6, 95, 70], // emerald-800
      fontStyle: "bold",
      fontSize: 9.5,
    },
    columnStyles: {
      0: { cellWidth: 115 },
      1: { cellWidth: 66 },
      2: { cellWidth: 74 },
      3: { cellWidth: 82, halign: "right" },
      4: { cellWidth: 100 },
      5: { cellWidth: 96, halign: "right", fontStyle: "bold" },
      6: { cellWidth: 64 },
      7: { cellWidth: "auto" },
    },
  });

  doc.save(`ledgerlens-expense-report-${generatedDate}.pdf`);
  return true;
}

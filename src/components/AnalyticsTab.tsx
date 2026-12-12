"use client";

import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3, PieChart as PieChartIcon } from "lucide-react";
import type { Receipt, SupportedCurrency } from "@/types/expense";

interface AnalyticsTabProps {
  receipts: Receipt[];
  targetCurrency: SupportedCurrency;
  currencySymbol: string;
}

const CATEGORY_COLORS = [
  "#059669", // emerald-600
  "#0284c7", // sky-600
  "#4f46e5", // indigo-600
  "#d97706", // amber-600
  "#e11d48", // rose-600
  "#0d9488", // teal-600
  "#7c3aed", // violet-600
  "#475569", // slate-600
];

function roundTwo(n: number): number {
  return Math.round(n * 100) / 100;
}

function getMondayWeekStart(isoDate: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  if (
    utc.getUTCFullYear() !== y ||
    utc.getUTCMonth() !== m - 1 ||
    utc.getUTCDate() !== d
  ) {
    return null;
  }
  // Monday = 0, Sunday = 6
  const dayOffset = (utc.getUTCDay() + 6) % 7;
  utc.setUTCDate(utc.getUTCDate() - dayOffset);
  return utc.toISOString().slice(0, 10);
}

function formatWeekLabel(weekStartIso: string): string {
  const [y, m, d] = weekStartIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function AnalyticsTab({
  receipts,
  targetCurrency,
  currencySymbol,
}: AnalyticsTabProps) {
  const readyReceipts = useMemo(
    () =>
      receipts.filter(
        (r) => r.status === "ready" && r.convertedTotal !== null
      ),
    [receipts]
  );

  const totalSpend = useMemo(
    () =>
      roundTwo(
        readyReceipts.reduce((sum, r) => sum + (r.convertedTotal ?? 0), 0)
      ),
    [readyReceipts]
  );

  const categoryData = useMemo(() => {
    const totals = new Map<string, { total: number; count: number }>();
    for (const r of readyReceipts) {
      const cat = r.category.value || "Uncategorized";
      const existing = totals.get(cat);
      const amt = r.convertedTotal ?? 0;
      if (existing) {
        existing.total = roundTwo(existing.total + amt);
        existing.count += 1;
      } else {
        totals.set(cat, { total: roundTwo(amt), count: 1 });
      }
    }

    return Array.from(totals.entries())
      .map(([name, data]) => ({
        name,
        total: data.total,
        count: data.count,
        percent: totalSpend > 0 ? Math.round((data.total / totalSpend) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total);
  }, [readyReceipts, totalSpend]);

  const { weeklyData, undatedCount } = useMemo(() => {
    const totals = new Map<string, number>();
    let undated = 0;

    for (const r of readyReceipts) {
      const weekStart = r.date.value ? getMondayWeekStart(r.date.value) : null;
      if (!weekStart) {
        undated += 1;
        continue;
      }
      totals.set(
        weekStart,
        roundTwo((totals.get(weekStart) ?? 0) + (r.convertedTotal ?? 0))
      );
    }

    const sorted = Array.from(totals.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([weekStart, total]) => ({
        weekStart,
        label: formatWeekLabel(weekStart),
        total,
      }));

    return { weeklyData: sorted, undatedCount: undated };
  }, [readyReceipts]);

  const formatMoney = (val: unknown) => {
    const num = typeof val === "number" ? val : Number(val ?? 0);
    if (!Number.isFinite(num)) return `${currencySymbol}0.00`;
    return `${currencySymbol}${num.toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  return (
    <section className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      {/* Chart 1: Spending by Category */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-2xs">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Spending by Category ({targetCurrency})
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Converted share across expense categories
            </p>
          </div>
          {totalSpend > 0 && (
            <span className="rounded-md bg-emerald-50 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-800">
              Total: {formatMoney(totalSpend)}
            </span>
          )}
        </div>

        {categoryData.length === 0 ? (
          <div className="mt-6 flex h-72 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-center">
            <PieChartIcon className="h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-medium text-slate-600">
              No categorized spend yet
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Upload receipts to see live category distributions in{" "}
              {targetCurrency}.
            </p>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 items-center gap-6 md:grid-cols-12">
            <div className="h-64 md:col-span-6">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <PieChart>
                  <Pie
                    data={categoryData}
                    dataKey="total"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={92}
                    paddingAngle={2}
                  >
                    {categoryData.map((entry, idx) => (
                      <Cell
                        key={entry.name}
                        fill={CATEGORY_COLORS[idx % CATEGORY_COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value) => [formatMoney(value), targetCurrency]}
                    contentStyle={{
                      borderRadius: "0.5rem",
                      borderColor: "#e2e8f0",
                      fontSize: "12px",
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="space-y-2.5 md:col-span-6">
              {categoryData.map((item, idx) => (
                <div
                  key={item.name}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{
                        backgroundColor:
                          CATEGORY_COLORS[idx % CATEGORY_COLORS.length],
                      }}
                    />
                    <span className="truncate font-medium text-slate-800">
                      {item.name}
                    </span>
                    <span className="text-slate-400">({item.count})</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-mono font-semibold text-slate-900">
                      {formatMoney(item.total)}
                    </span>
                    <span className="w-9 text-right font-mono text-[11px] text-slate-500">
                      {item.percent}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Chart 2: Spending by Week */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-2xs">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Spending by Week ({targetCurrency})
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Expenses grouped by week-starting Monday date
            </p>
          </div>
          {undatedCount > 0 && (
            <span className="rounded-md bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
              {undatedCount} undated omitted
            </span>
          )}
        </div>

        {weeklyData.length === 0 ? (
          <div className="mt-6 flex h-72 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-center">
            <BarChart3 className="h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-medium text-slate-600">
              No dated receipts yet
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Receipts with valid dates will plot weekly spend trends here.
            </p>
          </div>
        ) : (
          <div className="mt-6 h-72">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={weeklyData}
                margin={{ top: 8, right: 16, left: 4, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#475569", fontSize: 12 }}
                  axisLine={{ stroke: "#cbd5e1" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "#475569", fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => `${currencySymbol}${v}`}
                />
                <Tooltip
                  labelFormatter={(label, payload) => {
                    const weekStart = payload?.[0]?.payload?.weekStart as
                      | string
                      | undefined;
                    return weekStart
                      ? `Week of ${weekStart}`
                      : String(label ?? "");
                  }}
                  formatter={(value) => [formatMoney(value), "Total Spend"]}
                  contentStyle={{
                    borderRadius: "0.5rem",
                    borderColor: "#e2e8f0",
                    fontSize: "12px",
                  }}
                />
                <Bar
                  dataKey="total"
                  fill="#059669"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={56}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </section>
  );
}

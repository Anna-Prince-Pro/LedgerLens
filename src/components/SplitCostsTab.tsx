"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Plus,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import type { Receipt, SupportedCurrency } from "@/types/expense";

interface SplitCostsTabProps {
  receipts: Receipt[];
  participants: string[];
  targetCurrency: SupportedCurrency;
  currencySymbol: string;
  onAddParticipant: (name: string) => void;
  onRemoveParticipant: (name: string) => void;
  onAssignPayer: (receiptId: string, paidBy: string) => void;
}

interface PersonSummary {
  name: string;
  paidCents: number;
  shareCents: number;
  netCents: number;
}

interface SettlementTransfer {
  from: string;
  to: string;
  amountCents: number;
}

function formatCents(cents: number, symbol: string): string {
  const abs = Math.abs(cents) / 100;
  return `${symbol}${abs.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function computeMinimalTransfers(
  summaries: PersonSummary[]
): SettlementTransfer[] {
  const creditors = summaries
    .filter((s) => s.netCents > 0)
    .map((s) => ({ name: s.name, remaining: s.netCents }))
    .sort((a, b) => b.remaining - a.remaining);

  const debtors = summaries
    .filter((s) => s.netCents < 0)
    .map((s) => ({ name: s.name, remaining: -s.netCents }))
    .sort((a, b) => b.remaining - a.remaining);

  const transfers: SettlementTransfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const amountCents = Math.min(debtor.remaining, creditor.remaining);

    if (amountCents > 0) {
      transfers.push({
        from: debtor.name,
        to: creditor.name,
        amountCents,
      });
    }

    debtor.remaining -= amountCents;
    creditor.remaining -= amountCents;

    if (debtor.remaining <= 0) i += 1;
    if (creditor.remaining <= 0) j += 1;
  }

  return transfers;
}

export function SplitCostsTab({
  receipts,
  participants,
  targetCurrency,
  currencySymbol,
  onAddParticipant,
  onRemoveParticipant,
  onAssignPayer,
}: SplitCostsTabProps) {
  const [newName, setNewName] = useState("");

  const readyReceipts = useMemo(
    () =>
      receipts.filter(
        (r) => r.status === "ready" && r.convertedTotal !== null
      ),
    [receipts]
  );

  // Combine managed participants with any payer names currently present on receipts
  const activeParticipants = useMemo(() => {
    const set = new Set<string>(participants.filter((p) => p.trim().length > 0));
    readyReceipts.forEach((r) => {
      const payer = r.paidBy.trim();
      if (payer && payer !== "Unassigned") {
        set.add(payer);
      }
    });
    if (set.size === 0) {
      set.add("Me");
    }
    return Array.from(set);
  }, [participants, readyReceipts]);

  const {
    totalGroupCents,
    unassignedReceiptsCount,
    personSummaries,
    transfers,
  } = useMemo(() => {
    const paidByPerson = new Map<string, number>();
    activeParticipants.forEach((name) => paidByPerson.set(name, 0));

    let groupCents = 0;
    let unassignedCount = 0;

    for (const r of readyReceipts) {
      const cents = Math.round((r.convertedTotal ?? 0) * 100);
      const payer = r.paidBy.trim();
      if (!payer || payer === "Unassigned") {
        unassignedCount += 1;
        continue;
      }
      groupCents += cents;
      paidByPerson.set(payer, (paidByPerson.get(payer) ?? 0) + cents);
    }

    const n = activeParticipants.length;
    const baseShare = n > 0 ? Math.floor(groupCents / n) : 0;
    const remainder = n > 0 ? groupCents - baseShare * n : 0;

    const summaries: PersonSummary[] = activeParticipants.map((name, idx) => {
      const shareCents = baseShare + (idx < remainder ? 1 : 0);
      const paidCents = paidByPerson.get(name) ?? 0;
      return {
        name,
        paidCents,
        shareCents,
        netCents: paidCents - shareCents,
      };
    });

    const settlementPlan = computeMinimalTransfers(summaries);

    return {
      totalGroupCents: groupCents,
      unassignedReceiptsCount: unassignedCount,
      personSummaries: summaries,
      transfers: settlementPlan,
    };
  }, [activeParticipants, readyReceipts]);

  const equalShareCents =
    activeParticipants.length > 0
      ? Math.round(totalGroupCents / activeParticipants.length)
      : 0;

  const handleAddSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = newName.trim();
    if (!cleaned) return;
    onAddParticipant(cleaned);
    setNewName("");
  };

  return (
    <section className="space-y-6">
      {/* Top Participant Manager + Group Totals */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Manage Participants */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Trip / Group Participants
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Add everyone splitting costs equally in {targetCurrency}
              </p>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
              {activeParticipants.length}{" "}
              {activeParticipants.length === 1 ? "person" : "people"}
            </span>
          </div>

          <form onSubmit={handleAddSubmit} className="mt-4 flex gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Add participant (e.g. Anna, Alex, Priya)"
              className="h-9 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
            <button
              type="submit"
              disabled={!newName.trim()}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-sm font-medium text-white shadow-2xs transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </form>

          <div className="mt-4 flex flex-wrap gap-2">
            {activeParticipants.map((name) => {
              const hasAssignedReceipt = readyReceipts.some(
                (r) => r.paidBy.trim() === name
              );
              return (
                <span
                  key={name}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-800"
                >
                  <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                  <span>{name}</span>
                  {activeParticipants.length > 1 && !hasAssignedReceipt && (
                    <button
                      type="button"
                      onClick={() => onRemoveParticipant(name)}
                      aria-label={`Remove ${name}`}
                      className="cursor-pointer rounded-full p-0.5 text-slate-400 transition hover:bg-slate-200 hover:text-slate-700"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </span>
              );
            })}
          </div>
        </div>

        {/* Group Summary KPI Card */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-5">
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-lg border border-slate-100 bg-slate-50 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Total Group Spend
              </p>
              <p className="mt-1.5 font-mono text-xl font-bold text-slate-900">
                {formatCents(totalGroupCents, currencySymbol)}
              </p>
            </div>

            <div className="rounded-lg border border-emerald-100 bg-emerald-50/70 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
                Per-Person Share
              </p>
              <p className="mt-1.5 font-mono text-xl font-bold text-emerald-800">
                {formatCents(equalShareCents, currencySymbol)}
              </p>
            </div>
          </div>

          <p className="mt-3 text-xs text-slate-500">
            {unassignedReceiptsCount > 0
              ? `${unassignedReceiptsCount} receipt(s) are currently Unassigned—select a payer below to include them.`
              : `Split equally across ${activeParticipants.length} participant(s) in ${targetCurrency}.`}
          </p>
        </div>
      </div>

      {/* Balances + Minimal Settlement Plan */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Per-Person Net Balances */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-6">
          <h3 className="text-sm font-semibold text-slate-900">
            Participant Balances
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Positive means owed money; negative means owes the group
          </p>

          <div className="mt-4 divide-y divide-slate-100">
            {personSummaries.map((person) => {
              const isOwed = person.netCents > 0;
              const owes = person.netCents < 0;
              return (
                <div
                  key={person.name}
                  className="flex items-center justify-between gap-3 py-3 text-sm"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      {person.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      Paid {formatCents(person.paidCents, currencySymbol)} &bull;
                      Share {formatCents(person.shareCents, currencySymbol)}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 font-mono text-xs font-semibold ${
                      isOwed
                        ? "bg-emerald-50 text-emerald-700"
                        : owes
                        ? "bg-rose-50 text-rose-700"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {isOwed
                      ? `+${formatCents(person.netCents, currencySymbol)}`
                      : owes
                      ? `-${formatCents(person.netCents, currencySymbol)}`
                      : `${currencySymbol}0.00`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Minimal-Transfer Settlement Plan */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Minimal-Transfer Settlement Plan
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Fewest possible transfers to settle all balances in{" "}
                {targetCurrency}
              </p>
            </div>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
              {transfers.length}{" "}
              {transfers.length === 1 ? "transfer" : "transfers"}
            </span>
          </div>

          {transfers.length === 0 ? (
            <div className="mt-5 flex h-44 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-center">
              <CheckCircle2 className="h-7 w-7 text-emerald-500" />
              <p className="mt-2 text-sm font-medium text-slate-700">
                {totalGroupCents === 0
                  ? "No expenses assigned yet"
                  : "Everyone is settled up!"}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {totalGroupCents === 0
                  ? "Upload receipts and add participants to compute settlements."
                  : "All participants have paid their exact share."}
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-2.5">
              {transfers.map((transfer, idx) => (
                <div
                  key={`${transfer.from}-${transfer.to}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/50 px-4 py-3"
                >
                  <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                    <span className="font-semibold text-rose-700">
                      {transfer.from}
                    </span>
                    <span className="text-xs text-slate-500">pays</span>
                    <ArrowRight className="h-4 w-4 text-emerald-600" />
                    <span className="font-semibold text-emerald-800">
                      {transfer.to}
                    </span>
                  </div>
                  <span className="rounded-lg bg-white px-3 py-1 font-mono text-sm font-bold text-slate-900 shadow-2xs ring-1 ring-slate-200">
                    {formatCents(transfer.amountCents, currencySymbol)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Inline Receipt Payer Quick-Assign Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-slate-900">
            Assign Receipt Payers
          </h3>
          <p className="text-xs text-slate-500">
            Change who paid for any receipt to update net balances and
            settlements live
          </p>
        </div>

        {readyReceipts.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-5 py-10 text-center">
            <Users className="h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-medium text-slate-600">
              No processed receipts to split yet
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-2.5">Merchant</th>
                  <th className="px-5 py-2.5">Date</th>
                  <th className="px-5 py-2.5">Category</th>
                  <th className="px-5 py-2.5 text-right">
                    Converted ({targetCurrency})
                  </th>
                  <th className="px-5 py-2.5 text-right">Paid By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {readyReceipts.map((r) => {
                  const currentPayer = r.paidBy.trim() || "Unassigned";
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-2.5 font-medium text-slate-900">
                        {r.merchant.value ?? r.fileName}
                      </td>
                      <td className="px-5 py-2.5 font-mono text-xs text-slate-600">
                        {r.date.value ?? "—"}
                      </td>
                      <td className="px-5 py-2.5 text-xs text-slate-600">
                        {r.category.value ?? "—"}
                      </td>
                      <td className="px-5 py-2.5 text-right font-mono font-semibold text-slate-900">
                        {currencySymbol}
                        {(r.convertedTotal ?? 0).toLocaleString(undefined, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </td>
                      <td className="px-5 py-2.5 text-right">
                        <select
                          aria-label={`Paid by for ${
                            r.merchant.value ?? r.fileName
                          }`}
                          value={currentPayer}
                          onChange={(e) => onAssignPayer(r.id, e.target.value)}
                          className="h-8 cursor-pointer rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                        >
                          <option value="Unassigned">Unassigned</option>
                          {activeParticipants.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

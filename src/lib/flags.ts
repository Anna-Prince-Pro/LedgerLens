import type { PolicyRule, Receipt, ReceiptFlag } from "@/types/expense";

const ALCOHOL_PATTERN =
  /\b(beer|wine|whiskey|vodka|cocktail|alcohol|liquor|champagne|bar)\b/i;

function normalizeText(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

function findDuplicateFilenames(
  target: Receipt,
  allReceipts: Receipt[]
): string[] {
  const matches: string[] = [];
  const targetHash = target.fileHash.trim();
  const targetMerchant = normalizeText(target.merchant.value);
  const targetDate = (target.date.value ?? "").trim();
  const targetTotal = target.total.value;

  for (const other of allReceipts) {
    if (other.id === target.id) continue;

    const sameHash =
      targetHash.length > 0 &&
      other.fileHash.trim().length > 0 &&
      targetHash === other.fileHash.trim();

    const sameMetadata =
      targetMerchant.length > 0 &&
      targetDate.length > 0 &&
      targetTotal !== null &&
      other.total.value !== null &&
      normalizeText(other.merchant.value) === targetMerchant &&
      (other.date.value ?? "").trim() === targetDate &&
      Math.abs(targetTotal - other.total.value) <= 0.01;

    if (sameHash || sameMetadata) {
      matches.push(other.fileName);
    }
  }

  return matches;
}

export function evaluateReceiptFlags(
  receipts: Receipt[],
  policy: PolicyRule,
  targetCurrency: string
): Receipt[] {
  return receipts.map((receipt) => {
    if (receipt.status !== "ready") {
      return {
        ...receipt,
        flags: [],
      };
    }

    const flags: ReceiptFlag[] = [];

    // a. Unreadable
    if (receipt.isUnreadable) {
      flags.push({
        type: "unreadable",
        severity: "error",
        message:
          "Receipt is blurry, cropped, or unreadable. Review and enter fields manually.",
      });
    }

    // b. Duplicate
    const duplicateFiles = findDuplicateFilenames(receipt, receipts);
    if (duplicateFiles.length > 0) {
      flags.push({
        type: "duplicate",
        severity: "error",
        message: `Possible duplicate of ${duplicateFiles.join(", ")}`,
      });
    }

    // c. Missing core fields
    const missingFields: string[] = [];
    if (!receipt.merchant.value || receipt.merchant.value.trim() === "") {
      missingFields.push("Merchant");
    }
    if (!receipt.date.value || receipt.date.value.trim() === "") {
      missingFields.push("Date");
    }
    if (receipt.total.value === null || !Number.isFinite(receipt.total.value)) {
      missingFields.push("Total");
    }
    if (!receipt.currency.value || receipt.currency.value.trim() === "") {
      missingFields.push("Currency");
    }

    if (missingFields.length > 0) {
      flags.push({
        type: "missing_field",
        severity: "warning",
        message: `Missing ${
          missingFields.length === 1 ? "field" : "fields"
        }: ${missingFields.join(", ")}.`,
      });
    }

    // d. Line-item math mismatch
    const numericLineItems = receipt.lineItems.filter(
      (item) => typeof item.amount === "number" && Number.isFinite(item.amount)
    );
    if (
      numericLineItems.length > 0 &&
      receipt.total.value !== null &&
      Number.isFinite(receipt.total.value)
    ) {
      const itemsSum = numericLineItems.reduce(
        (sum, item) => sum + (item.amount as number),
        0
      );
      const totalVal = receipt.total.value;
      const taxVal =
        receipt.tax.value !== null && Number.isFinite(receipt.tax.value)
          ? receipt.tax.value
          : 0;

      const matchesDirectly = Math.abs(itemsSum - totalVal) <= 0.05;
      const matchesWithTax = Math.abs(itemsSum + taxVal - totalVal) <= 0.05;

      if (!matchesDirectly && !matchesWithTax) {
        flags.push({
          type: "math_mismatch",
          severity: "warning",
          message: `Line items sum (${itemsSum.toFixed(
            2
          )}) does not match receipt total (${totalVal.toFixed(2)}).`,
        });
      }
    }

    // e. Policy violations
    const convertedAmount = receipt.convertedTotal ?? 0;

    if (
      policy.maxMealAmount !== null &&
      Number.isFinite(policy.maxMealAmount) &&
      receipt.category.value === "Meals" &&
      convertedAmount > policy.maxMealAmount
    ) {
      flags.push({
        type: "policy_violation",
        severity: "warning",
        message: `Exceeds meal limit of ${policy.maxMealAmount} ${targetCurrency}.`,
      });
    }

    if (
      policy.maxSingleExpense !== null &&
      Number.isFinite(policy.maxSingleExpense) &&
      convertedAmount > policy.maxSingleExpense
    ) {
      flags.push({
        type: "policy_violation",
        severity: "warning",
        message: `Exceeds single-expense limit of ${policy.maxSingleExpense} ${targetCurrency}.`,
      });
    }

    if (policy.blockAlcohol) {
      const hasAlcoholItem = receipt.lineItems.some((item) =>
        ALCOHOL_PATTERN.test(item.description)
      );
      if (receipt.containsAlcohol === true || hasAlcoholItem) {
        flags.push({
          type: "policy_violation",
          severity: "warning",
          message: "Contains restricted item: Alcohol.",
        });
      }
    }

    return {
      ...receipt,
      flags,
    };
  });
}

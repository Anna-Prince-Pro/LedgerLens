export interface CurrencyConversionResult {
  convertedAmount: number;
  rate: number;
  rateDate: string;
}

interface CachedRate {
  rate: number;
  rateDate: string;
}

interface FrankfurterResponse {
  amount: number;
  base: string;
  date: string;
  rates: Record<string, number>;
}

const FRANKFURTER_BASE_URL = "https://api.frankfurter.dev/v1";
const EARLIEST_FRANKFURTER_DATE = "1999-01-04";

const rateCache = new Map<string, CachedRate>();
const inFlightRequests = new Map<string, Promise<CachedRate>>();

function roundToTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

function isValidHistoricalDate(date?: string | null): date is string {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return false;
  }

  const [yearStr, monthStr, dayStr] = date.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return false;
  }

  const todayUtc = new Date().toISOString().slice(0, 10);
  if (date > todayUtc || date < EARLIEST_FRANKFURTER_DATE) {
    return false;
  }

  return true;
}

async function fetchFrankfurterRate(
  dateSegment: string,
  from: string,
  to: string
): Promise<CachedRate> {
  const url = `${FRANKFURTER_BASE_URL}/${encodeURIComponent(
    dateSegment
  )}?base=${encodeURIComponent(from)}&symbols=${encodeURIComponent(to)}`;

  const signal =
    typeof AbortSignal !== "undefined" &&
    typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(10000)
      : undefined;

  const response = await fetch(url, signal ? { signal } : undefined);
  if (!response.ok) {
    throw new Error(
      `Frankfurter API error (${response.status}) for ${from}->${to} on ${dateSegment}`
    );
  }

  const data = (await response.json()) as FrankfurterResponse;
  const rate = data.rates?.[to];

  if (typeof rate !== "number" || !Number.isFinite(rate)) {
    throw new Error(
      `Frankfurter API did not return a valid rate for ${from}->${to}`
    );
  }

  return {
    rate,
    rateDate: data.date || dateSegment,
  };
}

async function getCachedRate(
  dateKey: string,
  from: string,
  to: string
): Promise<CachedRate> {
  const cacheKey = `${dateKey}|${from}|${to}`;
  const cached = rateCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const existingInFlight = inFlightRequests.get(cacheKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const promise = (async () => {
    try {
      let result: CachedRate;
      if (dateKey !== "latest") {
        try {
          result = await fetchFrankfurterRate(dateKey, from, to);
        } catch {
          // Fall back to latest if a historical date is unavailable in Frankfurter
          result = await fetchFrankfurterRate("latest", from, to);
        }
      } else {
        result = await fetchFrankfurterRate("latest", from, to);
      }

      rateCache.set(cacheKey, result);
      return result;
    } finally {
      inFlightRequests.delete(cacheKey);
    }
  })();

  inFlightRequests.set(cacheKey, promise);
  return promise;
}

export async function convertCurrency(
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  date?: string | null
): Promise<CurrencyConversionResult> {
  const from = fromCurrency.trim().toUpperCase();
  const to = toCurrency.trim().toUpperCase();

  if (!Number.isFinite(amount)) {
    throw new Error("Amount must be a finite number.");
  }

  if (from === to) {
    return {
      convertedAmount: roundToTwoDecimals(amount),
      rate: 1,
      rateDate: date || "same-currency",
    };
  }

  const dateKey = isValidHistoricalDate(date) ? date : "latest";
  const { rate, rateDate } = await getCachedRate(dateKey, from, to);
  const convertedAmount = roundToTwoDecimals(amount * rate);

  return {
    convertedAmount,
    rate,
    rateDate,
  };
}

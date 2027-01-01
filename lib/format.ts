const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/**
 * Formats an ISO calendar date (YYYY-MM-DD) as "10 January 2027".
 */
export function formatDisplayDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) {
    return isoDate;
  }
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthName = MONTHS[monthIndex];
  if (!monthName || day < 1 || day > 31) {
    return isoDate;
  }
  return `${day} ${monthName} ${year}`;
}

/**
 * Formats a timestamp in Asia/Kolkata as "10 January 2027, 2:30 pm".
 */
export function formatTimestampIst(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return isoTimestamp;
  }
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(date);
}

const CURRENCY_PREFIX: Record<string, string> = {
  INR: "₹",
  USD: "$",
  SGD: "S$",
  AED: "AED ",
};

/**
 * Formats integer minor units (e.g. paise) without floating-point arithmetic.
 * INR uses Indian grouping (e.g. ₹18,44,930).
 */
export function formatMoney(
  minorUnits: number,
  currency: string = "INR",
): string {
  const isNegative = minorUnits < 0;
  const abs = Math.abs(Math.trunc(minorUnits));
  const whole = Math.floor(abs / 100);
  const fraction = abs % 100;
  const locale = currency === "INR" ? "en-IN" : "en-US";
  const formattedWhole = new Intl.NumberFormat(locale).format(whole);
  const prefix = CURRENCY_PREFIX[currency] ?? `${currency} `;
  const suffix = fraction === 0 ? "" : `.${String(fraction).padStart(2, "0")}`;
  return `${isNegative ? "-" : ""}${prefix}${formattedWhole}${suffix}`;
}

/**
 * Formats integer minor units as a plain decimal string for form inputs (e.g. 4950000 -> "49500").
 */
export function formatMinorForInput(minorUnits: number): string {
  const abs = Math.abs(Math.trunc(minorUnits));
  const whole = Math.floor(abs / 100);
  const fraction = abs % 100;
  if (fraction === 0) return String(whole);
  const fracStr = String(fraction).padStart(2, "0").replace(/0+$/, "");
  return `${whole}.${fracStr}`;
}

/**
 * Parses a price string like "49500", "49,500", or "49,500.50" into whole minor units (paise).
 * Never uses floating-point arithmetic. Returns null if invalid or <= 0.
 */
export function parsePriceToMinor(raw: string): number | null {
  const cleaned = raw.trim().replace(/,/g, "");
  if (!cleaned) return null;
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;

  const wholePart = match[1];
  const fracPart = (match[2] ?? "").padEnd(2, "0");
  if (wholePart.length > 11) return null; // Prevent exceeding safe integer range

  const minor = Number(wholePart) * 100 + Number(fracPart);
  if (!Number.isSafeInteger(minor) || minor <= 0) {
    return null;
  }
  return minor;
}

/**
 * Parses a tax percentage string like "18" or "12.5" into basis points (1800, 1250).
 * Never uses floating-point arithmetic. Returns null if invalid or outside 0..100%.
 */
export function parseTaxPercentToBasisPoints(raw: string): number | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  const match = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;

  const wholePart = Number(match[1]);
  const fracPart = Number((match[2] ?? "").padEnd(2, "0"));
  const bps = wholePart * 100 + fracPart;
  if (bps < 0 || bps > 10_000) {
    return null;
  }
  return bps;
}

/**
 * Formats tax basis points as a percentage string (e.g. 1800 -> "18", 1250 -> "12.5").
 */
export function formatBasisPointsPercent(bps: number): string {
  const whole = Math.floor(bps / 100);
  const frac = bps % 100;
  if (frac === 0) return String(whole);
  return `${whole}.${String(frac).padStart(2, "0").replace(/0+$/, "")}`;
}

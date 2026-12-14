/**
 * INV-02 / ADR-05: Integer-paise monetary arithmetic.
 * No monetary computation in SURE SAVINGS uses IEEE-754 floating-point numbers.
 */
export type MoneyPaise = bigint;

export interface MoneyAmount {
  readonly amountPaise: MoneyPaise;
  readonly currency: "INR";
}

export function assertNonNegativePaise(amount: MoneyPaise, label = "amount"): MoneyPaise {
  if (amount < 0n) {
    throw new Error(`Negative monetary input is invalid for ${label}: ${amount.toString()}`);
  }
  return amount;
}

export function assertPositivePaise(amount: MoneyPaise, label = "amount"): MoneyPaise {
  if (amount <= 0n) {
    throw new Error(`Monetary amount must be positive for ${label}: ${amount.toString()}`);
  }
  return amount;
}

/**
 * Banker's rounding (half to even) on bigint division.
 * Matches Section 4.1.2: 100.5 -> 100, 101.5 -> 102, 102.5 -> 102, 103.5 -> 104.
 */
export function divideRoundHalfEven(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) {
    throw new Error("Denominator must be positive");
  }
  const negative = numerator < 0n;
  const absNumerator = negative ? -numerator : numerator;
  const quotient = absNumerator / denominator;
  const remainder = absNumerator % denominator;
  const doubled = remainder * 2n;

  let rounded = quotient;
  if (doubled > denominator) {
    rounded = quotient + 1n;
  } else if (doubled === denominator && quotient % 2n !== 0n) {
    rounded = quotient + 1n;
  }
  return negative ? -rounded : rounded;
}

/**
 * Compute basis-points percentage (e.g., 7000n = 70.00%) using half-even rounding.
 */
export function applyBasisPointsHalfEven(amountPaise: MoneyPaise, basisPoints: bigint): MoneyPaise {
  assertNonNegativePaise(amountPaise, "amountPaise");
  if (basisPoints < 0n || basisPoints > 10_000n) {
    throw new Error("Basis points must be between 0 and 10000");
  }
  return divideRoundHalfEven(amountPaise * basisPoints, 10_000n);
}

/**
 * Deterministic daily schedule distribution (Section 4.1.3):
 * First r days receive q + 1 paise; remaining D - r days receive q paise.
 * Guaranteed sum === remainingPaise exactly.
 */
export function distributeRemainderPaise(remainingPaise: MoneyPaise, days: number): MoneyPaise[] {
  assertNonNegativePaise(remainingPaise, "remainingPaise");
  if (!Number.isInteger(days) || days <= 0) {
    throw new Error("Days must be a positive integer");
  }
  const d = BigInt(days);
  const q = remainingPaise / d;
  const r = Number(remainingPaise % d);
  const schedule: MoneyPaise[] = new Array(days);
  for (let i = 0; i < days; i++) {
    schedule[i] = i < r ? q + 1n : q;
  }
  return schedule;
}

export function paiseToDecimalString(amountPaise: MoneyPaise): string {
  const negative = amountPaise < 0n;
  const abs = negative ? -amountPaise : amountPaise;
  const rupees = abs / 100n;
  const paise = abs % 100n;
  const formatted = `${rupees.toString()}.${paise.toString().padStart(2, "0")}`;
  return negative ? `-${formatted}` : formatted;
}

export function parseDecimalRupeesToPaise(input: string | number): MoneyPaise {
  const raw = typeof input === "number" ? input.toFixed(2) : input.trim().replace(/[₹,\s]/g, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(raw)) {
    throw new Error(`Invalid rupee amount string: "${input}"`);
  }
  const negative = raw.startsWith("-");
  const unsigned = negative ? raw.slice(1) : raw;
  const [wholePart, fracPart = ""] = unsigned.split(".");
  const whole = BigInt(wholePart || "0") * 100n;
  const frac = BigInt(fracPart.padEnd(2, "0"));
  const result = whole + frac;
  return negative ? -result : result;
}

export function formatInrPaise(amountPaise: MoneyPaise | string, showZeroPaise = false): string {
  const val = typeof amountPaise === "string" ? BigInt(amountPaise) : amountPaise;
  const negative = val < 0n;
  const abs = negative ? -val : val;
  const rupees = abs / 100n;
  const paise = Number(abs % 100n);
  const rupeeFormatted = formatIndianInteger(rupees);
  const suffix = paise !== 0 || showZeroPaise ? `.${paise.toString().padStart(2, "0")}` : "";
  return `${negative ? "-" : ""}₹${rupeeFormatted}${suffix}`;
}

function formatIndianInteger(n: bigint): string {
  const s = n.toString();
  if (s.length <= 3) return s;
  const lastThree = s.slice(-3);
  const rest = s.slice(0, -3);
  const grouped = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${grouped},${lastThree}`;
}

export function serializePaise(val: MoneyPaise): string {
  return val.toString();
}

export function deserializePaise(val: string | bigint | number): MoneyPaise {
  if (typeof val === "bigint") return val;
  if (typeof val === "number") {
    if (!Number.isSafeInteger(val)) {
      throw new Error("Unsafe integer passed to deserializePaise");
    }
    return BigInt(val);
  }
  return BigInt(val);
}

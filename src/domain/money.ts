/**
 * Exact integer monetary (Kuruş) and weight (Gram) arithmetic utilities.
 * Prevents IEEE-754 floating-point drift in all financial and scale calculations.
 *
 * 1 TL = 100 Kuruş
 * 1 kg = 1000 Gram
 * 1%   = 100 Basis Points (bps)
 */

export type Kurus = number;
export type RoundingMode = 'HALF_UP' | 'HALF_EVEN' | 'FLOOR' | 'CEIL';

export function assertSafeInteger(value: number, label: string): void {
  if (!Number.isFinite(value) || !Number.isSafeInteger(value)) {
    throw new Error(`${label} geçerli bir tam sayı olmalıdır (alınan: ${value})`);
  }
}

export function tlToKurus(tl: number): Kurus {
  if (!Number.isFinite(tl)) {
    throw new Error(`Geçersiz TL tutarı: ${tl}`);
  }
  return Math.round(tl * 100);
}

export function kurusToTl(kurus: Kurus): number {
  return kurus / 100;
}

export function kgToGrams(kg: number): number {
  if (!Number.isFinite(kg)) {
    throw new Error(`Geçersiz ağırlık (kg): ${kg}`);
  }
  return Math.round(kg * 1000);
}

export function gramsToKg(grams: number): number {
  return grams / 1000;
}

/**
 * Exact rational division (numerator / denominator) with explicit rounding mode.
 * Operates on integers to avoid float inaccuracy.
 */
export function divideAndRound(
  numerator: number,
  denominator: number,
  mode: RoundingMode = 'HALF_UP'
): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator)) {
    throw new Error(`Geçersiz sayısal değer: ${numerator} / ${denominator}`);
  }
  if (denominator <= 0) {
    throw new Error(`Bölen sıfırdan büyük olmalıdır: ${denominator}`);
  }
  if (numerator === 0) return 0;

  const sign = numerator < 0 ? -1 : 1;
  const absNum = Math.abs(numerator);
  const quotient = Math.floor(absNum / denominator);
  const remainder = absNum % denominator;

  if (remainder === 0) {
    return sign * quotient;
  }

  switch (mode) {
    case 'FLOOR':
      return sign > 0 ? quotient : -(quotient + 1);
    case 'CEIL':
      return sign > 0 ? quotient + 1 : -quotient;
    case 'HALF_UP': {
      const doubled = remainder * 2;
      const rounded = doubled >= denominator ? quotient + 1 : quotient;
      return sign * rounded;
    }
    case 'HALF_EVEN': {
      const doubled = remainder * 2;
      if (doubled > denominator) {
        return sign * (quotient + 1);
      }
      if (doubled < denominator) {
        return sign * quotient;
      }
      // Exact half: round to even
      const rounded = quotient % 2 === 0 ? quotient : quotient + 1;
      return sign * rounded;
    }
  }
}

/**
 * Computes line total in Kuruş: (netKg * unitPriceKurusPerKg) using exact gram math.
 */
export function calculateLineTotalKurus(
  netKg: number,
  unitPriceKurusPerKg: Kurus,
  roundingMode: RoundingMode = 'HALF_UP'
): Kurus {
  if (!Number.isFinite(netKg) || !Number.isFinite(unitPriceKurusPerKg)) {
    throw new Error('Ağırlık ve birim fiyat geçerli sayı olmalıdır.');
  }
  if (netKg < 0 || unitPriceKurusPerKg < 0) {
    throw new Error('Ağırlık ve birim fiyat negatif olamaz.');
  }
  const grams = kgToGrams(netKg);
  return divideAndRound(grams * unitPriceKurusPerKg, 1000, roundingMode);
}

/**
 * Applies a basis-point rate (e.g., 200 bps = 2.00%, 20 bps = 0.20%) to a Kuruş amount.
 */
export function applyBpsRateKurus(
  baseKurus: Kurus,
  rateBps: number,
  roundingMode: RoundingMode = 'HALF_UP'
): Kurus {
  if (!Number.isFinite(baseKurus) || !Number.isFinite(rateBps)) {
    throw new Error('Matrah ve kesinti oranı geçerli sayı olmalıdır.');
  }
  if (baseKurus < 0 || rateBps < 0) {
    throw new Error('Matrah ve kesinti oranı negatif olamaz.');
  }
  if (rateBps === 0 || baseKurus === 0) return 0;
  return divideAndRound(baseKurus * rateBps, 10000, roundingMode);
}

export function clampNonNegative(value: number): number {
  return value < 0 ? 0 : value;
}

export function formatTL(kurus: Kurus): string {
  const tl = kurusToTl(kurus);
  return new Intl.NumberFormat('tr-TR', {
    style: 'currency',
    currency: 'TRY',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(tl);
}

export function formatKg(kg: number, decimals = 2): string {
  return `${new Intl.NumberFormat('tr-TR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(kg)} kg`;
}

export function formatPercent(value: number, decimals = 1): string {
  return `%${new Intl.NumberFormat('tr-TR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value)}`;
}

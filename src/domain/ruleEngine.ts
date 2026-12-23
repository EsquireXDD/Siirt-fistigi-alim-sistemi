import {
  applyBpsRateKurus,
  calculateLineTotalKurus,
  clampNonNegative,
  divideAndRound,
  gramsToKg,
  kgToGrams,
  type Kurus,
} from './money';
import type {
  AdvanceAllocation,
  AdvanceRecord,
  DailyPriceEntry,
  DeductionBreakdown,
  PaymentStatus,
  Producer,
  QualityGradeCode,
  QualityInspection,
  QualityInspectionInput,
  ScaleDelivery,
  StockMovement,
  SystemRules,
} from './types';

/**
 * Automatically suggests a Siirt pistachio quality grade based on inspection parameters
 * and configurable Rule Engine thresholds.
 */
export function suggestQualityGrade(
  input: QualityInspectionInput,
  rules: SystemRules
): QualityGradeCode {
  if (input.isShelledInner || input.randimanPercent >= 88) {
    return 'IC_FISTIK';
  }
  if (input.isKavlak) {
    return 'KAVLAK';
  }
  if (
    input.randimanPercent >= rules.grade1MinRandiman &&
    input.citlakPercent >= rules.grade1MinCitlak
  ) {
    return 'ANA_CITLAK_1';
  }
  if (
    input.randimanPercent >= rules.grade2MinRandiman &&
    input.citlakPercent >= rules.grade2MinCitlak
  ) {
    return 'IKINCI_KALITE';
  }
  return 'KAPALI_KIRMIZI';
}

/**
 * Resolves the applicable price entry according to SystemRules.pricingPolicy:
 * - AT_WEIGHING_TIME: latest entry with effectiveFrom <= weighedAt (or most recent prior date)
 * - END_OF_DAY_FINAL: latest entry on deliveryDate (or most recent prior date)
 */
export function resolveApplicablePrice(
  gradeCode: QualityGradeCode,
  deliveryDate: string,
  weighedAt: string,
  priceHistory: DailyPriceEntry[],
  rules: SystemRules
): DailyPriceEntry | null {
  const forGrade = priceHistory.filter((p) => p.gradeCode === gradeCode);
  if (forGrade.length === 0) return null;

  const sorted = [...forGrade].sort((a, b) =>
    a.effectiveFrom.localeCompare(b.effectiveFrom)
  );

  // If daily price approval lock is enabled, strictly require a price entry published on deliveryDate
  if (rules.requireTodayPriceApproval) {
    const todayEntries = sorted.filter((p) => p.date === deliveryDate);
    if (todayEntries.length === 0) return null;
    if (rules.pricingPolicy === 'END_OF_DAY_FINAL') {
      return todayEntries[todayEntries.length - 1];
    }
    const upToTs = todayEntries.filter((p) => p.effectiveFrom <= weighedAt);
    return upToTs.length > 0 ? upToTs[upToTs.length - 1] : todayEntries[0];
  }

  if (rules.pricingPolicy === 'END_OF_DAY_FINAL') {
    const upToDate = sorted.filter((p) => p.date <= deliveryDate);
    if (upToDate.length === 0) return sorted[0];
    return upToDate[upToDate.length - 1];
  }

  // AT_WEIGHING_TIME: latest price active at exact weighing timestamp
  const upToTimestamp = sorted.filter((p) => p.effectiveFrom <= weighedAt);
  if (upToTimestamp.length === 0) {
    // Fallback to latest price on or before deliveryDate if weighedAt is earlier than first log
    const upToDate = sorted.filter((p) => p.date <= deliveryDate);
    return upToDate.length > 0 ? upToDate[upToDate.length - 1] : sorted[0];
  }
  return upToTimestamp[upToTimestamp.length - 1];
}

export interface SettlementInput {
  grossWeightKg: number;
  tareWeightKg: number;
  inspectionInput: QualityInspectionInput;
  assignedGrade?: QualityGradeCode;
  unitPriceKurus: Kurus;
  isCooperativeMember: boolean;
  openAdvances: AdvanceRecord[];
  manualAdvanceOffsetKurus?: Kurus;
  rules: SystemRules;
}

export interface SettlementResult {
  netWeightKg: number;
  effectivePayableWeightKg: number;
  inspection: QualityInspection;
  grossAmountKurus: Kurus;
  deductions: DeductionBreakdown;
  netBeforeAdvanceKurus: Kurus;
  advanceOffsetKurus: Kurus;
  advanceAllocations: AdvanceAllocation[];
  netPayableKurus: Kurus;
}

/**
 * Pure, deterministic settlement calculation engine.
 * Guarantees:
 * - Zero floating-point drift (all money in integer Kuruş, weights via integer grams)
 * - Advance offset NEVER exceeds netBeforeAdvanceKurus (no negative payout)
 * - Advance offset NEVER exceeds sum of open producer advances
 * - FIFO allocation across multiple open advances
 */
export function calculateDeliverySettlement(input: SettlementInput): SettlementResult {
  const {
    grossWeightKg,
    tareWeightKg,
    inspectionInput,
    unitPriceKurus,
    isCooperativeMember,
    openAdvances,
    manualAdvanceOffsetKurus,
    rules,
  } = input;

  const grossGrams = kgToGrams(grossWeightKg);
  const tareGrams = kgToGrams(tareWeightKg);
  const netGrams = clampNonNegative(grossGrams - tareGrams);
  const netWeightKg = gramsToKg(netGrams);

  const suggestedGrade = suggestQualityGrade(inspectionInput, rules);
  const assignedGrade = input.assignedGrade ?? suggestedGrade;

  // Moisture excess & fire calculation
  const moistureExcessPercent = Math.max(
    0,
    Number((inspectionInput.moisturePercent - rules.moistureThresholdPercent).toFixed(2))
  );
  const fireDeductionPercent = Number(
    Math.min(50, moistureExcessPercent * rules.moistureFireMultiplier).toFixed(2)
  );
  const fireRateBps = Math.round(fireDeductionPercent * 100);

  let fireWeightKg = 0;
  let effectivePayableWeightKg = netWeightKg;
  let grossAmountKurus: Kurus = 0;
  let fireDeductionKurus: Kurus = 0;

  if (rules.fireDeductionMode === 'DEDUCT_FROM_WEIGHT') {
    const fireGrams = divideAndRound(netGrams * fireRateBps, 10000, rules.roundingMode);
    const effectiveGrams = clampNonNegative(netGrams - fireGrams);
    fireWeightKg = gramsToKg(fireGrams);
    effectivePayableWeightKg = gramsToKg(effectiveGrams);
    grossAmountKurus = calculateLineTotalKurus(
      effectivePayableWeightKg,
      unitPriceKurus,
      rules.roundingMode
    );
    // Monetary equivalent of fire for transparency in receipts
    const rawGross = calculateLineTotalKurus(netWeightKg, unitPriceKurus, rules.roundingMode);
    fireDeductionKurus = clampNonNegative(rawGross - grossAmountKurus);
  } else {
    // DEDUCT_FROM_AMOUNT: Full net weight priced, fire deducted as a monetary line
    grossAmountKurus = calculateLineTotalKurus(netWeightKg, unitPriceKurus, rules.roundingMode);
    fireDeductionKurus = applyBpsRateKurus(grossAmountKurus, fireRateBps, rules.roundingMode);
  }

  // Statutory deductions (Stopaj, Borsa Tescil, Bağkur) calculated on taxable base
  const taxableBaseKurus =
    rules.fireDeductionMode === 'DEDUCT_FROM_AMOUNT'
      ? clampNonNegative(grossAmountKurus - fireDeductionKurus)
      : grossAmountKurus;

  const stopajRateBps = isCooperativeMember
    ? rules.cooperativeStopajRateBps
    : rules.stopajRateBps;

  const stopajKurus = applyBpsRateKurus(taxableBaseKurus, stopajRateBps, rules.roundingMode);
  const borsaKurus = applyBpsRateKurus(
    taxableBaseKurus,
    rules.borsaTescilRateBps,
    rules.roundingMode
  );
  const bagkurKurus = applyBpsRateKurus(
    taxableBaseKurus,
    rules.bagkurKesintiRateBps,
    rules.roundingMode
  );
  const platformCommissionRateBps = rules.platformCommissionRateBps ?? 100;
  const platformCommissionKurus = applyBpsRateKurus(
    taxableBaseKurus,
    platformCommissionRateBps,
    rules.roundingMode
  );

  const totalStatutoryDeductionsKurus =
    stopajKurus +
    borsaKurus +
    bagkurKurus +
    platformCommissionKurus +
    (rules.fireDeductionMode === 'DEDUCT_FROM_AMOUNT' ? fireDeductionKurus : 0);

  const netBeforeAdvanceKurus = clampNonNegative(
    grossAmountKurus - totalStatutoryDeductionsKurus
  );

  // Advance offset allocation according to Rule Engine policy
  const sortedOpenAdvances = [...openAdvances]
    .filter((a) => a.remainingKurus > 0 && a.status !== 'KAPANDI')
    .sort((a, b) => a.issuedAt.localeCompare(b.issuedAt));

  const totalOpenAdvanceKurus = sortedOpenAdvances.reduce(
    (sum, a) => sum + a.remainingKurus,
    0
  );

  let targetAdvanceOffsetKurus: Kurus = 0;

  if (rules.advanceOffsetPolicy === 'MANUAL_ONLY') {
    const requested = manualAdvanceOffsetKurus ?? 0;
    targetAdvanceOffsetKurus = Math.min(
      clampNonNegative(requested),
      totalOpenAdvanceKurus,
      netBeforeAdvanceKurus
    );
  } else if (rules.advanceOffsetPolicy === 'PROPORTIONAL_CAP_PERCENT') {
    const capBps = Math.round(
      Math.min(100, Math.max(0, rules.advanceMaxCapPercent)) * 100
    );
    const maxCapKurus = applyBpsRateKurus(netBeforeAdvanceKurus, capBps, rules.roundingMode);
    const desired =
      manualAdvanceOffsetKurus !== undefined
        ? Math.min(clampNonNegative(manualAdvanceOffsetKurus), maxCapKurus)
        : maxCapKurus;
    targetAdvanceOffsetKurus = Math.min(desired, totalOpenAdvanceKurus, netBeforeAdvanceKurus);
  } else {
    // FIFO_FULL_UP_TO_NET
    const desired =
      manualAdvanceOffsetKurus !== undefined
        ? clampNonNegative(manualAdvanceOffsetKurus)
        : totalOpenAdvanceKurus;
    targetAdvanceOffsetKurus = Math.min(desired, totalOpenAdvanceKurus, netBeforeAdvanceKurus);
  }

  // Allocate targetAdvanceOffsetKurus across open advances in FIFO order
  const advanceAllocations: AdvanceAllocation[] = [];
  let remainingToAllocate = targetAdvanceOffsetKurus;

  for (const adv of sortedOpenAdvances) {
    if (remainingToAllocate <= 0) break;
    const alloc = Math.min(adv.remainingKurus, remainingToAllocate);
    if (alloc > 0) {
      advanceAllocations.push({ advanceId: adv.id, allocatedKurus: alloc });
      remainingToAllocate -= alloc;
    }
  }

  const advanceOffsetKurus = advanceAllocations.reduce(
    (sum, item) => sum + item.allocatedKurus,
    0
  );

  const netPayableKurus = clampNonNegative(netBeforeAdvanceKurus - advanceOffsetKurus);

  const inspection: QualityInspection = {
    ...inspectionInput,
    suggestedGrade,
    assignedGrade,
    moistureExcessPercent,
    fireDeductionPercent,
  };

  const deductions: DeductionBreakdown = {
    fireWeightKg,
    fireDeductionKurus,
    stopajRateBps,
    stopajKurus,
    borsaRateBps: rules.borsaTescilRateBps,
    borsaKurus,
    bagkurRateBps: rules.bagkurKesintiRateBps,
    bagkurKurus,
    platformCommissionRateBps,
    platformCommissionKurus,
    totalStatutoryDeductionsKurus,
  };

  return {
    netWeightKg,
    effectivePayableWeightKg,
    inspection,
    grossAmountKurus,
    deductions,
    netBeforeAdvanceKurus,
    advanceOffsetKurus,
    advanceAllocations,
    netPayableKurus,
  };
}

/**
 * Applies a payment to a delivery and computes the updated payment status.
 */
export function derivePaymentStatus(
  netPayableKurus: Kurus,
  paidAmountKurus: Kurus
): PaymentStatus {
  if (netPayableKurus === 0 || paidAmountKurus >= netPayableKurus) {
    return 'ODENDI';
  }
  if (paidAmountKurus > 0) {
    return 'KISMI_ODENDI';
  }
  return 'BEKLIYOR';
}

/**
 * Recalculates unpaid same-day deliveries when a new price is published
 * ONLY IF rules.pricingPolicy === 'END_OF_DAY_FINAL'.
 * If policy is 'AT_WEIGHING_TIME', returns deliveries unchanged.
 */
export function recalculateSameDayDeliveriesIfNeeded(
  deliveries: ScaleDelivery[],
  newPrice: DailyPriceEntry,
  producers: Producer[],
  rules: SystemRules,
  advances: AdvanceRecord[] = []
): {
  updatedDeliveries: ScaleDelivery[];
  updatedAdvances: AdvanceRecord[];
  affectedCount: number;
  refundedAdvanceKurus: Kurus;
} {
  if (rules.pricingPolicy !== 'END_OF_DAY_FINAL') {
    return {
      updatedDeliveries: deliveries,
      updatedAdvances: advances,
      affectedCount: 0,
      refundedAdvanceKurus: 0,
    };
  }

  let affectedCount = 0;
  let refundedAdvanceKurus = 0;
  const producerMap = new Map(producers.map((p) => [p.id, p]));
  const advanceRefundById = new Map<string, Kurus>();

  const updatedDeliveries = deliveries.map((d) => {
    // Only recalculate active, same-day, matching grade, and NOT yet paid (paidAmountKurus === 0)
    if (
      d.status === 'IPTAL' ||
      d.deliveryDate !== newPrice.date ||
      d.inspection.assignedGrade !== newPrice.gradeCode ||
      d.paidAmountKurus > 0
    ) {
      return d;
    }

    const producer = producerMap.get(d.producerId);
    const settlement = calculateDeliverySettlement({
      grossWeightKg: d.grossWeightKg,
      tareWeightKg: d.tareWeightKg,
      inspectionInput: d.inspection,
      assignedGrade: d.inspection.assignedGrade,
      unitPriceKurus: newPrice.pricePerKgKurus,
      isCooperativeMember: producer?.isCooperativeMember ?? false,
      openAdvances:
        d.advanceOffsetKurus > 0
          ? [
              {
                id: 'PRESERVED',
                producerId: d.producerId,
                type: 'NAKIT',
                description: 'Mevcut Mahsup',
                amountKurus: d.advanceOffsetKurus,
                remainingKurus: d.advanceOffsetKurus,
                issuedAt: d.weighedAt,
                status: 'ACIK',
              },
            ]
          : [],
      manualAdvanceOffsetKurus: d.advanceOffsetKurus,
      rules,
    });

    // If price dropped so netBeforeAdvance < previous advanceOffsetKurus,
    // refund the excess deducted advance back to the producer's open advances (LIFO on allocations).
    let nextAllocations = d.advanceAllocations;
    const excessOffset = Math.max(0, d.advanceOffsetKurus - settlement.advanceOffsetKurus);
    if (excessOffset > 0 && d.advanceAllocations.length > 0) {
      let toRefund = excessOffset;
      const reversed = [...d.advanceAllocations].reverse();
      const kept: AdvanceAllocation[] = [];
      for (const alloc of reversed) {
        if (toRefund <= 0) {
          kept.push(alloc);
          continue;
        }
        const refundHere = Math.min(alloc.allocatedKurus, toRefund);
        advanceRefundById.set(
          alloc.advanceId,
          (advanceRefundById.get(alloc.advanceId) ?? 0) + refundHere
        );
        refundedAdvanceKurus += refundHere;
        toRefund -= refundHere;
        const remainingAlloc = alloc.allocatedKurus - refundHere;
        if (remainingAlloc > 0) {
          kept.push({ ...alloc, allocatedKurus: remainingAlloc });
        }
      }
      nextAllocations = kept.reverse();
    }

    affectedCount += 1;
    return {
      ...d,
      unitPriceKurus: newPrice.pricePerKgKurus,
      priceEntryId: newPrice.id,
      grossAmountKurus: settlement.grossAmountKurus,
      deductions: settlement.deductions,
      advanceOffsetKurus: settlement.advanceOffsetKurus,
      advanceAllocations: nextAllocations,
      netPayableKurus: settlement.netPayableKurus,
      paymentStatus: derivePaymentStatus(settlement.netPayableKurus, d.paidAmountKurus),
    };
  });

  const updatedAdvances =
    advanceRefundById.size === 0
      ? advances
      : advances.map((adv) => {
          const refund = advanceRefundById.get(adv.id);
          if (!refund) return adv;
          const nextRem = Math.min(adv.amountKurus, adv.remainingKurus + refund);
          return {
            ...adv,
            remainingKurus: nextRem,
            status:
              nextRem >= adv.amountKurus
                ? ('ACIK' as const)
                : nextRem > 0
                  ? ('KISMI_MAHSUP' as const)
                  : ('KAPANDI' as const),
          };
        });

  return { updatedDeliveries, updatedAdvances, affectedCount, refundedAdvanceKurus };
}

/**
 * Computes warehouse stock balance per quality grade from immutable movement ledger.
 */
export function computeWarehouseStock(
  movements: StockMovement[],
  capacityKg: number
): {
  byGrade: Record<QualityGradeCode, number>;
  totalKg: number;
  occupancyPercent: number;
} {
  // Accumulate signed integer grams first so calculation is order-independent
  // (works identically whether movements are stored newest-first or oldest-first).
  const signedGramsByGrade: Record<QualityGradeCode, number> = {
    ANA_CITLAK_1: 0,
    IKINCI_KALITE: 0,
    KAVLAK: 0,
    KAPALI_KIRMIZI: 0,
    IC_FISTIK: 0,
  };

  for (const m of movements) {
    const grams = kgToGrams(m.weightKg);
    if (m.type === 'GIRIS') {
      signedGramsByGrade[m.gradeCode] += grams;
    } else {
      signedGramsByGrade[m.gradeCode] -= grams;
    }
  }

  const byGrade: Record<QualityGradeCode, number> = {
    ANA_CITLAK_1: gramsToKg(clampNonNegative(signedGramsByGrade.ANA_CITLAK_1)),
    IKINCI_KALITE: gramsToKg(clampNonNegative(signedGramsByGrade.IKINCI_KALITE)),
    KAVLAK: gramsToKg(clampNonNegative(signedGramsByGrade.KAVLAK)),
    KAPALI_KIRMIZI: gramsToKg(clampNonNegative(signedGramsByGrade.KAPALI_KIRMIZI)),
    IC_FISTIK: gramsToKg(clampNonNegative(signedGramsByGrade.IC_FISTIK)),
  };

  const totalGrams = Object.values(byGrade).reduce((acc, kg) => acc + kgToGrams(kg), 0);
  const totalKg = gramsToKg(totalGrams);
  const occupancyPercent =
    capacityKg > 0 ? Math.min(100, Number(((totalKg / capacityKg) * 100).toFixed(1))) : 0;

  return { byGrade, totalKg, occupancyPercent };
}

/**
 * Generates next sequential receipt number (e.g., SF-2026-0011) safely.
 */
export function generateNextReceiptNo(
  deliveries: ScaleDelivery[],
  year: number = new Date().getFullYear()
): string {
  const prefix = `SF-${year}-`;
  let maxSeq = 0;
  for (const d of deliveries) {
    if (d.receiptNo.startsWith(prefix)) {
      const seq = parseInt(d.receiptNo.slice(prefix.length), 10);
      if (!Number.isNaN(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

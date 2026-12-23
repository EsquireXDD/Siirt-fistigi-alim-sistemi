import { describe, expect, it } from 'vitest';
import { calculateLineTotalKurus, tlToKurus } from './money';
import {
  calculateDeliverySettlement,
  computeWarehouseStock,
  generateNextReceiptNo,
  recalculateSameDayDeliveriesIfNeeded,
  resolveApplicablePrice,
} from './ruleEngine';
import {
  DEFAULT_SYSTEM_RULES,
  type AdvanceRecord,
  type DailyPriceEntry,
  type Producer,
  type ScaleDelivery,
  type StockMovement,
} from './types';

describe('Adversarial & Chaos Edge-Case Tests', () => {
  it('handles out-of-order priceHistory entries accurately', () => {
    const unorderedPrices: DailyPriceEntry[] = [
      {
        id: 'P-LATE',
        date: '2026-09-15',
        effectiveFrom: '2026-09-15T15:00:00.000Z',
        gradeCode: 'ANA_CITLAK_1',
        pricePerKgKurus: tlToKurus(520),
        updatedBy: 'Komisyon',
        reason: 'Öğleden sonra',
      },
      {
        id: 'P-EARLY',
        date: '2026-09-15',
        effectiveFrom: '2026-09-15T08:00:00.000Z',
        gradeCode: 'ANA_CITLAK_1',
        pricePerKgKurus: tlToKurus(480),
        updatedBy: 'Komisyon',
        reason: 'Sabah',
      },
    ];

    const resolved = resolveApplicablePrice(
      'ANA_CITLAK_1',
      '2026-09-15',
      '2026-09-15T11:00:00.000Z',
      unorderedPrices,
      { ...DEFAULT_SYSTEM_RULES, pricingPolicy: 'AT_WEIGHING_TIME' }
    );
    expect(resolved?.id).toBe('P-EARLY');
  });

  it('handles micro-delivery (1 gram at 1 kuruş) without division error or negative values', () => {
    expect(calculateLineTotalKurus(0.001, 1, 'HALF_UP')).toBe(0);
    expect(calculateLineTotalKurus(0.001, 1, 'CEIL')).toBe(1);

    const res = calculateDeliverySettlement({
      grossWeightKg: 0.001,
      tareWeightKg: 0,
      inspectionInput: { randimanPercent: 48, citlakPercent: 90, moisturePercent: 5, caliber: 'JUMBO' },
      unitPriceKurus: 1,
      isCooperativeMember: false,
      openAdvances: [],
      rules: DEFAULT_SYSTEM_RULES,
    });
    expect(res.netWeightKg).toBe(0.001);
    expect(res.netPayableKurus).toBe(0);
  });

  it('resets receipt sequence cleanly on new year rollover (2026 -> 2027)', () => {
    const deliveries2026 = [
      { receiptNo: 'SF-2026-0042' } as ScaleDelivery,
      { receiptNo: 'SF-2026-0199' } as ScaleDelivery,
    ];
    expect(generateNextReceiptNo(deliveries2026, 2026)).toBe('SF-2026-0200');
    expect(generateNextReceiptNo(deliveries2026, 2027)).toBe('SF-2027-0001');
  });

  it('keeps advance accounting conserved during multi-step price oscillation (500 -> 400 -> 550)', () => {
    const producer: Producer = {
      id: 'P-OSC',
      tcKimlikNo: '24851930412',
      fullName: 'Osilasyon Test',
      phone: '05320000000',
      region: 'Tillo',
      village: 'Köy',
      orchardAreaDecares: 10,
      bankName: 'Ziraat',
      iban: 'TR330001000248519304125001',
      isCooperativeMember: true,
      createdAt: '2026-01-01T00:00:00Z',
    };

    const advance: AdvanceRecord = {
      id: 'AVN-OSC',
      producerId: 'P-OSC',
      type: 'NAKIT',
      description: 'Avans',
      amountKurus: tlToKurus(50000),
      remainingKurus: tlToKurus(600),
      issuedAt: '2026-09-01T08:00:00Z',
      status: 'KISMI_MAHSUP',
    };

    const delivery = {
      id: 'D-OSC',
      receiptNo: 'SF-2026-0077',
      batchNo: 'B77',
      producerId: 'P-OSC',
      deliveryDate: '2026-09-15',
      weighedAt: '2026-09-15T09:00:00Z',
      grossWeightKg: 100,
      tareWeightKg: 0,
      netWeightKg: 100,
      effectivePayableWeightKg: 100,
      inspection: {
        randimanPercent: 48,
        citlakPercent: 90,
        moisturePercent: 5,
        caliber: 'JUMBO',
        suggestedGrade: 'ANA_CITLAK_1',
        assignedGrade: 'ANA_CITLAK_1',
        moistureExcessPercent: 0,
        fireDeductionPercent: 0,
      },
      unitPriceKurus: tlToKurus(500),
      priceEntryId: 'P1',
      grossAmountKurus: tlToKurus(50000),
      deductions: {
        fireWeightKg: 0,
        fireDeductionKurus: 0,
        stopajRateBps: 100,
        stopajKurus: tlToKurus(500),
        borsaRateBps: 20,
        borsaKurus: tlToKurus(100),
        bagkurRateBps: 0,
        bagkurKurus: 0,
        totalStatutoryDeductionsKurus: tlToKurus(600),
      },
      advanceOffsetKurus: tlToKurus(49400),
      advanceAllocations: [{ advanceId: 'AVN-OSC', allocatedKurus: tlToKurus(49400) }],
      netPayableKurus: 0,
      paidAmountKurus: 0,
      paymentStatus: 'BEKLIYOR',
      warehouseZone: 'A-Blok',
      status: 'AKTIF',
    } as ScaleDelivery;

    const rules = { ...DEFAULT_SYSTEM_RULES, pricingPolicy: 'END_OF_DAY_FINAL' as const };

    // Drop to 400
    const step1 = recalculateSameDayDeliveriesIfNeeded(
      [delivery],
      {
        id: 'P-400',
        date: '2026-09-15',
        effectiveFrom: '2026-09-15T12:00:00Z',
        gradeCode: 'ANA_CITLAK_1',
        pricePerKgKurus: tlToKurus(400),
        updatedBy: 'K',
        reason: 'Düşüş',
      },
      [producer],
      rules,
      [advance]
    );

    // Rise back to 550
    const step2 = recalculateSameDayDeliveriesIfNeeded(
      step1.updatedDeliveries,
      {
        id: 'P-550',
        date: '2026-09-15',
        effectiveFrom: '2026-09-15T16:00:00Z',
        gradeCode: 'ANA_CITLAK_1',
        pricePerKgKurus: tlToKurus(550),
        updatedBy: 'K',
        reason: 'Yükseliş',
      },
      [producer],
      rules,
      step1.updatedAdvances
    );

    // Exact advance conservation: amountKurus - remainingKurus === delivery.advanceOffsetKurus
    const advAfter = step2.updatedAdvances[0];
    const delAfter = step2.updatedDeliveries[0];
    expect(advAfter.amountKurus - advAfter.remainingKurus).toBe(delAfter.advanceOffsetKurus);
  });

  it('computes identical warehouse stock regardless of movement array permutation', () => {
    const baseMovements: StockMovement[] = [
      { id: '1', gradeCode: 'ANA_CITLAK_1', type: 'GIRIS', weightKg: 1000, referenceId: 'R1', warehouseZone: 'A', timestamp: '2026-09-15T08:00:00Z', note: '' },
      { id: '2', gradeCode: 'ANA_CITLAK_1', type: 'CIKIS', weightKg: 400.25, referenceId: 'S1', warehouseZone: 'A', timestamp: '2026-09-15T10:00:00Z', note: '' },
      { id: '3', gradeCode: 'ANA_CITLAK_1', type: 'GIRIS', weightKg: 250.75, referenceId: 'R2', warehouseZone: 'A', timestamp: '2026-09-15T11:00:00Z', note: '' },
      { id: '4', gradeCode: 'ANA_CITLAK_1', type: 'FIRE_DUZELTME', weightKg: 50.5, referenceId: 'F1', warehouseZone: 'A', timestamp: '2026-09-15T12:00:00Z', note: '' },
    ];

    const forward = computeWarehouseStock(baseMovements, 10000);
    const reversed = computeWarehouseStock([...baseMovements].reverse(), 10000);
    const exitsFirst = computeWarehouseStock(
      [baseMovements[1], baseMovements[3], baseMovements[0], baseMovements[2]],
      10000
    );

    expect(forward.byGrade.ANA_CITLAK_1).toBe(800);
    expect(reversed.byGrade.ANA_CITLAK_1).toBe(800);
    expect(exitsFirst.byGrade.ANA_CITLAK_1).toBe(800);
  });
});

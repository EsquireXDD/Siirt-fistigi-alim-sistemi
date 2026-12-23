import { describe, expect, it } from 'vitest';
import { computeCashFlowSummary, computeProducerBalances } from './analytics';
import { buildDeliveryStorno, executeAtomicStockExit } from './concurrency';
import { gramsToKg, kgToGrams, tlToKurus, type RoundingMode } from './money';
import {
  calculateDeliverySettlement,
  computeWarehouseStock,
  derivePaymentStatus,
  recalculateSameDayDeliveriesIfNeeded,
} from './ruleEngine';
import {
  DEFAULT_SYSTEM_RULES,
  type AdvanceOffsetPolicy,
  type AdvanceRecord,
  type DailyPriceEntry,
  type FireDeductionMode,
  type PaymentTransaction,
  type Producer,
  type ScaleDelivery,
  type StockMovement,
  type SystemRules,
} from './types';
import { validatePaymentInput } from './validators';

// Deterministic PRNG (Mulberry32) for reproducible fuzz testing
function mulberry32(seed: number) {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('1. Property-Based / Fuzzing Test (1.000 Rastgele Senaryoda Kuruş Korunum Yasaları)', () => {
  it('preserves exact kuruş conservation laws & non-negativity across 1,000 randomized combinations', () => {
    const rand = mulberry32(20260915);
    const roundingModes: RoundingMode[] = ['HALF_UP', 'HALF_EVEN', 'FLOOR', 'CEIL'];
    const advancePolicies: AdvanceOffsetPolicy[] = [
      'FIFO_FULL_UP_TO_NET',
      'PROPORTIONAL_CAP_PERCENT',
      'MANUAL_ONLY',
    ];
    const fireModes: FireDeductionMode[] = ['DEDUCT_FROM_WEIGHT', 'DEDUCT_FROM_AMOUNT'];

    for (let i = 0; i < 1000; i++) {
      const tareWeightKg = Number((rand() * 500).toFixed(3));
      const netDelta = Number((0.001 + rand() * 15000).toFixed(3));
      const grossWeightKg = Number((tareWeightKg + netDelta).toFixed(3));
      const unitPriceKurus = Math.floor(10000 + rand() * 120000); // 100 TL - 1300 TL
      const moisturePercent = Number((rand() * 35).toFixed(2));
      const randimanPercent = Number((20 + rand() * 80).toFixed(1));
      const citlakPercent = Number((rand() * 100).toFixed(1));

      const rules: SystemRules = {
        ...DEFAULT_SYSTEM_RULES,
        roundingMode: roundingModes[i % roundingModes.length],
        advanceOffsetPolicy: advancePolicies[i % advancePolicies.length],
        advanceMaxCapPercent: Math.floor(10 + rand() * 90),
        fireDeductionMode: fireModes[i % fireModes.length],
        stopajRateBps: Math.floor(rand() * 500),
        cooperativeStopajRateBps: Math.floor(rand() * 300),
        borsaTescilRateBps: Math.floor(rand() * 100),
        bagkurKesintiRateBps: Math.floor(rand() * 200),
        moistureThresholdPercent: Number((4 + rand() * 5).toFixed(1)),
        moistureFireMultiplier: Number((0.5 + rand() * 2.5).toFixed(2)),
      };

      const advCount = Math.floor(rand() * 5);
      const openAdvances: AdvanceRecord[] = Array.from({ length: advCount }, (_, idx) => {
        const amt = Math.floor(100 + rand() * 5_000_000);
        return {
          id: `ADV-${i}-${idx}`,
          producerId: 'P-FUZZ',
          type: 'NAKIT',
          description: 'Fuzz',
          amountKurus: amt,
          remainingKurus: amt,
          issuedAt: `2026-0${(idx % 8) + 1}-01T10:00:00Z`,
          status: 'ACIK',
        };
      });

      const totalOpenAdv = openAdvances.reduce((s, a) => s + a.remainingKurus, 0);
      const manualAdvanceOffsetKurus =
        rules.advanceOffsetPolicy === 'MANUAL_ONLY' && rand() > 0.3
          ? Math.floor(rand() * (totalOpenAdv + 10000))
          : undefined;

      const res = calculateDeliverySettlement({
        grossWeightKg,
        tareWeightKg,
        inspectionInput: {
          randimanPercent,
          citlakPercent,
          moisturePercent,
          caliber: 'IRI',
        },
        unitPriceKurus,
        isCooperativeMember: rand() > 0.5,
        openAdvances,
        manualAdvanceOffsetKurus,
        rules,
      });

      // INVARIANT 1: All monetary figures must be safe, non-negative integers
      expect(Number.isSafeInteger(res.grossAmountKurus)).toBe(true);
      expect(Number.isSafeInteger(res.deductions.totalStatutoryDeductionsKurus)).toBe(true);
      expect(Number.isSafeInteger(res.netBeforeAdvanceKurus)).toBe(true);
      expect(Number.isSafeInteger(res.advanceOffsetKurus)).toBe(true);
      expect(Number.isSafeInteger(res.netPayableKurus)).toBe(true);
      expect(res.netPayableKurus).toBeGreaterThanOrEqual(0);
      expect(res.advanceOffsetKurus).toBeGreaterThanOrEqual(0);

      // INVARIANT 2: Exact Kuruş Conservation Law (no kuruş lost or created)
      expect(res.netBeforeAdvanceKurus + res.deductions.totalStatutoryDeductionsKurus).toBe(
        res.grossAmountKurus
      );
      expect(res.netPayableKurus + res.advanceOffsetKurus).toBe(res.netBeforeAdvanceKurus);

      // INVARIANT 3: Advance offset cannot exceed open debt or netBeforeAdvance
      expect(res.advanceOffsetKurus).toBeLessThanOrEqual(totalOpenAdv);
      expect(res.advanceOffsetKurus).toBeLessThanOrEqual(res.netBeforeAdvanceKurus);

      // INVARIANT 4: Sum of FIFO allocations MUST equal advanceOffsetKurus
      const allocSum = res.advanceAllocations.reduce((s, a) => s + a.allocatedKurus, 0);
      expect(allocSum).toBe(res.advanceOffsetKurus);

      // INVARIANT 5: Effective payable weight <= netWeightKg <= grossWeightKg
      expect(kgToGrams(res.effectivePayableWeightKg)).toBeLessThanOrEqual(kgToGrams(res.netWeightKg));
      expect(kgToGrams(res.netWeightKg)).toBeLessThanOrEqual(kgToGrams(grossWeightKg));
    }
  });
});

describe('2. Uçtan Uca Çok Adımlı Yaşam Döngüsü & Global Muhasebe Denkliği Testi', () => {
  it('maintains 100% global ledger identity across advances, multi-deliveries, price swings, partial payments, Storno, and concurrent shipments', () => {
    const producer: Producer = {
      id: 'P-E2E',
      tcKimlikNo: '24851930412',
      fullName: 'E2E Kooperatif Üreticisi',
      phone: '0532 111 22 33',
      region: 'Tillo (Aydınlar)',
      village: 'Taşbalta',
      orchardAreaDecares: 150,
      bankName: 'Ziraat Bankası',
      iban: 'TR330001000248519304125001',
      isCooperativeMember: true,
      createdAt: '2026-09-01T08:00:00Z',
    };

    const rules: SystemRules = {
      ...DEFAULT_SYSTEM_RULES,
      pricingPolicy: 'END_OF_DAY_FINAL',
      advanceOffsetPolicy: 'FIFO_FULL_UP_TO_NET',
    };

    // Step 1: Producer takes 2 advances (30,000 TL + 40,000 TL = 70,000 TL total)
    let advances: AdvanceRecord[] = [
      {
        id: 'AVN-1',
        producerId: producer.id,
        type: 'GUBRE',
        description: 'Gübre',
        amountKurus: tlToKurus(30000),
        remainingKurus: tlToKurus(30000),
        issuedAt: '2026-05-01T10:00:00Z',
        status: 'ACIK',
      },
      {
        id: 'AVN-2',
        producerId: producer.id,
        type: 'NAKIT',
        description: 'Hasat Nakit',
        amountKurus: tlToKurus(40000),
        remainingKurus: tlToKurus(40000),
        issuedAt: '2026-08-15T10:00:00Z',
        status: 'ACIK',
      },
    ];

    let deliveries: ScaleDelivery[] = [];
    let payments: PaymentTransaction[] = [];
    let stockMovements: StockMovement[] = [];
    let stockVersion = 1;

    // Helper to commit a delivery just like AppContext
    const commitDelivery = (receiptNo: string, netKg: number, priceTl: number) => {
      const s = calculateDeliverySettlement({
        grossWeightKg: netKg + 50,
        tareWeightKg: 50,
        inspectionInput: { randimanPercent: 48, citlakPercent: 90, moisturePercent: 5.5, caliber: 'JUMBO' },
        assignedGrade: 'ANA_CITLAK_1',
        unitPriceKurus: tlToKurus(priceTl),
        isCooperativeMember: producer.isCooperativeMember,
        openAdvances: advances.filter((a) => a.remainingKurus > 0),
        rules,
      });

      const d: ScaleDelivery = {
        id: `DLV-${receiptNo}`,
        receiptNo,
        batchNo: `B-${receiptNo}`,
        producerId: producer.id,
        deliveryDate: '2026-09-15',
        weighedAt: '2026-09-15T09:00:00Z',
        grossWeightKg: netKg + 50,
        tareWeightKg: 50,
        netWeightKg: s.netWeightKg,
        effectivePayableWeightKg: s.effectivePayableWeightKg,
        inspection: s.inspection,
        unitPriceKurus: tlToKurus(priceTl),
        priceEntryId: 'PRC-1',
        grossAmountKurus: s.grossAmountKurus,
        deductions: s.deductions,
        advanceOffsetKurus: s.advanceOffsetKurus,
        advanceAllocations: s.advanceAllocations,
        netPayableKurus: s.netPayableKurus,
        paidAmountKurus: 0,
        paymentStatus: derivePaymentStatus(s.netPayableKurus, 0),
        warehouseZone: 'A-Blok',
        status: 'AKTIF',
      };

      const allocMap = new Map(s.advanceAllocations.map((a) => [a.advanceId, a.allocatedKurus]));
      advances = advances.map((a) => {
        const ded = allocMap.get(a.id) ?? 0;
        const rem = a.remainingKurus - ded;
        return { ...a, remainingKurus: rem, status: rem === 0 ? 'KAPANDI' : rem < a.amountKurus ? 'KISMI_MAHSUP' : 'ACIK' };
      });
      deliveries = [d, ...deliveries];
      stockMovements = [
        {
          id: `STK-${receiptNo}`,
          gradeCode: 'ANA_CITLAK_1',
          type: 'GIRIS',
          weightKg: netKg,
          referenceId: receiptNo,
          warehouseZone: 'A-Blok',
          timestamp: '2026-09-15T09:00:00Z',
          note: 'Alım',
        },
        ...stockMovements,
      ];
      stockVersion += 1;
      return d;
    };

    // Step 2: Delivery #1 (100 kg @ 500 TL) -> offsets part of AVN-1 & AVN-2
    const d1 = commitDelivery('SF-2026-0001', 100, 500);
    // Step 3: Delivery #2 (200 kg @ 500 TL) -> finishes remaining advances & leaves net payout
    const d2 = commitDelivery('SF-2026-0002', 200, 500);

    // Step 4: Mid-day price DROPS from 500 TL to 420 TL under END_OF_DAY_FINAL
    const dropPrice: DailyPriceEntry = {
      id: 'PRC-DROP',
      date: '2026-09-15',
      effectiveFrom: '2026-09-15T14:00:00Z',
      gradeCode: 'ANA_CITLAK_1',
      pricePerKgKurus: tlToKurus(420),
      updatedBy: 'Komisyon',
      reason: 'Öğleden sonra düşüş',
    };
    const recalc = recalculateSameDayDeliveriesIfNeeded(
      deliveries,
      dropPrice,
      [producer],
      rules,
      advances
    );
    deliveries = recalc.updatedDeliveries;
    advances = recalc.updatedAdvances;

    // Step 5: Partially pay Delivery #2 in 2 installments
    const updatedD2 = deliveries.find((d) => d.id === d2.id)!;
    const pay1 = Math.floor(updatedD2.netPayableKurus / 3);
    expect(validatePaymentInput(updatedD2, pay1).valid).toBe(true);
    payments.push({
      id: 'PAY-1',
      deliveryId: updatedD2.id,
      receiptNo: updatedD2.receiptNo,
      producerId: producer.id,
      amountKurus: pay1,
      method: 'HAVALE_EFT',
      referenceNo: 'EFT-1',
      paidAt: '2026-09-15T15:00:00Z',
    });
    deliveries = deliveries.map((d) =>
      d.id === updatedD2.id
        ? {
            ...d,
            paidAmountKurus: pay1,
            paymentStatus: derivePaymentStatus(d.netPayableKurus, pay1),
          }
        : d
    );

    // Step 6: Cancel Delivery #1 (unpaid) via Storno -> restores its advances & reverses 100 kg stock
    const updatedD1 = deliveries.find((d) => d.id === d1.id)!;
    const currentStockBeforeStorno = computeWarehouseStock(stockMovements, rules.warehouseCapacityKg);
    const storno = buildDeliveryStorno({
      delivery: updatedD1,
      advances,
      currentGradeStockKg: currentStockBeforeStorno.byGrade.ANA_CITLAK_1,
      reason: 'Hatalı parti',
      actorRole: 'Yönetici',
      timestamp: '2026-09-15T16:00:00Z',
    });
    expect(storno.ok).toBe(true);
    deliveries = deliveries.map((d) => (d.id === updatedD1.id ? storno.cancelledDelivery! : d));
    advances = storno.restoredAdvances!;
    stockMovements = [storno.reversalStockMovement!, ...stockMovements];
    stockVersion += 1;

    // Step 7: Two concurrent buyers try to ship 150 kg and 120 kg out of remaining 200 kg stock
    const stockNow = computeWarehouseStock(stockMovements, rules.warehouseCapacityKg);
    expect(stockNow.byGrade.ANA_CITLAK_1).toBe(200);

    const shipA = executeAtomicStockExit({
      gradeCode: 'ANA_CITLAK_1',
      requestedKg: 150,
      currentAvailableKg: stockNow.byGrade.ANA_CITLAK_1,
      currentVersion: stockVersion,
      expectedVersion: stockVersion,
    });
    expect(shipA.ok).toBe(true);
    const shipB = executeAtomicStockExit({
      gradeCode: 'ANA_CITLAK_1',
      requestedKg: 120,
      currentAvailableKg: shipA.remainingKg!,
      currentVersion: shipA.nextVersion!,
      expectedVersion: stockVersion, // stale!
    });
    expect(shipB.ok).toBe(false);
    expect(shipB.code).toBe('CONCURRENCY_CONFLICT');

    stockMovements = [
      {
        id: 'STK-SHIP-A',
        gradeCode: 'ANA_CITLAK_1',
        type: 'CIKIS',
        weightKg: 150,
        referenceId: 'SVK-1',
        warehouseZone: 'A-Blok',
        timestamp: '2026-09-15T17:00:00Z',
        note: 'Sevkiyat',
      },
      ...stockMovements,
    ];

    // FINAL GLOBAL ACCOUNTING IDENTITIES (must hold to the exact 1 kuruş and 1 gram!)
    const activeDeliveries = deliveries.filter((d) => d.status !== 'IPTAL');
    const totalAdvIssued = advances.reduce((s, a) => s + a.amountKurus, 0);
    const totalAdvRemaining = advances.reduce((s, a) => s + a.remainingKurus, 0);
    const totalAdvOffsetOnActive = activeDeliveries.reduce((s, d) => s + d.advanceOffsetKurus, 0);

    // Advance Conservation Law: Issued - Remaining === Offset on Active Deliveries
    expect(totalAdvIssued - totalAdvRemaining).toBe(totalAdvOffsetOnActive);

    // Payment Conservation Law: Sum(Payments) === Sum(ActiveDelivery.paidAmountKurus)
    const totalPayments = payments.reduce((s, p) => s + p.amountKurus, 0);
    const totalPaidOnDeliveries = activeDeliveries.reduce((s, d) => s + d.paidAmountKurus, 0);
    expect(totalPayments).toBe(totalPaidOnDeliveries);

    // Stock Conservation Law: 100 + 200 - 100 (storno) - 150 (shipment) === 50 kg
    const finalStock = computeWarehouseStock(stockMovements, rules.warehouseCapacityKg);
    expect(gramsToKg(kgToGrams(finalStock.byGrade.ANA_CITLAK_1))).toBe(50);

    // Analytics consistency check
    const cf = computeCashFlowSummary(deliveries, payments, advances);
    const balances = computeProducerBalances([producer], deliveries, advances);
    expect(cf.totalPaidOutKurus).toBe(balances[0].totalPaidKurus);
    expect(cf.totalPendingOutKurus).toBe(balances[0].remainingPayableKurus);
  });
});

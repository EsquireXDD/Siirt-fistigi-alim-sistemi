import { describe, expect, it } from 'vitest';
import { buildDeliveryStorno, executeAtomicStockExit } from './concurrency';
import { createUniqueId, getLocalTodayDate } from './dateUtils';
import {
  applyBpsRateKurus,
  calculateLineTotalKurus,
  divideAndRound,
  tlToKurus,
} from './money';
import {
  calculateDeliverySettlement,
  computeWarehouseStock,
  derivePaymentStatus,
  recalculateSameDayDeliveriesIfNeeded,
  resolveApplicablePrice,
  suggestQualityGrade,
} from './ruleEngine';
import {
  DEFAULT_SYSTEM_RULES,
  type AdvanceRecord,
  type DailyPriceEntry,
  type Producer,
  type ScaleDelivery,
  type StockMovement,
  type SystemRules,
} from './types';
import {
  validatePaymentInput,
  validateProducerInput,
  validateScaleDeliveryInput,
  validateStockExit,
} from './validators';

describe('1. Kuruş & Gram Hassas Aritmetik (Zero Floating-Point Drift)', () => {
  it('avoids IEEE-754 float drift on fractional weights and unit prices', () => {
    // 10.335 kg * 495.33 TL = 5119.23555 TL -> 511924 kuruş (HALF_UP)
    const kurus = calculateLineTotalKurus(10.335, tlToKurus(495.33), 'HALF_UP');
    expect(kurus).toBe(511924);
  });

  it('respects explicit rounding modes (HALF_UP, HALF_EVEN, FLOOR, CEIL)', () => {
    // 5 / 2 = 2.5
    expect(divideAndRound(5, 2, 'HALF_UP')).toBe(3);
    expect(divideAndRound(5, 2, 'HALF_EVEN')).toBe(2); // 2 is even
    expect(divideAndRound(7, 2, 'HALF_EVEN')).toBe(4); // 4 is even
    expect(divideAndRound(5, 2, 'FLOOR')).toBe(2);
    expect(divideAndRound(5, 2, 'CEIL')).toBe(3);
  });

  it('applies basis-point statutory rates cleanly', () => {
    // 2.00% (200 bps) of 100,000.00 TL = 2,000.00 TL
    expect(applyBpsRateKurus(tlToKurus(100000), 200, 'HALF_UP')).toBe(tlToKurus(2000));
    // 0.20% (20 bps) of 100,000.00 TL = 200.00 TL
    expect(applyBpsRateKurus(tlToKurus(100000), 20, 'HALF_UP')).toBe(tlToKurus(200));
  });
});

describe('2. Uç Durum Koruması (Edge-Case Guards)', () => {
  it('blocks negative gross weight, negative tare, and tare >= gross', () => {
    const base = {
      receiptNo: 'SF-2026-0100',
      producerId: 'PRD-001',
      inspection: { randimanPercent: 48, citlakPercent: 90, moisturePercent: 5, caliber: 'JUMBO' as const },
      unitPriceKurus: tlToKurus(495),
      availableAdvanceKurus: 0,
      existingReceiptNos: new Set<string>(),
    };

    const resZeroGross = validateScaleDeliveryInput({ ...base, grossWeightKg: 0, tareWeightKg: 0 });
    expect(resZeroGross.valid).toBe(false);
    expect(resZeroGross.errors.some((e) => e.code === 'INVALID_GROSS_WEIGHT')).toBe(true);

    const resNegTare = validateScaleDeliveryInput({ ...base, grossWeightKg: 500, tareWeightKg: -10 });
    expect(resNegTare.valid).toBe(false);
    expect(resNegTare.errors.some((e) => e.code === 'NEGATIVE_TARE_WEIGHT')).toBe(true);

    const resTareExceeds = validateScaleDeliveryInput({ ...base, grossWeightKg: 500, tareWeightKg: 500 });
    expect(resTareExceeds.valid).toBe(false);
    expect(resTareExceeds.errors.some((e) => e.code === 'TARE_EXCEEDS_GROSS')).toBe(true);
  });

  it('blocks duplicate receipt numbers (mükerrer fiş engelleme)', () => {
    const res = validateScaleDeliveryInput({
      receiptNo: 'SF-2026-0001',
      producerId: 'PRD-001',
      grossWeightKg: 1000,
      tareWeightKg: 100,
      inspection: { randimanPercent: 48, citlakPercent: 90, moisturePercent: 5, caliber: 'JUMBO' },
      unitPriceKurus: tlToKurus(495),
      availableAdvanceKurus: 0,
      existingReceiptNos: new Set(['SF-2026-0001']),
    });
    expect(res.valid).toBe(false);
    expect(res.errors[0].code).toBe('DUPLICATE_RECEIPT_NO');
  });

  it('blocks manual advance offset exceeding producer open debt', () => {
    const res = validateScaleDeliveryInput({
      receiptNo: 'SF-2026-0099',
      producerId: 'PRD-001',
      grossWeightKg: 1000,
      tareWeightKg: 100,
      inspection: { randimanPercent: 48, citlakPercent: 90, moisturePercent: 5, caliber: 'JUMBO' },
      unitPriceKurus: tlToKurus(495),
      manualAdvanceOffsetKurus: tlToKurus(25000),
      availableAdvanceKurus: tlToKurus(10000),
      existingReceiptNos: new Set(),
    });
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.code === 'ADVANCE_OFFSET_EXCEEDS_DEBT')).toBe(true);
  });

  it('blocks overpayment and payments on already-paid deliveries', () => {
    const delivery = {
      id: 'D1',
      netPayableKurus: tlToKurus(100000),
      paidAmountKurus: tlToKurus(60000),
      paymentStatus: 'KISMI_ODENDI',
    } as ScaleDelivery;

    const overpay = validatePaymentInput(delivery, tlToKurus(40001));
    expect(overpay.valid).toBe(false);
    expect(overpay.errors.some((e) => e.code === 'OVERPAYMENT_BLOCKED')).toBe(true);

    const exact = validatePaymentInput(delivery, tlToKurus(40000));
    expect(exact.valid).toBe(true);
  });

  it('blocks warehouse stock exit exceeding available stock', () => {
    const res = validateStockExit(1200, 1500);
    expect(res.valid).toBe(false);
    expect(res.errors[0].code).toBe('INSUFFICIENT_STOCK');
  });

  it('validates TC Kimlik No and TR IBAN format on producer registration', () => {
    const invalid = validateProducerInput(
      {
        fullName: 'Ali Veli',
        tcKimlikNo: '01234567890', // starts with 0 -> invalid
        phone: '05321234567',
        region: 'Tillo',
        village: 'Merkez',
        orchardAreaDecares: 40,
        bankName: 'Ziraat',
        iban: 'TR123', // too short
        isCooperativeMember: true,
      },
      []
    );
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.some((e) => e.code === 'INVALID_TC')).toBe(true);
    expect(invalid.errors.some((e) => e.code === 'INVALID_IBAN')).toBe(true);
  });
});

describe('3. Konfigüre Edilebilir Kural Motoru Davranış Testleri', () => {
  const openAdvances: AdvanceRecord[] = [
    {
      id: 'ADV-OLD',
      producerId: 'P1',
      type: 'GUBRE',
      description: 'Eski Gübre Avansı',
      amountKurus: tlToKurus(60000),
      remainingKurus: tlToKurus(60000),
      issuedAt: '2026-04-01T10:00:00.000Z',
      status: 'ACIK',
    },
    {
      id: 'ADV-NEW',
      producerId: 'P1',
      type: 'NAKIT',
      description: 'Yeni Nakit Avans',
      amountKurus: tlToKurus(100000),
      remainingKurus: tlToKurus(100000),
      issuedAt: '2026-08-01T10:00:00.000Z',
      status: 'ACIK',
    },
  ];

  it('FIFO_FULL_UP_TO_NET allocates oldest advance first and NEVER creates negative payout', () => {
    // 200 kg net * 500 TL = 100,000 TL gross
    // Coop member: stopaj 1% (1,000 TL) + borsa 0.2% (200 TL) = 1,200 TL -> Net before advance = 98,800 TL
    // Total open advances = 160,000 TL (> 98,800 TL)
    const res = calculateDeliverySettlement({
      grossWeightKg: 220,
      tareWeightKg: 20,
      inspectionInput: { randimanPercent: 48, citlakPercent: 90, moisturePercent: 5.0, caliber: 'JUMBO' },
      unitPriceKurus: tlToKurus(500),
      isCooperativeMember: true,
      openAdvances,
      rules: { ...DEFAULT_SYSTEM_RULES, advanceOffsetPolicy: 'FIFO_FULL_UP_TO_NET' },
    });

    expect(res.netWeightKg).toBe(200);
    expect(res.grossAmountKurus).toBe(tlToKurus(100000));
    expect(res.deductions.stopajKurus).toBe(tlToKurus(1000));
    expect(res.deductions.borsaKurus).toBe(tlToKurus(200));
    expect(res.deductions.platformCommissionKurus).toBe(tlToKurus(1000));
    expect(res.netBeforeAdvanceKurus).toBe(tlToKurus(97800));
    // Must cap at netBeforeAdvanceKurus -> netPayableKurus === 0 (never negative)
    expect(res.advanceOffsetKurus).toBe(tlToKurus(97800));
    expect(res.netPayableKurus).toBe(0);
    expect(res.advanceAllocations).toEqual([
      { advanceId: 'ADV-OLD', allocatedKurus: tlToKurus(60000) },
      { advanceId: 'ADV-NEW', allocatedKurus: tlToKurus(37800) },
    ]);
  });

  it('PROPORTIONAL_CAP_PERCENT limits advance deduction to configured % so producer gets cash', () => {
    const rules: SystemRules = {
      ...DEFAULT_SYSTEM_RULES,
      advanceOffsetPolicy: 'PROPORTIONAL_CAP_PERCENT',
      advanceMaxCapPercent: 50,
    };

    const res = calculateDeliverySettlement({
      grossWeightKg: 220,
      tareWeightKg: 20,
      inspectionInput: { randimanPercent: 48, citlakPercent: 90, moisturePercent: 5.0, caliber: 'JUMBO' },
      unitPriceKurus: tlToKurus(500),
      isCooperativeMember: true,
      openAdvances,
      rules,
    });

    // 50% of 97,800 TL (after 1% stopaj, 0.2% borsa, 1% platform commission) = 48,900 TL
    expect(res.advanceOffsetKurus).toBe(tlToKurus(48900));
    expect(res.netPayableKurus).toBe(tlToKurus(48900));
  });

  it('applies moisture fire deduction cleanly in both DEDUCT_FROM_WEIGHT and DEDUCT_FROM_AMOUNT modes', () => {
    // Moisture = 8.0%, threshold = 6.0% -> 2.0% excess * 1.5 = 3.0% fire
    const weightMode = calculateDeliverySettlement({
      grossWeightKg: 1000,
      tareWeightKg: 0,
      inspectionInput: { randimanPercent: 48, citlakPercent: 90, moisturePercent: 8.0, caliber: 'IRI' },
      unitPriceKurus: tlToKurus(400),
      isCooperativeMember: false,
      openAdvances: [],
      rules: { ...DEFAULT_SYSTEM_RULES, fireDeductionMode: 'DEDUCT_FROM_WEIGHT' },
    });

    expect(weightMode.inspection.fireDeductionPercent).toBe(3);
    expect(weightMode.deductions.fireWeightKg).toBe(30);
    expect(weightMode.effectivePayableWeightKg).toBe(970);
    expect(weightMode.grossAmountKurus).toBe(tlToKurus(388000)); // 970 * 400

    const amountMode = calculateDeliverySettlement({
      grossWeightKg: 1000,
      tareWeightKg: 0,
      inspectionInput: { randimanPercent: 48, citlakPercent: 90, moisturePercent: 8.0, caliber: 'IRI' },
      unitPriceKurus: tlToKurus(400),
      isCooperativeMember: false,
      openAdvances: [],
      rules: { ...DEFAULT_SYSTEM_RULES, fireDeductionMode: 'DEDUCT_FROM_AMOUNT' },
    });

    expect(amountMode.effectivePayableWeightKg).toBe(1000);
    expect(amountMode.grossAmountKurus).toBe(tlToKurus(400000));
    expect(amountMode.deductions.fireDeductionKurus).toBe(tlToKurus(12000)); // 3% of 400,000
    // Both modes yield identical netBeforeAdvanceKurus!
    expect(amountMode.netBeforeAdvanceKurus).toBe(weightMode.netBeforeAdvanceKurus);
  });

  it('enforces AT_WEIGHING_TIME vs END_OF_DAY_FINAL pricing policies on mid-day price updates', () => {
    const morningPrice: DailyPriceEntry = {
      id: 'P1',
      date: '2026-09-15',
      effectiveFrom: '2026-09-15T08:00:00.000Z',
      gradeCode: 'ANA_CITLAK_1',
      pricePerKgKurus: tlToKurus(480),
      updatedBy: 'Komisyon',
      reason: 'Sabah açılış',
    };
    const afternoonPrice: DailyPriceEntry = {
      id: 'P2',
      date: '2026-09-15',
      effectiveFrom: '2026-09-15T14:00:00.000Z',
      gradeCode: 'ANA_CITLAK_1',
      pricePerKgKurus: tlToKurus(520),
      updatedBy: 'Komisyon',
      reason: 'Öğleden sonra artış',
    };

    const resolvedAtWeighing = resolveApplicablePrice(
      'ANA_CITLAK_1',
      '2026-09-15',
      '2026-09-15T10:30:00.000Z',
      [morningPrice, afternoonPrice],
      { ...DEFAULT_SYSTEM_RULES, pricingPolicy: 'AT_WEIGHING_TIME' }
    );
    expect(resolvedAtWeighing?.id).toBe('P1');

    const resolvedEndOfDay = resolveApplicablePrice(
      'ANA_CITLAK_1',
      '2026-09-15',
      '2026-09-15T10:30:00.000Z',
      [morningPrice, afternoonPrice],
      { ...DEFAULT_SYSTEM_RULES, pricingPolicy: 'END_OF_DAY_FINAL' }
    );
    expect(resolvedEndOfDay?.id).toBe('P2');

    // Test retroactive recalculation on unpaid vs paid same-day deliveries
    const producer: Producer = {
      id: 'PRD-1',
      tcKimlikNo: '24851930412',
      fullName: 'Test Üretici',
      phone: '05320000000',
      region: 'Tillo',
      village: 'Köy',
      orchardAreaDecares: 50,
      bankName: 'Ziraat',
      iban: 'TR330001000248519304125001',
      isCooperativeMember: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    const unpaidDelivery: ScaleDelivery = {
      id: 'DLV-UNPAID',
      receiptNo: 'SF-2026-0010',
      batchNo: 'B1',
      producerId: 'PRD-1',
      deliveryDate: '2026-09-15',
      weighedAt: '2026-09-15T10:30:00.000Z',
      grossWeightKg: 1000,
      tareWeightKg: 0,
      netWeightKg: 1000,
      effectivePayableWeightKg: 1000,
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
      unitPriceKurus: tlToKurus(480),
      priceEntryId: 'P1',
      grossAmountKurus: tlToKurus(480000),
      deductions: {
        fireWeightKg: 0,
        fireDeductionKurus: 0,
        stopajRateBps: 100,
        stopajKurus: tlToKurus(4800),
        borsaRateBps: 20,
        borsaKurus: tlToKurus(960),
        bagkurRateBps: 0,
        bagkurKurus: 0,
        totalStatutoryDeductionsKurus: tlToKurus(5760),
      },
      advanceOffsetKurus: 0,
      advanceAllocations: [],
      netPayableKurus: tlToKurus(474240),
      paidAmountKurus: 0,
      paymentStatus: 'BEKLIYOR',
      warehouseZone: 'A-Blok',
    };

    const paidDelivery: ScaleDelivery = {
      ...unpaidDelivery,
      id: 'DLV-PAID',
      receiptNo: 'SF-2026-0011',
      paidAmountKurus: tlToKurus(474240),
      paymentStatus: 'ODENDI',
    };

    // With AT_WEIGHING_TIME: neither changes
    const lockedRes = recalculateSameDayDeliveriesIfNeeded(
      [unpaidDelivery, paidDelivery],
      afternoonPrice,
      [producer],
      { ...DEFAULT_SYSTEM_RULES, pricingPolicy: 'AT_WEIGHING_TIME' }
    );
    expect(lockedRes.affectedCount).toBe(0);
    expect(lockedRes.updatedDeliveries[0].unitPriceKurus).toBe(tlToKurus(480));

    // With END_OF_DAY_FINAL: unpaid updates to 520 TL, paid remains locked at 480 TL
    const eodRes = recalculateSameDayDeliveriesIfNeeded(
      [unpaidDelivery, paidDelivery],
      afternoonPrice,
      [producer],
      { ...DEFAULT_SYSTEM_RULES, pricingPolicy: 'END_OF_DAY_FINAL' }
    );
    expect(eodRes.affectedCount).toBe(1);
    expect(eodRes.updatedDeliveries[0].unitPriceKurus).toBe(tlToKurus(520));
    expect(eodRes.updatedDeliveries[0].grossAmountKurus).toBe(tlToKurus(520000));
    expect(eodRes.updatedDeliveries[1].unitPriceKurus).toBe(tlToKurus(480));
  });

  it('auto-suggests quality grades and derives payment statuses & warehouse stock accurately', () => {
    expect(
      suggestQualityGrade(
        { randimanPercent: 48, citlakPercent: 88, moisturePercent: 5, caliber: 'JUMBO' },
        DEFAULT_SYSTEM_RULES
      )
    ).toBe('ANA_CITLAK_1');

    expect(
      suggestQualityGrade(
        { randimanPercent: 42, citlakPercent: 70, moisturePercent: 6, caliber: 'IRI' },
        DEFAULT_SYSTEM_RULES
      )
    ).toBe('IKINCI_KALITE');

    expect(
      suggestQualityGrade(
        { randimanPercent: 35, citlakPercent: 40, moisturePercent: 6, caliber: 'ORTA' },
        DEFAULT_SYSTEM_RULES
      )
    ).toBe('KAPALI_KIRMIZI');

    expect(derivePaymentStatus(tlToKurus(1000), 0)).toBe('BEKLIYOR');
    expect(derivePaymentStatus(tlToKurus(1000), tlToKurus(400))).toBe('KISMI_ODENDI');
    expect(derivePaymentStatus(tlToKurus(1000), tlToKurus(1000))).toBe('ODENDI');

    const movements: StockMovement[] = [
      {
        id: '1',
        gradeCode: 'ANA_CITLAK_1',
        type: 'GIRIS',
        weightKg: 5000,
        referenceId: 'R1',
        warehouseZone: 'A',
        timestamp: '2026-09-15T10:00:00Z',
        note: '',
      },
      {
        id: '2',
        gradeCode: 'ANA_CITLAK_1',
        type: 'CIKIS',
        weightKg: 1250.5,
        referenceId: 'S1',
        warehouseZone: 'A',
        timestamp: '2026-09-15T12:00:00Z',
        note: '',
      },
    ];
    const stock = computeWarehouseStock(movements, 10000);
    expect(stock.byGrade.ANA_CITLAK_1).toBe(3749.5);
    expect(stock.totalKg).toBe(3749.5);
    expect(stock.occupancyPercent).toBe(37.5);
  });
});

describe('4. Eşzamanlılık, Ters Kayıt (Storno), Fiyat Kilidi ve Çift Ödeme Koruması', () => {
  it('guarantees First-Commit-Wins via Optimistic Locking when 2 buyers compete for insufficient stock', () => {
    // 1000 kg stock at v1. Buyer A requests 800 kg, Buyer B requests 700 kg at the exact same moment (both read v1).
    const buyerA = executeAtomicStockExit({
      gradeCode: 'ANA_CITLAK_1',
      requestedKg: 800,
      currentAvailableKg: 1000,
      currentVersion: 1,
      expectedVersion: 1,
    });
    expect(buyerA.ok).toBe(true);
    expect(buyerA.nextVersion).toBe(2);
    expect(buyerA.remainingKg).toBe(200);

    // Buyer B arrives with stale expectedVersion=1 while stock is now v2 (200 kg left)
    const buyerB = executeAtomicStockExit({
      gradeCode: 'ANA_CITLAK_1',
      requestedKg: 700,
      currentAvailableKg: buyerA.remainingKg!,
      currentVersion: buyerA.nextVersion!,
      expectedVersion: 1,
    });
    expect(buyerB.ok).toBe(false);
    expect(buyerB.code).toBe('CONCURRENCY_CONFLICT');
  });

  it('performs accounting-safe Storno cancellation (reverses stock and restores offset advances)', () => {
    const advances: AdvanceRecord[] = [
      {
        id: 'AVN-1',
        producerId: 'P1',
        type: 'NAKIT',
        description: 'Hasat avansı',
        amountKurus: tlToKurus(50000),
        remainingKurus: tlToKurus(20000), // 30,000 TL was offset by delivery
        issuedAt: '2026-09-01T10:00:00Z',
        status: 'KISMI_MAHSUP',
      },
    ];

    const delivery = {
      id: 'DLV-1',
      receiptNo: 'SF-2026-0001',
      netWeightKg: 500,
      netPayableKurus: tlToKurus(200000),
      paidAmountKurus: 0,
      paymentStatus: 'BEKLIYOR',
      status: 'AKTIF',
      warehouseZone: 'A-Blok',
      inspection: { assignedGrade: 'ANA_CITLAK_1' },
      advanceAllocations: [{ advanceId: 'AVN-1', allocatedKurus: tlToKurus(30000) }],
    } as ScaleDelivery;

    const storno = buildDeliveryStorno({
      delivery,
      advances,
      currentGradeStockKg: 500,
      reason: 'Yanlış kalite girişi',
      actorRole: 'Yönetici',
      timestamp: '2026-09-15T12:00:00Z',
    });

    expect(storno.ok).toBe(true);
    expect(storno.cancelledDelivery?.status).toBe('IPTAL');
    expect(storno.reversalStockMovement?.type).toBe('CIKIS');
    expect(storno.reversalStockMovement?.weightKg).toBe(500);
    expect(storno.restoredAdvances?.[0].remainingKurus).toBe(tlToKurus(50000));
    expect(storno.restoredAdvances?.[0].status).toBe('ACIK');

    // Fully paid deliveries cannot be cancelled
    const paidRes = buildDeliveryStorno({
      delivery: {
        ...delivery,
        paidAmountKurus: delivery.netPayableKurus,
        paymentStatus: 'ODENDI',
      },
      advances,
      currentGradeStockKg: 500,
      reason: 'İptal denemesi',
      actorRole: 'Yönetici',
      timestamp: '2026-09-15T12:00:00Z',
    });
    expect(paidRes.ok).toBe(false);

    // Partially paid (not yet completed) deliveries CAN be cancelled by producer/manager
    const partialRes = buildDeliveryStorno({
      delivery: {
        ...delivery,
        paidAmountKurus: tlToKurus(1000),
        paymentStatus: 'KISMI_ODENDI',
      },
      advances,
      currentGradeStockKg: 500,
      reason: 'Ödeme tamamlanmadığı için iptal',
      actorRole: 'Üretici',
      timestamp: '2026-09-15T12:00:00Z',
    });
    expect(partialRes.ok).toBe(true);

    // Cannot cancel delivery if its pistachio stock was already shipped out (ghost stock prevention)
    const shippedOutRes = buildDeliveryStorno({
      delivery,
      advances,
      currentGradeStockKg: 200, // only 200 kg left out of 500 kg
      reason: 'Geç iptal denemesi',
      actorRole: 'Yönetici',
      timestamp: '2026-09-15T12:00:00Z',
    });
    expect(shippedOutRes.ok).toBe(false);
    expect(shippedOutRes.error).toContain('sevk edilmiş');
  });

  it('refunds excess advance offset back to producer when END_OF_DAY_FINAL price drops', () => {
    const producer: Producer = {
      id: 'P-DROP',
      tcKimlikNo: '24851930412',
      fullName: 'Fiyat Düşüş Testi',
      phone: '05320000000',
      region: 'Tillo',
      village: 'Köy',
      orchardAreaDecares: 50,
      bankName: 'Ziraat',
      iban: 'TR330001000248519304125001',
      isCooperativeMember: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    const advance: AdvanceRecord = {
      id: 'AVN-DROP',
      producerId: 'P-DROP',
      type: 'NAKIT',
      description: 'Nakit Avans',
      amountKurus: tlToKurus(50000),
      remainingKurus: tlToKurus(600), // 49,400 TL was offset at 500 TL/kg
      issuedAt: '2026-09-01T08:00:00.000Z',
      status: 'KISMI_MAHSUP',
    };

    const delivery: ScaleDelivery = {
      id: 'DLV-DROP',
      receiptNo: 'SF-2026-0050',
      batchNo: 'B50',
      producerId: 'P-DROP',
      deliveryDate: '2026-09-15',
      weighedAt: '2026-09-15T09:00:00.000Z',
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
      advanceAllocations: [{ advanceId: 'AVN-DROP', allocatedKurus: tlToKurus(49400) }],
      netPayableKurus: 0,
      paidAmountKurus: 0,
      paymentStatus: 'BEKLIYOR',
      warehouseZone: 'A-Blok',
      status: 'AKTIF',
    };

    // Price drops from 500 TL to 400 TL -> gross 40,000, statutory 480 -> netBeforeAdvance = 39,520 TL
    // Excess offset = 49,400 - 39,520 = 9,880 TL must be refunded to AVN-DROP!
    const droppedPrice: DailyPriceEntry = {
      id: 'P-LOW',
      date: '2026-09-15',
      effectiveFrom: '2026-09-15T15:00:00.000Z',
      gradeCode: 'ANA_CITLAK_1',
      pricePerKgKurus: tlToKurus(400),
      updatedBy: 'Komisyon',
      reason: 'Öğleden sonra düşüş',
    };

    const res = recalculateSameDayDeliveriesIfNeeded(
      [delivery],
      droppedPrice,
      [producer],
      { ...DEFAULT_SYSTEM_RULES, pricingPolicy: 'END_OF_DAY_FINAL' },
      [advance]
    );

    expect(res.affectedCount).toBe(1);
    // 40,000 TL gross - 1% stopaj (400) - 0.2% borsa (80) - 1% commission (400) = 39,120 TL
    // Previous advance offset was 49,400 TL -> refund = 10,280 TL
    expect(res.refundedAdvanceKurus).toBe(tlToKurus(10280));
    expect(res.updatedDeliveries[0].advanceOffsetKurus).toBe(tlToKurus(39120));
    expect(res.updatedDeliveries[0].netPayableKurus).toBe(0);
    expect(res.updatedAdvances[0].remainingKurus).toBe(tlToKurus(600 + 10280));
  });

  it('generates collision-free unique IDs and local YYYY-MM-DD dates', () => {
    const ids = new Set(Array.from({ length: 100 }, () => createUniqueId('DLV')));
    expect(ids.size).toBe(100);
    expect(getLocalTodayDate(new Date(2026, 8, 5))).toBe('2026-09-05');
  });

  it('blocks weighing with yesterday stale price when requireTodayPriceApproval is enabled', () => {
    const yesterdayPrice: DailyPriceEntry = {
      id: 'P-OLD',
      date: '2026-09-14',
      effectiveFrom: '2026-09-14T08:00:00.000Z',
      gradeCode: 'ANA_CITLAK_1',
      pricePerKgKurus: tlToKurus(480),
      updatedBy: 'Komisyon',
      reason: 'Dünün fiyatı',
    };

    const blocked = resolveApplicablePrice(
      'ANA_CITLAK_1',
      '2026-09-15',
      '2026-09-15T09:00:00.000Z',
      [yesterdayPrice],
      { ...DEFAULT_SYSTEM_RULES, requireTodayPriceApproval: true }
    );
    expect(blocked).toBeNull();
  });

  it('blocks payments on cancelled deliveries or in-flight locked deliveries (double EFT guard)', () => {
    const lockedDelivery = {
      id: 'D-LOCK',
      netPayableKurus: tlToKurus(100000),
      paidAmountKurus: 0,
      paymentStatus: 'ODEME_ISLEMDE',
      status: 'AKTIF',
    } as ScaleDelivery;

    const lockedRes = validatePaymentInput(lockedDelivery, tlToKurus(100000));
    expect(lockedRes.valid).toBe(false);
    expect(lockedRes.errors.some((e) => e.code === 'PAYMENT_IN_FLIGHT_LOCKED')).toBe(true);

    const cancelledDelivery = {
      ...lockedDelivery,
      paymentStatus: 'BEKLIYOR',
      status: 'IPTAL',
    } as ScaleDelivery;
    const cancelRes = validatePaymentInput(cancelledDelivery, tlToKurus(50000));
    expect(cancelRes.valid).toBe(false);
    expect(cancelRes.errors.some((e) => e.code === 'CANCELLED_DELIVERY')).toBe(true);
  });
});

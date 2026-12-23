import { describe, expect, it } from 'vitest';
import {
  computeCashFlowSummary,
  computeDailyVolumeSeries,
  computeDashboardKPIs,
  computeGradeDistribution,
  computeProducerBalances,
} from './analytics';
import { buildDeliveryStorno, executeAtomicStockExit } from './concurrency';
import {
  applyBpsRateKurus,
  calculateLineTotalKurus,
  divideAndRound,
  formatKg,
  formatPercent,
  formatTL,
  kgToGrams,
  tlToKurus,
} from './money';
import {
  calculateDeliverySettlement,
  computeWarehouseStock,
  generateNextReceiptNo,
  suggestQualityGrade,
} from './ruleEngine';
import {
  DEFAULT_SYSTEM_RULES,
  ROLE_PERMISSIONS,
  type AdvanceRecord,
  type Producer,
  type ScaleDelivery,
  type StockMovement,
} from './types';
import {
  formatIban,
  validatePaymentInput,
  validateProducerInput,
  validateScaleDeliveryInput,
  validateStockExit,
} from './validators';

describe('A. Money & Boundary Guards (NaN, Infinity, Large Tonnage)', () => {
  it('throws on NaN, Infinity, and negative values in money utilities', () => {
    expect(() => tlToKurus(Number.NaN)).toThrow();
    expect(() => kgToGrams(Number.POSITIVE_INFINITY)).toThrow();
    expect(() => divideAndRound(Number.NaN, 10)).toThrow();
    expect(() => divideAndRound(10, 0)).toThrow();
    expect(() => calculateLineTotalKurus(Number.NaN, 100)).toThrow();
    expect(() => calculateLineTotalKurus(10, Number.NaN)).toThrow();
    expect(() => calculateLineTotalKurus(-1, 100)).toThrow();
    expect(() => applyBpsRateKurus(1000, Number.NaN)).toThrow();
    expect(() => applyBpsRateKurus(1000, -50)).toThrow();
  });

  it('handles very large tonnages accurately without integer overflow', () => {
    // 500,000 kg (500 tons) * 980 TL/kg = 490,000,000 TL = 49,000,000,000 kuruş (well below MAX_SAFE_INTEGER)
    const kurus = calculateLineTotalKurus(500000, tlToKurus(980), 'HALF_UP');
    expect(kurus).toBe(49_000_000_000);
    expect(Number.isSafeInteger(kurus)).toBe(true);
  });

  it('formats Turkish currency, kg, percent, and IBAN cleanly', () => {
    expect(formatTL(tlToKurus(1250.5))).toContain('1.250,50');
    expect(formatKg(1234.5, 1)).toContain('1.234,5 kg');
    expect(formatPercent(48.5)).toContain('%48,5');
    expect(formatIban('tr330001000248519304125001')).toBe('TR33 0001 0002 4851 9304 1250 01');
  });
});

describe('B. Analytics Engine (Empty State & Cancelled Delivery Exclusion)', () => {
  it('produces zeroed, NaN-free analytics when database is completely empty', () => {
    const kpis = computeDashboardKPIs([], [], [], DEFAULT_SYSTEM_RULES, '2026-09-15');
    expect(kpis.todayIntakeKg).toBe(0);
    expect(kpis.totalIntakeKg).toBe(0);
    expect(kpis.weightedAvgRandiman).toBe(0);
    expect(kpis.pendingPaymentKurus).toBe(0);
    expect(kpis.warehouseOccupancyPercent).toBe(0);

    const dist = computeGradeDistribution([]);
    expect(dist.every((d) => d.sharePercent === 0 && d.weightKg === 0)).toBe(true);
    expect(computeDailyVolumeSeries([])).toEqual([]);
    const cf = computeCashFlowSummary([], [], []);
    expect(cf.totalGrossKurus).toBe(0);
  });

  it('excludes IPTAL (Storno) deliveries from all KPIs, charts, and producer balances', () => {
    const producer: Producer = {
      id: 'P1',
      tcKimlikNo: '24851930412',
      fullName: 'Test',
      phone: '05320000000',
      region: 'Tillo',
      village: 'Köy',
      orchardAreaDecares: 10,
      bankName: 'Ziraat',
      iban: 'TR330001000248519304125001',
      isCooperativeMember: true,
      createdAt: '2026-09-15T08:00:00Z',
    };

    const cancelledDelivery = {
      id: 'D-CANCEL',
      receiptNo: 'SF-2026-0001',
      producerId: 'P1',
      deliveryDate: '2026-09-15',
      netWeightKg: 1000,
      grossAmountKurus: tlToKurus(500000),
      netPayableKurus: tlToKurus(494000),
      paidAmountKurus: 0,
      advanceOffsetKurus: 0,
      status: 'IPTAL',
      inspection: { assignedGrade: 'ANA_CITLAK_1', randimanPercent: 48 },
      deductions: {
        stopajKurus: tlToKurus(5000),
        borsaKurus: tlToKurus(1000),
        bagkurKurus: 0,
        fireDeductionKurus: 0,
        totalStatutoryDeductionsKurus: tlToKurus(6000),
      },
    } as ScaleDelivery;

    const kpis = computeDashboardKPIs(
      [cancelledDelivery],
      [],
      [],
      DEFAULT_SYSTEM_RULES,
      '2026-09-15'
    );
    expect(kpis.todayIntakeKg).toBe(0);
    expect(kpis.pendingPaymentKurus).toBe(0);
    expect(computeDailyVolumeSeries([cancelledDelivery])).toEqual([]);

    const balances = computeProducerBalances([producer], [cancelledDelivery], []);
    expect(balances[0].deliveryCount).toBe(0);
    expect(balances[0].totalNetKg).toBe(0);
    expect(balances[0].remainingPayableKurus).toBe(0);
  });
});

describe('C. Rule Engine & Validators Edge Cases', () => {
  it('supports MANUAL_ONLY advance policy, Bağ-Kur tevkifatı, and 50% moisture fire cap', () => {
    const openAdv: AdvanceRecord[] = [
      {
        id: 'A1',
        producerId: 'P1',
        type: 'NAKIT',
        description: 'Avans',
        amountKurus: tlToKurus(20000),
        remainingKurus: tlToKurus(20000),
        issuedAt: '2026-09-01T00:00:00Z',
        status: 'ACIK',
      },
    ];

    const resManualZero = calculateDeliverySettlement({
      grossWeightKg: 100,
      tareWeightKg: 0,
      inspectionInput: { randimanPercent: 48, citlakPercent: 90, moisturePercent: 50, caliber: 'IRI' },
      unitPriceKurus: tlToKurus(500),
      isCooperativeMember: false,
      openAdvances: openAdv,
      rules: {
        ...DEFAULT_SYSTEM_RULES,
        advanceOffsetPolicy: 'MANUAL_ONLY',
        bagkurKesintiRateBps: 100, // 1%
      },
    });

    // Fire capped at 50% -> 50 kg payable -> 25,000 TL gross
    expect(resManualZero.inspection.fireDeductionPercent).toBe(50);
    expect(resManualZero.effectivePayableWeightKg).toBe(50);
    expect(resManualZero.grossAmountKurus).toBe(tlToKurus(25000));
    expect(resManualZero.deductions.bagkurKurus).toBe(tlToKurus(250));
    // MANUAL_ONLY with no manual value -> 0 advance deducted
    expect(resManualZero.advanceOffsetKurus).toBe(0);
  });

  it('auto-suggests IC_FISTIK and KAVLAK and generates sequential receipt numbers', () => {
    expect(
      suggestQualityGrade(
        { randimanPercent: 92, citlakPercent: 0, moisturePercent: 5, caliber: 'IRI', isShelledInner: true },
        DEFAULT_SYSTEM_RULES
      )
    ).toBe('IC_FISTIK');

    expect(
      suggestQualityGrade(
        { randimanPercent: 44, citlakPercent: 60, moisturePercent: 6, caliber: 'IRI', isKavlak: true },
        DEFAULT_SYSTEM_RULES
      )
    ).toBe('KAVLAK');

    expect(generateNextReceiptNo([], 2026)).toBe('SF-2026-0001');
    expect(
      generateNextReceiptNo(
        [{ receiptNo: 'SF-2026-0009' } as ScaleDelivery, { receiptNo: 'SF-2026-0010' } as ScaleDelivery],
        2026
      )
    ).toBe('SF-2026-0011');
  });

  it('allows editing a producer without falsely triggering duplicate TC error on itself', () => {
    const existing: Producer[] = [
      {
        id: 'PRD-1',
        tcKimlikNo: '24851930412',
        fullName: 'Mehmet Aydın',
        phone: '05321234567',
        region: 'Tillo',
        village: 'Merkez',
        orchardAreaDecares: 100,
        bankName: 'Ziraat',
        iban: 'TR330001000248519304125001',
        isCooperativeMember: true,
        createdAt: '2026-01-01T00:00:00Z',
      },
    ];

    // Creating new producer with same TC -> blocked
    const dupCreate = validateProducerInput(existing[0], existing);
    expect(dupCreate.valid).toBe(false);
    expect(dupCreate.errors.some((e) => e.code === 'DUPLICATE_TC')).toBe(true);

    // Editing same producer with its own TC -> allowed
    const selfEdit = validateProducerInput(existing[0], existing, 'PRD-1');
    expect(selfEdit.valid).toBe(true);
  });

  it('validates inspection bounds, zero payments, and exact-boundary stock exits', () => {
    const badInspection = validateScaleDeliveryInput({
      receiptNo: 'SF-2026-0099',
      producerId: 'P1',
      grossWeightKg: 500,
      tareWeightKg: 50,
      inspection: { randimanPercent: 120, citlakPercent: -5, moisturePercent: 45, caliber: 'IRI' },
      unitPriceKurus: tlToKurus(400),
      availableAdvanceKurus: 0,
      existingReceiptNos: new Set(),
    });
    expect(badInspection.valid).toBe(false);
    expect(badInspection.errors.map((e) => e.code)).toEqual(
      expect.arrayContaining(['INVALID_RANDIMAN', 'INVALID_CITLAK', 'INVALID_MOISTURE'])
    );

    const zeroPay = validatePaymentInput(
      { netPayableKurus: 1000, paidAmountKurus: 0, paymentStatus: 'BEKLIYOR' } as ScaleDelivery,
      0
    );
    expect(zeroPay.valid).toBe(false);

    expect(validateStockExit(100, 0).valid).toBe(false);
    expect(validateStockExit(100, 100).valid).toBe(true);

    // Exact fractional gram boundary on atomic stock exit
    const exactExit = executeAtomicStockExit({
      gradeCode: 'ANA_CITLAK_1',
      requestedKg: 100.335,
      currentAvailableKg: 100.335,
      currentVersion: 3,
      expectedVersion: 3,
    });
    expect(exactExit.ok).toBe(true);
    expect(exactExit.remainingKg).toBe(0);

    // Warehouse stock never drops below 0 even on anomalous ledger
    const clampedStock = computeWarehouseStock(
      [
        {
          id: '1',
          gradeCode: 'KAVLAK',
          type: 'CIKIS',
          weightKg: 50,
          referenceId: 'R',
          warehouseZone: 'A',
          timestamp: '2026-09-15T00:00:00Z',
          note: '',
        } as StockMovement,
      ],
      1000
    );
    expect(clampedStock.byGrade.KAVLAK).toBe(0);
  });

  it('enforces RBAC permission matrix and blocks double Storno', () => {
    expect(ROLE_PERMISSIONS.ALICI.canEditProducerBank).toBe(false);
    expect(ROLE_PERMISSIONS.ALICI.canManagePrices).toBe(false);
    expect(ROLE_PERMISSIONS.ALICI.canWeigh).toBe(true);
    expect(ROLE_PERMISSIONS.URETICI.canWeigh).toBe(true);
    expect(ROLE_PERMISSIONS.URETICI.canManageRules).toBe(false);
    expect(ROLE_PERMISSIONS.URETICI.canRecordPayment).toBe(true);
    expect(ROLE_PERMISSIONS.YONETICI.canEditProducerBank).toBe(true);
    expect(ROLE_PERMISSIONS.YONETICI.canManageRules).toBe(true);

    const doubleStorno = buildDeliveryStorno({
      delivery: {
        id: 'D1',
        receiptNo: 'SF-1',
        status: 'IPTAL',
        netWeightKg: 100,
        paidAmountKurus: 0,
        advanceAllocations: [],
        inspection: { assignedGrade: 'ANA_CITLAK_1' },
      } as unknown as ScaleDelivery,
      advances: [],
      currentGradeStockKg: 500,
      reason: 'Tekrar iptal',
      actorRole: 'Yönetici',
      timestamp: '2026-09-15T12:00:00Z',
    });
    expect(doubleStorno.ok).toBe(false);
  });
});

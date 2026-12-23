import { gramsToKg, kgToGrams, type Kurus } from './money';
import { computeWarehouseStock } from './ruleEngine';
import {
  QUALITY_GRADE_LIST,
  type AdvanceRecord,
  type PaymentTransaction,
  type Producer,
  type QualityGradeCode,
  type ScaleDelivery,
  type StockMovement,
  type SystemRules,
} from './types';

export interface DashboardKPIs {
  todayIntakeKg: number;
  totalIntakeKg: number;
  weightedAvgRandiman: number;
  pendingPaymentKurus: Kurus;
  totalPaidKurus: Kurus;
  totalOpenAdvancesKurus: Kurus;
  warehouseTotalKg: number;
  warehouseOccupancyPercent: number;
  todayDeliveryCount: number;
}

export interface GradeDistributionItem {
  gradeCode: QualityGradeCode;
  label: string;
  shortLabel: string;
  weightKg: number;
  amountKurus: Kurus;
  sharePercent: number;
  chartColor: string;
}

export interface ProducerBalanceRow {
  producer: Producer;
  deliveryCount: number;
  totalNetKg: number;
  totalGrossKurus: Kurus;
  totalDeductionsKurus: Kurus;
  totalAdvanceOffsetKurus: Kurus;
  openAdvanceBalanceKurus: Kurus;
  totalNetPayableKurus: Kurus;
  totalPaidKurus: Kurus;
  remainingPayableKurus: Kurus;
}

export interface DailyVolumePoint {
  date: string;
  label: string;
  weightKg: number;
  amountKurus: Kurus;
  count: number;
}

export function computeDashboardKPIs(
  deliveries: ScaleDelivery[],
  advances: AdvanceRecord[],
  movements: StockMovement[],
  rules: SystemRules,
  todayDate: string
): DashboardKPIs {
  const activeDeliveries = deliveries.filter((d) => d.status !== 'IPTAL');
  const todayDeliveries = activeDeliveries.filter((d) => d.deliveryDate === todayDate);
  const todayGrams = todayDeliveries.reduce((sum, d) => sum + kgToGrams(d.netWeightKg), 0);
  const totalGrams = activeDeliveries.reduce((sum, d) => sum + kgToGrams(d.netWeightKg), 0);

  // Weighted average randiman (excluding shelled inner 90%+ if mixed, or weighted across all)
  const randimanWeightSum = activeDeliveries.reduce(
    (sum, d) => sum + d.netWeightKg * d.inspection.randimanPercent,
    0
  );
  const totalKg = gramsToKg(totalGrams);
  const weightedAvgRandiman = totalKg > 0 ? Number((randimanWeightSum / totalKg).toFixed(1)) : 0;

  const pendingPaymentKurus = activeDeliveries.reduce(
    (sum, d) => sum + Math.max(0, d.netPayableKurus - d.paidAmountKurus),
    0
  );
  const totalPaidKurus = activeDeliveries.reduce((sum, d) => sum + d.paidAmountKurus, 0);
  const totalOpenAdvancesKurus = advances.reduce((sum, a) => sum + a.remainingKurus, 0);

  const stock = computeWarehouseStock(movements, rules.warehouseCapacityKg);

  return {
    todayIntakeKg: gramsToKg(todayGrams),
    totalIntakeKg: totalKg,
    weightedAvgRandiman,
    pendingPaymentKurus,
    totalPaidKurus,
    totalOpenAdvancesKurus,
    warehouseTotalKg: stock.totalKg,
    warehouseOccupancyPercent: stock.occupancyPercent,
    todayDeliveryCount: todayDeliveries.length,
  };
}

export function computeGradeDistribution(deliveries: ScaleDelivery[]): GradeDistributionItem[] {
  const active = deliveries.filter((d) => d.status !== 'IPTAL');
  const totalGrams = active.reduce((sum, d) => sum + kgToGrams(d.netWeightKg), 0);

  return QUALITY_GRADE_LIST.map((grade) => {
    const matching = active.filter((d) => d.inspection.assignedGrade === grade.code);
    const grams = matching.reduce((sum, d) => sum + kgToGrams(d.netWeightKg), 0);
    const amountKurus = matching.reduce((sum, d) => sum + d.grossAmountKurus, 0);
    const sharePercent =
      totalGrams > 0 ? Number(((grams / totalGrams) * 100).toFixed(1)) : 0;

    return {
      gradeCode: grade.code,
      label: grade.label,
      shortLabel: grade.shortLabel,
      weightKg: gramsToKg(grams),
      amountKurus,
      sharePercent,
      chartColor: grade.chartColor,
    };
  });
}

export function computeProducerBalances(
  producers: Producer[],
  deliveries: ScaleDelivery[],
  advances: AdvanceRecord[]
): ProducerBalanceRow[] {
  return producers.map((producer) => {
    const pDeliveries = deliveries.filter(
      (d) => d.producerId === producer.id && d.status !== 'IPTAL'
    );
    const pAdvances = advances.filter((a) => a.producerId === producer.id);

    const totalGrams = pDeliveries.reduce((sum, d) => sum + kgToGrams(d.netWeightKg), 0);
    const totalGrossKurus = pDeliveries.reduce((sum, d) => sum + d.grossAmountKurus, 0);
    const totalDeductionsKurus = pDeliveries.reduce(
      (sum, d) => sum + d.deductions.totalStatutoryDeductionsKurus,
      0
    );
    const totalAdvanceOffsetKurus = pDeliveries.reduce(
      (sum, d) => sum + d.advanceOffsetKurus,
      0
    );
    const openAdvanceBalanceKurus = pAdvances.reduce((sum, a) => sum + a.remainingKurus, 0);
    const totalNetPayableKurus = pDeliveries.reduce((sum, d) => sum + d.netPayableKurus, 0);
    const totalPaidKurus = pDeliveries.reduce((sum, d) => sum + d.paidAmountKurus, 0);

    return {
      producer,
      deliveryCount: pDeliveries.length,
      totalNetKg: gramsToKg(totalGrams),
      totalGrossKurus,
      totalDeductionsKurus,
      totalAdvanceOffsetKurus,
      openAdvanceBalanceKurus,
      totalNetPayableKurus,
      totalPaidKurus,
      remainingPayableKurus: Math.max(0, totalNetPayableKurus - totalPaidKurus),
    };
  });
}

export function computeDailyVolumeSeries(deliveries: ScaleDelivery[]): DailyVolumePoint[] {
  const map = new Map<string, { grams: number; amountKurus: Kurus; count: number }>();

  for (const d of deliveries) {
    if (d.status === 'IPTAL') continue;
    const curr = map.get(d.deliveryDate) ?? { grams: 0, amountKurus: 0, count: 0 };
    curr.grams += kgToGrams(d.netWeightKg);
    curr.amountKurus += d.grossAmountKurus;
    curr.count += 1;
    map.set(d.deliveryDate, curr);
  }

  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, val]) => {
      const [, m, day] = date.split('-');
      return {
        date,
        label: `${day}.${m}`,
        weightKg: gramsToKg(val.grams),
        amountKurus: val.amountKurus,
        count: val.count,
      };
    });
}

export function computeCashFlowSummary(
  deliveries: ScaleDelivery[],
  payments: PaymentTransaction[],
  advances: AdvanceRecord[]
) {
  const active = deliveries.filter((d) => d.status !== 'IPTAL');
  const totalGrossKurus = active.reduce((s, d) => s + d.grossAmountKurus, 0);
  const totalStopajKurus = active.reduce((s, d) => s + d.deductions.stopajKurus, 0);
  const totalBorsaKurus = active.reduce((s, d) => s + d.deductions.borsaKurus, 0);
  const totalBagkurKurus = active.reduce((s, d) => s + d.deductions.bagkurKurus, 0);
  const totalFireKurus = active.reduce((s, d) => s + d.deductions.fireDeductionKurus, 0);
  const totalAdvanceIssuedKurus = advances.reduce((s, a) => s + a.amountKurus, 0);
  const totalAdvanceRecoveredKurus = active.reduce((s, d) => s + d.advanceOffsetKurus, 0);
  const totalPaidOutKurus = payments.reduce((s, p) => s + p.amountKurus, 0);
  const totalPendingOutKurus = active.reduce(
    (s, d) => s + Math.max(0, d.netPayableKurus - d.paidAmountKurus),
    0
  );

  return {
    totalGrossKurus,
    totalStopajKurus,
    totalBorsaKurus,
    totalBagkurKurus,
    totalFireKurus,
    totalAdvanceIssuedKurus,
    totalAdvanceRecoveredKurus,
    totalPaidOutKurus,
    totalPendingOutKurus,
  };
}

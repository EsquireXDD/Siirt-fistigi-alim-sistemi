import { createUniqueId } from './dateUtils';
import { kgToGrams, gramsToKg, clampNonNegative } from './money';
import type {
  AdvanceRecord,
  QualityGradeCode,
  ScaleDelivery,
  StockMovement,
} from './types';

export interface AtomicStockExitParams {
  gradeCode: QualityGradeCode;
  requestedKg: number;
  currentAvailableKg: number;
  currentVersion: number;
  expectedVersion: number;
}

export interface AtomicStockExitResult {
  ok: boolean;
  code?: 'CONCURRENCY_CONFLICT' | 'INSUFFICIENT_STOCK' | 'INVALID_WEIGHT';
  message?: string;
  nextVersion?: number;
  remainingKg?: number;
}

/**
 * Optimistic-locking atomic stock exit check.
 * Guarantees First-Commit-Wins when two operators try to withdraw stock concurrently.
 */
export function executeAtomicStockExit(
  params: AtomicStockExitParams
): AtomicStockExitResult {
  const { requestedKg, currentAvailableKg, currentVersion, expectedVersion } = params;

  if (!Number.isFinite(requestedKg) || requestedKg <= 0) {
    return {
      ok: false,
      code: 'INVALID_WEIGHT',
      message: 'Çıkış miktarı 0’dan büyük olmalıdır.',
    };
  }

  if (currentVersion !== expectedVersion) {
    return {
      ok: false,
      code: 'CONCURRENCY_CONFLICT',
      message: `Eşzamanlı işlem çakışması tespit edildi (Beklenen sürüm v${expectedVersion}, güncel v${currentVersion}). Başka bir kullanıcı stoğu güncelledi — lütfen güncel bakiye (${currentAvailableKg.toFixed(1)} kg) ile tekrar deneyin.`,
    };
  }

  const reqGrams = kgToGrams(requestedKg);
  const availGrams = kgToGrams(currentAvailableKg);

  if (reqGrams > availGrams) {
    return {
      ok: false,
      code: 'INSUFFICIENT_STOCK',
      message: `Yetersiz stok! Talep: ${requestedKg.toFixed(1)} kg, Mevcut: ${currentAvailableKg.toFixed(1)} kg.`,
    };
  }

  return {
    ok: true,
    nextVersion: currentVersion + 1,
    remainingKg: gramsToKg(availGrams - reqGrams),
  };
}

export interface StornoResult {
  ok: boolean;
  error?: string;
  cancelledDelivery?: ScaleDelivery;
  reversalStockMovement?: StockMovement;
  restoredAdvances?: AdvanceRecord[];
}

/**
 * Accounting-safe Storno (Reversal) cancellation.
 * Never hard-deletes a delivery; creates a reversal stock movement and restores offset advances.
 */
export function buildDeliveryStorno(params: {
  delivery: ScaleDelivery;
  advances: AdvanceRecord[];
  currentGradeStockKg: number;
  reason: string;
  actorRole: string;
  timestamp: string;
}): StornoResult {
  const { delivery, advances, currentGradeStockKg, reason, actorRole, timestamp } = params;

  if (delivery.status === 'IPTAL') {
    return { ok: false, error: 'Bu alım fişi zaten iptal edilmiş (ters kayıt oluşturulmuş).' };
  }

  if (
    delivery.paidAmountKurus > 0 &&
    (delivery.paymentStatus === 'ODENDI' || delivery.paidAmountKurus >= delivery.netPayableKurus)
  ) {
    return {
      ok: false,
      error: 'Ödemesi tamamlanmış bir alım fişi iptal edilemez.',
    };
  }

  if (kgToGrams(currentGradeStockKg) < kgToGrams(delivery.netWeightKg)) {
    return {
      ok: false,
      error: `Bu fişin stoğu (${delivery.netWeightKg.toFixed(1)} kg) kısmen veya tamamen sevk edilmiş (Mevcut depo: ${currentGradeStockKg.toFixed(1)} kg). Önce sevkiyat düzeltmesi yapılmalıdır.`,
    };
  }

  const cancelledDelivery: ScaleDelivery = {
    ...delivery,
    status: 'IPTAL',
    cancelledAt: timestamp,
    cancelReason: reason.trim() || 'Hatalı tartım / kalite düzeltmesi (Storno)',
    cancelledBy: actorRole,
  };

  const reversalStockMovement: StockMovement = {
    id: createUniqueId('STK-REV'),
    gradeCode: delivery.inspection.assignedGrade,
    type: 'CIKIS',
    weightKg: delivery.netWeightKg,
    referenceId: `IPTAL-${delivery.receiptNo}`,
    warehouseZone: delivery.warehouseZone,
    timestamp,
    note: `Fiş iptali ters stok kaydı (${delivery.receiptNo}) — ${cancelledDelivery.cancelReason}`,
  };

  // Restore all advances that were offset by this delivery
  const allocMap = new Map(
    delivery.advanceAllocations.map((a) => [a.advanceId, a.allocatedKurus])
  );

  const restoredAdvances = advances.map((adv) => {
    const restoreAmount = allocMap.get(adv.id);
    if (!restoreAmount) return adv;
    const nextRemaining = Math.min(adv.amountKurus, adv.remainingKurus + restoreAmount);
    return {
      ...adv,
      remainingKurus: clampNonNegative(nextRemaining),
      status:
        nextRemaining >= adv.amountKurus
          ? ('ACIK' as const)
          : nextRemaining > 0
            ? ('KISMI_MAHSUP' as const)
            : ('KAPANDI' as const),
    };
  });

  return {
    ok: true,
    cancelledDelivery,
    reversalStockMovement,
    restoredAdvances,
  };
}

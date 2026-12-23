import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, MapPin, Printer, Radio } from 'lucide-react';
import { createUniqueId } from '../domain/dateUtils';
import { formatKg, formatPercent, formatTL, kurusToTl, tlToKurus } from '../domain/money';
import {
  calculateDeliverySettlement,
  generateNextReceiptNo,
} from '../domain/ruleEngine';
import {
  QUALITY_GRADE_LIST,
  type CaliberSize,
  type QualityGradeCode,
  type ScaleDelivery,
} from '../domain/types';

const GRADE_STANDARD_INSPECTION: Record<
  QualityGradeCode,
  {
    randimanPercent: number;
    citlakPercent: number;
    moisturePercent: number;
    caliber: CaliberSize;
    isKavlak?: boolean;
    isShelledInner?: boolean;
  }
> = {
  ANA_CITLAK_1: { randimanPercent: 48, citlakPercent: 88, moisturePercent: 5.5, caliber: 'JUMBO' },
  IKINCI_KALITE: { randimanPercent: 42, citlakPercent: 72, moisturePercent: 5.5, caliber: 'IRI' },
  KAVLAK: { randimanPercent: 46, citlakPercent: 80, moisturePercent: 5.0, caliber: 'IRI', isKavlak: true },
  KAPALI_KIRMIZI: { randimanPercent: 38, citlakPercent: 35, moisturePercent: 5.5, caliber: 'ORTA' },
  IC_FISTIK: { randimanPercent: 100, citlakPercent: 100, moisturePercent: 4.5, caliber: 'JUMBO', isShelledInner: true },
};
import { useApp } from '../store/AppContext';

export function PosTerminalModule() {
  const {
    producers,
    advances,
    deliveries,
    rules,
    permissions,
    currentRole,
    currentUser,
    linkedProducer,
    pushToast,
    updateCurrentUserAddress,
    getEffectivePriceForProducer,
    recordScaleDelivery,
    selectedReceiptDelivery,
    setSelectedReceiptDelivery,
    preselectedPosProducerId,
    clearPreselectedPosProducer,
  } = useApp();

  const [producerId, setProducerId] = useState<string>(
    () => preselectedPosProducerId ?? producers[0]?.id ?? ''
  );

  useEffect(() => {
    if (preselectedPosProducerId) {
      setProducerId(preselectedPosProducerId);
      const target = producers.find((p) => p.id === preselectedPosProducerId);
      if (target?.availableSaleQuotaKg) {
        const firstStocked = QUALITY_GRADE_LIST.find(
          (g) => (target.availableSaleQuotaKg?.[g.code] ?? 0) > 0
        );
        if (firstStocked) {
          setSelectedGrade(firstStocked.code);
        }
      }
      clearPreselectedPosProducer();
    } else if (!producerId && producers.length > 0) {
      setProducerId(producers[0].id);
    }
  }, [preselectedPosProducerId, clearPreselectedPosProducer, producerId, producers]);
  const [grossWeightStr, setGrossWeightStr] = useState<string>('');
  const [tareWeightStr, setTareWeightStr] = useState<string>('0');
  const [selectedGrade, setSelectedGrade] = useState<QualityGradeCode>('ANA_CITLAK_1');
  const [addressModalOpen, setAddressModalOpen] = useState(false);
  const [addressErrorBanner, setAddressErrorBanner] = useState<string | null>(null);
  const [addressDraft, setAddressDraft] = useState<string>(currentUser?.deliveryAddress ?? '');
  const [manualAdvanceStr, setManualAdvanceStr] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => createUniqueId('IDEMP'));
  const [manualOverrideUnlocked, setManualOverrideUnlocked] = useState(false);
  const [completedDelivery, setCompletedDelivery] = useState<ScaleDelivery | null>(null);

  const isWeightLocked = rules.requireDigitalScale && !manualOverrideUnlocked;

  const handleReadDigitalScale = () => {
    const simulatedGross = Math.round((450 + Math.random() * 1400) * 2) / 2;
    const simulatedTare = Math.round((80 + Math.random() * 160) * 2) / 2;
    setGrossWeightStr(String(simulatedGross));
    setTareWeightStr(String(simulatedTare));
    setManualOverrideUnlocked(false);
    pushToast(
      'info',
      'Dijital Kantardan Okundu',
      `Brüt: ${simulatedGross} kg • Dara: ${simulatedTare} kg`
    );
  };

  const handleUnlockManualWeight = () => {
    const entered = window.prompt('Manuel ağırlık girişi için Yönetici PIN kodunu giriniz (Varsayılan: 1234):');
    if (entered === rules.managerPin) {
      setManualOverrideUnlocked(true);
      pushToast('warning', 'Manuel Giriş Açıldı', 'Bu işlem denetim loguna "MANUEL MÜDAHALE" olarak işlenecek.');
    } else if (entered !== null) {
      pushToast('error', 'Hatalı PIN', 'Yönetici PIN kodu doğrulanamadı.');
    }
  };

  const nextReceiptNo = useMemo(() => generateNextReceiptNo(deliveries), [deliveries]);

  const selectedProducer = useMemo(
    () => producers.find((p) => p.id === producerId) ?? null,
    [producers, producerId]
  );

  const openProducerAdvances = useMemo(
    () =>
      advances.filter(
        (a) => a.producerId === producerId && a.remainingKurus > 0 && a.status !== 'KAPANDI'
      ),
    [advances, producerId]
  );

  const totalOpenAdvanceKurus = useMemo(
    () => openProducerAdvances.reduce((s, a) => s + a.remainingKurus, 0),
    [openProducerAdvances]
  );

  const grossWeightKg = parseFloat(grossWeightStr.replace(',', '.')) || 0;
  const tareWeightKg = parseFloat(tareWeightStr.replace(',', '.')) || 0;

  const effectiveGrade = selectedGrade;
  const inspectionInput = useMemo(
    () => GRADE_STANDARD_INSPECTION[effectiveGrade],
    [effectiveGrade]
  );
  const effectivePriceInfo = getEffectivePriceForProducer(effectiveGrade, producerId);
  const producerSaleQuotaKg = selectedProducer?.availableSaleQuotaKg?.[effectiveGrade];
  const currentNetKg = grossWeightKg > tareWeightKg ? grossWeightKg - tareWeightKg : 0;
  const quotaExceededError =
    producerSaleQuotaKg !== undefined && currentNetKg > producerSaleQuotaKg
      ? `Üretici bu kalite için en fazla ${producerSaleQuotaKg.toFixed(1)} kg satışa sunmuştur (Girilen net: ${currentNetKg.toFixed(1)} kg).`
      : null;

  const parsedManualAdvanceKurus = useMemo(() => {
    if (manualAdvanceStr.trim() === '') return undefined;
    const n = parseFloat(manualAdvanceStr.replace(',', '.'));
    return Number.isFinite(n) ? tlToKurus(n) : undefined;
  }, [manualAdvanceStr]);

  const liveSettlement = useMemo(() => {
    if (grossWeightKg <= 0 || tareWeightKg < 0 || tareWeightKg >= grossWeightKg) {
      return null;
    }
    if (!effectivePriceInfo) return null;

    return calculateDeliverySettlement({
      grossWeightKg,
      tareWeightKg,
      inspectionInput,
      assignedGrade: effectiveGrade,
      unitPriceKurus: effectivePriceInfo.pricePerKgKurus,
      isCooperativeMember: selectedProducer?.isCooperativeMember ?? false,
      openAdvances: openProducerAdvances,
      manualAdvanceOffsetKurus: parsedManualAdvanceKurus,
      rules,
    });
  }, [
    grossWeightKg,
    tareWeightKg,
    inspectionInput,
    effectiveGrade,
    effectivePriceInfo,
    selectedProducer,
    openProducerAdvances,
    parsedManualAdvanceKurus,
    rules,
  ]);

  const weightError = useMemo(() => {
    if (grossWeightStr === '') return null;
    if (grossWeightKg <= 0) return 'Brüt ağırlık 0’dan büyük olmalıdır.';
    if (tareWeightKg < 0) return 'Dara ağırlığı negatif olamaz.';
    if (tareWeightKg >= grossWeightKg) return 'Dara, brüt ağırlıktan büyük veya eşit olamaz.';
    return null;
  }, [grossWeightStr, grossWeightKg, tareWeightKg]);

  const handleSubmit = useCallback(
    (e?: React.FormEvent) => {
      e?.preventDefault();
      if (!liveSettlement || !permissions.canWeigh || selectedReceiptDelivery) return;

      const userAddress = currentUser?.deliveryAddress?.trim() ?? '';
      if (!userAddress) {
        const msg = 'Adres eklemediniz! Satın alma işlemi için lütfen teslimat adresinizi giriniz.';
        pushToast('error', 'Adres Eklemediniz', msg);
        setAddressErrorBanner(msg);
        setAddressDraft('');
        setAddressModalOpen(true);
        return;
      }

      const res = recordScaleDelivery({
        receiptNo: nextReceiptNo,
        batchNo: '',
        producerId,
        grossWeightKg,
        tareWeightKg,
        inspectionInput,
        assignedGrade: effectiveGrade,
        manualAdvanceOffsetKurus: parsedManualAdvanceKurus,
        warehouseZone: userAddress,
        notes,
        idempotencyKey,
        manualWeightOverride: rules.requireDigitalScale && manualOverrideUnlocked,
      });

      if (res.ok && res.data) {
        setCompletedDelivery(res.data);
        setGrossWeightStr('');
        setTareWeightStr('0');
        setManualAdvanceStr('');
        setNotes('');
        setManualOverrideUnlocked(false);
        setIdempotencyKey(createUniqueId('IDEMP'));
      }
    },
    [
      liveSettlement,
      permissions.canWeigh,
      selectedReceiptDelivery,
      currentUser?.deliveryAddress,
      pushToast,
      recordScaleDelivery,
      nextReceiptNo,
      producerId,
      grossWeightKg,
      tareWeightKg,
      inspectionInput,
      effectiveGrade,
      parsedManualAdvanceKurus,
      notes,
      idempotencyKey,
      rules.requireDigitalScale,
      manualOverrideUnlocked,
    ]
  );

  const handleSaveAddress = (e: React.FormEvent) => {
    e.preventDefault();
    const res = updateCurrentUserAddress(addressDraft);
    if (res.ok) {
      setAddressErrorBanner(null);
      setAddressModalOpen(false);
    } else if (res.error) {
      setAddressErrorBanner(res.error);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && ['1', '2', '3', '4', '5'].includes(e.key)) {
        e.preventDefault();
        const grade = QUALITY_GRADE_LIST[Number(e.key) - 1];
        if (grade) {
          const q = selectedProducer?.availableSaleQuotaKg?.[grade.code];
          if (q === undefined || q > 0) {
            setSelectedGrade(grade.code);
          }
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        handleSubmit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSubmit, selectedProducer]);

  const recentDeliveries = useMemo(() => {
    if (currentRole === 'YONETICI') return deliveries.slice(0, 3);
    if (currentRole === 'ALICI') {
      const myEmail = currentUser?.email.toLowerCase();
      return deliveries.filter((d) => d.buyerEmail?.toLowerCase() === myEmail).slice(0, 3);
    }
    if (currentRole === 'URETICI' && linkedProducer) {
      return deliveries.filter((d) => d.producerId === linkedProducer.id).slice(0, 3);
    }
    return [];
  }, [deliveries, currentRole, currentUser, linkedProducer]);

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* LEFT: Single Clean Form Card */}
      <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80">
        {/* 1. Producer */}
        <div className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              1. Üretici
            </span>
            <span className="text-xs font-mono text-slate-400">Fiş: {nextReceiptNo}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <select
                value={producerId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setProducerId(nextId);
                  setManualAdvanceStr('');
                  const nextProd = producers.find((p) => p.id === nextId);
                  if (nextProd?.availableSaleQuotaKg) {
                    const firstStocked = QUALITY_GRADE_LIST.find(
                      (g) => (nextProd.availableSaleQuotaKg?.[g.code] ?? 0) > 0
                    );
                    if (firstStocked) setSelectedGrade(firstStocked.code);
                  }
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-sm font-medium focus:outline-none focus:border-emerald-500"
              >
                {producers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName} — {p.region}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => {
                setAddressDraft(currentUser?.deliveryAddress ?? '');
                setAddressErrorBanner(null);
                setAddressModalOpen(true);
              }}
              className={`w-full px-3 py-2.5 rounded-xl border text-left text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                currentUser?.deliveryAddress
                  ? 'bg-emerald-50/60 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-50 dark:hover:bg-emerald-500/15'
                  : 'bg-amber-50/80 dark:bg-amber-500/10 border-amber-300 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100/70'
              }`}
              title={currentUser?.deliveryAddress || 'Teslimat adresi eklemek için tıklayın'}
            >
              <span className="flex items-center gap-1.5 truncate font-medium">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {currentUser?.deliveryAddress
                    ? currentUser.deliveryAddress
                    : 'Teslimat Adresi Ekle *'}
                </span>
              </span>
              <span className="text-[11px] font-bold underline shrink-0">
                {currentUser?.deliveryAddress ? 'Düzenle' : 'Ekle'}
              </span>
            </button>
          </div>

          {totalOpenAdvanceKurus > 0 && (
            <div className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-500/10 px-3 py-2 rounded-lg flex justify-between">
              <span>Açık avans bakiyesi</span>
              <span className="font-mono font-semibold">{formatTL(totalOpenAdvanceKurus)}</span>
            </div>
          )}
        </div>

        {/* 2. Scale Weighing */}
        <div className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
              2. Kantar Tartımı (kg)
            </span>
            {rules.requireDigitalScale && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleReadDigitalScale}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-medium hover:bg-emerald-100"
                >
                  <Radio className="w-3.5 h-3.5" />
                  Kantardan Oku
                </button>
                {!manualOverrideUnlocked && (
                  <button
                    type="button"
                    onClick={handleUnlockManualWeight}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    <Lock className="w-3 h-3" />
                    Manuel (PIN)
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Brüt (kg)</label>
              <input
                type="number"
                step="any"
                min="0"
                required
                readOnly={isWeightLocked}
                value={grossWeightStr}
                onChange={(e) => setGrossWeightStr(e.target.value)}
                placeholder="0"
                className={`w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-lg font-mono font-semibold focus:outline-none focus:border-emerald-500 ${
                  isWeightLocked ? 'opacity-70 cursor-not-allowed' : ''
                }`}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Dara (kg)</label>
              <input
                type="number"
                step="any"
                min="0"
                required
                readOnly={isWeightLocked}
                value={tareWeightStr}
                onChange={(e) => setTareWeightStr(e.target.value)}
                placeholder="0"
                className={`w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-lg font-mono font-semibold focus:outline-none focus:border-emerald-500 ${
                  isWeightLocked ? 'opacity-70 cursor-not-allowed' : ''
                }`}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Net (kg)</label>
              <div className="w-full px-3.5 py-2.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/20 text-lg font-mono font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                {grossWeightKg > tareWeightKg ? (grossWeightKg - tareWeightKg).toFixed(1) : '—'}
              </div>
            </div>
          </div>

          {(weightError || quotaExceededError) && (
            <div className="flex items-center gap-2 text-xs text-rose-600 dark:text-rose-400 font-medium">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              {weightError ?? quotaExceededError}
            </div>
          )}

          {producerSaleQuotaKg !== undefined && !quotaExceededError && (
            <div className="text-xs text-slate-500 dark:text-slate-400 flex justify-between bg-slate-50 dark:bg-slate-800/50 px-3 py-1.5 rounded-lg">
              <span>Üreticinin bu kalite için satışa sunduğu kalan miktar:</span>
              <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                {formatKg(producerSaleQuotaKg, 1)}
              </span>
            </div>
          )}
        </div>

        {/* 3. Product Quality Selection (Read-only standards, stock-gated) */}
        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              3. Ürün Kalitesi Seçimi
            </span>
            <span className="text-[11px] text-slate-400">
              Üreticinin stoklu ürünlerinden seçiniz
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {QUALITY_GRADE_LIST.map((grade) => {
              const priceInfo = getEffectivePriceForProducer(grade.code, producerId);
              const quota = selectedProducer?.availableSaleQuotaKg?.[grade.code];
              const isOutOfStock = quota !== undefined && quota <= 0;
              const isSelected = effectiveGrade === grade.code;

              return (
                <button
                  key={grade.code}
                  type="button"
                  disabled={isOutOfStock}
                  onClick={() => setSelectedGrade(grade.code)}
                  className={`px-3 py-2.5 rounded-xl border text-left transition-colors ${
                    isOutOfStock
                      ? 'border-slate-200/70 dark:border-slate-800/70 bg-slate-50/70 dark:bg-slate-900/40 opacity-50 cursor-not-allowed'
                      : isSelected
                        ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-500/15 text-emerald-900 dark:text-emerald-200 cursor-pointer'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer'
                  }`}
                >
                  <div className="text-xs font-semibold truncate">{grade.shortLabel}</div>
                  <div className="text-xs font-mono font-bold text-slate-700 dark:text-slate-200 mt-0.5">
                    {priceInfo ? `${kurusToTl(priceInfo.pricePerKgKurus)} ₺` : '—'}
                  </div>
                  <div
                    className={`text-[10px] font-mono mt-1 ${
                      isOutOfStock
                        ? 'text-rose-500'
                        : 'text-emerald-600 dark:text-emerald-400 font-semibold'
                    }`}
                  >
                    {quota !== undefined ? (quota > 0 ? `${quota.toFixed(0)} kg` : 'Stok Yok') : 'Mevcut'}
                  </div>
                </button>
              );
            })}
          </div>

          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Opsiyonel sipariş / teslimat notu..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs"
          />
        </div>
      </div>

      {/* RIGHT: Calm Matching Summary Card */}
      <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-20">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <div className="text-xs text-slate-400">Hesaplaşma Özeti</div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                {selectedProducer?.fullName ?? 'Üretici seçilmedi'}
              </div>
            </div>
            <div className="text-right">
              <span className="text-xs font-mono font-semibold text-slate-700 dark:text-slate-200">
                {effectivePriceInfo ? `${formatTL(effectivePriceInfo.pricePerKgKurus)}/kg` : '—'}
              </span>
              {effectivePriceInfo?.isProducerCustom && (
                <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                  Üretici Fiyatı (Taban: {formatTL(effectivePriceInfo.floorPriceKurus)})
                </div>
              )}
            </div>
          </div>

          {liveSettlement ? (
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Ödemeye Esas Ağırlık</span>
                <span className="font-mono font-medium">
                  {formatKg(liveSettlement.effectivePayableWeightKg)}
                </span>
              </div>

              {liveSettlement.inspection.fireDeductionPercent > 0 && (
                <div className="flex justify-between text-xs text-amber-600 dark:text-amber-400">
                  <span>Nem Firesi ({formatPercent(liveSettlement.inspection.fireDeductionPercent)})</span>
                  <span className="font-mono">-{formatKg(liveSettlement.deductions.fireWeightKg)}</span>
                </div>
              )}

              <div className="flex justify-between font-medium pt-1">
                <span>Brüt Tutar</span>
                <span className="font-mono">{formatTL(liveSettlement.grossAmountKurus)}</span>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs text-slate-500">
                <div className="flex justify-between">
                  <span>Stopaj (%{(liveSettlement.deductions.stopajRateBps / 100).toFixed(2)})</span>
                  <span className="font-mono">-{formatTL(liveSettlement.deductions.stopajKurus)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Borsa Tescil (%{(liveSettlement.deductions.borsaRateBps / 100).toFixed(2)})</span>
                  <span className="font-mono">-{formatTL(liveSettlement.deductions.borsaKurus)}</span>
                </div>
                {(liveSettlement.deductions.platformCommissionKurus ?? 0) > 0 && (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-medium">
                    <span>
                      Platform Komisyonu (%
                      {((liveSettlement.deductions.platformCommissionRateBps ?? 100) / 100).toFixed(2)}
                      )
                    </span>
                    <span className="font-mono">
                      -{formatTL(liveSettlement.deductions.platformCommissionKurus ?? 0)}
                    </span>
                  </div>
                )}
                {liveSettlement.advanceOffsetKurus > 0 && (
                  <div className="flex justify-between text-amber-600 dark:text-amber-400">
                    <span>Avans Mahsubu</span>
                    <span className="font-mono">-{formatTL(liveSettlement.advanceOffsetKurus)}</span>
                  </div>
                )}
              </div>

              {totalOpenAdvanceKurus > 0 && (
                <div className="space-y-1">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={manualAdvanceStr}
                    onChange={(e) => setManualAdvanceStr(e.target.value)}
                    placeholder={`Özel avans kesintisi TL (Otomatik: ${kurusToTl(liveSettlement.advanceOffsetKurus).toFixed(0)} ₺)`}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs font-mono"
                  />
                  {parsedManualAdvanceKurus !== undefined &&
                    (parsedManualAdvanceKurus < 0 ||
                      parsedManualAdvanceKurus > totalOpenAdvanceKurus) && (
                      <p className="text-[11px] text-rose-600 dark:text-rose-400">
                        {parsedManualAdvanceKurus < 0
                          ? 'Avans kesintisi negatif olamaz.'
                          : `Açık avans bakiyesini (${formatTL(totalOpenAdvanceKurus)}) aşamaz.`}
                      </p>
                    )}
                </div>
              )}

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-baseline justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Net Hakediş
                </span>
                <span className="text-2xl font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {formatTL(liveSettlement.netPayableKurus)}
                </span>
              </div>
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-slate-400">
              Brüt ağırlık girdiğinizde net hakediş otomatik hesaplanır.
            </div>
          )}

          <button
            type="submit"
            disabled={!liveSettlement || !permissions.canWeigh || Boolean(quotaExceededError)}
            className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <CheckCircle2 className="w-4 h-4" />
            {!permissions.canWeigh
              ? `Yetkisiz Rol (${permissions.label})`
              : quotaExceededError
                ? 'Satış Kotası Aşıldı'
                : 'Fişi Onayla ve Kaydet'}
          </button>

          <p className="text-[11px] text-center text-slate-400">
            Kısayol: Alt+1..5 kalite seçimi • Ctrl+Enter kaydet
          </p>
        </div>

        {recentDeliveries.length > 0 && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-2">
            <div className="text-xs font-medium text-slate-400">Son Fişler</div>
            {recentDeliveries.map((d) => {
              const p = producers.find((pr) => pr.id === d.producerId);
              return (
                <div
                  key={d.id}
                  className="flex items-center justify-between text-xs py-1.5 border-t border-slate-100 dark:border-slate-800 first:border-t-0"
                >
                  <div className="truncate pr-2">
                    <span className="font-mono font-semibold">{d.receiptNo}</span>
                    <span className="text-slate-500"> • {p?.fullName}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-slate-600 dark:text-slate-300">
                      {formatKg(d.netWeightKg, 0)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedReceiptDelivery(d)}
                      className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700"
                      title="Makbuz"
                    >
                      <Printer className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Delivery Address Required / Edit Modal */}
      {addressModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Teslimat Adresi
                </h3>
                <p className="text-xs text-slate-500">
                  Satın aldığınız ürünlerin teslim edileceği açık adresi giriniz.
                </p>
              </div>
            </div>

            {addressErrorBanner && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{addressErrorBanner}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Açık Teslimat Adresi *
              </label>
              <textarea
                rows={3}
                value={addressDraft}
                onChange={(e) => setAddressDraft(e.target.value)}
                placeholder="Örn: Bahçelievler Mah. Güres Cad. No: 42, Siirt Merkez"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setAddressModalOpen(false)}
                className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold transition"
              >
                İptal
              </button>
              <button
                type="button"
                onClick={handleSaveAddress}
                className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition cursor-pointer"
              >
                Adresi Kaydet
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Purchase Completed Success Modal */}
      {completedDelivery && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 text-center space-y-5">
            <div className="mx-auto w-14 h-14 rounded-full bg-emerald-100 dark:bg-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div className="space-y-1">
              <h3 className="text-xl font-extrabold text-slate-900 dark:text-white">
                Satın alım başarılı!
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Alım fişi kaydedildi ve üreticinin satış kotası güncellendi.
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 p-4 text-xs space-y-2 text-left">
              <div className="flex justify-between">
                <span className="text-slate-500">Fiş No</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">
                  {completedDelivery.receiptNo}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Üretici</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {producers.find((p) => p.id === completedDelivery.producerId)?.fullName ??
                    completedDelivery.producerId}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Net Tartım</span>
                <span className="font-mono font-semibold">
                  {formatKg(completedDelivery.netWeightKg)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-sm">
                <span className="font-bold text-slate-700 dark:text-slate-200">Net Hakediş</span>
                <span className="font-mono font-extrabold text-emerald-600 dark:text-emerald-400">
                  {formatTL(completedDelivery.netPayableKurus)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const d = completedDelivery;
                  setCompletedDelivery(null);
                  setSelectedReceiptDelivery(d);
                }}
                className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition"
              >
                <Printer className="w-4 h-4" />
                Makbuzu Gör
              </button>
              <button
                type="button"
                onClick={() => setCompletedDelivery(null)}
                className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition"
              >
                Tamam
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}

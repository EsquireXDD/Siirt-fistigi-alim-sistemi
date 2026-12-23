import React, { useEffect, useState } from 'react';
import { UserCog, CheckCircle2, RotateCcw, ShieldCheck, MapPin, Building } from 'lucide-react';
import { formatTL, kurusToTl, tlToKurus, type Kurus } from '../domain/money';
import { QUALITY_GRADE_LIST, type QualityGradeCode } from '../domain/types';
import { formatIban } from '../domain/validators';
import { useApp } from '../store/AppContext';
import { GradeBadge } from '../components/ui/GradeBadge';

export function ProducerProfileModule() {
  const {
    producers,
    currentRole,
    linkedProducer,
    getCurrentPriceForGrade,
    getEffectivePriceForProducer,
    setProducerCustomPricesBatch,
    pushToast,
  } = useApp();

  const isManager = currentRole === 'YONETICI';
  const isProducer = currentRole === 'URETICI';
  const canEdit = isManager || isProducer;

  const [selectedProducerId, setSelectedProducerId] = useState<string>(
    () => (isProducer ? linkedProducer?.id : producers[0]?.id) ?? ''
  );

  useEffect(() => {
    if (isProducer && linkedProducer) {
      setSelectedProducerId(linkedProducer.id);
    } else if (!selectedProducerId && producers.length > 0) {
      setSelectedProducerId(producers[0].id);
    }
  }, [isProducer, linkedProducer, selectedProducerId, producers]);

  const activeProducer =
    producers.find((p) => p.id === selectedProducerId) ?? linkedProducer ?? null;

  const [draftPrices, setDraftPrices] = useState<Record<QualityGradeCode, string>>({
    ANA_CITLAK_1: '',
    IKINCI_KALITE: '',
    KAVLAK: '',
    KAPALI_KIRMIZI: '',
    IC_FISTIK: '',
  });
  const [draftQuotas, setDraftQuotas] = useState<Record<QualityGradeCode, string>>({
    ANA_CITLAK_1: '',
    IKINCI_KALITE: '',
    KAVLAK: '',
    KAPALI_KIRMIZI: '',
    IC_FISTIK: '',
  });

  // Sync draft inputs whenever activeProducer or floor prices change
  useEffect(() => {
    if (!activeProducer) return;
    const nextP = {} as Record<QualityGradeCode, string>;
    const nextQ = {} as Record<QualityGradeCode, string>;
    for (const g of QUALITY_GRADE_LIST) {
      const eff = getEffectivePriceForProducer(g.code, activeProducer.id);
      nextP[g.code] = eff ? String(kurusToTl(eff.pricePerKgKurus)) : '';
      const q = activeProducer.availableSaleQuotaKg?.[g.code];
      nextQ[g.code] = q !== undefined ? String(q) : '';
    }
    setDraftPrices(nextP);
    setDraftQuotas(nextQ);
  }, [activeProducer, getEffectivePriceForProducer]);

  const handleSaveAll = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProducer) return;

    const pricePayload: Partial<Record<QualityGradeCode, Kurus>> = {};
    const quotaPayload: Partial<Record<QualityGradeCode, number>> = {};
    for (const g of QUALITY_GRADE_LIST) {
      const raw = draftPrices[g.code]?.trim();
      const num = parseFloat((raw || '').replace(',', '.'));
      const floor = getCurrentPriceForGrade(g.code);
      if (!Number.isFinite(num) || num <= 0) {
        pushToast('error', 'Geçersiz Fiyat', `${g.shortLabel} için geçerli bir fiyat giriniz.`);
        return;
      }
      const kurus = tlToKurus(num);
      if (floor && kurus < floor.pricePerKgKurus) {
        pushToast(
          'error',
          'Taban Fiyat Koruması',
          `${g.shortLabel} fiyatı en düşük taban fiyatın (${formatTL(floor.pricePerKgKurus)}) altında olamaz!`
        );
        return;
      }
      pricePayload[g.code] = kurus;

      const rawQ = draftQuotas[g.code]?.trim();
      if (rawQ !== '') {
        const qNum = parseFloat(rawQ.replace(',', '.'));
        if (!Number.isFinite(qNum) || qNum < 0) {
          pushToast('error', 'Geçersiz Miktar', `${g.shortLabel} satış miktarı 0 veya daha büyük olmalıdır.`);
          return;
        }
        quotaPayload[g.code] = qNum;
      }
    }

    setProducerCustomPricesBatch(activeProducer.id, pricePayload, quotaPayload);
  };

  const handleResetToFloor = () => {
    if (!activeProducer) return;
    const payload: Partial<Record<QualityGradeCode, Kurus>> = {};
    const nextDraft = {} as Record<QualityGradeCode, string>;
    for (const g of QUALITY_GRADE_LIST) {
      const floor = getCurrentPriceForGrade(g.code);
      if (floor) {
        payload[g.code] = floor.pricePerKgKurus;
        nextDraft[g.code] = String(kurusToTl(floor.pricePerKgKurus));
      }
    }
    setDraftPrices(nextDraft);
    setProducerCustomPricesBatch(activeProducer.id, payload);
  };

  if (!activeProducer) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
        Görüntülenecek üretici profili bulunamadı.
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Manager Producer Switcher */}
      {!isProducer && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
            <UserCog className="w-4 h-4 text-emerald-600" />
            İncelenen Üretici Profili:
          </div>
          <select
            value={activeProducer.id}
            onChange={(e) => setSelectedProducerId(e.target.value)}
            className="sm:w-80 px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold"
          >
            {producers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName} — {p.region}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Producer Profile Summary Card */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {activeProducer.fullName}
            </h2>
            {activeProducer.isCooperativeMember && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                <ShieldCheck className="w-3 h-3" /> Onaylanmış Üretici
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5" /> {activeProducer.region} / {activeProducer.village} ({activeProducer.orchardAreaDecares} da)
            </span>
            <span className="font-mono">{activeProducer.phone}</span>
          </div>
          <div className="text-xs text-slate-400 font-mono flex items-center gap-1 pt-0.5">
            <Building className="w-3.5 h-3.5" /> {activeProducer.bankName} • {formatIban(activeProducer.iban)}
          </div>
        </div>
      </div>

      {/* All 5 Grades Price Profile Form */}
      <form
        onSubmit={handleSaveAll}
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-sm text-slate-900 dark:text-white">
              Kalite Bazlı Üretici Satış Fiyat Profili
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Burada belirlenen fiyatlar <strong>Hızlı Alım</strong> ekranında bu üretici seçildiğinde otomatik olarak uygulanır. Yıllık taban (en düşük) fiyatın altına inilemez.
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={handleResetToFloor}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Taban Fiyata Sıfırla
            </button>
          )}
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {QUALITY_GRADE_LIST.map((grade) => {
            const floor = getCurrentPriceForGrade(grade.code);
            const floorTl = floor ? kurusToTl(floor.pricePerKgKurus) : 0;
            const draftVal = parseFloat((draftPrices[grade.code] || '0').replace(',', '.')) || 0;
            const isBelowFloor = floor ? draftVal < floorTl : false;
            const diffTl = floor ? draftVal - floorTl : 0;

            return (
              <div
                key={grade.code}
                className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <GradeBadge gradeCode={grade.code} />
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {grade.label}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    En Düşük (Taban) Fiyat:{' '}
                    <strong className="font-mono text-slate-700 dark:text-slate-300">
                      {floor ? formatTL(floor.pricePerKgKurus) : '—'}/kg
                    </strong>
                    {diffTl > 0 && (
                      <span className="ml-2 text-emerald-600 dark:text-emerald-400 font-mono font-semibold">
                        (+{diffTl.toFixed(0)} ₺ özel fiyat)
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1.5 w-36">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      readOnly={!canEdit}
                      value={draftQuotas[grade.code] ?? ''}
                      onChange={(e) =>
                        setDraftQuotas((prev) => ({ ...prev, [grade.code]: e.target.value }))
                      }
                      placeholder="Sınırsız"
                      title="Satışa sunulan maksimum miktar (kg)"
                      className={`w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono font-semibold focus:outline-none focus:border-emerald-500 ${
                        !canEdit ? 'opacity-65 cursor-not-allowed' : ''
                      }`}
                    />
                    <span className="text-xs text-slate-400 font-mono shrink-0">kg</span>
                  </div>

                  <div className="flex items-center gap-1.5 w-36">
                    <input
                      type="number"
                      step="any"
                      min={floorTl}
                      readOnly={!canEdit}
                      value={draftPrices[grade.code] ?? ''}
                      onChange={(e) =>
                        setDraftPrices((prev) => ({ ...prev, [grade.code]: e.target.value }))
                      }
                      title="Üretici satış fiyatı (TL/kg)"
                      className={`w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border text-sm font-mono font-bold focus:outline-none ${
                        isBelowFloor
                          ? 'border-rose-500 text-rose-600'
                          : 'border-slate-200 dark:border-slate-700 focus:border-emerald-500'
                      } ${!canEdit ? 'opacity-65 cursor-not-allowed' : ''}`}
                    />
                    <span className="text-xs text-slate-400 font-mono shrink-0">₺/kg</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {canEdit && (
          <div className="px-6 py-4 bg-slate-50/70 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition shadow-xs"
            >
              <CheckCircle2 className="w-4 h-4" />
              Üretici Fiyat Profilini Kaydet
            </button>
          </div>
        )}
      </form>
    </div>
  );
}

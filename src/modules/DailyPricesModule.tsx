import React, { useMemo, useState } from 'react';
import { TrendingUp, Clock, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { formatTL, kurusToTl, tlToKurus } from '../domain/money';
import { getLocalTodayDate } from '../domain/dateUtils';
import { QUALITY_GRADE_LIST, type QualityGradeCode } from '../domain/types';
import { useApp } from '../store/AppContext';
import { GradeBadge } from '../components/ui/GradeBadge';

export function DailyPricesModule() {
  const {
    prices,
    rules,
    currentRole,
    linkedProducer,
    permissions,
    getCurrentPriceForGrade,
    getEffectivePriceForProducer,
    publishDailyPrice,
    setProducerCustomPrice,
  } = useApp();
  const [gradeCode, setGradeCode] = useState<QualityGradeCode>('ANA_CITLAK_1');
  const [priceTl, setPriceTl] = useState<string>('505');
  const [reason, setReason] = useState<string>('');
  const [updatedBy, setUpdatedBy] = useState<string>('Alım Komisyonu');
  const [myGradeCode, setMyGradeCode] = useState<QualityGradeCode>('ANA_CITLAK_1');
  const [myPriceTl, setMyPriceTl] = useState<string>('520');
  const currentYear = getLocalTodayDate().slice(0, 4);

  const sortedHistory = useMemo(
    () => [...prices].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom)),
    [prices]
  );

  const handlePublish = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = parseFloat(priceTl.replace(',', '.'));
    if (!Number.isFinite(numeric) || numeric <= 0) return;
    const res = publishDailyPrice(gradeCode, tlToKurus(numeric), reason, updatedBy);
    if (res.ok) {
      setReason('');
    }
  };

  const handleProducerPriceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkedProducer) return;
    const numeric = parseFloat(myPriceTl.replace(',', '.'));
    if (!Number.isFinite(numeric) || numeric <= 0) return;
    setProducerCustomPrice(linkedProducer.id, myGradeCode, tlToKurus(numeric));
  };

  return (
    <div className="space-y-6">
      {/* Pricing Policy Banner */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-50 to-teal-50 dark:from-emerald-500/10 dark:to-teal-500/10 border border-emerald-200 dark:border-emerald-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-bold text-emerald-950 dark:text-emerald-200">
              Yıllık Taban (En Düşük) Fiyat Garantisi — {currentYear} Sezonu &amp;{' '}
              {rules.pricingPolicy === 'AT_WEIGHING_TIME'
                ? 'Tartım Anı Kilidi'
                : 'Gün Sonu Final Fiyatı'}
            </div>
            <p className="text-xs text-emerald-800/80 dark:text-emerald-300/80 mt-0.5">
              Aşağıdaki fiyatlar <strong>{currentYear} yılı</strong> için belirlenen{' '}
              <strong>en düşük (taban) piyasa fiyatlarıdır</strong>. Üreticiler bu yıllık taban
              fiyatın üzerinde kendi satış fiyatlarını belirleyebilir; hiçbir alım taban fiyatın
              altına inemez.
            </p>
          </div>
        </div>
      </div>

      {/* Live Price Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {QUALITY_GRADE_LIST.map((grade) => {
          const current = getCurrentPriceForGrade(grade.code);
          const gradeLogs = sortedHistory.filter((p) => p.gradeCode === grade.code);
          const prev = gradeLogs[1];
          const diffKurus =
            current && prev ? current.pricePerKgKurus - prev.pricePerKgKurus : 0;

          return (
            <div
              key={grade.code}
              onClick={() => {
                setGradeCode(grade.code);
                if (current) setPriceTl(String(kurusToTl(current.pricePerKgKurus)));
              }}
              className={`cursor-pointer p-4 rounded-2xl border transition-all bg-white dark:bg-slate-900 ${
                gradeCode === grade.code
                  ? 'border-emerald-500 ring-2 ring-emerald-500/20 shadow-md'
                  : 'border-slate-200 dark:border-slate-800 hover:border-emerald-400/60'
              }`}
            >
              <div className="flex items-center justify-between">
                <GradeBadge gradeCode={grade.code} />
                {permissions.canManagePrices && diffKurus !== 0 && (
                  <span
                    className={`text-[11px] font-mono font-bold ${
                      diffKurus > 0 ? 'text-emerald-600' : 'text-rose-500'
                    }`}
                  >
                    {diffKurus > 0 ? '+' : ''}
                    {kurusToTl(diffKurus).toFixed(0)} ₺
                  </span>
                )}
              </div>
              <div className="mt-3 text-2xl font-mono font-extrabold text-slate-900 dark:text-white tabular-nums">
                {current ? formatTL(current.pricePerKgKurus) : '—'}
                <span className="text-xs font-sans font-normal text-slate-400"> /kg</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 line-clamp-2">
                {grade.description}
              </p>
            </div>
          );
        })}
      </div>

      {/* Producer Own Price Setting Card (Visible to URETICI) */}
      {currentRole === 'URETICI' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-emerald-200 dark:border-emerald-500/30 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                Kendi Satış Fiyatımı Belirle (En Düşük Taban Fiyattan Aşağı Olamaz)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {linkedProducer
                  ? `${linkedProducer.fullName} için belirlediğiniz fiyatlar kantar alımlarında otomatik uygulanır.`
                  : 'Hesabınızla eşleşen üretici kartı bulunamadı (telefon/ad eşleşmesi).'}
              </p>
            </div>
          </div>

          {linkedProducer && (
            <form
              onSubmit={handleProducerPriceSubmit}
              className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Kalite Sınıfı
                </label>
                <select
                  value={myGradeCode}
                  onChange={(e) => {
                    const g = e.target.value as QualityGradeCode;
                    setMyGradeCode(g);
                    const eff = getEffectivePriceForProducer(g, linkedProducer.id);
                    if (eff) setMyPriceTl(String(kurusToTl(eff.pricePerKgKurus)));
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                >
                  {QUALITY_GRADE_LIST.map((g) => {
                    const eff = getEffectivePriceForProducer(g.code, linkedProducer.id);
                    return (
                      <option key={g.code} value={g.code}>
                        {g.shortLabel} (Mevcut: {eff ? kurusToTl(eff.pricePerKgKurus) : '—'} ₺)
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Satış Fiyatım (TL / kg) — Min:{' '}
                  {getCurrentPriceForGrade(myGradeCode)
                    ? `${kurusToTl(getCurrentPriceForGrade(myGradeCode)!.pricePerKgKurus)} ₺`
                    : '—'}
                </label>
                <input
                  type="number"
                  step="any"
                  min={
                    getCurrentPriceForGrade(myGradeCode)
                      ? kurusToTl(getCurrentPriceForGrade(myGradeCode)!.pricePerKgKurus)
                      : 1
                  }
                  required
                  value={myPriceTl}
                  onChange={(e) => setMyPriceTl(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-base font-mono font-bold"
                />
              </div>

              <button
                type="submit"
                className="py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm transition"
              >
                Satış Fiyatımı Kaydet
              </button>
            </form>
          )}
        </div>
      )}

      {/* Publish New Price + History Grid (Yönetici Only) */}
      {permissions.canManagePrices && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form
          onSubmit={handlePublish}
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 h-fit"
        >
          <div className="flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-emerald-500" />
            <h3 className="font-bold text-base">
              Yıllık Taban Fiyat Güncelle ({currentYear})
            </h3>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Kalite Sınıfı
            </label>
            <select
              value={gradeCode}
              onChange={(e) => setGradeCode(e.target.value as QualityGradeCode)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
            >
              {QUALITY_GRADE_LIST.map((g) => (
                <option key={g.code} value={g.code}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Yeni Alım Fiyatı (TL / kg) *
            </label>
            <input
              type="number"
              step="any"
              min="0.01"
              required
              value={priceTl}
              onChange={(e) => setPriceTl(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-base font-mono font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Güncelleme Gerekçesi
            </label>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={`Örn: ${currentYear} hasat sezonu taban fiyat belirlemesi`}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Onaylayan Yetkili
            </label>
            <input
              value={updatedBy}
              onChange={(e) => setUpdatedBy(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={!permissions.canManagePrices}
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold text-sm shadow-sm flex items-center justify-center gap-2 transition"
          >
            <CheckCircle2 className="w-4 h-4" />
            {permissions.canManagePrices
              ? `${currentYear} Yıllık Taban Fiyatını Yayınla`
              : `Yetkisiz Rol (${permissions.label})`}
          </button>
        </form>

        {/* Price Log Table */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-sm">
              <Clock className="w-4 h-4 text-slate-400" />
              Fiyat Değişiklik Geçmişi (Denetim Logu)
            </div>
            <span className="text-xs text-slate-500">{sortedHistory.length} kayıt</span>
          </div>
          <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 uppercase sticky top-0">
                <tr>
                  <th className="text-left py-3 px-4">Tarih / Saat</th>
                  <th className="text-left py-3 px-4">Kalite Sınıfı</th>
                  <th className="text-right py-3 px-4">Fiyat (TL/kg)</th>
                  <th className="text-left py-3 px-4">Yetkili & Gerekçe</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sortedHistory.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {new Date(p.effectiveFrom).toLocaleString('tr-TR')}
                    </td>
                    <td className="py-3 px-4">
                      <GradeBadge gradeCode={p.gradeCode} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 dark:text-white">
                      {formatTL(p.pricePerKgKurus)}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-semibold text-slate-700 dark:text-slate-200">
                        {p.updatedBy}
                      </div>
                      <div className="text-slate-500">{p.reason}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      )}
    </div>
  );
}

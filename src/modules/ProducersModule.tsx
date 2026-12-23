import { useMemo, useState } from 'react';
import { Package, Search, ShoppingCart } from 'lucide-react';
import { formatKg, kurusToTl } from '../domain/money';
import { QUALITY_GRADE_LIST } from '../domain/types';
import { useApp } from '../store/AppContext';

export function ProducersModule() {
  const {
    producers,
    permissions,
    currentRole,
    linkedProducer,
    getEffectivePriceForProducer,
    openPosForProducer,
    setActiveTab,
  } = useApp();

  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('tr-TR');
    if (!q) return producers;
    return producers.filter((p) => p.fullName.toLocaleLowerCase('tr-TR').includes(q));
  }, [producers, search]);

  return (
    <div className="space-y-5">
      {/* Sade Arama Barı */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Üretici ara..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          />
        </div>

        {currentRole === 'URETICI' && (
          <button
            onClick={() => setActiveTab('profile')}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition"
          >
            <Package className="w-4 h-4" />
            Kendi Fiyat ve Stoğumu Güncelle
          </button>
        )}
      </div>

      {/* Üreticiler: Sadece Ellerindeki Mal Sayısı, Fiyatları ve Satın Al Butonu */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              <tr>
                <th className="text-left py-3.5 px-4 font-semibold">Üretici</th>
                <th className="text-right py-3.5 px-4 font-semibold">Toplam Mal</th>
                {QUALITY_GRADE_LIST.map((grade) => (
                  <th key={grade.code} className="text-right py-3.5 px-3 font-semibold">
                    {grade.shortLabel}
                  </th>
                ))}
                {permissions.canWeigh && (
                  <th className="text-right py-3.5 px-4 font-semibold">İşlem</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((producer) => {
                const totalQuotaKg = QUALITY_GRADE_LIST.reduce(
                  (sum, g) => sum + (producer.availableSaleQuotaKg?.[g.code] ?? 0),
                  0
                );
                const isOwnRow = linkedProducer?.id === producer.id;
                const hasStock = totalQuotaKg > 0;

                return (
                  <tr
                    key={producer.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition"
                  >
                    <td className="py-4 px-4">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {producer.fullName}
                        </span>
                        {isOwnRow && (
                          <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                            Siz
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-4 px-4 text-right font-mono tabular-nums">
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold ${
                          hasStock
                            ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                        }`}
                      >
                        {formatKg(totalQuotaKg, 0)}
                      </span>
                    </td>

                    {QUALITY_GRADE_LIST.map((grade) => {
                      const quota = producer.availableSaleQuotaKg?.[grade.code] ?? 0;
                      const eff = getEffectivePriceForProducer(grade.code, producer.id);

                      return (
                        <td
                          key={grade.code}
                          className="py-4 px-3 text-right font-mono tabular-nums whitespace-nowrap"
                        >
                          <div
                            className={`text-xs font-bold ${
                              quota > 0
                                ? 'text-slate-900 dark:text-white'
                                : 'text-slate-400 dark:text-slate-600'
                            }`}
                          >
                            {quota > 0 ? `${quota.toFixed(0)} kg` : '0 kg'}
                          </div>
                          <div
                            className={`text-[11px] mt-0.5 ${
                              eff?.isProducerCustom
                                ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {eff ? `${kurusToTl(eff.pricePerKgKurus)} ₺/kg` : '—'}
                          </div>
                        </td>
                      );
                    })}

                    {permissions.canWeigh && (
                      <td className="py-4 px-4 text-right whitespace-nowrap">
                        {isOwnRow ? (
                          <button
                            onClick={() => setActiveTab('profile')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-semibold transition cursor-pointer"
                          >
                            <Package className="w-3.5 h-3.5" />
                            Fiyat &amp; Stok
                          </button>
                        ) : (
                          <button
                            onClick={() => openPosForProducer(producer.id)}
                            disabled={!hasStock}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
                              hasStock
                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs cursor-pointer'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                            }`}
                          >
                            <ShoppingCart className="w-3.5 h-3.5" />
                            {hasStock ? 'Satın Al' : 'Stok Yok'}
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}

              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={QUALITY_GRADE_LIST.length + (permissions.canWeigh ? 3 : 2)}
                    className="py-10 text-center text-slate-400"
                  >
                    Üretici bulunamadı.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

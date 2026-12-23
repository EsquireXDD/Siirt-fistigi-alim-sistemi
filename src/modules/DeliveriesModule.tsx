import { useMemo, useState } from 'react';
import { Search, Printer, Eye, ArrowUpDown, Ban } from 'lucide-react';
import { formatKg, formatPercent, formatTL } from '../domain/money';
import { QUALITY_GRADE_LIST, type QualityGradeCode } from '../domain/types';
import { useApp } from '../store/AppContext';
import { GradeBadge, PaymentStatusBadge } from '../components/ui/GradeBadge';
import { SlideOver } from '../components/ui/SlideOver';

export function DeliveriesModule() {
  const {
    deliveries,
    producers,
    currentRole,
    currentUser,
    linkedProducer,
    permissions,
    cancelDeliveryStorno,
    setSelectedReceiptDelivery,
  } = useApp();

  const canCancelTarget = (producerId: string) =>
    permissions.canCancelDelivery &&
    (currentRole !== 'URETICI' || linkedProducer?.id === producerId);
  const [search, setSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState<'ALL' | QualityGradeCode>('ALL');
  const [sortBy, setSortBy] = useState<'date' | 'weight' | 'amount'>('date');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [detailDeliveryId, setDetailDeliveryId] = useState<string | null>(null);

  const detailDelivery = useMemo(
    () => (detailDeliveryId ? deliveries.find((d) => d.id === detailDeliveryId) ?? null : null),
    [deliveries, detailDeliveryId]
  );

  const producerMap = useMemo(
    () => new Map(producers.map((p) => [p.id, p])),
    [producers]
  );

  // Role-based privacy:
  // - YONETICI sees all delivery receipts
  // - ALICI sees only receipts they purchased
  // - URETICI sees only their own delivery receipts
  const scopedDeliveries = useMemo(() => {
    if (currentRole === 'YONETICI') return deliveries;
    if (currentRole === 'ALICI') {
      const myEmail = currentUser?.email.toLowerCase();
      return deliveries.filter((d) => d.buyerEmail?.toLowerCase() === myEmail);
    }
    if (currentRole === 'URETICI') {
      const myEmail = currentUser?.email.toLowerCase();
      return deliveries.filter(
        (d) =>
          (linkedProducer && d.producerId === linkedProducer.id) ||
          (myEmail && d.buyerEmail?.toLowerCase() === myEmail)
      );
    }
    return [];
  }, [deliveries, currentRole, currentUser, linkedProducer]);

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('tr-TR');
    const list = scopedDeliveries.filter((d) => {
      if (gradeFilter !== 'ALL' && d.inspection.assignedGrade !== gradeFilter) return false;
      if (!q) return true;
      const producer = producerMap.get(d.producerId);
      return (
        d.receiptNo.toLocaleLowerCase('tr-TR').includes(q) ||
        d.batchNo.toLocaleLowerCase('tr-TR').includes(q) ||
        (producer?.fullName.toLocaleLowerCase('tr-TR').includes(q) ?? false)
      );
    });

    return list.sort((a, b) => {
      const mul = sortDir === 'desc' ? -1 : 1;
      if (sortBy === 'weight') return (a.netWeightKg - b.netWeightKg) * mul;
      if (sortBy === 'amount') return (a.netPayableKurus - b.netPayableKurus) * mul;
      return a.weighedAt.localeCompare(b.weighedAt) * mul;
    });
  }, [scopedDeliveries, producerMap, search, gradeFilter, sortBy, sortDir]);

  const toggleSort = (col: 'date' | 'weight' | 'amount') => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortDir('desc');
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex flex-1 items-center gap-2.5 max-w-2xl">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Fiş No, Parti No veya Üretici ara..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>
          <select
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value as 'ALL' | QualityGradeCode)}
            className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm"
          >
            <option value="ALL">Tüm Kaliteler</option>
            {QUALITY_GRADE_LIST.map((g) => (
              <option key={g.code} value={g.code}>
                {g.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <button
            onClick={() => toggleSort('date')}
            className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl border font-semibold ${
              sortBy === 'date'
                ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
            }`}
          >
            <ArrowUpDown className="w-3.5 h-3.5" /> Tarih
          </button>
          <button
            onClick={() => toggleSort('weight')}
            className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl border font-semibold ${
              sortBy === 'weight'
                ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
            }`}
          >
            <ArrowUpDown className="w-3.5 h-3.5" /> Net kg
          </button>
          <button
            onClick={() => toggleSort('amount')}
            className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl border font-semibold ${
              sortBy === 'amount'
                ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
            }`}
          >
            <ArrowUpDown className="w-3.5 h-3.5" /> Tutar
          </button>
        </div>
      </div>

      {/* Deliveries Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 uppercase">
              <tr>
                <th className="text-left py-3.5 px-3">Fiş / Parti</th>
                <th className="text-left py-3.5 px-3">Üretici &amp; Alıcı</th>
                <th className="text-left py-3.5 px-3">Kalite</th>
                <th className="text-right py-3.5 px-3">Net Tartım</th>
                <th className="text-right py-3.5 px-3">Birim Fiyat</th>
                <th className="text-right py-3.5 px-3">Net Hakediş</th>
                <th className="text-center py-3.5 px-3">Ödeme</th>
                <th className="text-right py-3.5 px-3">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((d) => {
                const producer = producerMap.get(d.producerId);
                return (
                  <tr
                    key={d.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition"
                  >
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="font-mono font-bold text-slate-900 dark:text-white">
                        {d.receiptNo}
                      </div>
                      <div className="text-xs text-slate-500 font-mono">{d.deliveryDate}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold whitespace-nowrap">
                        {producer?.fullName ?? d.producerId}
                      </div>
                      <div className="text-xs text-slate-500 whitespace-nowrap">
                        {d.buyerName ? `Alıcı: ${d.buyerName}` : producer?.region}
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <GradeBadge gradeCode={d.inspection.assignedGrade} />
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="font-bold">{formatKg(d.netWeightKg)}</div>
                      <div className="text-[11px] text-slate-500">
                        B:{d.grossWeightKg} / D:{d.tareWeightKg}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatTL(d.unitPriceKurus)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                      {formatTL(d.netPayableKurus)}
                    </td>
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      {d.status === 'IPTAL' ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                          İptal (Storno)
                        </span>
                      ) : (
                        <PaymentStatusBadge status={d.paymentStatus} />
                      )}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {d.status !== 'IPTAL' &&
                          d.paymentStatus !== 'ODENDI' &&
                          canCancelTarget(d.producerId) && (
                            <button
                              onClick={() => {
                                const reason = window.prompt(
                                  'Ödemesi tamamlanmamış bu ürünü iptal etme gerekçesini giriniz:',
                                  'Üretici teslimattan vazgeçti'
                                );
                                if (reason === null) return;
                                cancelDeliveryStorno(d.id, reason);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 text-xs font-semibold transition"
                              title="Ödemesi tamamlanmamış ürünü iptal et"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              İptal Et
                            </button>
                          )}
                        <button
                          onClick={() => setDetailDeliveryId(d.id)}
                          className="p-2 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-500/10"
                          title="Fiş Detayı"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setSelectedReceiptDelivery(d)}
                          className="p-2 rounded-lg text-slate-500 hover:text-sky-600 hover:bg-sky-50 dark:hover:bg-sky-500/10"
                          title="Makbuz Yazdır"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-xs text-slate-400">
                    Henüz kantar alım fişi bulunmuyor. Hızlı Alım ekranından ilk fişi kesebilirsiniz.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Delivery Detail SlideOver */}
      <SlideOver
        open={Boolean(detailDelivery)}
        onClose={() => setDetailDeliveryId(null)}
        title={`Kantar Fişi — ${detailDelivery?.receiptNo ?? ''}`}
        subtitle={`Parti: ${detailDelivery?.batchNo ?? ''} • ${
          detailDelivery ? new Date(detailDelivery.weighedAt).toLocaleString('tr-TR') : ''
        }`}
      >
        {detailDelivery && (
          <div className="space-y-5 text-sm">
            <div className="flex items-center justify-between">
              <GradeBadge gradeCode={detailDelivery.inspection.assignedGrade} />
              <PaymentStatusBadge status={detailDelivery.paymentStatus} />
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 text-xs flex flex-wrap justify-between gap-2">
              <div>
                <span className="text-slate-500">Üretici: </span>
                <strong className="text-slate-900 dark:text-white">
                  {producerMap.get(detailDelivery.producerId)?.fullName ?? detailDelivery.producerId}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Alıcı: </span>
                <strong className="text-emerald-700 dark:text-emerald-400">
                  {detailDelivery.buyerName ?? 'Platform Alıcısı'}
                </strong>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70">
                <div className="text-[11px] text-slate-500">Brüt</div>
                <div className="font-mono font-bold mt-0.5">
                  {formatKg(detailDelivery.grossWeightKg)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70">
                <div className="text-[11px] text-slate-500">Dara</div>
                <div className="font-mono font-bold mt-0.5">
                  {formatKg(detailDelivery.tareWeightKg)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/10">
                <div className="text-[11px] text-emerald-700 dark:text-emerald-300">Net</div>
                <div className="font-mono font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
                  {formatKg(detailDelivery.netWeightKg)}
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
              <div className="font-bold text-slate-700 dark:text-slate-200">
                Hesaplaşma Kırılımı
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Ödemeye Esas Ağırlık</span>
                <span className="font-mono font-semibold">
                  {formatKg(detailDelivery.effectivePayableWeightKg)} (Fire:{' '}
                  {formatPercent(detailDelivery.inspection.fireDeductionPercent)})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Brüt Tutar</span>
                <span className="font-mono font-semibold">
                  {formatTL(detailDelivery.grossAmountKurus)}
                </span>
              </div>
              <div className="flex justify-between text-rose-600">
                <span>
                  Stopaj (%{(detailDelivery.deductions.stopajRateBps / 100).toFixed(2)})
                </span>
                <span className="font-mono">
                  -{formatTL(detailDelivery.deductions.stopajKurus)}
                </span>
              </div>
              <div className="flex justify-between text-rose-600">
                <span>
                  Borsa Tescil (%{(detailDelivery.deductions.borsaRateBps / 100).toFixed(2)})
                </span>
                <span className="font-mono">
                  -{formatTL(detailDelivery.deductions.borsaKurus)}
                </span>
              </div>
              {detailDelivery.advanceOffsetKurus > 0 && (
                <div className="flex justify-between text-amber-600 font-semibold">
                  <span>Avans Mahsubu</span>
                  <span className="font-mono">
                    -{formatTL(detailDelivery.advanceOffsetKurus)}
                  </span>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-sm font-bold">
                <span>Net Hakediş</span>
                <span className="font-mono text-emerald-600 dark:text-emerald-400">
                  {formatTL(detailDelivery.netPayableKurus)}
                </span>
              </div>
            </div>

            {detailDelivery.notes && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-600 dark:text-slate-300">
                <strong>Not:</strong> {detailDelivery.notes}
              </div>
            )}

            <button
              onClick={() => {
                setSelectedReceiptDelivery(detailDelivery);
                setDetailDeliveryId(null);
              }}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2"
            >
              <Printer className="w-4 h-4" />
              Resmi Makbuz Önizle / Yazdır
            </button>

            {detailDelivery.status !== 'IPTAL' &&
              detailDelivery.paidAmountKurus === 0 &&
              canCancelTarget(detailDelivery.producerId) && (
                <button
                  onClick={() => {
                    const reason = window.prompt(
                      'Fiş iptali / vazgeçme (Ters Kayıt / Storno) gerekçesini giriniz:',
                      'Üretici teslimattan vazgeçti'
                    );
                    if (reason === null) return;
                    const res = cancelDeliveryStorno(detailDelivery.id, reason);
                    if (res.ok) setDetailDeliveryId(null);
                  }}
                  className="w-full py-2.5 rounded-xl border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 font-semibold text-xs flex items-center justify-center gap-2 transition"
                >
                  <Ban className="w-3.5 h-3.5" />
                  Teslimattan Vazgeç / Fişi İptal Et (Storno)
                </button>
              )}
          </div>
        )}
      </SlideOver>
    </div>
  );
}

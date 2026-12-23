import { useEffect } from 'react';
import { Printer, X, CheckCircle2, Building2, ShieldCheck } from 'lucide-react';
import { formatKg, formatPercent, formatTL } from '../../domain/money';
import { QUALITY_GRADES } from '../../domain/types';
import { formatIban } from '../../domain/validators';
import { useApp } from '../../store/AppContext';

export function ReceiptModal() {
  const { selectedReceiptDelivery, setSelectedReceiptDelivery, producers, payments } = useApp();

  useEffect(() => {
    if (!selectedReceiptDelivery) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedReceiptDelivery(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedReceiptDelivery, setSelectedReceiptDelivery]);

  if (!selectedReceiptDelivery) return null;

  const d = selectedReceiptDelivery;
  const producer = producers.find((p) => p.id === d.producerId);
  const grade = QUALITY_GRADES[d.inspection.assignedGrade];
  const deliveryPayments = payments.filter((p) => p.deliveryId === d.id);
  const remainingKurus = Math.max(0, d.netPayableKurus - d.paidAmountKurus);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/60 backdrop-blur-xs">
      <div className="relative w-full max-w-2xl max-h-[92vh] bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
        {/* Modal Actions (always pinned at top, hidden on print) */}
        <div className="shrink-0 flex items-center justify-between px-5 py-3 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 no-print">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200 truncate">
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
            <span className="truncate">Üretici Alım & Hesaplaşma Makbuzu</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs transition"
            >
              <Printer className="w-3.5 h-3.5" />
              Yazdır / PDF
            </button>
            <button
              onClick={() => setSelectedReceiptDelivery(null)}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
              aria-label="Makbuzu kapat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Document (internally scrollable on small viewports) */}
        <div id="printable-receipt" className="flex-1 overflow-y-auto p-6 sm:p-8 bg-white text-slate-900 space-y-6">
          {d.status === 'IPTAL' && (
            <div className="p-3.5 rounded-xl bg-rose-50 border-2 border-rose-600 text-center">
              <div className="text-base font-extrabold tracking-widest text-rose-700 uppercase">
                İPTAL EDİLDİ — GEÇERSİZDİR (STORNO)
              </div>
              <div className="text-xs text-rose-600 mt-0.5">
                {d.cancelReason} • {d.cancelledAt ? new Date(d.cancelledAt).toLocaleString('tr-TR') : ''} ({d.cancelledBy})
              </div>
            </div>
          )}
          {/* Header */}
          <div className="flex items-start justify-between border-b-2 border-emerald-600 pb-5">
            <div>
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-extrabold text-lg">
                  F
                </div>
                <div>
                  <h2 className="text-lg font-extrabold tracking-tight text-slate-900">
                    FISTIKPRO — SİİRT FISTIĞI ARACILIK PLATFORMU
                  </h2>
                  <p className="text-xs text-slate-500">
                    FıstıkPro Dijital Kantar & Müstahsil Alım Merkezi — Siirt
                  </p>
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs uppercase tracking-wider text-slate-500 font-semibold">
                Alım Fiş No
              </div>
              <div className="text-xl font-mono font-bold text-emerald-700">{d.receiptNo}</div>
              <div className="text-xs text-slate-500 mt-0.5">
                Parti: <span className="font-mono font-semibold">{d.batchNo}</span> •{' '}
                {new Date(d.weighedAt).toLocaleString('tr-TR')}
              </div>
            </div>
          </div>

          {/* Producer & Quality Info Grid */}
          <div className="grid grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Üretici Bilgileri
              </div>
              <div className="text-sm font-bold text-slate-900">
                {producer?.fullName ?? 'Bilinmeyen Üretici'}
              </div>
              <div className="text-slate-600">T.C. Kimlik: {producer?.tcKimlikNo}</div>
              <div className="text-slate-600">
                Bölge: {producer?.region} / {producer?.village}
              </div>
              <div className="text-slate-600 font-mono text-[11px] pt-1">
                {producer?.bankName} — {producer ? formatIban(producer.iban) : '-'}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Kantar & Kalite Ekspertizi
              </div>
              <div className="text-sm font-bold text-emerald-700">{grade.label}</div>
              <div className="grid grid-cols-3 gap-1 pt-1 text-slate-700">
                <div>
                  Randıman: <strong>{formatPercent(d.inspection.randimanPercent)}</strong>
                </div>
                <div>
                  Çıtlak: <strong>{formatPercent(d.inspection.citlakPercent)}</strong>
                </div>
                <div>
                  Nem: <strong>{formatPercent(d.inspection.moisturePercent)}</strong>
                </div>
              </div>
              <div className="text-slate-600">
                Kalibre: <strong>{d.inspection.caliber}</strong> • Teslimat Adresi:{' '}
                <strong>{d.warehouseZone}</strong>
              </div>
            </div>
          </div>

          {/* Weight Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-100 text-slate-600">
                <tr>
                  <th className="text-left py-2.5 px-3 font-semibold">Brüt Ağırlık</th>
                  <th className="text-left py-2.5 px-3 font-semibold">Dara</th>
                  <th className="text-left py-2.5 px-3 font-semibold">Net Tartım</th>
                  <th className="text-left py-2.5 px-3 font-semibold">Nem Firesi</th>
                  <th className="text-right py-2.5 px-3 font-semibold">Ödemeye Esas Kg</th>
                  <th className="text-right py-2.5 px-3 font-semibold">Birim Fiyat</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                <tr className="border-t border-slate-200">
                  <td className="py-2.5 px-3">{formatKg(d.grossWeightKg)}</td>
                  <td className="py-2.5 px-3">{formatKg(d.tareWeightKg)}</td>
                  <td className="py-2.5 px-3 font-bold">{formatKg(d.netWeightKg)}</td>
                  <td className="py-2.5 px-3 text-amber-700">
                    {d.deductions.fireWeightKg > 0
                      ? `-${formatKg(d.deductions.fireWeightKg)} (${formatPercent(d.inspection.fireDeductionPercent)})`
                      : 'Yok'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold text-emerald-700">
                    {formatKg(d.effectivePayableWeightKg)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold">
                    {formatTL(d.unitPriceKurus)}/kg
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Financial Breakdown */}
          <div className="space-y-2 text-sm border-t border-slate-200 pt-4">
            <div className="flex justify-between">
              <span className="text-slate-600">Brüt Ürün Tutarı</span>
              <span className="font-mono font-semibold">{formatTL(d.grossAmountKurus)}</span>
            </div>
            {d.deductions.stopajKurus > 0 && (
              <div className="flex justify-between text-xs text-slate-600">
                <span>
                  Müstahsil Stopaj Kesintisi (%{ (d.deductions.stopajRateBps / 100).toFixed(2) })
                </span>
                <span className="font-mono text-rose-600">
                  -{formatTL(d.deductions.stopajKurus)}
                </span>
              </div>
            )}
            {d.deductions.borsaKurus > 0 && (
              <div className="flex justify-between text-xs text-slate-600">
                <span>
                  Ticaret Borsası Tescil (%{ (d.deductions.borsaRateBps / 100).toFixed(2) })
                </span>
                <span className="font-mono text-rose-600">
                  -{formatTL(d.deductions.borsaKurus)}
                </span>
              </div>
            )}
            {d.deductions.bagkurKurus > 0 && (
              <div className="flex justify-between text-xs text-slate-600">
                <span>
                  Bağ-Kur Tevkifatı (%{ (d.deductions.bagkurRateBps / 100).toFixed(2) })
                </span>
                <span className="font-mono text-rose-600">
                  -{formatTL(d.deductions.bagkurKurus)}
                </span>
              </div>
            )}
            {(d.deductions.platformCommissionKurus ?? 0) > 0 && (
              <div className="flex justify-between text-xs text-slate-600">
                <span>
                  Platform Aracılık Komisyonu (%
                  {((d.deductions.platformCommissionRateBps ?? 100) / 100).toFixed(2)})
                </span>
                <span className="font-mono text-rose-600">
                  -{formatTL(d.deductions.platformCommissionKurus ?? 0)}
                </span>
              </div>
            )}
            {d.advanceOffsetKurus > 0 && (
              <div className="flex justify-between text-xs text-amber-700 font-medium">
                <span>Avans Mahsuplaşması</span>
                <span className="font-mono">-{formatTL(d.advanceOffsetKurus)}</span>
              </div>
            )}

            <div className="flex justify-between items-center pt-3 mt-2 border-t-2 border-slate-900">
              <span className="text-base font-extrabold text-slate-900">NET HAKEDİŞ TUTARI</span>
              <span className="text-xl font-mono font-extrabold text-emerald-700">
                {formatTL(d.netPayableKurus)}
              </span>
            </div>

            <div className="flex justify-between text-xs pt-1">
              <span className="text-slate-500">Ödenen Tutar</span>
              <span className="font-mono font-semibold text-emerald-600">
                {formatTL(d.paidAmountKurus)}
              </span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-slate-500">Kalan Ödenecek Bakiye</span>
              <span className="font-mono font-bold text-slate-900">
                {formatTL(remainingKurus)}
              </span>
            </div>
          </div>

          {deliveryPayments.length > 0 && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-1">
              <div className="font-bold text-emerald-800 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" /> Ödeme Hareketleri
              </div>
              {deliveryPayments.map((p) => (
                <div key={p.id} className="flex justify-between text-emerald-900 font-mono">
                  <span>
                    {new Date(p.paidAt).toLocaleDateString('tr-TR')} • {p.method} ({p.referenceNo})
                  </span>
                  <span>{formatTL(p.amountKurus)}</span>
                </div>
              ))}
            </div>
          )}

          {/* Signatures */}
          <div className="grid grid-cols-2 gap-8 pt-8 border-t border-dashed border-slate-300 text-xs text-center text-slate-500">
            <div>
              <div className="font-semibold text-slate-700 mb-8">Teslim Eden (Üretici)</div>
              <div className="border-t border-slate-300 pt-1">{producer?.fullName}</div>
            </div>
            <div>
              <div className="font-semibold text-slate-700 mb-8 flex items-center justify-center gap-1">
                <Building2 className="w-3.5 h-3.5" /> Alıcı / Kantar Sorumlusu
              </div>
              <div className="border-t border-slate-300 pt-1">
                {d.buyerName ?? 'Kaşe / İmza'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

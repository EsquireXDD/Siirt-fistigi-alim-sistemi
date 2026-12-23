import React, { useMemo, useState } from 'react';
import { CreditCard, Printer, CheckCircle2, Wallet, Ban } from 'lucide-react';
import { createUniqueId, getLocalTodayDate } from '../domain/dateUtils';
import { formatTL, kurusToTl, tlToKurus } from '../domain/money';
import type { PaymentMethod, PaymentStatus, ScaleDelivery } from '../domain/types';
import { useApp } from '../store/AppContext';
import { GradeBadge, PaymentStatusBadge } from '../components/ui/GradeBadge';
import { SlideOver } from '../components/ui/SlideOver';

export function PaymentsModule() {
  const {
    deliveries,
    producers,
    payments,
    permissions,
    currentRole,
    currentUser,
    linkedProducer,
    recordPayment,
    cancelDeliveryStorno,
    setSelectedReceiptDelivery,
  } = useApp();

  const [statusFilter, setStatusFilter] = useState<'ALL' | PaymentStatus>('ALL');
  const [payingDelivery, setPayingDelivery] = useState<ScaleDelivery | null>(null);
  const [amountTl, setAmountTl] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('HAVALE_EFT');
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');
  const [payIdempotencyKey, setPayIdempotencyKey] = useState('');

  const producerMap = useMemo(
    () => new Map(producers.map((p) => [p.id, p])),
    [producers]
  );

  // Role-based visibility:
  // - ALICI sees only deliveries they purchased and their own payment transactions
  // - URETICI sees only their own deliveries and payments
  // - YONETICI sees all
  const scopedDeliveries = useMemo(() => {
    const active = deliveries.filter((d) => d.status !== 'IPTAL');
    if (currentRole === 'ALICI') {
      const myEmail = currentUser?.email.toLowerCase();
      return active.filter((d) => d.buyerEmail?.toLowerCase() === myEmail);
    }
    if (currentRole === 'URETICI') {
      const myEmail = currentUser?.email.toLowerCase();
      return active.filter(
        (d) =>
          (linkedProducer && d.producerId === linkedProducer.id) ||
          (myEmail && d.buyerEmail?.toLowerCase() === myEmail)
      );
    }
    return active;
  }, [deliveries, currentRole, currentUser, linkedProducer]);

  const filtered = useMemo(
    () =>
      scopedDeliveries.filter((d) =>
        statusFilter === 'ALL' ? true : d.paymentStatus === statusFilter
      ),
    [scopedDeliveries, statusFilter]
  );

  const visiblePayments = useMemo(() => {
    if (currentRole === 'YONETICI') return payments;
    const allowedIds = new Set(scopedDeliveries.map((d) => d.id));
    return payments.filter((p) => allowedIds.has(p.deliveryId));
  }, [payments, currentRole, scopedDeliveries]);

  const canCancelDelivery = (producerId: string) =>
    permissions.canCancelDelivery &&
    (currentRole !== 'URETICI' || linkedProducer?.id === producerId);

  const openPaymentDrawer = (d: ScaleDelivery) => {
    const remaining = Math.max(0, d.netPayableKurus - d.paidAmountKurus);
    setPayingDelivery(d);
    setAmountTl(kurusToTl(remaining).toFixed(2));
    setMethod('HAVALE_EFT');
    setReferenceNo(
      `EFT-${getLocalTodayDate().replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`
    );
    setNotes('');
    setPayIdempotencyKey(createUniqueId(`PAY-IDEMP-${d.id}`));
  };

  const handlePay = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingDelivery) return;
    const num = parseFloat(amountTl.replace(',', '.'));
    if (!Number.isFinite(num) || num <= 0) return;

    const res = recordPayment({
      deliveryId: payingDelivery.id,
      amountKurus: tlToKurus(num),
      method,
      referenceNo,
      notes,
      idempotencyKey: payIdempotencyKey,
    });
    if (res.ok) {
      setPayingDelivery(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {(['ALL', 'BEKLIYOR', 'KISMI_ODENDI', 'ODENDI'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
                statusFilter === st
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {st === 'ALL'
                ? 'Tüm Fişler'
                : st === 'BEKLIYOR'
                  ? 'Ödeme Bekliyor'
                  : st === 'KISMI_ODENDI'
                    ? 'Kısmi Ödendi'
                    : 'Tamamı Ödendi'}
            </button>
          ))}
        </div>
        <div className="text-xs text-slate-500">
          Toplam <strong>{filtered.length}</strong> hesaplaşma kaydı
        </div>
      </div>

      {/* Settlement Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 uppercase">
              <tr>
                <th className="text-left py-3.5 px-4">Fiş No & Tarih</th>
                <th className="text-left py-3.5 px-4">Üretici</th>
                <th className="text-left py-3.5 px-4">Kalite</th>
                <th className="text-right py-3.5 px-4">Net Hakediş</th>
                <th className="text-right py-3.5 px-4">Ödenen</th>
                <th className="text-right py-3.5 px-4">Kalan</th>
                <th className="text-center py-3.5 px-4">Durum</th>
                <th className="text-right py-3.5 px-4">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((d) => {
                const producer = producerMap.get(d.producerId);
                const remaining = Math.max(0, d.netPayableKurus - d.paidAmountKurus);
                return (
                  <tr key={d.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3.5 px-4">
                      <div className="font-mono font-bold text-slate-900 dark:text-white">
                        {d.receiptNo}
                      </div>
                      <div className="text-xs text-slate-500">{d.deliveryDate}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold">{producer?.fullName ?? d.producerId}</div>
                      <div className="text-xs text-slate-500">
                        {producer?.bankName}
                        {d.buyerName ? ` • Alıcı: ${d.buyerName}` : ''}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <GradeBadge gradeCode={d.inspection.assignedGrade} />
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold whitespace-nowrap">
                      {formatTL(d.netPayableKurus)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                      {formatTL(d.paidAmountKurus)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-bold whitespace-nowrap">
                      {formatTL(remaining)}
                    </td>
                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <PaymentStatusBadge status={d.paymentStatus} />
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {d.paymentStatus !== 'ODENDI' &&
                          permissions.canRecordPayment &&
                          (currentRole === 'YONETICI' ||
                            d.buyerEmail?.toLowerCase() === currentUser?.email.toLowerCase()) && (
                          <button
                            onClick={() => openPaymentDrawer(d)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition"
                          >
                            <Wallet className="w-3.5 h-3.5" /> Öde
                          </button>
                        )}
                        {d.paymentStatus !== 'ODENDI' && canCancelDelivery(d.producerId) && (
                          <button
                            onClick={() => {
                              const reason = window.prompt(
                                'Ödemesi tamamlanmamış bu ürünü iptal etme gerekçesini giriniz:',
                                'Ödeme tamamlanmadığı için üretici iptal etti'
                              );
                              if (reason === null) return;
                              cancelDeliveryStorno(d.id, reason);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 text-xs font-semibold transition"
                            title="Ödemesi tamamlanmamış ürünü iptal et"
                          >
                            <Ban className="w-3.5 h-3.5" /> İptal Et
                          </button>
                        )}
                        <button
                          onClick={() => setSelectedReceiptDelivery(d)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-500 transition"
                          title="Makbuz Önizle / Yazdır"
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
                  <td colSpan={8} className="py-10 text-center text-xs text-slate-400">
                    Bu filtrede ödeme bekleyen veya tamamlanmış fiş bulunmuyor.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Payment Transactions */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 font-bold text-sm">
          <CreditCard className="w-4 h-4 text-emerald-500" />
          Son Gerçekleşen Ödeme Hareketleri ({visiblePayments.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase">
              <tr>
                <th className="text-left py-2.5 px-4">Tarih</th>
                <th className="text-left py-2.5 px-4">Fiş No</th>
                <th className="text-left py-2.5 px-4">Üretici</th>
                <th className="text-left py-2.5 px-4">Yöntem & Dekont</th>
                <th className="text-right py-2.5 px-4">Ödenen Tutar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visiblePayments.map((p) => (
                <tr key={p.id}>
                  <td className="py-2.5 px-4 font-mono text-slate-500">
                    {new Date(p.paidAt).toLocaleString('tr-TR')}
                  </td>
                  <td className="py-2.5 px-4 font-mono font-bold">{p.receiptNo}</td>
                  <td className="py-2.5 px-4 font-semibold">
                    {producerMap.get(p.producerId)?.fullName ?? p.producerId}
                  </td>
                  <td className="py-2.5 px-4">
                    <span className="font-semibold">{p.method}</span> •{' '}
                    <span className="font-mono text-slate-500">{p.referenceNo}</span>
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    {formatTL(p.amountKurus)}
                  </td>
                </tr>
              ))}
              {visiblePayments.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-slate-400">
                    Henüz gerçekleşmiş ödeme hareketi bulunmuyor.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payment SlideOver */}
      <SlideOver
        open={Boolean(payingDelivery)}
        onClose={() => setPayingDelivery(null)}
        title={`Ödeme İşlemi — ${payingDelivery?.receiptNo ?? ''}`}
        subtitle="Kısmi veya tam ödeme yapabilirsiniz. Fazla ödeme sistem tarafından engellenir."
      >
        {payingDelivery && (
          <form onSubmit={handlePay} className="space-y-4">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Üretici:</span>
                <span className="font-bold">
                  {producerMap.get(payingDelivery.producerId)?.fullName}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Net Hakediş:</span>
                <span className="font-mono font-semibold">
                  {formatTL(payingDelivery.netPayableKurus)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Önceden Ödenen:</span>
                <span className="font-mono text-emerald-600">
                  {formatTL(payingDelivery.paidAmountKurus)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-sm">
                <span className="font-bold">Kalan Ödenecek:</span>
                <span className="font-mono font-extrabold text-emerald-600 dark:text-emerald-400">
                  {formatTL(payingDelivery.netPayableKurus - payingDelivery.paidAmountKurus)}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Ödeme Tutarı (TL) *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amountTl}
                onChange={(e) => setAmountTl(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-lg font-mono font-bold"
              />
              <div className="flex gap-2 mt-2">
                {[0.25, 0.5, 1].map((ratio) => {
                  const rem = payingDelivery.netPayableKurus - payingDelivery.paidAmountKurus;
                  return (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() =>
                        setAmountTl(kurusToTl(Math.round(rem * ratio)).toFixed(2))
                      }
                      className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-500/20"
                    >
                      {ratio === 1 ? 'Tamamı (%100)' : `%${ratio * 100}`}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Ödeme Yöntemi</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
              >
                <option value="HAVALE_EFT">Banka Havalesi / EFT</option>
                <option value="NAKIT">Kasa Nakit Ödeme</option>
                <option value="CEK">Vadeli Çek</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Dekont / Referans No</label>
              <input
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Not</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Örn: Ziraat IBAN hesabına gönderildi"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>

            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm"
            >
              <CheckCircle2 className="w-4 h-4" />
              Ödemeyi Onayla ve Kaydet
            </button>
          </form>
        )}
      </SlideOver>
    </div>
  );
}

import React, { useMemo, useState } from 'react';
import {
  MessageSquareWarning,
  Send,
  CheckCircle2,
  XCircle,
  Clock,
  FileText,
  MessageCircle,
  ShieldAlert,
  Eye,
} from 'lucide-react';
import type { DisputeCategory, DisputeStatus } from '../domain/types';
import { useApp } from '../store/AppContext';

const CATEGORY_LABELS: Record<DisputeCategory, string> = {
  FIYAT_ITIRAZI: 'Fiyat Değişikliği Talebi',
  KALITE_RANDIMAN: 'Kalite / Randıman İtirazı',
  TARTIM_FIRE: 'Tartım / Nem Firesi İtirazı',
  AVANS_KESINTI: 'Kesinti İtirazı',
  DIGER: 'Diğer Talep',
};

const STATUS_META: Record<DisputeStatus, { label: string; cls: string }> = {
  ACIK: {
    label: 'Açık (Alıcı Onayı Bekliyor)',
    cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
  },
  INCELENIYOR: {
    label: 'Alıcı İnceliyor',
    cls: 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300',
  },
  ONAYLANDI: {
    label: 'Onaylandı (Sohbet Açık)',
    cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300',
  },
  REDDEDILDI: {
    label: 'Reddedildi',
    cls: 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300',
  },
};

export function DisputesModule() {
  const {
    disputes,
    deliveries,
    currentRole,
    currentUser,
    linkedProducer,
    createDispute,
    resolveDispute,
    sendDisputeMessage,
  } = useApp();

  const [category, setCategory] = useState<DisputeCategory>('FIYAT_ITIRAZI');
  const [receiptNo, setReceiptNo] = useState<string>('');
  const [requestedPriceStr, setRequestedPriceStr] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | DisputeStatus>('ALL');
  const [chatDrafts, setChatDrafts] = useState<Record<string, string>>({});

  const isManager = currentRole === 'YONETICI';
  const isProducer = currentRole === 'URETICI';
  const isBuyer = currentRole === 'ALICI';

  // Producers only see their own deliveries to attach to a dispute
  const selectableDeliveries = useMemo(() => {
    if (!isProducer || !linkedProducer) return [];
    return deliveries.filter((d) => d.producerId === linkedProducer.id);
  }, [isProducer, linkedProducer, deliveries]);

  // Strict privacy:
  // - URETICI sees only their own disputes
  // - ALICI sees only disputes targeted at THEIR purchases
  // - YONETICI sees all disputes (read-only oversight)
  const visibleDisputes = useMemo(() => {
    const myEmail = currentUser?.email.toLowerCase();
    if (isProducer) {
      return disputes.filter((d) => d.createdByEmail.toLowerCase() === myEmail);
    }
    if (isBuyer) {
      return disputes.filter((d) => d.targetBuyerEmail?.toLowerCase() === myEmail);
    }
    return disputes;
  }, [isProducer, isBuyer, currentUser, disputes]);

  const filtered = useMemo(
    () =>
      visibleDisputes.filter((d) =>
        statusFilter === 'ALL' ? true : d.status === statusFilter
      ),
    [visibleDisputes, statusFilter]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrice =
      category === 'FIYAT_ITIRAZI' && requestedPriceStr.trim() !== ''
        ? parseFloat(requestedPriceStr.replace(',', '.'))
        : undefined;

    const res = createDispute({
      category,
      receiptNo: receiptNo || undefined,
      requestedUnitPriceTl: parsedPrice,
      description,
    });
    if (res.ok) {
      setDescription('');
      setRequestedPriceStr('');
      setReceiptNo('');
    }
  };

  const handleResolve = (id: string, nextStatus: 'INCELENIYOR' | 'ONAYLANDI' | 'REDDEDILDI') => {
    const defaultNote =
      nextStatus === 'ONAYLANDI'
        ? 'İtiraz talebiniz kabul edildi, detayları sohbet üzerinden görüşebiliriz.'
        : nextStatus === 'REDDEDILDI'
          ? 'Tartım ve piyasa fiyatı koşulları doğrulandığı için talep reddedildi.'
          : 'Talebiniz incelemeye alındı.';
    const note = window.prompt('Alıcı karar / yanıt notu:', defaultNote);
    if (note === null) return;
    resolveDispute(id, nextStatus, note);
  };

  const handleSendChat = (e: React.FormEvent, disputeId: string) => {
    e.preventDefault();
    const text = (chatDrafts[disputeId] ?? '').trim();
    if (!text) return;
    const res = sendDisputeMessage(disputeId, text);
    if (res.ok) {
      setChatDrafts((prev) => ({ ...prev, [disputeId]: '' }));
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Create Dispute Form (URETICI ONLY) */}
      {isProducer && (
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <MessageSquareWarning className="w-5 h-5 text-emerald-600" />
            <div>
              <h2 className="font-bold text-sm">İtiraz / Fiyat Talebi Oluştur</h2>
              <p className="text-[11px] text-slate-500">
                Talebiniz doğrudan ilgili Alıcıya iletilir. Alıcı kabul ederse aranızda sohbet
                açılır.
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              İtiraz / Talep Konusu
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as DisputeCategory)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-sm"
            >
              {(Object.keys(CATEGORY_LABELS) as DisputeCategory[]).map((k) => (
                <option key={k} value={k}>
                  {CATEGORY_LABELS[k]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              İlgili Alım Fişi *
            </label>
            <select
              required
              value={receiptNo}
              onChange={(e) => setReceiptNo(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-sm font-mono"
            >
              <option value="">Alım fişi seçiniz...</option>
              {selectableDeliveries.map((d) => (
                <option key={d.id} value={d.receiptNo}>
                  {d.receiptNo} — {d.deliveryDate} ({d.netWeightKg} kg
                  {d.buyerName ? ` • Alıcı: ${d.buyerName}` : ''})
                </option>
              ))}
            </select>
            {selectableDeliveries.length === 0 && (
              <p className="text-[11px] text-amber-600 mt-1">
                Henüz adınıza kesilmiş bir alım fişi bulunmadığı için itiraz oluşturamazsınız.
              </p>
            )}
          </div>

          {category === 'FIYAT_ITIRAZI' && (
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Talep Edilen Birim Fiyat (TL / kg)
              </label>
              <input
                type="number"
                min="0.01"
                step="any"
                value={requestedPriceStr}
                onChange={(e) => setRequestedPriceStr(e.target.value)}
                placeholder="Örn: 520"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-sm font-mono font-bold"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Gerekçe / Detaylı Açıklama *
            </label>
            <textarea
              required
              minLength={10}
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Örn: Ürünümüz yüksek randımanlı Tillo ana çıtlak olup piyasa fiyatına göre 520 TL/kg olarak değerlendirilmesini talep ediyoruz."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={selectableDeliveries.length === 0}
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 dark:disabled:bg-slate-800 text-white font-semibold text-sm flex items-center justify-center gap-2 transition"
          >
            <Send className="w-4 h-4" />
            İtiraz Talebini Alıcıya Gönder
          </button>
        </form>
      )}

      {/* Right (or Full Width for Buyer/Manager): Disputes List & Live Chat */}
      <div
        className={`${
          isProducer ? 'lg:col-span-7' : 'lg:col-span-12'
        } bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden`}
      >
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-sm flex items-center gap-2">
              <span>
                {isBuyer
                  ? `Size Gelen Üretici İtirazları (${filtered.length})`
                  : isProducer
                    ? `İtiraz ve Talep Kayıtlarınız (${filtered.length})`
                    : `Tüm İtirazlar ve Sohbet Kayıtları (${filtered.length})`}
              </span>
              {isManager && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                  <Eye className="w-3 h-3" /> Salt Okunur İzleme
                </span>
              )}
            </h3>
            {!isProducer && (
              <p className="text-[11px] text-slate-500 mt-0.5">
                {isBuyer
                  ? 'Üreticilerden alımlarınıza gelen itirazları onaylayabilir veya reddedebilirsiniz. Onayladığınız itirazlarda sohbet açılır.'
                  : 'İtiraz kararları Alıcı tarafından verilir; Yönetici tüm itirazları ve onaylanan sohbetleri kayıt altından izleyebilir.'}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['ALL', 'ACIK', 'INCELENIYOR', 'ONAYLANDI', 'REDDEDILDI'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                  statusFilter === st
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {st === 'ALL' ? 'Tümü' : STATUS_META[st].label}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.length === 0 ? (
            <div className="py-12 px-4 text-center text-xs text-slate-400">
              Henüz itiraz veya fiyat değişikliği talebi bulunmuyor.
            </div>
          ) : (
            filtered.map((item) => {
              const myEmail = currentUser?.email.toLowerCase();
              const isOwningBuyer =
                isBuyer &&
                Boolean(item.targetBuyerEmail) &&
                item.targetBuyerEmail?.toLowerCase() === myEmail;
              const isOwningProducer =
                isProducer && item.createdByEmail.toLowerCase() === myEmail;
              const canWriteChat = item.status === 'ONAYLANDI' && (isOwningBuyer || isOwningProducer);
              const messages = item.messages ?? [];

              return (
                <div key={item.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {CATEGORY_LABELS[item.category]}
                        </span>
                        {item.receiptNo && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                            <FileText className="w-3 h-3" /> {item.receiptNo}
                          </span>
                        )}
                        {item.requestedUnitPriceTl !== undefined && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                            Talep: {item.requestedUnitPriceTl.toFixed(2)} TL/kg
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Üretici: <strong>{item.producerName}</strong>
                        {item.targetBuyerName ? (
                          <>
                            {' '}
                            → Alıcı: <strong>{item.targetBuyerName}</strong>
                          </>
                        ) : null}{' '}
                        • {new Date(item.createdAt).toLocaleString('tr-TR')}
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_META[item.status].cls}`}
                    >
                      {STATUS_META[item.status].label}
                    </span>
                  </div>

                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    {item.description}
                  </p>

                  {item.resolutionNote && (
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 text-xs">
                      <div className="font-semibold text-slate-700 dark:text-slate-200">
                        Alıcı Yanıtı ({item.resolvedBy}):
                      </div>
                      <div className="text-slate-600 dark:text-slate-300 mt-0.5">
                        {item.resolutionNote}
                      </div>
                    </div>
                  )}

                  {/* ONLY the owning Buyer can approve/reject (Manager only observes) */}
                  {isOwningBuyer && (item.status === 'ACIK' || item.status === 'INCELENIYOR') && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {item.status === 'ACIK' && (
                        <button
                          onClick={() => handleResolve(item.id, 'INCELENIYOR')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 text-xs font-semibold hover:bg-sky-100"
                        >
                          <Clock className="w-3.5 h-3.5" /> İncelemeye Al
                        </button>
                      )}
                      <button
                        onClick={() => handleResolve(item.id, 'ONAYLANDI')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Kabul Et &amp; Sohbet Başlat
                      </button>
                      <button
                        onClick={() => handleResolve(item.id, 'REDDEDILDI')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 text-xs font-semibold"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Reddet
                      </button>
                    </div>
                  )}

                  {/* Approved Dispute Chat Panel (Producer <-> Buyer, Manager Read-Only Oversight) */}
                  {item.status === 'ONAYLANDI' && (
                    <div className="mt-3 rounded-2xl border border-emerald-200/80 dark:border-emerald-500/30 bg-slate-50/70 dark:bg-slate-950/50 overflow-hidden">
                      {/* Chat Header + Mandatory Recording Notice */}
                      <div className="px-4 py-2.5 bg-emerald-50/90 dark:bg-emerald-500/10 border-b border-emerald-200/70 dark:border-emerald-500/20 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                          <MessageCircle className="w-4 h-4" />
                          <span>Üretici ↔ Alıcı Uzlaşma Sohbeti</span>
                        </div>
                        {isManager && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/80 dark:bg-slate-900 text-[10px] font-semibold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                            <Eye className="w-3 h-3" /> Yönetici Denetim Görünümü
                          </span>
                        )}
                      </div>

                      <div className="px-4 py-2 bg-amber-50/90 dark:bg-amber-500/10 border-b border-amber-200/60 dark:border-amber-500/20 flex items-center gap-2 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Güvenlik Bildirimi: Bu sohbet ekranındaki tüm mesajlar kayıt altına
                          alınmaktadır ve Yönetici tarafından denetlenebilir.
                        </span>
                      </div>

                      {/* Messages List */}
                      <div className="p-4 space-y-2.5 max-h-64 overflow-y-auto">
                        {messages.length === 0 ? (
                          <div className="py-6 text-center text-xs text-slate-400">
                            {isManager
                              ? 'Taraflar henüz sohbete mesaj yazmadı.'
                              : 'Sohbet açıldı. Uzlaşma detaylarını konuşmak için ilk mesajı yazabilirsiniz.'}
                          </div>
                        ) : (
                          messages.map((msg) => {
                            const isMine = msg.senderEmail.toLowerCase() === myEmail;
                            return (
                              <div
                                key={msg.id}
                                className={`flex flex-col ${
                                  isMine ? 'items-end' : 'items-start'
                                }`}
                              >
                                <div className="text-[10px] text-slate-400 mb-0.5 px-1">
                                  <strong className="text-slate-600 dark:text-slate-300">
                                    {msg.senderName}
                                  </strong>{' '}
                                  ({msg.senderRole === 'URETICI' ? 'Üretici' : 'Alıcı'}) •{' '}
                                  {new Date(msg.sentAt).toLocaleTimeString('tr-TR', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </div>
                                <div
                                  className={`max-w-[85%] px-3.5 py-2 rounded-2xl text-xs leading-relaxed ${
                                    isMine
                                      ? 'bg-emerald-600 text-white rounded-br-sm'
                                      : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-bl-sm'
                                  }`}
                                >
                                  {msg.text}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>

                      {/* Message Input (Only for Producer & Owning Buyer; hidden for Manager) */}
                      {canWriteChat && (
                        <form
                          onSubmit={(e) => handleSendChat(e, item.id)}
                          className="p-3 bg-white dark:bg-slate-900 border-t border-slate-200/80 dark:border-slate-800 flex items-center gap-2"
                        >
                          <input
                            value={chatDrafts[item.id] ?? ''}
                            onChange={(e) =>
                              setChatDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            placeholder="Mesajınızı yazın (kayıt altındadır)..."
                            className="flex-1 px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                          />
                          <button
                            type="submit"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition cursor-pointer"
                          >
                            <Send className="w-3.5 h-3.5" />
                            Gönder
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

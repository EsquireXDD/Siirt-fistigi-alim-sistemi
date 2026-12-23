import { useMemo } from 'react';
import {
  Scale,
  ArrowRight,
  Printer,
  TrendingUp,
  CreditCard,
  Users,
  ClipboardList,
  Ban,
  MapPin,
  Package,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  CheckCircle2,
  UserCheck,
  XCircle,
  Phone,
} from 'lucide-react';
import { computeDashboardKPIs } from '../domain/analytics';
import { getLocalTodayDate } from '../domain/dateUtils';
import { formatKg, formatPercent, formatTL, kurusToTl } from '../domain/money';
import { QUALITY_GRADE_LIST, ROLE_PERMISSIONS } from '../domain/types';
import { useApp } from '../store/AppContext';
import { GradeBadge, PaymentStatusBadge } from '../components/ui/GradeBadge';

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toLocaleUpperCase('tr-TR') ?? '')
    .join('');
}

export function HomeModule() {
  const {
    currentUser,
    currentRole,
    linkedProducer,
    permissions,
    producers,
    deliveries,
    advances,
    stockMovements,
    rules,
    getCurrentPriceForGrade,
    getEffectivePriceForProducer,
    cancelDeliveryStorno,
    pendingProducerUsers,
    approveProducerRegistration,
    rejectProducerRegistration,
    setActiveTab,
    openPosForProducer,
    setSelectedReceiptDelivery,
  } = useApp();

  const todayDate = getLocalTodayDate();
  const currentYear = todayDate.slice(0, 4);
  const isManager = currentRole === 'YONETICI';

  const kpis = useMemo(
    () => computeDashboardKPIs(deliveries, advances, stockMovements, rules, todayDate),
    [deliveries, advances, stockMovements, rules, todayDate]
  );

  const producerMap = useMemo(
    () => new Map(producers.map((p) => [p.id, p])),
    [producers]
  );

  const recentDeliveries = useMemo(() => deliveries.slice(0, 5), [deliveries]);

  const totalMarketAvailableKg = useMemo(
    () =>
      producers.reduce(
        (total, p) =>
          total +
          QUALITY_GRADE_LIST.reduce((s, g) => s + (p.availableSaleQuotaKg?.[g.code] ?? 0), 0),
        0
      ),
    [producers]
  );

  return (
    <div className="space-y-8">
      {/* Modern Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-600 via-emerald-700 to-teal-800 text-white p-6 sm:p-8 shadow-lg shadow-emerald-950/10">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-white/10 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-20 left-1/3 h-56 w-56 rounded-full bg-emerald-300/15 blur-3xl"
        />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 backdrop-blur-xs text-xs font-semibold text-emerald-50 border border-white/15">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{ROLE_PERMISSIONS[currentRole].label}</span>
            </div>

            <div>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                Hoş geldiniz, {currentUser?.fullName ?? 'Kullanıcı'}
              </h2>
              <p className="text-sm text-emerald-50/90 mt-1.5 leading-relaxed">
                Siirt fıstığı üreticileri ile alıcılarını şeffaf fiyatlarla buluşturan aracılık
                platformu. Güncel taban fiyatları ve üreticilerin anlık satış stoklarını aşağıdan
                takip edebilirsiniz.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-emerald-50/90">
              <div className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-200" />
                <span>
                  <strong className="font-mono text-white">{producers.length}</strong> Aktif Üretici
                </span>
              </div>
              <div className="inline-flex items-center gap-1.5">
                <Package className="w-4 h-4 text-emerald-200" />
                <span>
                  Satışa Hazır:{' '}
                  <strong className="font-mono text-white">
                    {formatKg(totalMarketAvailableKg, 0)}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {permissions.canWeigh && (
              <button
                onClick={() => setActiveTab('pos')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-white text-emerald-800 hover:bg-emerald-50 text-sm font-bold shadow-md shadow-emerald-950/15 transition cursor-pointer"
              >
                <Scale className="w-4 h-4" />
                Hızlı Alım Yap
              </button>
            )}
            {currentRole === 'URETICI' && (
              <button
                onClick={() => setActiveTab('profile')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-white text-emerald-800 hover:bg-emerald-50 text-sm font-bold shadow-md shadow-emerald-950/15 transition cursor-pointer"
              >
                <Package className="w-4 h-4" />
                Fiyat &amp; Stoğumu Güncelle
              </button>
            )}
            <button
              onClick={() => setActiveTab('deliveries')}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-white/15 hover:bg-white/20 border border-white/20 text-white text-sm font-semibold backdrop-blur-xs transition cursor-pointer"
            >
              <ClipboardList className="w-4 h-4" />
              Alım Fişleri
            </button>
          </div>
        </div>
      </div>

      {/* Live Daily Minimum (Floor) Prices */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Yıllık En Düşük Piyasa Fiyatları ({currentYear} Sezonu)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Her yıl için belirlenen minimum piyasa fiyatlarıdır. Üreticiler bu fiyatın altında
                olmamak şartıyla kendi satış fiyatlarını belirler.
              </p>
            </div>
          </div>
          {isManager && (
            <button
              onClick={() => setActiveTab('prices')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline shrink-0"
            >
              Taban Fiyatları Yönet <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {QUALITY_GRADE_LIST.map((grade) => {
            const current = getCurrentPriceForGrade(grade.code);
            return (
              <div
                key={grade.code}
                className="group relative overflow-hidden p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-emerald-500/40 hover:-translate-y-0.5 hover:shadow-md hover:shadow-slate-900/5 transition-all flex flex-col justify-between"
              >
                <div
                  className="absolute inset-x-0 top-0 h-1"
                  style={{ backgroundColor: grade.chartColor }}
                />
                <div className="flex items-center justify-between pt-1">
                  <GradeBadge gradeCode={grade.code} />
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    {currentYear} Taban
                  </span>
                </div>
                <div className="mt-4">
                  <div className="text-2xl font-mono font-extrabold text-slate-900 dark:text-white tabular-nums tracking-tight">
                    {current ? formatTL(current.pricePerKgKurus) : '—'}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">kilogram başına en düşük</div>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2.5 line-clamp-2 leading-relaxed">
                  {grade.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Active Producers: Live Prices & Available Stock Board */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Package className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Aktif Üreticiler, Satış Fiyatları ve Anlık Ellerindeki Mal
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Üreticilerin satışa açtığı güncel miktarlar ve kalite bazlı birim fiyatları
              </p>
            </div>
          </div>
          <button
            onClick={() => setActiveTab('producers')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline shrink-0"
          >
            Tüm Liste <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {producers.map((producer) => {
            const totalQuotaKg = QUALITY_GRADE_LIST.reduce(
              (sum, g) => sum + (producer.availableSaleQuotaKg?.[g.code] ?? 0),
              0
            );
            const hasStock = totalQuotaKg > 0;
            const isOwnCard = linkedProducer?.id === producer.id;

            return (
              <div
                key={producer.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 hover:border-emerald-500/40 hover:shadow-md hover:shadow-slate-900/5 transition-all p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-4">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white font-bold text-xs flex items-center justify-center shrink-0 shadow-xs">
                        {getInitials(producer.fullName)}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                          <span className="truncate">{producer.fullName}</span>
                          {isOwnCard && (
                            <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold shrink-0">
                              Siz
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5 truncate">
                          <MapPin className="w-3 h-3 shrink-0 text-slate-400" />
                          <span className="truncate">
                            {producer.region}
                            {producer.village ? ` • ${producer.village}` : ''}
                          </span>
                        </div>
                      </div>
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded-xl font-mono text-xs font-bold shrink-0 ${
                        hasStock
                          ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-500/20'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                      }`}
                    >
                      {formatKg(totalQuotaKg, 0)}
                    </span>
                  </div>

                  {/* Grade Rows */}
                  <div className="space-y-1.5">
                    {QUALITY_GRADE_LIST.map((grade) => {
                      const eff = getEffectivePriceForProducer(grade.code, producer.id);
                      const quota = producer.availableSaleQuotaKg?.[grade.code] ?? 0;
                      const inStock = quota > 0;
                      return (
                        <div
                          key={grade.code}
                          className={`px-3 py-2 rounded-xl flex items-center justify-between text-xs gap-2 transition ${
                            inStock
                              ? 'bg-slate-50/90 dark:bg-slate-800/60'
                              : 'bg-transparent opacity-60'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: grade.chartColor }}
                            />
                            <span className="text-slate-700 dark:text-slate-200 font-medium truncate">
                              {grade.shortLabel}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
                            <span
                              className={
                                inStock
                                  ? 'text-slate-900 dark:text-white font-semibold'
                                  : 'text-slate-400'
                              }
                            >
                              {quota.toFixed(0)} kg
                            </span>
                            <span
                              className={`min-w-[72px] text-right font-bold ${
                                eff?.isProducerCustom
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {eff ? `${kurusToTl(eff.pricePerKgKurus)} ₺/kg` : '—'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Card Footer CTA */}
                {isOwnCard ? (
                  <button
                    onClick={() => setActiveTab('profile')}
                    className="w-full py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Package className="w-3.5 h-3.5" />
                    Fiyat &amp; Stoğumu Güncelle
                  </button>
                ) : permissions.canWeigh ? (
                  <button
                    onClick={() => openPosForProducer(producer.id)}
                    disabled={!hasStock}
                    className={`w-full py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                      hasStock
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs cursor-pointer'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <ShoppingCart className="w-3.5 h-3.5" />
                    {hasStock ? 'Satın Al' : 'Stok Yok'}
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      {/* Executive KPIs + Recent Receipts + Platform Rules (YONETICI ONLY) */}
      {isManager && (
        <section className="space-y-5 pt-2 border-t border-slate-200/80 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Yönetici Platform Özeti
            </h3>
            <span className="text-[11px] text-slate-400">Yalnızca Yöneticiye Görünür</span>
          </div>

          {/* Pending Producer Registration Approvals (YONETICI ONLY) */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-amber-200/80 dark:border-amber-500/30 overflow-hidden">
            <div className="px-5 py-4 bg-amber-50/70 dark:bg-amber-500/10 border-b border-amber-200/70 dark:border-amber-500/20 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                  Onay Bekleyen Üretici Başvuruları ({pendingProducerUsers.length})
                </h4>
              </div>
              <span className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                Yeni kayıt olan üreticiler onayınız olmadan giriş yapamaz
              </span>
            </div>

            {pendingProducerUsers.length === 0 ? (
              <div className="py-6 px-5 text-xs text-slate-400 text-center">
                Şu anda onay bekleyen yeni üretici başvurusu bulunmuyor.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {pendingProducerUsers.map((u) => (
                  <div
                    key={u.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5">
                      <div className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                        <span>{u.fullName}</span>
                        {u.phoneVerified && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                            SMS Doğrulandı
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span>{u.email}</span>
                        {u.tcKimlikNo && (
                          <span className="font-mono">T.C.: {u.tcKimlikNo}</span>
                        )}
                        {u.cksNo && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 font-mono font-semibold text-[11px]">
                            ÇKS: {u.cksNo}
                          </span>
                        )}
                        {u.orchardRegion && <span>{u.orchardRegion}</span>}
                        {u.phone && (
                          <span className="inline-flex items-center gap-1 font-mono">
                            <Phone className="w-3 h-3" /> {u.phone}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => approveProducerRegistration(u.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Onayla
                      </button>
                      <button
                        onClick={() => rejectProducerRegistration(u.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 text-xs font-semibold transition cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reddet
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex items-start justify-between">
              <div>
                <div className="text-xs font-medium text-slate-500">
                  Bugünkü Alım ({kpis.todayDeliveryCount} fiş)
                </div>
                <div className="text-2xl font-mono font-extrabold text-slate-900 dark:text-white mt-1.5 tabular-nums">
                  {formatKg(kpis.todayIntakeKg, 1)}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  Ort. Randıman: {formatPercent(kpis.weightedAvgRandiman)}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <Scale className="w-5 h-5" />
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex items-start justify-between">
              <div>
                <div className="text-xs font-medium text-slate-500">Bekleyen Ödeme</div>
                <div className="text-2xl font-mono font-extrabold text-amber-600 dark:text-amber-400 mt-1.5 tabular-nums">
                  {formatTL(kpis.pendingPaymentKurus)}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  Ödenen: {formatTL(kpis.totalPaidKurus)}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <CreditCard className="w-5 h-5" />
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex items-start justify-between">
              <div>
                <div className="text-xs font-medium text-slate-500">Kayıtlı Üretici</div>
                <div className="text-2xl font-mono font-extrabold text-slate-900 dark:text-white mt-1.5 tabular-nums">
                  {producers.length}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  Alıcı ↔ Üretici Aracı Platformu
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                <Users className="w-5 h-5" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Recent Receipts */}
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <h3 className="font-bold text-sm">Son Alım Fişleri</h3>
                <button
                  onClick={() => setActiveTab('deliveries')}
                  className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  Tümünü Gör
                </button>
              </div>

              {recentDeliveries.length === 0 ? (
                <div className="py-12 px-4 text-center text-xs text-slate-400">
                  Henüz alım fişi kesilmedi.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {recentDeliveries.map((d) => {
                    const producer = producerMap.get(d.producerId);
                    return (
                      <div
                        key={d.id}
                        className="px-5 py-3 flex items-center justify-between gap-3 text-xs hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <div className="min-w-0">
                          <div className="font-mono font-bold text-slate-900 dark:text-white">
                            {d.receiptNo}{' '}
                            <span className="font-sans font-medium text-slate-500">
                              • {producer?.fullName ?? d.producerId}
                            </span>
                          </div>
                          <div className="text-slate-400 mt-0.5">
                            {d.deliveryDate} • {formatKg(d.netWeightKg, 1)}
                            {d.buyerName ? ` • Alıcı: ${d.buyerName}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                            {formatTL(d.netPayableKurus)}
                          </span>
                          {d.status === 'IPTAL' ? (
                            <span className="px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-[10px] font-semibold text-slate-500">
                              İptal
                            </span>
                          ) : (
                            <PaymentStatusBadge status={d.paymentStatus} />
                          )}
                          {d.status !== 'IPTAL' &&
                            d.paymentStatus !== 'ODENDI' &&
                            permissions.canCancelDelivery && (
                              <button
                                onClick={() => {
                                  const reason = window.prompt(
                                    'Teslimattan vazgeçme / iptal gerekçesini giriniz:',
                                    'Üretici teslimattan vazgeçti'
                                  );
                                  if (reason === null) return;
                                  cancelDeliveryStorno(d.id, reason);
                                }}
                                className="p-1.5 rounded-lg text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                                title="Teslimattan Vazgeç / İptal Et"
                              >
                                <Ban className="w-3.5 h-3.5" />
                              </button>
                            )}
                          <button
                            onClick={() => setSelectedReceiptDelivery(d)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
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

            {/* Active Platform Rules Snapshot */}
            <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-emerald-600" />
                  <h3 className="font-bold text-sm">Aktif Aracılık Kuralları</h3>
                </div>
                <button
                  onClick={() => setActiveTab('rules')}
                  className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  Kuralları Yönet
                </button>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Fiyat Politikası</span>
                  <span className="font-semibold">
                    {rules.pricingPolicy === 'AT_WEIGHING_TIME'
                      ? 'Tartım Anı Kilidi'
                      : 'Gün Sonu Final'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Stopaj / Borsa</span>
                  <span className="font-mono font-semibold">
                    %{(rules.stopajRateBps / 100).toFixed(1)} (Onaylı %
                    {(rules.cooperativeStopajRateBps / 100).toFixed(1)}) • %
                    {(rules.borsaTescilRateBps / 100).toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Nem Fire Eşiği</span>
                  <span className="font-mono font-semibold">%{rules.moistureThresholdPercent}</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

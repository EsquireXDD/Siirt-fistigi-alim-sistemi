import React, { useRef } from 'react';
import {
  SlidersHorizontal,
  ShieldCheck,
  RotateCcw,
  Download,
  Upload,
  History,
  Lock,
} from 'lucide-react';
import { getLocalTodayDate } from '../domain/dateUtils';
import {
  DEFAULT_SYSTEM_RULES,
  ROLE_PERMISSIONS,
  type FireDeductionMode,
  type PricingPolicy,
} from '../domain/types';
import type { RoundingMode } from '../domain/money';
import { useApp } from '../store/AppContext';

export function RuleEngineModule() {
  const {
    rules,
    permissions,
    auditLogs,
    updateRules,
    exportBackupJson,
    importBackupJson,
  } = useApp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleDownloadBackup = () => {
    const json = exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fistikpro-yedek-${getLocalTodayDate()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        importBackupJson(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Intro Banner */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <SlidersHorizontal className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-semibold text-sm flex items-center gap-2 text-slate-900 dark:text-white">
              Konfigüre Edilebilir İş Kuralı Motoru
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              Fiyatlandırma, aracılık komisyonu, kesinti oranları ve nem firesi kurallarını buradan yönetebilirsiniz.
            </p>
          </div>
        </div>
        <button
          onClick={() => updateRules(DEFAULT_SYSTEM_RULES)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium shrink-0 transition"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Varsayılana Dön
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* 1. Pricing Policy */}
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div>
            <h3 className="font-bold text-sm">1. Gün İçi Fiyat Güncelleme Politikası</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Tartım yapıldıktan sonra gün içinde fiyat güncellenirse hangi fiyat geçerli olsun?
            </p>
          </div>
          <div className="space-y-2.5">
            {(
              [
                {
                  id: 'AT_WEIGHING_TIME',
                  title: 'Tartım Anı Fiyat Kilidi',
                  desc: 'Fiş kesildiği andaki birim fiyat kilitlenir. Gün sonu fiyat değişimleri eski fişleri etkilemez.',
                },
                {
                  id: 'END_OF_DAY_FINAL',
                  title: 'Gün Sonu Final Fiyatı',
                  desc: 'Gün içinde yeni fiyat yayınlandığında, o günün henüz ödenmemiş fişleri yeni fiyattan otomatik güncellenir.',
                },
              ] as { id: PricingPolicy; title: string; desc: string }[]
            ).map((opt) => (
              <label
                key={opt.id}
                className={`block p-3.5 rounded-xl border cursor-pointer transition ${
                  rules.pricingPolicy === opt.id
                    ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-500/10'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <input
                    type="radio"
                    name="pricingPolicy"
                    checked={rules.pricingPolicy === opt.id}
                    onChange={() => updateRules({ pricingPolicy: opt.id })}
                    className="accent-emerald-600"
                  />
                  <span className="font-semibold text-sm">{opt.title}</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 pl-6">{opt.desc}</p>
              </label>
            ))}
          </div>
        </div>

        {/* 2. Platform Brokerage Commission */}
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div>
            <h3 className="font-bold text-sm">2. Platform Aracılık Komisyonu</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Her başarılı satış işleminden kesilecek platform komisyon oranını belirleyin (varsayılan %1,00).
            </p>
          </div>
          <div className="space-y-3 text-xs">
            <div>
              <label className="flex justify-between font-semibold mb-1.5">
                <span>Komisyon Oranı (%)</span>
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  %{((rules.platformCommissionRateBps ?? 100) / 100).toFixed(2)}
                </span>
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="10"
                value={((rules.platformCommissionRateBps ?? 100) / 100).toFixed(2)}
                onChange={(e) =>
                  updateRules({
                    platformCommissionRateBps: Math.max(
                      0,
                      Math.min(1000, Math.round(Number(e.target.value) * 100))
                    ),
                  })
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold text-sm"
              />
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Bu oran hem Hızlı Alım özetinde hem de yazdırılabilir alım makbuzunda ayrı satır olarak
              şeffaf biçimde gösterilir.
            </p>
          </div>
        </div>

        {/* 3. Statutory Rates */}
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div>
            <h3 className="font-bold text-sm">3. Yasal Kesinti Oranları (Baz Puan Hassasiyeti)</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              100 baz puan = %1,00. Tüm hesaplamalar kuruş tam sayı aritmetiğiyle yapılır.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3.5 text-xs">
            <div>
              <label className="block font-semibold mb-1">Standart Stopaj (%)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="20"
                value={(rules.stopajRateBps / 100).toFixed(2)}
                onChange={(e) =>
                  updateRules({ stopajRateBps: Math.round(Number(e.target.value) * 100) })
                }
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Onaylanmış Üretici Stopaj (%)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="20"
                value={(rules.cooperativeStopajRateBps / 100).toFixed(2)}
                onChange={(e) =>
                  updateRules({
                    cooperativeStopajRateBps: Math.round(Number(e.target.value) * 100),
                  })
                }
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Borsa Tescil Ücreti (%)</label>
              <input
                type="number"
                step="0.05"
                min="0"
                max="5"
                value={(rules.borsaTescilRateBps / 100).toFixed(2)}
                onChange={(e) =>
                  updateRules({ borsaTescilRateBps: Math.round(Number(e.target.value) * 100) })
                }
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Bağ-Kur Tevkifatı (%)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="5"
                value={(rules.bagkurKesintiRateBps / 100).toFixed(2)}
                onChange={(e) =>
                  updateRules({ bagkurKesintiRateBps: Math.round(Number(e.target.value) * 100) })
                }
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold"
              />
            </div>
          </div>
        </div>

        {/* 4. Moisture Fire & Rounding */}
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div>
            <h3 className="font-bold text-sm">4. Nem Firesi & Kuruş Yuvarlama Politikası</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              İdeal nem eşiği üzerindeki rutubet için fire düşüm yöntemi ve yuvarlama standardı.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3.5 text-xs">
            <div>
              <label className="block font-semibold mb-1">Nem Eşiği (%)</label>
              <input
                type="number"
                step="0.5"
                min="2"
                max="15"
                value={rules.moistureThresholdPercent}
                onChange={(e) =>
                  updateRules({ moistureThresholdPercent: Number(e.target.value) })
                }
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Fire Çarpanı (x)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="5"
                value={rules.moistureFireMultiplier}
                onChange={(e) =>
                  updateRules({ moistureFireMultiplier: Number(e.target.value) })
                }
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Fire Uygulama Yöntemi</label>
              <select
                value={rules.fireDeductionMode}
                onChange={(e) =>
                  updateRules({ fireDeductionMode: e.target.value as FireDeductionMode })
                }
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
              >
                <option value="DEDUCT_FROM_WEIGHT">Ödemeye Esas Ağırlıktan Düş</option>
                <option value="DEDUCT_FROM_AMOUNT">Brüt Tutardan Kesinti Satırı</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Kuruş Yuvarlama Modu</label>
              <select
                value={rules.roundingMode}
                onChange={(e) =>
                  updateRules({ roundingMode: e.target.value as RoundingMode })
                }
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
              >
                <option value="HALF_UP">Ticari (HALF_UP)</option>
                <option value="HALF_EVEN">Bankacı (HALF_EVEN)</option>
                <option value="FLOOR">Aşağı Yuvarla (FLOOR)</option>
                <option value="CEIL">Yukarı Yuvarla (CEIL)</option>
              </select>
            </div>
          </div>
        </div>
        {/* 5. Security Locks & Backup */}
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div>
            <h3 className="font-bold text-sm flex items-center gap-2">
              <Lock className="w-4 h-4 text-emerald-600" />
              5. Saha Güvenlik Kilitleri & Yedekleme
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Dijital kantar kilidi, yıllık fiyat onayı ve JSON veri yedeği.
            </p>
          </div>

          <div className="space-y-3 text-xs">
            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                disabled={!permissions.canManageRules}
                checked={rules.requireTodayPriceApproval}
                onChange={(e) =>
                  updateRules({ requireTodayPriceApproval: e.target.checked })
                }
                className="mt-0.5 accent-emerald-600"
              />
              <div>
                <div className="font-semibold">Yıllık Fiyat Onay Kilidi</div>
                <div className="text-slate-500 mt-0.5">
                  Geçerli sezon taban fiyatı yayınlanmadan alım fişi kesilmesini engeller.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                disabled={!permissions.canManageRules}
                checked={rules.requireDigitalScale}
                onChange={(e) =>
                  updateRules({ requireDigitalScale: e.target.checked })
                }
                className="mt-0.5 accent-emerald-600"
              />
              <div>
                <div className="font-semibold">Dijital Kantar Kilidi (PIN Korumalı Manuel Giriş)</div>
                <div className="text-slate-500 mt-0.5">
                  Ağırlık sadece kantardan okunur; elle müdahale Yönetici PIN ({rules.managerPin}) gerektirir ve loglanır.
                </div>
              </div>
            </label>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={handleDownloadBackup}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs transition"
              >
                <Download className="w-3.5 h-3.5" />
                Yedeği İndir (.json)
              </button>
              <button
                type="button"
                disabled={!permissions.canManageRules}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 font-semibold text-xs transition"
              >
                <Upload className="w-3.5 h-3.5" />
                Yedekten Geri Yükle
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json"
                onChange={handleRestoreFile}
                className="hidden"
              />
            </div>
          </div>
        </div>

        {/* 6. Append-Only Audit Log */}
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm flex items-center gap-2">
              <History className="w-4 h-4 text-emerald-600" />
              6. Değiştirilemez Denetim Logu (Audit Log)
            </h3>
            <span className="text-xs font-mono text-slate-400">{auditLogs.length} kayıt</span>
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {auditLogs.length === 0 ? (
              <div className="py-8 text-center text-slate-400">
                Henüz denetim kaydı yok. İşlem yaptığınızda burada tarihçe oluşur.
              </div>
            ) : (
              auditLogs.slice(0, 20).map((log) => (
                <div key={log.id} className="py-2 space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                      {log.action}
                    </span>
                    <span className="text-[11px] text-slate-400 font-mono">
                      {new Date(log.timestamp).toLocaleTimeString('tr-TR')} •{' '}
                      {ROLE_PERMISSIONS[log.actorRole].label}
                    </span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">{log.summary}</div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

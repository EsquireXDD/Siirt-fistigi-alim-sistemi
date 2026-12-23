import React, { useState } from 'react';
import {
  Sprout,
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  Sun,
  Moon,
  ArrowRight,
  Phone,
  ShieldCheck,
  Send,
} from 'lucide-react';
import {
  generateSmsVerificationCode,
  isValidTurkishMobilePhone,
  PUBLIC_REGISTER_ROLES,
} from '../domain/auth';
import { ROLE_PERMISSIONS, type PublicRegisterRole } from '../domain/types';
import { useApp } from '../store/AppContext';

export function AuthScreen() {
  const { login, register, darkMode, toggleDarkMode, pushToast } = useApp();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [tcKimlikNo, setTcKimlikNo] = useState('');
  const [cksNo, setCksNo] = useState('');
  const [orchardRegion, setOrchardRegion] = useState('Siirt Merkez');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRole] = useState<PublicRegisterRole>('URETICI');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingNotice, setPendingNotice] = useState<string | null>(null);

  // SMS OTP verification state for Üretici
  const [sentOtp, setSentOtp] = useState<string | null>(null);
  const [otpInput, setOtpInput] = useState('');
  const [phoneVerified, setPhoneVerified] = useState(false);

  const resetPhoneVerification = () => {
    setSentOtp(null);
    setOtpInput('');
    setPhoneVerified(false);
  };

  const handleSendOtp = () => {
    setError(null);
    if (!isValidTurkishMobilePhone(phone)) {
      setError('Lütfen geçerli bir cep telefonu numarası giriniz (Örn: 0532 123 45 67).');
      return;
    }
    const code = generateSmsVerificationCode();
    setSentOtp(code);
    setOtpInput('');
    setPhoneVerified(false);
    pushToast(
      'info',
      'SMS Doğrulama Kodu Gönderildi',
      `${phone} numarasına gönderilen kod: ${code}`
    );
  };

  const handleVerifyOtp = () => {
    setError(null);
    if (!sentOtp) {
      setError('Önce doğrulama kodu gönderiniz.');
      return;
    }
    if (otpInput.trim() !== sentOtp) {
      setError('Girilen SMS doğrulama kodu hatalı.');
      return;
    }
    setPhoneVerified(true);
    pushToast('success', 'Telefon Doğrulandı', 'Cep telefonu numaranız başarıyla doğrulandı.');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPendingNotice(null);

    if (mode === 'login') {
      const res = login(email, password);
      if (!res.ok) setError(res.error ?? 'Giriş başarısız.');
    } else {
      if (!termsAccepted) {
        setError('Kayıt olabilmek için alım ve iptal şartlarını onaylamalısınız.');
        return;
      }
      const res = register({
        fullName,
        email,
        phone: role === 'URETICI' ? phone : undefined,
        phoneVerified: role === 'URETICI' ? phoneVerified : undefined,
        tcKimlikNo: role === 'URETICI' ? tcKimlikNo : undefined,
        cksNo: role === 'URETICI' ? cksNo : undefined,
        orchardRegion: role === 'URETICI' ? orchardRegion : undefined,
        password,
        confirmPassword,
        role,
      });
      if (!res.ok) {
        setError(res.error ?? 'Kayıt başarısız.');
      } else if (role === 'URETICI') {
        setPendingNotice(
          'Üretici başvurunuz alındı ve Yönetici onayına gönderildi. Yönetici onayladıktan sonra e-posta ve şifrenizle giriş yapabilirsiniz.'
        );
        setMode('login');
        setPassword('');
        setConfirmPassword('');
      }
    }
  };

  const fillDemo = (demoEmail: string) => {
    setMode('login');
    setEmail(demoEmail);
    setPassword('123456');
    setError(null);
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-center items-center p-4 relative">
      {/* Theme Toggle */}
      <button
        type="button"
        onClick={toggleDarkMode}
        className="absolute top-5 right-5 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white transition"
        title={darkMode ? 'Aydınlık Tema' : 'Karanlık Tema'}
      >
        {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
      </button>

      <div className="w-full max-w-md space-y-6 my-8">
        {/* Brand */}
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center mx-auto shadow-lg shadow-emerald-600/20">
            <Sprout className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight">
            Fıstık<span className="text-emerald-600 dark:text-emerald-400">Pro</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Siirt Fıstığı Alım, Kantar ve Üretici Ödeme Platformu
          </p>
        </div>

        {/* Auth Card */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
          {/* Tabs */}
          <div className="grid grid-cols-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-1.5 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-2 rounded-xl text-xs font-semibold transition ${
                mode === 'login'
                  ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Giriş Yap
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`py-2 rounded-xl text-xs font-semibold transition ${
                mode === 'register'
                  ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Yeni Kayıt Oluştur
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {pendingNotice && (
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-xs font-medium text-amber-800 dark:text-amber-200 leading-relaxed">
                {pendingNotice}
              </div>
            )}

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-xs font-medium text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            {mode === 'register' && (
              <>
                {/* Role Selection: ONLY Üretici & Alıcı (Yönetici strictly excluded) */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Hesap Türü
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {PUBLIC_REGISTER_ROLES.map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => {
                          setRole(r);
                          setError(null);
                        }}
                        className={`py-2.5 px-3 rounded-xl border text-xs font-semibold transition ${
                          role === r
                            ? 'border-emerald-500 bg-emerald-50/80 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                        }`}
                      >
                        {ROLE_PERMISSIONS[r].label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Ad Soyad
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Örn: Ahmet Yılmaz"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                E-posta Adresi
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ornek@fistikpro.com"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            {/* Mandatory Real-Producer Verification (TC + ÇKS + Phone SMS OTP) for Üretici */}
            {mode === 'register' && role === 'URETICI' && (
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Gerçek Üretici Doğrulaması (ÇKS &amp; Kimlik)
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      T.C. Kimlik No (11 Hane) *
                    </label>
                    <input
                      required
                      maxLength={11}
                      value={tcKimlikNo}
                      onChange={(e) => setTcKimlikNo(e.target.value.replace(/\D/g, ''))}
                      placeholder="12345678901"
                      className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      ÇKS Belge No *
                    </label>
                    <input
                      required
                      value={cksNo}
                      onChange={(e) => setCksNo(e.target.value.toUpperCase())}
                      placeholder="CKS-56-2026-1042"
                      className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Fıstık Bahçesi Bölgesi *
                  </label>
                  <select
                    value={orchardRegion}
                    onChange={(e) => setOrchardRegion(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs focus:outline-none focus:border-emerald-500"
                  >
                    <option value="Siirt Merkez">Siirt Merkez</option>
                    <option value="Tillo (Aydınlar)">Tillo (Aydınlar)</option>
                    <option value="Kurtalan">Kurtalan</option>
                    <option value="Şirvan">Şirvan</option>
                    <option value="Baykan">Baykan</option>
                    <option value="Pervari">Pervari</option>
                    <option value="Eruh">Eruh</option>
                  </select>
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Cep Telefonu Doğrulaması (Zorunlu)
                    </label>
                    {phoneVerified && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                        <ShieldCheck className="w-3.5 h-3.5" /> Doğrulandı
                      </span>
                    )}
                  </div>

                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      required
                      disabled={phoneVerified}
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value);
                        if (sentOtp || phoneVerified) resetPhoneVerification();
                      }}
                      placeholder="0532 000 00 00"
                      className="w-full pl-9 pr-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono disabled:opacity-60 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  {!phoneVerified && (
                    <button
                      type="button"
                      onClick={handleSendOtp}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 text-white text-xs font-semibold shrink-0 transition"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {sentOtp ? 'Tekrar' : 'Kod Gönder'}
                    </button>
                  )}
                </div>

                {sentOtp && !phoneVerified && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex gap-2">
                      <input
                        maxLength={6}
                        value={otpInput}
                        onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                        placeholder="6 haneli SMS kodu"
                        className="flex-1 px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono tracking-widest focus:outline-none focus:border-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={handleVerifyOtp}
                        className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0 transition"
                      >
                        Doğrula
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Demo SMS Kodu: <strong className="font-mono text-emerald-600 dark:text-emerald-400">{sentOtp}</strong>
                    </p>
                  </div>
                )}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Şifre
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="En az 6 karakter"
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label="Şifreyi göster/gizle"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Şifre Tekrar
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Şifrenizi tekrar giriniz"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/80 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/25 cursor-pointer">
                  <input
                    type="checkbox"
                    required
                    checked={termsAccepted}
                    onChange={(e) => setTermsAccepted(e.target.checked)}
                    className="mt-0.5 accent-emerald-600 rounded"
                  />
                  <span className="text-[11.5px] leading-relaxed text-amber-950 dark:text-amber-200">
                    <strong>Önemli Bilgilendirme:</strong> Platform her başarılı satış işleminden{' '}
                    <strong>%1 aracılık komisyonu</strong> keser. Satın alma ve ödeme işlemi
                    tamamlandığı takdirde <strong>geri alım ve iptal yoktur</strong>. Okudum,
                    onaylıyorum.
                  </span>
                </label>
              </>
            )}

            <button
              type="submit"
              disabled={
                mode === 'register' &&
                (!termsAccepted || (role === 'URETICI' && !phoneVerified))
              }
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold text-sm flex items-center justify-center gap-2 transition shadow-xs"
            >
              {mode === 'login'
                ? 'Sisteme Giriş Yap'
                : role === 'URETICI' && !phoneVerified
                  ? 'Önce Telefonu Doğrulayın'
                  : !termsAccepted
                    ? 'Şartları Onaylayın'
                    : role === 'URETICI'
                      ? 'Başvuruyu Yönetici Onayına Gönder'
                      : 'Hesap Oluştur ve Giriş Yap'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* Quick Demo Account Chips (Login tab only) */}
          {mode === 'login' && (
            <div className="px-6 pb-5 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <div className="text-[11px] text-slate-400 font-medium text-center">
                Hızlı Giriş (Şifre: <span className="font-mono">123456</span>)
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => fillDemo('yonetici@fistikpro.com')}
                  className="py-1.5 px-2 rounded-lg bg-slate-50 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 transition"
                >
                  Yönetici
                </button>
                <button
                  type="button"
                  onClick={() => fillDemo('alici@fistikpro.com')}
                  className="py-1.5 px-2 rounded-lg bg-slate-50 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 transition"
                >
                  Alıcı
                </button>
                <button
                  type="button"
                  onClick={() => fillDemo('uretici@fistikpro.com')}
                  className="py-1.5 px-2 rounded-lg bg-slate-50 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 transition"
                >
                  Üretici
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

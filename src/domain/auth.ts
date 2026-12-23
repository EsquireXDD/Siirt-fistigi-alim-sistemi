import { createUniqueId } from './dateUtils';
import type { PublicRegisterRole, UserRole } from './types';

export type ApprovalStatus = 'ONAYLANDI' | 'BEKLIYOR' | 'REDDEDILDI';

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  phoneVerified?: boolean;
  tcKimlikNo?: string;
  cksNo?: string;
  orchardRegion?: string;
  deliveryAddress?: string;
  passwordHash: string;
  role: UserRole;
  approvalStatus?: ApprovalStatus;
  createdAt: string;
}

export interface AuthSession {
  userId: string;
  fullName: string;
  email: string;
  phone?: string;
  phoneVerified?: boolean;
  tcKimlikNo?: string;
  cksNo?: string;
  orchardRegion?: string;
  deliveryAddress?: string;
  role: UserRole;
  loggedInAt: string;
}

export interface AuthValidationResult {
  valid: boolean;
  error?: string;
}

export const PUBLIC_REGISTER_ROLES: PublicRegisterRole[] = ['URETICI', 'ALICI'];

/**
 * Deterministic salted hash so passwords are never stored in plaintext in localStorage
 * and works synchronously in both browser and Node/Vitest.
 */
export function hashPassword(password: string): string {
  const salted = `fistikpro_v1::${password}::siirt2026`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < salted.length; i++) {
    const ch = salted.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `h1_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email));
}

export function normalizeTurkishPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('90') && digits.length === 12) return `0${digits.slice(2)}`;
  if (digits.startsWith('5') && digits.length === 10) return `0${digits}`;
  return digits;
}

export function isValidTurkishMobilePhone(phone: string): boolean {
  const normalized = normalizeTurkishPhone(phone);
  return /^05\d{9}$/.test(normalized);
}

export function isValidTcKimlik(tc: string): boolean {
  const digits = tc.replace(/\D/g, '');
  return /^[1-9]\d{10}$/.test(digits);
}

export function isValidCksNo(cks: string): boolean {
  const clean = cks.trim().toUpperCase();
  return /^[A-Z0-9-]{6,24}$/.test(clean);
}

export function generateSmsVerificationCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function getDefaultDemoUsers(): AuthUser[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'USR-ADMIN',
      fullName: 'Sistem Yöneticisi',
      email: 'yonetici@fistikpro.com',
      passwordHash: hashPassword('123456'),
      role: 'YONETICI',
      approvalStatus: 'ONAYLANDI',
      createdAt: now,
    },
    {
      id: 'USR-ALICI',
      fullName: 'Örnek Alıcı',
      email: 'alici@fistikpro.com',
      passwordHash: hashPassword('123456'),
      role: 'ALICI',
      approvalStatus: 'ONAYLANDI',
      createdAt: now,
    },
    {
      id: 'USR-URETICI',
      fullName: 'Hacı Mehmet Aydın',
      email: 'uretici@fistikpro.com',
      phone: '05324185612',
      phoneVerified: true,
      passwordHash: hashPassword('123456'),
      role: 'URETICI',
      approvalStatus: 'ONAYLANDI',
      createdAt: now,
    },
  ];
}

export function validateRegisterInput(
  input: {
    fullName: string;
    email: string;
    phone?: string;
    phoneVerified?: boolean;
    tcKimlikNo?: string;
    cksNo?: string;
    orchardRegion?: string;
    password: string;
    confirmPassword: string;
    role: UserRole;
  },
  existingUsers: AuthUser[]
): AuthValidationResult {
  // Strictly forbid self-registration as YONETICI
  if (input.role === 'YONETICI') {
    return {
      valid: false,
      error: 'Yönetici rolü ile açık kayıt yapılamaz. Yalnızca Üretici veya Alıcı kaydı oluşturulabilir.',
    };
  }

  if (!input.fullName.trim() || input.fullName.trim().length < 3) {
    return { valid: false, error: 'Ad Soyad en az 3 karakter olmalıdır.' };
  }
  if (!isValidEmail(input.email)) {
    return { valid: false, error: 'Geçerli bir e-posta adresi giriniz.' };
  }
  const normalized = normalizeEmail(input.email);
  if (existingUsers.some((u) => normalizeEmail(u.email) === normalized)) {
    return { valid: false, error: 'Bu e-posta adresi ile zaten kayıtlı bir hesap var.' };
  }

  // Mandatory real-producer verification (TC Kimlik + ÇKS + Phone SMS OTP) for URETICI
  if (input.role === 'URETICI') {
    if (!input.tcKimlikNo || !isValidTcKimlik(input.tcKimlikNo)) {
      return {
        valid: false,
        error: 'Gerçek üretici doğrulaması için 11 haneli geçerli T.C. Kimlik No zorunludur.',
      };
    }
    if (!input.cksNo || !isValidCksNo(input.cksNo)) {
      return {
        valid: false,
        error:
          'Gerçek üretici doğrulaması için geçerli bir ÇKS (Çiftçi Kayıt Sistemi) Belge No (en az 6 karakter, örn: CKS-56-2026-1042) zorunludur.',
      };
    }
    if (!input.phone || !isValidTurkishMobilePhone(input.phone)) {
      return {
        valid: false,
        error: 'Üretici kaydı için geçerli bir cep telefonu (05XX XXX XX XX) zorunludur.',
      };
    }
    if (!input.phoneVerified) {
      return {
        valid: false,
        error: 'Üretici kaydını tamamlamak için telefon numaranızı SMS koduyla doğrulamalısınız.',
      };
    }
  }

  if (input.password.length < 6) {
    return { valid: false, error: 'Şifre en az 6 karakter olmalıdır.' };
  }
  if (input.password !== input.confirmPassword) {
    return { valid: false, error: 'Şifreler birbiriyle eşleşmiyor.' };
  }
  return { valid: true };
}

export function createRegisteredUser(input: {
  fullName: string;
  email: string;
  phone?: string;
  phoneVerified?: boolean;
  tcKimlikNo?: string;
  cksNo?: string;
  orchardRegion?: string;
  password: string;
  role: PublicRegisterRole;
}): AuthUser {
  return {
    id: createUniqueId('USR'),
    fullName: input.fullName.trim(),
    email: normalizeEmail(input.email),
    phone: input.phone ? normalizeTurkishPhone(input.phone) : undefined,
    phoneVerified: input.role === 'URETICI' ? Boolean(input.phoneVerified) : undefined,
    tcKimlikNo:
      input.role === 'URETICI' && input.tcKimlikNo
        ? input.tcKimlikNo.replace(/\D/g, '')
        : undefined,
    cksNo:
      input.role === 'URETICI' && input.cksNo ? input.cksNo.trim().toUpperCase() : undefined,
    orchardRegion:
      input.role === 'URETICI' ? input.orchardRegion?.trim() || 'Siirt Merkez' : undefined,
    passwordHash: hashPassword(input.password),
    role: input.role,
    approvalStatus: input.role === 'URETICI' ? 'BEKLIYOR' : 'ONAYLANDI',
    createdAt: new Date().toISOString(),
  };
}

export function authenticateUser(
  email: string,
  password: string,
  users: AuthUser[]
): { ok: boolean; error?: string; session?: AuthSession } {
  if (!isValidEmail(email)) {
    return { ok: false, error: 'Geçerli bir e-posta adresi giriniz.' };
  }
  if (!password) {
    return { ok: false, error: 'Şifre alanı boş bırakılamaz.' };
  }
  const normalized = normalizeEmail(email);
  const found = users.find((u) => normalizeEmail(u.email) === normalized);
  if (!found || found.passwordHash !== hashPassword(password)) {
    return { ok: false, error: 'E-posta adresi veya şifre hatalı.' };
  }
  if (found.role === 'URETICI' && found.approvalStatus === 'BEKLIYOR') {
    return {
      ok: false,
      error:
        'Üretici başvurunuz henüz Yönetici onayını bekliyor. Onaylandıktan sonra giriş yapabilirsiniz.',
    };
  }
  if (found.role === 'URETICI' && found.approvalStatus === 'REDDEDILDI') {
    return {
      ok: false,
      error: 'Üretici başvurunuz Yönetici tarafından reddedilmiştir.',
    };
  }
  return {
    ok: true,
    session: {
      userId: found.id,
      fullName: found.fullName,
      email: found.email,
      phone: found.phone,
      phoneVerified: found.phoneVerified,
      tcKimlikNo: found.tcKimlikNo,
      cksNo: found.cksNo,
      orchardRegion: found.orchardRegion,
      deliveryAddress: found.deliveryAddress,
      role: found.role,
      loggedInAt: new Date().toISOString(),
    },
  };
}

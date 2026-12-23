import { describe, expect, it } from 'vitest';
import {
  authenticateUser,
  createRegisteredUser,
  getDefaultDemoUsers,
  hashPassword,
  isValidTurkishMobilePhone,
  validateRegisterInput,
} from './auth';

describe('Authentication & Registration Domain Logic', () => {
  it('hashes passwords deterministically and never stores plaintext', () => {
    const h1 = hashPassword('gizliSifre123');
    const h2 = hashPassword('gizliSifre123');
    const h3 = hashPassword('farkliSifre');
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
    expect(h1).not.toContain('gizliSifre123');
  });

  it('strictly forbids public self-registration as YONETICI', () => {
    const existing = getDefaultDemoUsers();
    const res = validateRegisterInput(
      {
        fullName: 'Sahte Yönetici',
        email: 'sahte@fistikpro.com',
        password: 'password123',
        confirmPassword: 'password123',
        role: 'YONETICI',
      },
      existing
    );
    expect(res.valid).toBe(false);
    expect(res.error).toContain('Yönetici');
  });

  it('requires valid Turkish mobile phone and SMS verification for URETICI registration', () => {
    const existing = getDefaultDemoUsers();

    // Missing phone -> blocked
    expect(
      validateRegisterInput(
        {
          fullName: 'Ali Çiftçi',
          email: 'ali@fistikpro.com',
          password: 'password123',
          confirmPassword: 'password123',
          role: 'URETICI',
        },
        existing
      ).valid
    ).toBe(false);

    // Valid phone but NOT verified via SMS -> blocked
    expect(
      validateRegisterInput(
        {
          fullName: 'Ali Çiftçi',
          email: 'ali@fistikpro.com',
          phone: '0532 123 45 67',
          phoneVerified: false,
          password: 'password123',
          confirmPassword: 'password123',
          role: 'URETICI',
        },
        existing
      ).valid
    ).toBe(false);

    // Missing TC / ÇKS -> blocked even if phone is verified
    expect(
      validateRegisterInput(
        {
          fullName: 'Ali Çiftçi',
          email: 'ali@fistikpro.com',
          phone: '0532 123 45 67',
          phoneVerified: true,
          password: 'password123',
          confirmPassword: 'password123',
          role: 'URETICI',
        },
        existing
      ).valid
    ).toBe(false);

    // Valid TC + ÇKS + phone AND verified via SMS -> allowed
    expect(
      validateRegisterInput(
        {
          fullName: 'Ali Çiftçi',
          email: 'ali@fistikpro.com',
          tcKimlikNo: '12345678901',
          cksNo: 'CKS-56-2026-1042',
          orchardRegion: 'Tillo (Aydınlar)',
          phone: '0532 123 45 67',
          phoneVerified: true,
          password: 'password123',
          confirmPassword: 'password123',
          role: 'URETICI',
        },
        existing
      ).valid
    ).toBe(true);

    // ALICI does not require phone verification
    expect(
      validateRegisterInput(
        {
          fullName: 'Veli Alıcı',
          email: 'veli@fistikpro.com',
          password: 'password123',
          confirmPassword: 'password123',
          role: 'ALICI',
        },
        existing
      ).valid
    ).toBe(true);

    expect(isValidTurkishMobilePhone('0532 418 56 12')).toBe(true);
    expect(isValidTurkishMobilePhone('+90 532 418 56 12')).toBe(true);
    expect(isValidTurkishMobilePhone('0212 123 45 67')).toBe(false);
  });

  it('registers a new verified URETICI as pending approval and allows login only after manager approval', () => {
    const users = getDefaultDemoUsers();
    const created = createRegisteredUser({
      fullName: 'Mehmet Demir',
      email: 'Mehmet@FistikPro.com',
      phone: '0533 999 88 77',
      phoneVerified: true,
      password: 'sifre2026',
      role: 'URETICI',
    });
    expect(created.approvalStatus).toBe('BEKLIYOR');
    const allUsers = [created, ...users];

    expect(authenticateUser('mehmet@fistikpro.com', 'yanlis', allUsers).ok).toBe(false);
    // Blocked while pending manager approval
    const pendingLogin = authenticateUser('MEHMET@fistikpro.com', 'sifre2026', allUsers);
    expect(pendingLogin.ok).toBe(false);
    expect(pendingLogin.error).toContain('Yönetici onayını bekliyor');

    // Allowed once manager approves
    const approvedUsers = [{ ...created, approvalStatus: 'ONAYLANDI' as const }, ...users];
    const loginRes = authenticateUser('MEHMET@fistikpro.com', 'sifre2026', approvedUsers);
    expect(loginRes.ok).toBe(true);
    expect(loginRes.session?.role).toBe('URETICI');
    expect(loginRes.session?.phoneVerified).toBe(true);
    expect(loginRes.session?.phone).toBe('05339998877');
  });
});

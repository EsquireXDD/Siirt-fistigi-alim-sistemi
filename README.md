# FıstıkPro — Siirt Fıstığı Alıcı ↔ Üretici Aracılık ve Ödeme Platformu

Siirt fıstığı üreticileri ile alıcılarını şeffaf fiyatlarla buluşturan; **Clean Architecture**, **Konfigüre Edilebilir Kural Motoru (Rule Engine)**, **%1 Platform Aracılık Komisyonu** ve **sıfır kayan nokta (floating-point) hatası** prensipleriyle geliştirilmiş uçtan uca aracılık ve ödeme sistemidir.

- **Öğrenci:** Sedat Taha Yalçıner (230304026)
- **Ders / Danışman:** Prof. Dr. Musa ATAŞ

---

## Temel Özellikler

1. **Gerçek Üretici Doğrulaması (4 Katmanlı):** Üretici kayıtlarında 11 haneli T.C. Kimlik No, **ÇKS (Çiftçi Kayıt Sistemi) Belge No**, 6 haneli SMS OTP telefon doğrulaması ve **Yönetici Onayı** zorunludur.
2. **Ana Sayfa & Yıllık Taban Fiyatlar:** Sezonluk (yıllık) en düşük piyasa fiyatları ve aktif üreticilerin kendi belirledikleri satış fiyatları + anlık satılabilir stokları (kg).
3. **Üreticiler & Üretici Profili:** Üreticiler yıllık taban fiyatın altında olmamak şartıyla kendi fiyat ve satış kotalarını (kg) yönetir; alıcılar ve diğer üreticiler tek tıkla satın alım başlatabilir.
4. **Hızlı Alım & Zorunlu Teslimat Adresi:** Her kullanıcı kendi teslimat adresini ekler (adres olmadan satın alım engellenir); her başarılı satıştan tam sayı kuruş hassasiyetiyle **%1 platform komisyonu** kesilir.
5. **Ödemeler, Gizlilik & İptal:** Her alıcı ve üretici yalnızca kendi fiş ve ödemelerini görür; ödemesi tamamlanmamış ürünler üretici tarafından iptal edilebilir (satış kotası otomatik iade edilir).
6. **Alıcı Onaylı İtiraz & Kayıt Altında Sohbet:** Üretici kendi fişine itiraz açar; ilgili alıcı kabul ederse ikisi arasında kayıt altına alınan canlı uzlaşma sohbeti açılır. Yönetici tüm süreçleri ve sohbetleri salt-okunur denetler.

---

## Teknoloji Yığını

- **Frontend:** React 19, TypeScript (strict), Tailwind CSS v4, Lucide Icons, Vite 6
- **İş Mantığı (Domain Layer):** `src/domain/` altında UI'dan tamamen izole tam sayı (Kuruş / Gram / Baz Puan) aritmetiği
- **Test Paketi:** Vitest (41 birim, uç durum, yetkilendirme, eşzamanlılık ve 1.000 senaryoluk fuzzing testi)

---

## Kurulum ve Çalıştırma

```bash
# 1. Bağımlılıkları yükle
npm install

# 2. Geliştirme sunucusunu başlat
npm run dev

# 3. Test paketini çalıştır
npm test

# 4. Production build al
npm run build
```

---

## Demo Giriş Hesapları (Şifre: `123456`)

| Rol | E-posta | Şifre |
| --- | --- | --- |
| **Yönetici** | `yonetici@fistikpro.com` | `123456` |
| **Alıcı** | `alici@fistikpro.com` | `123456` |
| **Üretici** | `uretici@fistikpro.com` | `123456` |

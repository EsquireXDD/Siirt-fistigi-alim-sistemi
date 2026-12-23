import { getLocalTodayDate } from '../domain/dateUtils';
import { tlToKurus } from '../domain/money';
import type {
  AdvanceRecord,
  DailyPriceEntry,
  PaymentTransaction,
  Producer,
  ScaleDelivery,
  StockMovement,
} from '../domain/types';

export const TODAY_DATE = getLocalTodayDate();

export const INITIAL_PRODUCERS: Producer[] = [
  {
    id: 'PRD-001',
    tcKimlikNo: '24851930412',
    fullName: 'Hacı Mehmet Aydın',
    phone: '0532 418 56 12',
    region: 'Tillo (Aydınlar)',
    village: 'Taşbalta Köyü',
    orchardAreaDecares: 145,
    bankName: 'Ziraat Bankası',
    iban: 'TR330001000248519304125001',
    isCooperativeMember: true,
    customPricesKurus: {
      ANA_CITLAK_1: tlToKurus(545),
      IKINCI_KALITE: tlToKurus(465),
      KAVLAK: tlToKurus(435),
      KAPALI_KIRMIZI: tlToKurus(360),
      IC_FISTIK: tlToKurus(1060),
    },
    availableSaleQuotaKg: {
      ANA_CITLAK_1: 1000,
      IKINCI_KALITE: 500,
      KAVLAK: 400,
      KAPALI_KIRMIZI: 300,
      IC_FISTIK: 200,
    },
    createdAt: `${TODAY_DATE}T08:00:00.000Z`,
    notes: 'Organik sertifikalı yüksek rakım Siirt fıstığı bahçesi.',
  },
  {
    id: 'PRD-002',
    tcKimlikNo: '39104827564',
    fullName: 'Zeynep Karataş',
    phone: '0544 729 31 80',
    region: 'Kurtalan',
    village: 'Gözpınar Köyü',
    orchardAreaDecares: 92,
    bankName: 'Halkbank',
    iban: 'TR680001200939104827564001',
    isCooperativeMember: true,
    customPricesKurus: {
      ANA_CITLAK_1: tlToKurus(520),
      IKINCI_KALITE: tlToKurus(450),
      KAVLAK: tlToKurus(420),
      KAPALI_KIRMIZI: tlToKurus(345),
      IC_FISTIK: tlToKurus(1020),
    },
    availableSaleQuotaKg: {
      ANA_CITLAK_1: 600,
      IKINCI_KALITE: 450,
      KAVLAK: 300,
      KAPALI_KIRMIZI: 200,
      IC_FISTIK: 100,
    },
    createdAt: `${TODAY_DATE}T08:00:00.000Z`,
  },
  {
    id: 'PRD-003',
    tcKimlikNo: '51290483718',
    fullName: 'Süleyman Demirhan',
    phone: '0533 604 82 19',
    region: 'Siirt Merkez',
    village: 'Gökçebağ Beldesi',
    orchardAreaDecares: 210,
    bankName: 'Ziraat Bankası',
    iban: 'TR120001000512904837185002',
    isCooperativeMember: false,
    customPricesKurus: {
      ANA_CITLAK_1: tlToKurus(505),
      IKINCI_KALITE: tlToKurus(438),
      KAVLAK: tlToKurus(412),
      KAPALI_KIRMIZI: tlToKurus(332),
      IC_FISTIK: tlToKurus(995),
    },
    availableSaleQuotaKg: {
      ANA_CITLAK_1: 1500,
      IKINCI_KALITE: 800,
      KAVLAK: 1200,
      KAPALI_KIRMIZI: 500,
      IC_FISTIK: 150,
    },
    createdAt: `${TODAY_DATE}T08:00:00.000Z`,
  },
];

// Günlük taban fiyatlar (kantar terminali için aktif referans fiyatlar)
export const INITIAL_PRICES: DailyPriceEntry[] = [
  {
    id: 'PRC-001',
    date: TODAY_DATE,
    effectiveFrom: `${TODAY_DATE}T07:30:00.000Z`,
    gradeCode: 'ANA_CITLAK_1',
    pricePerKgKurus: tlToKurus(495),
    updatedBy: 'Alım Komisyonu',
    reason: 'Yıllık taban piyasa fiyatı',
  },
  {
    id: 'PRC-002',
    date: TODAY_DATE,
    effectiveFrom: `${TODAY_DATE}T07:30:00.000Z`,
    gradeCode: 'IKINCI_KALITE',
    pricePerKgKurus: tlToKurus(430),
    updatedBy: 'Alım Komisyonu',
    reason: 'Yıllık taban piyasa fiyatı',
  },
  {
    id: 'PRC-003',
    date: TODAY_DATE,
    effectiveFrom: `${TODAY_DATE}T07:30:00.000Z`,
    gradeCode: 'KAVLAK',
    pricePerKgKurus: tlToKurus(405),
    updatedBy: 'Alım Komisyonu',
    reason: 'Yıllık taban piyasa fiyatı',
  },
  {
    id: 'PRC-004',
    date: TODAY_DATE,
    effectiveFrom: `${TODAY_DATE}T07:30:00.000Z`,
    gradeCode: 'KAPALI_KIRMIZI',
    pricePerKgKurus: tlToKurus(325),
    updatedBy: 'Alım Komisyonu',
    reason: 'Yıllık taban piyasa fiyatı',
  },
  {
    id: 'PRC-005',
    date: TODAY_DATE,
    effectiveFrom: `${TODAY_DATE}T07:30:00.000Z`,
    gradeCode: 'IC_FISTIK',
    pricePerKgKurus: tlToKurus(980),
    updatedBy: 'Alım Komisyonu',
    reason: 'Yıllık taban piyasa fiyatı',
  },
];

// Önceki tüm satın alım, avans, ödeme ve stok hareketleri temizlendi
export const INITIAL_ADVANCES: AdvanceRecord[] = [];
export const INITIAL_DELIVERIES: ScaleDelivery[] = [];
export const INITIAL_PAYMENTS: PaymentTransaction[] = [];
export const INITIAL_STOCK_MOVEMENTS: StockMovement[] = [];

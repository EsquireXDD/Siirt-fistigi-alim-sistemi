import type { Kurus } from './money';
import type { Producer, QualityInspectionInput, ScaleDelivery } from './types';

export interface ValidationError {
  field: string;
  code: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
}

export function validateTcKimlikNo(tc: string): boolean {
  const cleaned = tc.trim();
  if (!/^[1-9]\d{10}$/.test(cleaned)) return false;
  return true;
}

export function validateTurkishIban(iban: string): boolean {
  const cleaned = iban.replace(/\s+/g, '').toUpperCase();
  return /^TR\d{24}$/.test(cleaned);
}

export function formatIban(iban: string): string {
  const cleaned = iban.replace(/\s+/g, '').toUpperCase();
  return cleaned.replace(/(.{4})/g, '$1 ').trim();
}

export function validateProducerInput(
  input: Omit<Producer, 'id' | 'createdAt'>,
  existingProducers: Producer[],
  editingId?: string
): ValidationResult {
  const errors: ValidationError[] = [];

  if (!input.fullName.trim() || input.fullName.trim().length < 3) {
    errors.push({
      field: 'fullName',
      code: 'INVALID_NAME',
      message: 'Üretici adı soyadı en az 3 karakter olmalıdır.',
    });
  }

  if (!validateTcKimlikNo(input.tcKimlikNo)) {
    errors.push({
      field: 'tcKimlikNo',
      code: 'INVALID_TC',
      message: 'T.C. Kimlik No 11 haneli olmalı ve 0 ile başlamamalıdır.',
    });
  } else {
    const duplicateTc = existingProducers.find(
      (p) => p.tcKimlikNo === input.tcKimlikNo.trim() && p.id !== editingId
    );
    if (duplicateTc) {
      errors.push({
        field: 'tcKimlikNo',
        code: 'DUPLICATE_TC',
        message: `Bu T.C. Kimlik No zaten kayıtlı (${duplicateTc.fullName}).`,
      });
    }
  }

  if (!input.phone.trim() || input.phone.replace(/\D/g, '').length < 10) {
    errors.push({
      field: 'phone',
      code: 'INVALID_PHONE',
      message: 'Geçerli bir telefon numarası giriniz (en az 10 rakam).',
    });
  }

  if (!input.region.trim()) {
    errors.push({
      field: 'region',
      code: 'REQUIRED_REGION',
      message: 'İlçe / Bölge bilgisi zorunludur.',
    });
  }

  if (!Number.isFinite(input.orchardAreaDecares) || input.orchardAreaDecares <= 0) {
    errors.push({
      field: 'orchardAreaDecares',
      code: 'INVALID_AREA',
      message: 'Bahçe alanı 0 dekardan büyük olmalıdır.',
    });
  }

  if (!validateTurkishIban(input.iban)) {
    errors.push({
      field: 'iban',
      code: 'INVALID_IBAN',
      message: 'Geçerli bir TR IBAN giriniz (TR + 24 rakam).',
    });
  }

  return { valid: errors.length === 0, errors };
}

export interface ScaleInputValidationParams {
  receiptNo: string;
  producerId: string;
  grossWeightKg: number;
  tareWeightKg: number;
  inspection: QualityInspectionInput;
  unitPriceKurus: Kurus;
  manualAdvanceOffsetKurus?: Kurus;
  availableAdvanceKurus: Kurus;
  existingReceiptNos: Set<string>;
}

export function validateScaleDeliveryInput(params: ScaleInputValidationParams): ValidationResult {
  const errors: ValidationError[] = [];

  if (!params.receiptNo.trim()) {
    errors.push({
      field: 'receiptNo',
      code: 'REQUIRED_RECEIPT_NO',
      message: 'Fiş numarası boş olamaz.',
    });
  } else if (params.existingReceiptNos.has(params.receiptNo.trim())) {
    errors.push({
      field: 'receiptNo',
      code: 'DUPLICATE_RECEIPT_NO',
      message: `Mükerrer fiş engellendi: ${params.receiptNo} numaralı fiş zaten işlenmiş.`,
    });
  }

  if (!params.producerId) {
    errors.push({
      field: 'producerId',
      code: 'REQUIRED_PRODUCER',
      message: 'Lütfen bir üretici seçiniz.',
    });
  }

  if (!Number.isFinite(params.grossWeightKg) || params.grossWeightKg <= 0) {
    errors.push({
      field: 'grossWeightKg',
      code: 'INVALID_GROSS_WEIGHT',
      message: 'Brüt ağırlık sıfırdan büyük olmalıdır.',
    });
  }

  if (!Number.isFinite(params.tareWeightKg) || params.tareWeightKg < 0) {
    errors.push({
      field: 'tareWeightKg',
      code: 'NEGATIVE_TARE_WEIGHT',
      message: 'Dara ağırlığı negatif olamaz.',
    });
  }

  if (
    Number.isFinite(params.grossWeightKg) &&
    Number.isFinite(params.tareWeightKg) &&
    params.grossWeightKg > 0 &&
    params.tareWeightKg >= params.grossWeightKg
  ) {
    errors.push({
      field: 'tareWeightKg',
      code: 'TARE_EXCEEDS_GROSS',
      message: 'Dara ağırlığı brüt ağırlığa eşit veya büyük olamaz (Net tartım > 0 olmalıdır).',
    });
  }

  const { randimanPercent, citlakPercent, moisturePercent } = params.inspection;
  if (!Number.isFinite(randimanPercent) || randimanPercent < 0 || randimanPercent > 100) {
    errors.push({
      field: 'randimanPercent',
      code: 'INVALID_RANDIMAN',
      message: 'Randıman %0 ile %100 arasında olmalıdır.',
    });
  }

  if (!Number.isFinite(citlakPercent) || citlakPercent < 0 || citlakPercent > 100) {
    errors.push({
      field: 'citlakPercent',
      code: 'INVALID_CITLAK',
      message: 'Çıtlak oranı %0 ile %100 arasında olmalıdır.',
    });
  }

  if (!Number.isFinite(moisturePercent) || moisturePercent < 0 || moisturePercent > 40) {
    errors.push({
      field: 'moisturePercent',
      code: 'INVALID_MOISTURE',
      message: 'Nem oranı %0 ile %40 arasında olmalıdır.',
    });
  }

  if (!Number.isFinite(params.unitPriceKurus) || params.unitPriceKurus <= 0) {
    errors.push({
      field: 'unitPriceKurus',
      code: 'INVALID_UNIT_PRICE',
      message: 'Seçili kalite sınıfı için geçerli günlük alım fiyatı tanımlı değil.',
    });
  }

  if (params.manualAdvanceOffsetKurus !== undefined) {
    if (params.manualAdvanceOffsetKurus < 0) {
      errors.push({
        field: 'manualAdvanceOffsetKurus',
        code: 'NEGATIVE_ADVANCE_OFFSET',
        message: 'Avans kesintisi negatif olamaz.',
      });
    } else if (params.manualAdvanceOffsetKurus > params.availableAdvanceKurus) {
      errors.push({
        field: 'manualAdvanceOffsetKurus',
        code: 'ADVANCE_OFFSET_EXCEEDS_DEBT',
        message: 'Avans kesintisi üreticinin açık avans bakiyesini aşamaz.',
      });
    }
  }

  return { valid: errors.length === 0, errors };
}

export function validatePaymentInput(
  delivery: ScaleDelivery,
  amountKurus: Kurus
): ValidationResult {
  const errors: ValidationError[] = [];
  const remainingKurus = delivery.netPayableKurus - delivery.paidAmountKurus;

  if (!Number.isFinite(amountKurus) || amountKurus <= 0) {
    errors.push({
      field: 'amountKurus',
      code: 'INVALID_PAYMENT_AMOUNT',
      message: 'Ödeme tutarı sıfırdan büyük olmalıdır.',
    });
  } else if (amountKurus > remainingKurus) {
    errors.push({
      field: 'amountKurus',
      code: 'OVERPAYMENT_BLOCKED',
      message: `Fazla ödeme engellendi. Kalan ödenebilir tutar aşılamaz.`,
    });
  }

  if (delivery.status === 'IPTAL') {
    errors.push({
      field: 'deliveryId',
      code: 'CANCELLED_DELIVERY',
      message: 'İptal edilmiş (Storno) alım fişine ödeme yapılamaz.',
    });
  }

  if (delivery.paymentStatus === 'ODEME_ISLEMDE') {
    errors.push({
      field: 'deliveryId',
      code: 'PAYMENT_IN_FLIGHT_LOCKED',
      message: 'Bu fiş için halihazırda devam eden bir EFT/ödeme kilidi var (çift ödeme engellendi).',
    });
  }

  if (delivery.paymentStatus === 'ODENDI') {
    errors.push({
      field: 'deliveryId',
      code: 'ALREADY_PAID',
      message: 'Bu alım fişinin ödemesi zaten tamamen yapılmış.',
    });
  }

  return { valid: errors.length === 0, errors };
}

export function validateStockExit(
  availableKg: number,
  requestedExitKg: number
): ValidationResult {
  const errors: ValidationError[] = [];
  if (!Number.isFinite(requestedExitKg) || requestedExitKg <= 0) {
    errors.push({
      field: 'weightKg',
      code: 'INVALID_WEIGHT',
      message: 'Çıkış miktarı sıfırdan büyük olmalıdır.',
    });
  } else if (requestedExitKg > availableKg) {
    errors.push({
      field: 'weightKg',
      code: 'INSUFFICIENT_STOCK',
      message: `Yetersiz stok! Mevcut stok: ${availableKg.toFixed(2)} kg.`,
    });
  }
  return { valid: errors.length === 0, errors };
}

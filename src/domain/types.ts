import type { Kurus, RoundingMode } from './money';

export type QualityGradeCode =
  | 'ANA_CITLAK_1'
  | 'IKINCI_KALITE'
  | 'KAVLAK'
  | 'KAPALI_KIRMIZI'
  | 'IC_FISTIK';

export interface QualityGradeMeta {
  code: QualityGradeCode;
  label: string;
  shortLabel: string;
  description: string;
  minRandiman: number;
  minCitlak: number;
  maxMoisture: number;
  colorClass: string;
  badgeBgClass: string;
  chartColor: string;
}

export const QUALITY_GRADES: Record<QualityGradeCode, QualityGradeMeta> = {
  ANA_CITLAK_1: {
    code: 'ANA_CITLAK_1',
    label: '1. Kalite Ana Çıtlak',
    shortLabel: 'Ana Çıtlak',
    description: 'Yüksek randıman (≥%46), doğal çıtlak ≥%85, iri tane Siirt fıstığı',
    minRandiman: 46,
    minCitlak: 85,
    maxMoisture: 6.5,
    colorClass: 'text-emerald-700 dark:text-emerald-300',
    badgeBgClass: 'bg-emerald-100 dark:bg-emerald-500/20 border-emerald-200 dark:border-emerald-500/30',
    chartColor: '#10B981',
  },
  IKINCI_KALITE: {
    code: 'IKINCI_KALITE',
    label: '2. Kalite Standart',
    shortLabel: '2. Kalite',
    description: 'Orta-iyi randıman (%40-%45), çıtlak oranı %65-%84 arası',
    minRandiman: 40,
    minCitlak: 65,
    maxMoisture: 7.5,
    colorClass: 'text-teal-700 dark:text-teal-300',
    badgeBgClass: 'bg-teal-100 dark:bg-teal-500/20 border-teal-200 dark:border-teal-500/30',
    chartColor: '#14B8A6',
  },
  KAVLAK: {
    code: 'KAVLAK',
    label: 'Kavlak (Kabuklu)',
    shortLabel: 'Kavlak',
    description: 'Kırmızı kabuğu soyulmuş, işlenmeye hazır kavlak Siirt fıstığı',
    minRandiman: 42,
    minCitlak: 50,
    maxMoisture: 7.0,
    colorClass: 'text-amber-700 dark:text-amber-300',
    badgeBgClass: 'bg-amber-100 dark:bg-amber-500/20 border-amber-200 dark:border-amber-500/30',
    chartColor: '#F59E0B',
  },
  KAPALI_KIRMIZI: {
    code: 'KAPALI_KIRMIZI',
    label: 'Kapalı / Kırmızı',
    shortLabel: 'Kapalı',
    description: 'Çıtlak oranı düşük (<%50), kırım ve iç işlemeye uygun parti',
    minRandiman: 32,
    minCitlak: 0,
    maxMoisture: 9.0,
    colorClass: 'text-orange-700 dark:text-orange-300',
    badgeBgClass: 'bg-orange-100 dark:bg-orange-500/20 border-orange-200 dark:border-orange-500/30',
    chartColor: '#F97316',
  },
  IC_FISTIK: {
    code: 'IC_FISTIK',
    label: 'Boz / İç Fıstık',
    shortLabel: 'İç Fıstık',
    description: 'Kabuksuz ayıklanmış baklavalık/pastacılık saf iç fıstık',
    minRandiman: 90,
    minCitlak: 0,
    maxMoisture: 5.5,
    colorClass: 'text-lime-700 dark:text-lime-300',
    badgeBgClass: 'bg-lime-100 dark:bg-lime-500/20 border-lime-200 dark:border-lime-500/30',
    chartColor: '#84CC16',
  },
};

export const QUALITY_GRADE_LIST: QualityGradeMeta[] = Object.values(QUALITY_GRADES);

export type CaliberSize = 'JUMBO' | 'IRI' | 'ORTA' | 'INCE';

export interface Producer {
  id: string;
  tcKimlikNo: string;
  fullName: string;
  phone: string;
  region: string; // Örn: Tillo, Aydınlar, Kurtalan, Şirvan, Merkez
  village: string;
  orchardAreaDecares: number;
  bankName: string;
  iban: string;
  isCooperativeMember: boolean;
  customPricesKurus?: Partial<Record<QualityGradeCode, Kurus>>;
  availableSaleQuotaKg?: Partial<Record<QualityGradeCode, number>>;
  createdAt: string;
  notes?: string;
}

export interface DailyPriceEntry {
  id: string;
  date: string; // YYYY-MM-DD
  effectiveFrom: string; // ISO datetime
  gradeCode: QualityGradeCode;
  pricePerKgKurus: Kurus;
  updatedBy: string;
  reason: string;
}

export type AdvanceType = 'NAKIT' | 'GUBRE' | 'ILAC' | 'MAZOT' | 'DIGER';
export type AdvanceStatus = 'ACIK' | 'KISMI_MAHSUP' | 'KAPANDI';

export interface AdvanceRecord {
  id: string;
  producerId: string;
  type: AdvanceType;
  description: string;
  amountKurus: Kurus;
  remainingKurus: Kurus;
  issuedAt: string; // ISO datetime
  status: AdvanceStatus;
}

export interface QualityInspectionInput {
  randimanPercent: number;
  citlakPercent: number;
  moisturePercent: number;
  caliber: CaliberSize;
  isShelledInner?: boolean; // İç fıstık ise
  isKavlak?: boolean;
}

export interface QualityInspection extends QualityInspectionInput {
  suggestedGrade: QualityGradeCode;
  assignedGrade: QualityGradeCode;
  moistureExcessPercent: number;
  fireDeductionPercent: number;
}

export interface DeductionBreakdown {
  fireWeightKg: number;
  fireDeductionKurus: Kurus;
  stopajRateBps: number;
  stopajKurus: Kurus;
  borsaRateBps: number;
  borsaKurus: Kurus;
  bagkurRateBps: number;
  bagkurKurus: Kurus;
  platformCommissionRateBps?: number;
  platformCommissionKurus?: Kurus;
  totalStatutoryDeductionsKurus: Kurus;
}

export interface AdvanceAllocation {
  advanceId: string;
  allocatedKurus: Kurus;
}

export type PaymentStatus = 'BEKLIYOR' | 'ODEME_ISLEMDE' | 'KISMI_ODENDI' | 'ODENDI';
export type PaymentMethod = 'HAVALE_EFT' | 'NAKIT' | 'CEK';
export type DeliveryRecordStatus = 'AKTIF' | 'IPTAL';

export type UserRole = 'YONETICI' | 'ALICI' | 'URETICI';
export type PublicRegisterRole = 'ALICI' | 'URETICI';

export interface RolePermissions {
  label: string;
  canWeigh: boolean;
  canCancelDelivery: boolean;
  canManagePrices: boolean;
  canManageRules: boolean;
  canRecordPayment: boolean;
  canIssueAdvance: boolean;
  canManageStock: boolean;
  canEditProducerBank: boolean;
}

export const ROLE_PERMISSIONS: Record<UserRole, RolePermissions> = {
  YONETICI: {
    label: 'Yönetici',
    canWeigh: true,
    canCancelDelivery: true,
    canManagePrices: true,
    canManageRules: true,
    canRecordPayment: true,
    canIssueAdvance: true,
    canManageStock: true,
    canEditProducerBank: true,
  },
  ALICI: {
    label: 'Alıcı',
    canWeigh: true,
    canCancelDelivery: false,
    canManagePrices: false,
    canManageRules: false,
    canRecordPayment: true,
    canIssueAdvance: true,
    canManageStock: true,
    canEditProducerBank: false,
  },
  URETICI: {
    label: 'Üretici',
    canWeigh: true,
    canCancelDelivery: true,
    canManagePrices: false,
    canManageRules: false,
    canRecordPayment: true,
    canIssueAdvance: false,
    canManageStock: false,
    canEditProducerBank: false,
  },
};

export type AuditLogEntryAction =
  | 'DELIVERY_CREATED'
  | 'DELIVERY_CANCELLED_STORNO'
  | 'MANUAL_WEIGHT_OVERRIDE'
  | 'PRODUCER_IBAN_CHANGED'
  | 'PRICE_PUBLISHED'
  | 'PAYMENT_RECORDED'
  | 'ADVANCE_ISSUED'
  | 'STOCK_MOVEMENT'
  | 'CONCURRENCY_BLOCKED'
  | 'IDEMPOTENCY_REPLAY'
  | 'RULES_UPDATED'
  | 'BACKUP_RESTORED'
  | 'DISPUTE_CREATED'
  | 'DISPUTE_RESOLVED'
  | 'DISPUTE_MESSAGE_SENT'
  | 'PRODUCER_PRICE_UPDATED';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorRole: UserRole;
  action: AuditLogEntryAction;
  targetId: string;
  summary: string;
}

export type DisputeCategory =
  | 'FIYAT_ITIRAZI'
  | 'KALITE_RANDIMAN'
  | 'TARTIM_FIRE'
  | 'AVANS_KESINTI'
  | 'DIGER';

export type DisputeStatus = 'ACIK' | 'INCELENIYOR' | 'ONAYLANDI' | 'REDDEDILDI';

export interface DisputeChatMessage {
  id: string;
  senderRole: 'URETICI' | 'ALICI';
  senderName: string;
  senderEmail: string;
  text: string;
  sentAt: string;
}

export interface DisputeRecord {
  id: string;
  receiptNo?: string;
  producerName: string;
  createdByEmail: string;
  targetBuyerName?: string;
  targetBuyerEmail?: string;
  category: DisputeCategory;
  requestedUnitPriceTl?: number;
  description: string;
  status: DisputeStatus;
  createdAt: string;
  resolutionNote?: string;
  resolvedAt?: string;
  resolvedBy?: string;
  messages?: DisputeChatMessage[];
}

export interface ScaleDelivery {
  id: string;
  receiptNo: string;
  batchNo: string;
  producerId: string;
  buyerName?: string;
  buyerEmail?: string;
  deliveryDate: string; // YYYY-MM-DD
  weighedAt: string; // ISO datetime
  grossWeightKg: number;
  tareWeightKg: number;
  netWeightKg: number;
  effectivePayableWeightKg: number;
  inspection: QualityInspection;
  unitPriceKurus: Kurus;
  priceEntryId: string;
  grossAmountKurus: Kurus;
  deductions: DeductionBreakdown;
  advanceOffsetKurus: Kurus;
  advanceAllocations: AdvanceAllocation[];
  netPayableKurus: Kurus;
  paidAmountKurus: Kurus;
  paymentStatus: PaymentStatus;
  warehouseZone: string;
  notes?: string;
  status?: DeliveryRecordStatus;
  cancelledAt?: string;
  cancelReason?: string;
  cancelledBy?: string;
  idempotencyKey?: string;
  manualWeightOverride?: boolean;
}

export interface PaymentTransaction {
  id: string;
  deliveryId: string;
  receiptNo: string;
  producerId: string;
  amountKurus: Kurus;
  method: PaymentMethod;
  referenceNo: string;
  paidAt: string;
  notes?: string;
}

export type StockMovementType = 'GIRIS' | 'CIKIS' | 'FIRE_DUZELTME';

export interface StockMovement {
  id: string;
  gradeCode: QualityGradeCode;
  type: StockMovementType;
  weightKg: number;
  referenceId: string;
  warehouseZone: string;
  timestamp: string;
  note: string;
}

/**
 * Configurable Rule Engine Settings (Zero-Assumption Policy)
 */
export type PricingPolicy = 'AT_WEIGHING_TIME' | 'END_OF_DAY_FINAL';
export type AdvanceOffsetPolicy = 'FIFO_FULL_UP_TO_NET' | 'PROPORTIONAL_CAP_PERCENT' | 'MANUAL_ONLY';
export type FireDeductionMode = 'DEDUCT_FROM_WEIGHT' | 'DEDUCT_FROM_AMOUNT';

export interface SystemRules {
  pricingPolicy: PricingPolicy;
  advanceOffsetPolicy: AdvanceOffsetPolicy;
  advanceMaxCapPercent: number; // Used when PROPORTIONAL_CAP_PERCENT (e.g. 50)
  stopajRateBps: number; // Default 200 (2.00%)
  cooperativeStopajRateBps: number; // Default 100 (1.00%) for coop members
  borsaTescilRateBps: number; // Default 20 (0.20%)
  bagkurKesintiRateBps: number; // Default 0 (0.00%)
  platformCommissionRateBps: number; // Default 100 (1.00%) platform brokerage commission
  moistureThresholdPercent: number; // Default 6.0%
  moistureFireMultiplier: number; // Default 1.5x per 1% excess moisture
  fireDeductionMode: FireDeductionMode;
  roundingMode: RoundingMode;
  warehouseCapacityKg: number; // Default 100_000 kg (100 Ton)
  grade1MinRandiman: number; // Default 46
  grade1MinCitlak: number; // Default 85
  grade2MinRandiman: number; // Default 40
  grade2MinCitlak: number; // Default 65
  requireTodayPriceApproval: boolean; // Block weighing if today's price is not published
  requireDigitalScale: boolean; // Require digital scale read; manual entry needs PIN + log
  managerPin: string; // PIN for manual scale override (default '1234')
}

export const DEFAULT_SYSTEM_RULES: SystemRules = {
  pricingPolicy: 'AT_WEIGHING_TIME',
  advanceOffsetPolicy: 'FIFO_FULL_UP_TO_NET',
  advanceMaxCapPercent: 50,
  stopajRateBps: 200,
  cooperativeStopajRateBps: 100,
  borsaTescilRateBps: 20,
  bagkurKesintiRateBps: 0,
  platformCommissionRateBps: 100,
  moistureThresholdPercent: 6.0,
  moistureFireMultiplier: 1.5,
  fireDeductionMode: 'DEDUCT_FROM_WEIGHT',
  roundingMode: 'HALF_UP',
  warehouseCapacityKg: 100000,
  grade1MinRandiman: 46,
  grade1MinCitlak: 85,
  grade2MinRandiman: 40,
  grade2MinCitlak: 65,
  requireTodayPriceApproval: false,
  requireDigitalScale: false,
  managerPin: '1234',
};

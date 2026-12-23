import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  INITIAL_ADVANCES,
  INITIAL_DELIVERIES,
  INITIAL_PAYMENTS,
  INITIAL_PRICES,
  INITIAL_PRODUCERS,
  INITIAL_STOCK_MOVEMENTS,
} from '../data/mockData';
import {
  authenticateUser,
  createRegisteredUser,
  getDefaultDemoUsers,
  normalizeTurkishPhone,
  validateRegisterInput,
  type AuthSession,
  type AuthUser,
} from '../domain/auth';
import { buildDeliveryStorno, executeAtomicStockExit } from '../domain/concurrency';
import { createUniqueId, getLocalTodayDate } from '../domain/dateUtils';
import { clampNonNegative, gramsToKg, kgToGrams, type Kurus } from '../domain/money';
import {
  calculateDeliverySettlement,
  computeWarehouseStock,
  derivePaymentStatus,
  generateNextReceiptNo,
  recalculateSameDayDeliveriesIfNeeded,
  resolveApplicablePrice,
} from '../domain/ruleEngine';
import {
  DEFAULT_SYSTEM_RULES,
  QUALITY_GRADE_LIST,
  ROLE_PERMISSIONS,
  type AdvanceRecord,
  type AdvanceType,
  type AuditLogEntry,
  type DailyPriceEntry,
  type DisputeCategory,
  type DisputeChatMessage,
  type DisputeRecord,
  type PaymentMethod,
  type PaymentTransaction,
  type Producer,
  type PublicRegisterRole,
  type QualityGradeCode,
  type QualityInspectionInput,
  type RolePermissions,
  type ScaleDelivery,
  type StockMovement,
  type SystemRules,
  type UserRole,
} from '../domain/types';
import {
  validatePaymentInput,
  validateProducerInput,
  validateScaleDeliveryInput,
} from '../domain/validators';

export type ToastKind = 'success' | 'error' | 'info' | 'warning';

export interface ToastMessage {
  id: string;
  kind: ToastKind;
  title: string;
  description?: string;
}

export type ActiveTab =
  | 'home'
  | 'pos'
  | 'producers'
  | 'profile'
  | 'deliveries'
  | 'prices'
  | 'payments'
  | 'disputes'
  | 'rules';

const DEFAULT_STOCK_VERSIONS: Record<QualityGradeCode, number> = {
  ANA_CITLAK_1: 1,
  IKINCI_KALITE: 1,
  KAVLAK: 1,
  KAPALI_KIRMIZI: 1,
  IC_FISTIK: 1,
};

interface PersistedState {
  producers: Producer[];
  prices: DailyPriceEntry[];
  advances: AdvanceRecord[];
  deliveries: ScaleDelivery[];
  payments: PaymentTransaction[];
  stockMovements: StockMovement[];
  stockVersions: Record<QualityGradeCode, number>;
  processedIdempotencyKeys: string[];
  auditLogs: AuditLogEntry[];
  disputes: DisputeRecord[];
  rules: SystemRules;
}

const STORAGE_KEY = 'fistikpro_siirt_v3_clean_state';
const AUTH_USERS_KEY = 'fistikpro_auth_users_v2';
const LEGACY_AUTH_SESSION_KEY = 'fistikpro_auth_session_v2';

function loadAuthUsers(): AuthUser[] {
  try {
    localStorage.removeItem(LEGACY_AUTH_SESSION_KEY);
    const raw = localStorage.getItem(AUTH_USERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return getDefaultDemoUsers();
}

function buildCleanState(): PersistedState {
  return {
    producers: INITIAL_PRODUCERS,
    prices: INITIAL_PRICES,
    advances: INITIAL_ADVANCES,
    deliveries: INITIAL_DELIVERIES,
    payments: INITIAL_PAYMENTS,
    stockMovements: INITIAL_STOCK_MOVEMENTS,
    stockVersions: { ...DEFAULT_STOCK_VERSIONS },
    processedIdempotencyKeys: [],
    auditLogs: [],
    disputes: [],
    rules: { ...DEFAULT_SYSTEM_RULES },
  };
}

function ensureTodayPrices(prices: DailyPriceEntry[]): DailyPriceEntry[] {
  const today = getLocalTodayDate();
  const next = [...prices];
  for (const grade of QUALITY_GRADE_LIST) {
    const hasToday = next.some((p) => p.gradeCode === grade.code && p.date === today);
    if (hasToday) continue;

    const latestForGrade = next
      .filter((p) => p.gradeCode === grade.code)
      .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
      .pop();

    const fallback =
      latestForGrade ?? INITIAL_PRICES.find((p) => p.gradeCode === grade.code);

    if (fallback) {
      next.push({
        ...fallback,
        id: createUniqueId('PRC'),
        date: today,
        effectiveFrom: `${today}T08:00:00.000Z`,
        reason: 'Önceki gün taban fiyatından otomatik devir',
      });
    }
  }
  return next;
}

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (parsed.producers && parsed.deliveries && parsed.prices && parsed.rules) {
        return {
          producers: parsed.producers,
          prices: ensureTodayPrices(parsed.prices),
          advances: parsed.advances ?? INITIAL_ADVANCES,
          deliveries: parsed.deliveries,
          payments: parsed.payments ?? INITIAL_PAYMENTS,
          stockMovements: parsed.stockMovements ?? INITIAL_STOCK_MOVEMENTS,
          stockVersions: { ...DEFAULT_STOCK_VERSIONS, ...(parsed.stockVersions ?? {}) },
          processedIdempotencyKeys: parsed.processedIdempotencyKeys ?? [],
          auditLogs: parsed.auditLogs ?? [],
          disputes: Array.isArray(parsed.disputes) ? parsed.disputes : [],
          rules: { ...DEFAULT_SYSTEM_RULES, ...parsed.rules },
        };
      }
    }
  } catch {
    // ignore corrupted local storage
  }
  return buildCleanState();
}

export interface CreateDeliveryInput {
  receiptNo?: string;
  batchNo: string;
  producerId: string;
  grossWeightKg: number;
  tareWeightKg: number;
  inspectionInput: QualityInspectionInput;
  assignedGrade?: QualityGradeCode;
  manualAdvanceOffsetKurus?: Kurus;
  warehouseZone: string;
  notes?: string;
  idempotencyKey?: string;
  manualWeightOverride?: boolean;
}

interface ActionResult<T = void> {
  ok: boolean;
  error?: string;
  data?: T;
}

interface AppContextValue {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  darkMode: boolean;
  toggleDarkMode: () => void;
  currentRole: UserRole;
  setCurrentRole: (role: UserRole) => void;
  permissions: RolePermissions;
  currentUser: AuthSession | null;
  linkedProducer: Producer | null;
  login: (email: string, password: string) => ActionResult<AuthSession>;
  register: (input: {
    fullName: string;
    email: string;
    phone?: string;
    phoneVerified?: boolean;
    tcKimlikNo?: string;
    cksNo?: string;
    orchardRegion?: string;
    password: string;
    confirmPassword: string;
    role: PublicRegisterRole;
  }) => ActionResult<AuthSession>;
  logout: () => void;
  updateCurrentUserAddress: (address: string) => ActionResult;
  pendingProducerUsers: AuthUser[];
  approveProducerRegistration: (userId: string) => ActionResult;
  rejectProducerRegistration: (userId: string) => ActionResult;

  producers: Producer[];
  prices: DailyPriceEntry[];
  advances: AdvanceRecord[];
  deliveries: ScaleDelivery[];
  payments: PaymentTransaction[];
  stockMovements: StockMovement[];
  stockVersions: Record<QualityGradeCode, number>;
  auditLogs: AuditLogEntry[];
  disputes: DisputeRecord[];
  rules: SystemRules;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  pushToast: (kind: ToastKind, title: string, description?: string) => void;
  selectedReceiptDelivery: ScaleDelivery | null;
  setSelectedReceiptDelivery: (d: ScaleDelivery | null) => void;
  preselectedPosProducerId: string | null;
  openPosForProducer: (producerId: string) => void;
  clearPreselectedPosProducer: () => void;

  // Domain actions
  addProducer: (input: Omit<Producer, 'id' | 'createdAt'>) => ActionResult<Producer>;
  updateProducer: (id: string, input: Omit<Producer, 'id' | 'createdAt'>) => ActionResult<Producer>;
  publishDailyPrice: (
    gradeCode: QualityGradeCode,
    pricePerKgKurus: Kurus,
    reason: string,
    updatedBy?: string
  ) => ActionResult<DailyPriceEntry>;
  issueAdvance: (input: {
    producerId: string;
    type: AdvanceType;
    description: string;
    amountKurus: Kurus;
  }) => ActionResult<AdvanceRecord>;
  recordScaleDelivery: (input: CreateDeliveryInput) => ActionResult<ScaleDelivery>;
  cancelDeliveryStorno: (deliveryId: string, reason: string) => ActionResult<ScaleDelivery>;
  recordPayment: (input: {
    deliveryId: string;
    amountKurus: Kurus;
    method: PaymentMethod;
    referenceNo: string;
    notes?: string;
    idempotencyKey?: string;
  }) => ActionResult<PaymentTransaction>;
  recordStockMovement: (input: {
    gradeCode: QualityGradeCode;
    type: 'GIRIS' | 'CIKIS' | 'FIRE_DUZELTME';
    weightKg: number;
    referenceId: string;
    warehouseZone: string;
    note: string;
    expectedVersion?: number;
  }) => ActionResult<StockMovement>;
  createDispute: (input: {
    category: DisputeCategory;
    receiptNo?: string;
    requestedUnitPriceTl?: number;
    description: string;
  }) => ActionResult<DisputeRecord>;
  resolveDispute: (
    disputeId: string,
    status: 'INCELENIYOR' | 'ONAYLANDI' | 'REDDEDILDI',
    resolutionNote: string
  ) => ActionResult<DisputeRecord>;
  sendDisputeMessage: (disputeId: string, text: string) => ActionResult<DisputeChatMessage>;
  updateRules: (patch: Partial<SystemRules>) => void;
  exportBackupJson: () => string;
  importBackupJson: (rawJson: string) => ActionResult;
  resetDemoData: () => void;
  getCurrentPriceForGrade: (gradeCode: QualityGradeCode) => DailyPriceEntry | null;
  getEffectivePriceForProducer: (
    gradeCode: QualityGradeCode,
    producerId?: string
  ) => {
    pricePerKgKurus: Kurus;
    floorPriceKurus: Kurus;
    isProducerCustom: boolean;
    priceEntryId: string;
  } | null;
  setProducerCustomPrice: (
    producerId: string,
    gradeCode: QualityGradeCode,
    pricePerKgKurus: Kurus
  ) => ActionResult;
  setProducerCustomPricesBatch: (
    producerId: string,
    pricesByGrade: Partial<Record<QualityGradeCode, Kurus>>,
    quotasByGrade?: Partial<Record<QualityGradeCode, number>>
  ) => ActionResult;
}

const AppContext = createContext<AppContextValue | null>(null);

function findProducerForSession(
  session: AuthSession | null,
  producers: Producer[]
): Producer | null {
  if (!session) return null;
  const sessionPhone = session.phone ? normalizeTurkishPhone(session.phone) : '';
  const sessionName = session.fullName.trim().toLocaleLowerCase('tr-TR');
  return (
    producers.find((p) => {
      if (sessionPhone && normalizeTurkishPhone(p.phone) === sessionPhone) return true;
      return p.fullName.trim().toLocaleLowerCase('tr-TR') === sessionName;
    }) ?? null
  );
}

function makeAudit(
  actorRole: UserRole,
  action: AuditLogEntry['action'],
  targetId: string,
  summary: string
): AuditLogEntry {
  return {
    id: createUniqueId('AUD'),
    timestamp: new Date().toISOString(),
    actorRole,
    action,
    targetId,
    summary,
  };
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PersistedState>(loadInitialState);
  const [authUsers, setAuthUsers] = useState<AuthUser[]>(loadAuthUsers);
  const [currentUser, setCurrentUser] = useState<AuthSession | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [currentRole, setCurrentRole] = useState<UserRole>('YONETICI');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [selectedReceiptDelivery, setSelectedReceiptDelivery] = useState<ScaleDelivery | null>(
    null
  );
  const [preselectedPosProducerId, setPreselectedPosProducerId] = useState<string | null>(null);
  const openPosForProducer = useCallback((producerId: string) => {
    setPreselectedPosProducerId(producerId);
    setActiveTab('pos');
  }, []);
  const clearPreselectedPosProducer = useCallback(() => {
    setPreselectedPosProducerId(null);
  }, []);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('fistikpro_theme');
      if (saved) return saved === 'dark';
    } catch {
      // ignore
    }
    return false;
  });

  const permissions = ROLE_PERMISSIONS[currentRole];
  const linkedProducer = useMemo(
    () => findProducerForSession(currentUser, state.producers),
    [currentUser, state.producers]
  );

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('fistikpro_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore
    }
  }, [state]);

  useEffect(() => {
    try {
      localStorage.setItem(AUTH_USERS_KEY, JSON.stringify(authUsers));
    } catch {
      // ignore
    }
  }, [authUsers]);

  // Multi-tab real-time synchronization (detects concurrent edits from other open browser tabs)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          const synced = JSON.parse(e.newValue) as PersistedState;
          setState(synced);
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((kind: ToastKind, title: string, description?: string) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, kind, title, description }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const toggleDarkMode = useCallback(() => setDarkMode((v) => !v), []);

  const login = useCallback(
    (email: string, password: string): ActionResult<AuthSession> => {
      const res = authenticateUser(email, password, authUsers);
      if (!res.ok || !res.session) {
        return { ok: false, error: res.error };
      }
      setCurrentUser(res.session);
      setCurrentRole(res.session.role);
      setActiveTab('home');
      pushToast('success', 'Hoş Geldiniz', `${res.session.fullName} olarak giriş yapıldı.`);
      return { ok: true, data: res.session };
    },
    [authUsers, pushToast]
  );

  const register = useCallback(
    (input: {
      fullName: string;
      email: string;
      phone?: string;
      phoneVerified?: boolean;
      tcKimlikNo?: string;
      cksNo?: string;
      orchardRegion?: string;
      password: string;
      confirmPassword: string;
      role: PublicRegisterRole;
    }): ActionResult<AuthSession> => {
      const check = validateRegisterInput(input, authUsers);
      if (!check.valid) {
        return { ok: false, error: check.error };
      }
      const newUser = createRegisteredUser(input);
      setAuthUsers((prev) => [newUser, ...prev]);

      // Newly registered URETICI accounts must wait for Manager approval before logging in
      if (newUser.role === 'URETICI') {
        pushToast(
          'info',
          'Yönetici Onayına Gönderildi',
          `${newUser.fullName} başvurunuz alındı. Yönetici onayladıktan sonra giriş yapabilirsiniz.`
        );
        return { ok: true };
      }

      const session: AuthSession = {
        userId: newUser.id,
        fullName: newUser.fullName,
        email: newUser.email,
        phone: newUser.phone,
        phoneVerified: newUser.phoneVerified,
        role: newUser.role,
        loggedInAt: new Date().toISOString(),
      };

      setCurrentUser(session);
      setCurrentRole(session.role);
      pushToast('success', 'Hesap Oluşturuldu', `${newUser.fullName} kaydı tamamlandı.`);
      return { ok: true, data: session };
    },
    [authUsers, pushToast]
  );

  const pendingProducerUsers = useMemo(
    () => authUsers.filter((u) => u.role === 'URETICI' && u.approvalStatus === 'BEKLIYOR'),
    [authUsers]
  );

  const approveProducerRegistration = useCallback(
    (userId: string): ActionResult => {
      if (currentRole !== 'YONETICI') {
        const msg = 'Üretici kayıtlarını yalnızca Yönetici onaylayabilir.';
        pushToast('error', 'Yetki Engeli (RBAC)', msg);
        return { ok: false, error: msg };
      }
      const target = authUsers.find((u) => u.id === userId && u.role === 'URETICI');
      if (!target) {
        return { ok: false, error: 'Üretici başvurusu bulunamadı.' };
      }

      setAuthUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, approvalStatus: 'ONAYLANDI' } : u))
      );

      // Provision Producer profile upon approval
      const pseudoSession: AuthSession = {
        userId: target.id,
        fullName: target.fullName,
        email: target.email,
        phone: target.phone,
        phoneVerified: target.phoneVerified,
        role: target.role,
        loggedInAt: new Date().toISOString(),
      };
      setState((prev) => {
        const alreadyExists = Boolean(findProducerForSession(pseudoSession, prev.producers));
        if (alreadyExists) return prev;
        const autoProducer: Producer = {
          id: createUniqueId('PRD'),
          tcKimlikNo:
            target.tcKimlikNo ?? String(10000000000 + Math.floor(Math.random() * 89999999999)),
          fullName: target.fullName,
          phone: target.phone ?? '05300000000',
          region: target.orchardRegion ?? 'Siirt Merkez',
          village: target.cksNo ? `ÇKS: ${target.cksNo}` : 'Merkez',
          orchardAreaDecares: 50,
          bankName: 'Ziraat Bankası',
          iban: 'TR000001000000000000000000',
          isCooperativeMember: true,
          createdAt: target.createdAt,
          notes: target.cksNo
            ? `ÇKS (${target.cksNo}) ve T.C. doğrulamalı onaylanmış üretici.`
            : 'Yönetici tarafından onaylanan üretici hesabı.',
        };
        return { ...prev, producers: [autoProducer, ...prev.producers] };
      });

      pushToast(
        'success',
        'Üretici Onaylandı',
        `${target.fullName} onaylandı. Artık giriş yapıp ürün ekleyebilir.`
      );
      return { ok: true };
    },
    [currentRole, authUsers, pushToast]
  );

  const rejectProducerRegistration = useCallback(
    (userId: string): ActionResult => {
      if (currentRole !== 'YONETICI') {
        const msg = 'Üretici başvurularını yalnızca Yönetici reddedebilir.';
        pushToast('error', 'Yetki Engeli (RBAC)', msg);
        return { ok: false, error: msg };
      }
      const target = authUsers.find((u) => u.id === userId && u.role === 'URETICI');
      if (!target) {
        return { ok: false, error: 'Üretici başvurusu bulunamadı.' };
      }
      setAuthUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, approvalStatus: 'REDDEDILDI' } : u))
      );
      pushToast('warning', 'Başvuru Reddedildi', `${target.fullName} üretici başvurusu reddedildi.`);
      return { ok: true };
    },
    [currentRole, authUsers, pushToast]
  );

  const logout = useCallback(() => {
    setCurrentUser(null);
    setActiveTab('home');
    pushToast('info', 'Oturum Kapatıldı', 'Güvenli çıkış yapıldı.');
  }, [pushToast]);

  const updateCurrentUserAddress = useCallback(
    (address: string): ActionResult => {
      if (!currentUser) {
        return { ok: false, error: 'Önce giriş yapmalısınız.' };
      }
      const clean = address.trim();
      if (clean.length < 10) {
        const msg = 'Lütfen en az 10 karakterlik geçerli bir teslimat adresi giriniz.';
        pushToast('error', 'Eksik Adres', msg);
        return { ok: false, error: msg };
      }
      setAuthUsers((prev) =>
        prev.map((u) => (u.id === currentUser.userId ? { ...u, deliveryAddress: clean } : u))
      );
      setCurrentUser((prev) => (prev ? { ...prev, deliveryAddress: clean } : null));
      pushToast('success', 'Teslimat Adresi Kaydedildi', clean);
      return { ok: true };
    },
    [currentUser, pushToast]
  );

  const getCurrentPriceForGrade = useCallback(
    (gradeCode: QualityGradeCode) => {
      return resolveApplicablePrice(
        gradeCode,
        getLocalTodayDate(),
        new Date().toISOString(),
        state.prices,
        state.rules
      );
    },
    [state.prices, state.rules]
  );

  const getEffectivePriceForProducer = useCallback(
    (gradeCode: QualityGradeCode, producerId?: string) => {
      const floor = getCurrentPriceForGrade(gradeCode);
      if (!floor) return null;
      const producer = producerId
        ? state.producers.find((p) => p.id === producerId)
        : undefined;
      const customKurus = producer?.customPricesKurus?.[gradeCode];
      if (customKurus !== undefined && customKurus > floor.pricePerKgKurus) {
        return {
          pricePerKgKurus: customKurus,
          floorPriceKurus: floor.pricePerKgKurus,
          isProducerCustom: true,
          priceEntryId: floor.id,
        };
      }
      return {
        pricePerKgKurus: floor.pricePerKgKurus,
        floorPriceKurus: floor.pricePerKgKurus,
        isProducerCustom: false,
        priceEntryId: floor.id,
      };
    },
    [getCurrentPriceForGrade, state.producers]
  );

  const setProducerCustomPrice = useCallback(
    (
      producerId: string,
      gradeCode: QualityGradeCode,
      pricePerKgKurus: Kurus
    ): ActionResult => {
      if (currentRole === 'URETICI' && linkedProducer?.id !== producerId) {
        const msg = 'Yalnızca kendi satış fiyatınızı belirleyebilirsiniz.';
        pushToast('error', 'Yetkisiz İşlem', msg);
        return { ok: false, error: msg };
      }
      if (currentRole === 'ALICI') {
        const msg = 'Alıcı rolü üretici satış fiyatını değiştiremez.';
        pushToast('error', 'Yetkisiz İşlem', msg);
        return { ok: false, error: msg };
      }
      const floor = getCurrentPriceForGrade(gradeCode);
      if (!floor) {
        const msg = 'Bu kalite sınıfı için günlük taban fiyat tanımlı değil.';
        pushToast('error', 'Taban Fiyat Yok', msg);
        return { ok: false, error: msg };
      }
      if (!Number.isFinite(pricePerKgKurus) || pricePerKgKurus < floor.pricePerKgKurus) {
        const msg = `Üretici fiyatı günlük taban (en düşük) fiyatın (${(floor.pricePerKgKurus / 100).toFixed(2)} TL/kg) altında olamaz!`;
        pushToast('error', 'Taban Fiyat Koruması', msg);
        return { ok: false, error: msg };
      }

      setState((prev) => ({
        ...prev,
        producers: prev.producers.map((p) =>
          p.id !== producerId
            ? p
            : {
                ...p,
                customPricesKurus: {
                  ...(p.customPricesKurus ?? {}),
                  [gradeCode]: pricePerKgKurus,
                },
              }
        ),
        auditLogs: [
          makeAudit(
            currentRole,
            'PRODUCER_PRICE_UPDATED',
            producerId,
            `${gradeCode} üretici satış fiyatı ${(pricePerKgKurus / 100).toFixed(2)} TL/kg olarak belirlendi (Taban: ${(floor.pricePerKgKurus / 100).toFixed(2)} TL/kg).`
          ),
          ...prev.auditLogs,
        ],
      }));
      pushToast(
        'success',
        'Satış Fiyatınız Güncellendi',
        `${(pricePerKgKurus / 100).toFixed(2)} TL/kg alımlarda geçerli olacak.`
      );
      return { ok: true };
    },
    [currentRole, linkedProducer, getCurrentPriceForGrade, pushToast]
  );

  const setProducerCustomPricesBatch = useCallback(
    (
      producerId: string,
      pricesByGrade: Partial<Record<QualityGradeCode, Kurus>>,
      quotasByGrade?: Partial<Record<QualityGradeCode, number>>
    ): ActionResult => {
      if (currentRole === 'URETICI' && linkedProducer?.id !== producerId) {
        const msg = 'Yalnızca kendi üretici profil fiyatlarınızı güncelleyebilirsiniz.';
        pushToast('error', 'Yetkisiz İşlem', msg);
        return { ok: false, error: msg };
      }
      if (currentRole === 'ALICI') {
        const msg = 'Alıcı rolü üretici fiyat profilini değiştiremez.';
        pushToast('error', 'Yetkisiz İşlem', msg);
        return { ok: false, error: msg };
      }

      for (const [gradeKey, kurus] of Object.entries(pricesByGrade) as [
        QualityGradeCode,
        Kurus | undefined,
      ][]) {
        if (kurus === undefined) continue;
        const floor = getCurrentPriceForGrade(gradeKey);
        if (floor && (!Number.isFinite(kurus) || kurus < floor.pricePerKgKurus)) {
          const msg = `${gradeKey} fiyatı günlük taban fiyatın (${(floor.pricePerKgKurus / 100).toFixed(2)} TL/kg) altında olamaz!`;
          pushToast('error', 'Taban Fiyat Koruması', msg);
          return { ok: false, error: msg };
        }
      }

      if (quotasByGrade) {
        for (const [gradeKey, kg] of Object.entries(quotasByGrade) as [
          QualityGradeCode,
          number | undefined,
        ][]) {
          if (kg !== undefined && (!Number.isFinite(kg) || kg < 0)) {
            const msg = `${gradeKey} satış miktarı 0 veya daha büyük olmalıdır.`;
            pushToast('error', 'Geçersiz Miktar', msg);
            return { ok: false, error: msg };
          }
        }
      }

      setState((prev) => ({
        ...prev,
        producers: prev.producers.map((p) =>
          p.id !== producerId
            ? p
            : {
                ...p,
                customPricesKurus: {
                  ...(p.customPricesKurus ?? {}),
                  ...pricesByGrade,
                },
                availableSaleQuotaKg: quotasByGrade
                  ? {
                      ...(p.availableSaleQuotaKg ?? {}),
                      ...quotasByGrade,
                    }
                  : p.availableSaleQuotaKg,
              }
        ),
        auditLogs: [
          makeAudit(
            currentRole,
            'PRODUCER_PRICE_UPDATED',
            producerId,
            `Üretici fiyat ve satış miktarı profili güncellendi.`
          ),
          ...prev.auditLogs,
        ],
      }));
      pushToast(
        'success',
        'Üretici Profili Kaydedildi',
        'Fiyatlar ve satışa sunulan kg kotaları Hızlı Alım ekranına yansıtıldı.'
      );
      return { ok: true };
    },
    [currentRole, linkedProducer, getCurrentPriceForGrade, pushToast]
  );

  const addProducer = useCallback(
    (input: Omit<Producer, 'id' | 'createdAt'>): ActionResult<Producer> => {
      const check = validateProducerInput(input, state.producers);
      if (!check.valid) {
        const msg = check.errors[0].message;
        pushToast('error', 'Üretici Kaydı Başarısız', msg);
        return { ok: false, error: msg };
      }

      const newProducer: Producer = {
        ...input,
        tcKimlikNo: input.tcKimlikNo.trim(),
        iban: input.iban.replace(/\s+/g, '').toUpperCase(),
        id: createUniqueId('PRD'),
        createdAt: new Date().toISOString(),
      };

      setState((prev) => ({
        ...prev,
        producers: [newProducer, ...prev.producers],
      }));
      pushToast('success', 'Üretici Kaydedildi', `${newProducer.fullName} sisteme eklendi.`);
      return { ok: true, data: newProducer };
    },
    [state.producers, pushToast]
  );

  const updateProducer = useCallback(
    (id: string, input: Omit<Producer, 'id' | 'createdAt'>): ActionResult<Producer> => {
      const existing = state.producers.find((p) => p.id === id);
      const cleanedNewIban = input.iban.replace(/\s+/g, '').toUpperCase();
      const ibanChanged = existing && existing.iban !== cleanedNewIban;

      if (ibanChanged && !permissions.canEditProducerBank) {
        const msg = `Yetkisiz işlem: ${permissions.label} üretici IBAN bilgisini değiştiremez.`;
        pushToast('error', 'IBAN Değişikliği Engellendi (RBAC)', msg);
        return { ok: false, error: msg };
      }

      const check = validateProducerInput(input, state.producers, id);
      if (!check.valid) {
        const msg = check.errors[0].message;
        pushToast('error', 'Güncelleme Başarısız', msg);
        return { ok: false, error: msg };
      }

      let updated: Producer | undefined;
      setState((prev) => ({
        ...prev,
        producers: prev.producers.map((p) => {
          if (p.id !== id) return p;
          updated = {
            ...p,
            ...input,
            tcKimlikNo: input.tcKimlikNo.trim(),
            iban: cleanedNewIban,
          };
          return updated;
        }),
        auditLogs: ibanChanged
          ? [
              makeAudit(
                currentRole,
                'PRODUCER_IBAN_CHANGED',
                id,
                `${input.fullName} IBAN değişti: ${existing.iban.slice(0, 6)}...${existing.iban.slice(-4)} -> ${cleanedNewIban.slice(0, 6)}...${cleanedNewIban.slice(-4)}`
              ),
              ...prev.auditLogs,
            ]
          : prev.auditLogs,
      }));
      pushToast('success', 'Üretici Güncellendi', `${input.fullName} bilgileri kaydedildi.`);
      return { ok: true, data: updated };
    },
    [state.producers, permissions, currentRole, pushToast]
  );

  const publishDailyPrice = useCallback(
    (
      gradeCode: QualityGradeCode,
      pricePerKgKurus: Kurus,
      reason: string,
      updatedBy = 'Alım Komisyonu'
    ): ActionResult<DailyPriceEntry> => {
      if (!permissions.canManagePrices) {
        const msg = `Yetkisiz işlem: ${permissions.label} yıllık taban fiyat güncelleyemez.`;
        pushToast('error', 'Yetki Engeli (RBAC)', msg);
        return { ok: false, error: msg };
      }
      if (!Number.isFinite(pricePerKgKurus) || pricePerKgKurus <= 0) {
        const msg = 'Birim fiyat 0 TL’den büyük olmalıdır.';
        pushToast('error', 'Geçersiz Fiyat', msg);
        return { ok: false, error: msg };
      }

      const now = new Date();
      const todayDate = getLocalTodayDate(now);
      const entry: DailyPriceEntry = {
        id: createUniqueId('PRC'),
        date: todayDate,
        effectiveFrom: now.toISOString(),
        gradeCode,
        pricePerKgKurus,
        updatedBy,
        reason: reason.trim() || 'Gün içi fiyat güncellemesi',
      };

      let affectedCount = 0;
      setState((prev) => {
        const {
          updatedDeliveries,
          updatedAdvances,
          affectedCount: count,
        } = recalculateSameDayDeliveriesIfNeeded(
          prev.deliveries,
          entry,
          prev.producers,
          prev.rules,
          prev.advances
        );
        affectedCount = count;
        return {
          ...prev,
          prices: [...prev.prices, entry],
          deliveries: updatedDeliveries,
          advances: updatedAdvances,
          auditLogs: [
            makeAudit(
              currentRole,
              'PRICE_PUBLISHED',
              entry.id,
              `${gradeCode} fiyatı ${(pricePerKgKurus / 100).toFixed(2)} TL/kg olarak yayınlandı (${entry.reason})`
            ),
            ...prev.auditLogs,
          ],
        };
      });

      const policyNote =
        state.rules.pricingPolicy === 'END_OF_DAY_FINAL'
          ? affectedCount > 0
            ? `Gün sonu politikası gereği ${affectedCount} ödenmemiş bugünkü fiş güncellendi.`
            : 'Gün sonu politikası aktif; yeni fişlere uygulanacak.'
          : 'Tartım anı kilidi aktif; önceki fiş fiyatları korundu.';

      pushToast('success', 'Yıllık Taban Fiyat Yayınlandı', policyNote);
      return { ok: true, data: entry };
    },
    [permissions, currentRole, state.rules.pricingPolicy, pushToast]
  );

  const issueAdvance = useCallback(
    (input: {
      producerId: string;
      type: AdvanceType;
      description: string;
      amountKurus: Kurus;
    }): ActionResult<AdvanceRecord> => {
      if (!permissions.canIssueAdvance) {
        const msg = `Yetkisiz işlem: ${permissions.label} avans tanımlayamaz.`;
        pushToast('error', 'Yetki Engeli (RBAC)', msg);
        return { ok: false, error: msg };
      }
      if (!input.producerId) {
        pushToast('error', 'Üretici Seçilmedi', 'Avans vermek için üretici seçiniz.');
        return { ok: false, error: 'Üretici zorunludur.' };
      }
      if (!Number.isFinite(input.amountKurus) || input.amountKurus <= 0) {
        pushToast('error', 'Geçersiz Tutar', 'Avans tutarı 0’dan büyük olmalıdır.');
        return { ok: false, error: 'Avans tutarı pozitif olmalıdır.' };
      }

      const record: AdvanceRecord = {
        id: createUniqueId('AVN'),
        producerId: input.producerId,
        type: input.type,
        description: input.description.trim() || `${input.type} Avansı`,
        amountKurus: input.amountKurus,
        remainingKurus: input.amountKurus,
        issuedAt: new Date().toISOString(),
        status: 'ACIK',
      };

      setState((prev) => ({
        ...prev,
        advances: [record, ...prev.advances],
        auditLogs: [
          makeAudit(
            currentRole,
            'ADVANCE_ISSUED',
            record.id,
            `${input.producerId} için ${(input.amountKurus / 100).toFixed(2)} TL ${input.type} avansı verildi.`
          ),
          ...prev.auditLogs,
        ],
      }));
      pushToast('success', 'Avans Kaydedildi', 'Sonraki teslimatlarda kural motoruna göre mahsuplaşacak.');
      return { ok: true, data: record };
    },
    [permissions, currentRole, pushToast]
  );

  const recordScaleDelivery = useCallback(
    (input: CreateDeliveryInput): ActionResult<ScaleDelivery> => {
      if (!permissions.canWeigh) {
        const msg = `Yetkisiz işlem: ${permissions.label} kantar fişi kesemez.`;
        pushToast('error', 'Yetki Engeli (RBAC)', msg);
        return { ok: false, error: msg };
      }

      const resolvedDeliveryAddress = (
        input.warehouseZone?.trim() ||
        currentUser?.deliveryAddress?.trim() ||
        ''
      );
      if (!resolvedDeliveryAddress) {
        const msg = 'Adres eklemediniz! Satın alma işlemi için lütfen teslimat adresinizi ekleyiniz.';
        pushToast('error', 'Adres Eklemediniz', msg);
        return { ok: false, error: msg };
      }

      // Idempotency check (blocks double-click / network retry duplicate submissions)
      if (input.idempotencyKey && state.processedIdempotencyKeys.includes(input.idempotencyKey)) {
        const existing = state.deliveries.find((d) => d.idempotencyKey === input.idempotencyKey);
        pushToast(
          'warning',
          'Mükerrer Gönderim Engellendi',
          'Aynı işlem anahtarı (Idempotency-Key) zaten işlenmiş.'
        );
        setState((prev) => ({
          ...prev,
          auditLogs: [
            makeAudit(
              currentRole,
              'IDEMPOTENCY_REPLAY',
              input.idempotencyKey!,
              'Çift tıklama / tekrarlı fiş gönderimi engellendi.'
            ),
            ...prev.auditLogs,
          ],
        }));
        return existing ? { ok: true, data: existing } : { ok: false, error: 'Mükerrer istek.' };
      }

      const producer = state.producers.find((p) => p.id === input.producerId);
      if (!producer) {
        const msg = 'Seçilen üretici bulunamadı.';
        pushToast('error', 'Hata', msg);
        return { ok: false, error: msg };
      }

      if (currentRole === 'URETICI' && linkedProducer && producer.id === linkedProducer.id) {
        const msg = 'Kendi ürününüzü satın alamazsınız. Lütfen başka bir üretici seçiniz.';
        pushToast('error', 'Geçersiz Alım', msg);
        return { ok: false, error: msg };
      }

      const now = new Date();
      const todayDate = getLocalTodayDate(now);
      const nowIso = now.toISOString();
      const receiptNo = input.receiptNo?.trim() || generateNextReceiptNo(state.deliveries);
      const openAdvances = state.advances.filter(
        (a) => a.producerId === producer.id && a.remainingKurus > 0 && a.status !== 'KAPANDI'
      );
      const totalOpenAdvanceKurus = openAdvances.reduce((s, a) => s + a.remainingKurus, 0);

      const previewSettlement = calculateDeliverySettlement({
        grossWeightKg: Math.max(1, input.grossWeightKg),
        tareWeightKg: Math.max(0, input.tareWeightKg),
        inspectionInput: input.inspectionInput,
        assignedGrade: input.assignedGrade,
        unitPriceKurus: 100,
        isCooperativeMember: producer.isCooperativeMember,
        openAdvances: [],
        rules: state.rules,
      });
      const gradeToPrice = input.assignedGrade ?? previewSettlement.inspection.suggestedGrade;
      const effectivePrice = getEffectivePriceForProducer(gradeToPrice, producer.id);

      if (!effectivePrice) {
        const msg = state.rules.requireTodayPriceApproval
          ? 'Bugünün onaylı günlük taban fiyatı henüz yayınlanmadı (Kural Motoru kilidi aktif).'
          : 'Seçili kalite sınıfı için geçerli alım fiyatı bulunamadı.';
        pushToast('error', 'Fiyat Onayı Eksik', msg);
        return { ok: false, error: msg };
      }

      const existingReceiptNos = new Set(state.deliveries.map((d) => d.receiptNo));
      const validation = validateScaleDeliveryInput({
        receiptNo,
        producerId: input.producerId,
        grossWeightKg: input.grossWeightKg,
        tareWeightKg: input.tareWeightKg,
        inspection: input.inspectionInput,
        unitPriceKurus: effectivePrice.pricePerKgKurus,
        manualAdvanceOffsetKurus: input.manualAdvanceOffsetKurus,
        availableAdvanceKurus: totalOpenAdvanceKurus,
        existingReceiptNos,
      });

      if (!validation.valid) {
        const msg = validation.errors[0].message;
        pushToast('error', 'Kantar Fişi Engellendi', msg);
        return { ok: false, error: msg };
      }

      // Producer sellable quota check (cannot buy more kg than producer listed for sale)
      const requestedNetGrams = clampNonNegative(
        kgToGrams(input.grossWeightKg) - kgToGrams(input.tareWeightKg)
      );
      const declaredQuotaKg = producer.availableSaleQuotaKg?.[gradeToPrice];
      if (declaredQuotaKg !== undefined && requestedNetGrams > kgToGrams(declaredQuotaKg)) {
        const msg = `Üreticinin satış kotası aşıldı! ${producer.fullName} bu kalite için en fazla ${declaredQuotaKg.toFixed(1)} kg satışa sunmuştur (Talep: ${gramsToKg(requestedNetGrams).toFixed(1)} kg).`;
        pushToast('error', 'Satış Kotası Aşıldı', msg);
        return { ok: false, error: msg };
      }

      const settlement = calculateDeliverySettlement({
        grossWeightKg: input.grossWeightKg,
        tareWeightKg: input.tareWeightKg,
        inspectionInput: input.inspectionInput,
        assignedGrade: gradeToPrice,
        unitPriceKurus: effectivePrice.pricePerKgKurus,
        isCooperativeMember: producer.isCooperativeMember,
        openAdvances,
        manualAdvanceOffsetKurus: input.manualAdvanceOffsetKurus,
        rules: state.rules,
      });

      const finalNotes = [
        input.manualWeightOverride ? '[MANUEL AĞIRLIK MÜDAHALESİ - YÖNETİCİ PIN]' : '',
        effectivePrice.isProducerCustom ? '[ÜRETİCİ ÖZEL SATIŞ FİYATI]' : '',
        input.notes?.trim() ?? '',
      ]
        .filter(Boolean)
        .join(' ');

      const newDelivery: ScaleDelivery = {
        id: createUniqueId('DLV'),
        receiptNo,
        batchNo:
          input.batchNo.trim() ||
          `PRT-${todayDate.slice(5).replace('-', '')}-${String(state.deliveries.length + 1).padStart(2, '0')}`,
        producerId: producer.id,
        buyerName: currentUser?.fullName ?? permissions.label,
        buyerEmail: currentUser?.email ?? undefined,
        deliveryDate: todayDate,
        weighedAt: nowIso,
        grossWeightKg: input.grossWeightKg,
        tareWeightKg: input.tareWeightKg,
        netWeightKg: settlement.netWeightKg,
        effectivePayableWeightKg: settlement.effectivePayableWeightKg,
        inspection: settlement.inspection,
        unitPriceKurus: effectivePrice.pricePerKgKurus,
        priceEntryId: effectivePrice.priceEntryId,
        grossAmountKurus: settlement.grossAmountKurus,
        deductions: settlement.deductions,
        advanceOffsetKurus: settlement.advanceOffsetKurus,
        advanceAllocations: settlement.advanceAllocations,
        netPayableKurus: settlement.netPayableKurus,
        paidAmountKurus: 0,
        paymentStatus: derivePaymentStatus(settlement.netPayableKurus, 0),
        warehouseZone: input.warehouseZone || 'A-Blok Soğuk Hava',
        notes: finalNotes || undefined,
        status: 'AKTIF',
        idempotencyKey: input.idempotencyKey,
        manualWeightOverride: input.manualWeightOverride,
      };

      const allocationMap = new Map(
        settlement.advanceAllocations.map((a) => [a.advanceId, a.allocatedKurus])
      );

      const newStockMovement: StockMovement = {
        id: createUniqueId('STK'),
        gradeCode: newDelivery.inspection.assignedGrade,
        type: 'GIRIS',
        weightKg: newDelivery.netWeightKg,
        referenceId: newDelivery.receiptNo,
        warehouseZone: newDelivery.warehouseZone,
        timestamp: nowIso,
        note: `Kantar alımı — ${producer.fullName} (${newDelivery.batchNo})`,
      };

      const newAudits: AuditLogEntry[] = [
        makeAudit(
          currentRole,
          'DELIVERY_CREATED',
          newDelivery.receiptNo,
          `${producer.fullName} — ${newDelivery.netWeightKg.toFixed(1)} kg (${newDelivery.inspection.assignedGrade})`
        ),
      ];
      if (input.manualWeightOverride) {
        newAudits.unshift(
          makeAudit(
            currentRole,
            'MANUAL_WEIGHT_OVERRIDE',
            newDelivery.receiptNo,
            `Dijital kantar kilidi Yönetici PIN ile aşılarak manuel tartım girildi (${newDelivery.netWeightKg.toFixed(1)} kg).`
          )
        );
      }

      setState((prev) => ({
        ...prev,
        producers:
          declaredQuotaKg === undefined
            ? prev.producers
            : prev.producers.map((p) => {
                if (p.id !== producer.id) return p;
                const currentQ = p.availableSaleQuotaKg?.[gradeToPrice];
                if (currentQ === undefined) return p;
                const nextQuotaKg = gramsToKg(
                  clampNonNegative(kgToGrams(currentQ) - kgToGrams(newDelivery.netWeightKg))
                );
                return {
                  ...p,
                  availableSaleQuotaKg: {
                    ...(p.availableSaleQuotaKg ?? {}),
                    [gradeToPrice]: nextQuotaKg,
                  },
                };
              }),
        deliveries: [newDelivery, ...prev.deliveries],
        advances: prev.advances.map((adv) => {
          const deducted = allocationMap.get(adv.id);
          if (!deducted) return adv;
          // Atomic floor guard against concurrent double-deduction
          const safeDeduct = Math.min(adv.remainingKurus, deducted);
          const nextRem = Math.max(0, adv.remainingKurus - safeDeduct);
          return {
            ...adv,
            remainingKurus: nextRem,
            status: nextRem === 0 ? 'KAPANDI' : 'KISMI_MAHSUP',
          };
        }),
        stockMovements: [newStockMovement, ...prev.stockMovements],
        stockVersions: {
          ...prev.stockVersions,
          [newDelivery.inspection.assignedGrade]:
            (prev.stockVersions[newDelivery.inspection.assignedGrade] ?? 1) + 1,
        },
        processedIdempotencyKeys: input.idempotencyKey
          ? [...prev.processedIdempotencyKeys.slice(-200), input.idempotencyKey]
          : prev.processedIdempotencyKeys,
        auditLogs: [...newAudits, ...prev.auditLogs],
      }));

      pushToast(
        'success',
        `Alım Fişi Kesildi: ${newDelivery.receiptNo}`,
        `${producer.fullName} — Net ${newDelivery.netWeightKg.toFixed(1)} kg satın alım kaydedildi.`
      );
      return { ok: true, data: newDelivery };
    },
    [
      permissions,
      currentRole,
      currentUser,
      state.processedIdempotencyKeys,
      state.producers,
      state.deliveries,
      state.advances,
      state.prices,
      state.rules,
      getEffectivePriceForProducer,
      pushToast,
    ]
  );

  const cancelDeliveryStorno = useCallback(
    (deliveryId: string, reason: string): ActionResult<ScaleDelivery> => {
      if (!permissions.canCancelDelivery) {
        const msg = `Yetkisiz işlem: ${permissions.label} fiş iptali (Storno) yapamaz.`;
        pushToast('error', 'Yetki Engeli (RBAC)', msg);
        return { ok: false, error: msg };
      }

      const delivery = state.deliveries.find((d) => d.id === deliveryId);
      if (!delivery) {
        return { ok: false, error: 'İptal edilecek fiş bulunamadı.' };
      }

      // IDOR protection: a producer can only cancel their own delivery receipt
      if (currentRole === 'URETICI') {
        if (!linkedProducer || delivery.producerId !== linkedProducer.id) {
          const msg = 'Başka bir üreticiye ait alım fişini iptal edemezsiniz.';
          pushToast('error', 'Yetkisiz Fiş İşlemi', msg);
          return { ok: false, error: msg };
        }
      }

      const stock = computeWarehouseStock(state.stockMovements, state.rules.warehouseCapacityKg);
      const storno = buildDeliveryStorno({
        delivery,
        advances: state.advances,
        currentGradeStockKg: stock.byGrade[delivery.inspection.assignedGrade],
        reason,
        actorRole: permissions.label,
        timestamp: new Date().toISOString(),
      });

      if (!storno.ok || !storno.cancelledDelivery || !storno.reversalStockMovement) {
        pushToast('error', 'İptal Engellendi', storno.error);
        return { ok: false, error: storno.error };
      }

      setState((prev) => ({
        ...prev,
        producers: prev.producers.map((p) => {
          if (p.id !== delivery.producerId) return p;
          const g = delivery.inspection.assignedGrade;
          const currentQ = p.availableSaleQuotaKg?.[g];
          if (currentQ === undefined) return p;
          return {
            ...p,
            availableSaleQuotaKg: {
              ...(p.availableSaleQuotaKg ?? {}),
              [g]: gramsToKg(kgToGrams(currentQ) + kgToGrams(delivery.netWeightKg)),
            },
          };
        }),
        deliveries: prev.deliveries.map((d) =>
          d.id === delivery.id ? storno.cancelledDelivery! : d
        ),
        advances: storno.restoredAdvances ?? prev.advances,
        stockMovements: [storno.reversalStockMovement!, ...prev.stockMovements],
        stockVersions: {
          ...prev.stockVersions,
          [delivery.inspection.assignedGrade]:
            (prev.stockVersions[delivery.inspection.assignedGrade] ?? 1) + 1,
        },
        auditLogs: [
          makeAudit(
            currentRole,
            'DELIVERY_CANCELLED_STORNO',
            delivery.receiptNo,
            `Ters kayıt (Storno) ile iptal edildi. Stok ve avans bakiyeleri geri yüklendi. Gerekçe: ${storno.cancelledDelivery!.cancelReason}`
          ),
          ...prev.auditLogs,
        ],
      }));

      pushToast(
        'warning',
        `Ters Kayıt (Storno) Oluşturuldu: ${delivery.receiptNo}`,
        'Fiş iptal edildi, depo stoğu ve avans mahsubu otomatik geri alındı.'
      );
      return { ok: true, data: storno.cancelledDelivery };
    },
    [permissions, currentRole, linkedProducer, state.deliveries, state.advances, state.stockMovements, state.rules.warehouseCapacityKg, pushToast]
  );

  const recordPayment = useCallback(
    (input: {
      deliveryId: string;
      amountKurus: Kurus;
      method: PaymentMethod;
      referenceNo: string;
      notes?: string;
      idempotencyKey?: string;
    }): ActionResult<PaymentTransaction> => {
      if (!permissions.canRecordPayment) {
        const msg = `Yetkisiz işlem: ${permissions.label} ödeme kaydı giremez.`;
        pushToast('error', 'Yetki Engeli (RBAC)', msg);
        return { ok: false, error: msg };
      }

      if (input.idempotencyKey && state.processedIdempotencyKeys.includes(input.idempotencyKey)) {
        pushToast('warning', 'Çift Ödeme Engellendi', 'Bu ödeme talimatı zaten işlenmiş.');
        return { ok: false, error: 'Çift ödeme engellendi (Idempotency).' };
      }

      const delivery = state.deliveries.find((d) => d.id === input.deliveryId);
      if (!delivery) {
        pushToast('error', 'Fiş Bulunamadı', 'Ödeme yapılacak alım fişi bulunamadı.');
        return { ok: false, error: 'Fiş bulunamadı.' };
      }

      // IDOR protection: Non-managers (ALICI / URETICI) can only pay for deliveries they purchased
      if (
        currentRole !== 'YONETICI' &&
        delivery.buyerEmail?.toLowerCase() !== currentUser?.email.toLowerCase()
      ) {
        const msg = 'Yalnızca alıcı olarak satın aldığınız fişler için ödeme yapabilirsiniz.';
        pushToast('error', 'Yetkisiz Ödeme Engellendi', msg);
        return { ok: false, error: msg };
      }

      const check = validatePaymentInput(delivery, input.amountKurus);
      if (!check.valid) {
        const msg = check.errors[0].message;
        pushToast('error', 'Ödeme Engellendi', msg);
        return { ok: false, error: msg };
      }

      const tx: PaymentTransaction = {
        id: createUniqueId('PAY'),
        deliveryId: delivery.id,
        receiptNo: delivery.receiptNo,
        producerId: delivery.producerId,
        amountKurus: input.amountKurus,
        method: input.method,
        referenceNo: input.referenceNo.trim() || `ODM-${Date.now().toString().slice(-6)}`,
        paidAt: new Date().toISOString(),
        notes: input.notes?.trim(),
      };

      setState((prev) => ({
        ...prev,
        payments: [tx, ...prev.payments],
        deliveries: prev.deliveries.map((d) => {
          if (d.id !== delivery.id) return d;
          const nextPaid = d.paidAmountKurus + input.amountKurus;
          return {
            ...d,
            paidAmountKurus: nextPaid,
            paymentStatus: derivePaymentStatus(d.netPayableKurus, nextPaid),
          };
        }),
        processedIdempotencyKeys: input.idempotencyKey
          ? [...prev.processedIdempotencyKeys.slice(-200), input.idempotencyKey]
          : prev.processedIdempotencyKeys,
        auditLogs: [
          makeAudit(
            currentRole,
            'PAYMENT_RECORDED',
            delivery.receiptNo,
            `${(input.amountKurus / 100).toFixed(2)} TL (${input.method} / ${tx.referenceNo}) ödendi.`
          ),
          ...prev.auditLogs,
        ],
      }));

      pushToast('success', 'Ödeme Kaydedildi', `${delivery.receiptNo} için ödeme işlendi.`);
      return { ok: true, data: tx };
    },
    [permissions, currentRole, state.processedIdempotencyKeys, state.deliveries, pushToast]
  );

  const recordStockMovement = useCallback(
    (input: {
      gradeCode: QualityGradeCode;
      type: 'GIRIS' | 'CIKIS' | 'FIRE_DUZELTME';
      weightKg: number;
      referenceId: string;
      warehouseZone: string;
      note: string;
      expectedVersion?: number;
    }): ActionResult<StockMovement> => {
      if (!permissions.canManageStock) {
        const msg = `Yetkisiz işlem: ${permissions.label} stok hareketi giremez.`;
        pushToast('error', 'Yetki Engeli (RBAC)', msg);
        return { ok: false, error: msg };
      }

      const stock = computeWarehouseStock(state.stockMovements, state.rules.warehouseCapacityKg);
      const currentVersion = state.stockVersions[input.gradeCode] ?? 1;
      const expectedVersion = input.expectedVersion ?? currentVersion;

      if (input.type !== 'GIRIS') {
        const atomicCheck = executeAtomicStockExit({
          gradeCode: input.gradeCode,
          requestedKg: input.weightKg,
          currentAvailableKg: stock.byGrade[input.gradeCode],
          currentVersion,
          expectedVersion,
        });

        if (!atomicCheck.ok) {
          pushToast('error', 'Stok Hareketi Engellendi', atomicCheck.message);
          if (atomicCheck.code === 'CONCURRENCY_CONFLICT') {
            setState((prev) => ({
              ...prev,
              auditLogs: [
                makeAudit(
                  currentRole,
                  'CONCURRENCY_BLOCKED',
                  input.gradeCode,
                  atomicCheck.message ?? 'Eşzamanlı stok çakışması engellendi.'
                ),
                ...prev.auditLogs,
              ],
            }));
          }
          return { ok: false, error: atomicCheck.message };
        }
      } else if (!Number.isFinite(input.weightKg) || input.weightKg <= 0) {
        const msg = 'Giriş miktarı 0’dan büyük olmalıdır.';
        pushToast('error', 'Geçersiz Miktar', msg);
        return { ok: false, error: msg };
      }

      const movement: StockMovement = {
        id: createUniqueId('STK'),
        gradeCode: input.gradeCode,
        type: input.type,
        weightKg: input.weightKg,
        referenceId: input.referenceId.trim() || `HRK-${Date.now().toString().slice(-4)}`,
        warehouseZone: input.warehouseZone || 'A-Blok Soğuk Hava',
        timestamp: new Date().toISOString(),
        note: input.note.trim() || 'Manuel stok hareketi',
      };

      setState((prev) => ({
        ...prev,
        stockMovements: [movement, ...prev.stockMovements],
        stockVersions: {
          ...prev.stockVersions,
          [input.gradeCode]: (prev.stockVersions[input.gradeCode] ?? 1) + 1,
        },
        auditLogs: [
          makeAudit(
            currentRole,
            'STOCK_MOVEMENT',
            movement.referenceId,
            `${input.gradeCode} — ${input.type} ${input.weightKg} kg (v${currentVersion + 1})`
          ),
          ...prev.auditLogs,
        ],
      }));
      pushToast('success', 'Stok Hareketi İşlendi', `${input.weightKg} kg (${input.type}) kaydedildi.`);
      return { ok: true, data: movement };
    },
    [permissions, currentRole, state.stockMovements, state.stockVersions, state.rules.warehouseCapacityKg, pushToast]
  );

  const createDispute = useCallback(
    (input: {
      category: DisputeCategory;
      receiptNo?: string;
      requestedUnitPriceTl?: number;
      description: string;
    }): ActionResult<DisputeRecord> => {
      if (currentRole !== 'URETICI') {
        const msg = 'İtiraz ve fiyat değişikliği talebi yalnızca Üreticiler tarafından oluşturulabilir.';
        pushToast('error', 'Yetki Engeli (RBAC)', msg);
        return { ok: false, error: msg };
      }

      if (!input.description.trim() || input.description.trim().length < 10) {
        const msg = 'Lütfen en az 10 karakterlik itiraz/talep açıklaması giriniz.';
        pushToast('error', 'Eksik Açıklama', msg);
        return { ok: false, error: msg };
      }
      if (
        input.requestedUnitPriceTl !== undefined &&
        (!Number.isFinite(input.requestedUnitPriceTl) || input.requestedUnitPriceTl <= 0)
      ) {
        const msg = 'Talep edilen birim fiyat 0 TL’den büyük olmalıdır.';
        pushToast('error', 'Geçersiz Fiyat Talebi', msg);
        return { ok: false, error: msg };
      }

      if (currentRole === 'URETICI' && !input.receiptNo?.trim()) {
        const msg = 'İtirazın ilgili alıcıya iletilebilmesi için lütfen bir alım fişi seçiniz.';
        pushToast('error', 'Alım Fişi Gerekli', msg);
        return { ok: false, error: msg };
      }

      // IDOR protection: a producer can only open a dispute for their own delivery receipt
      const targetDelivery = input.receiptNo?.trim()
        ? state.deliveries.find((d) => d.receiptNo === input.receiptNo!.trim())
        : undefined;

      if (currentRole === 'URETICI' && input.receiptNo?.trim()) {
        if (!targetDelivery || !linkedProducer || targetDelivery.producerId !== linkedProducer.id) {
          const msg = 'Başka bir üreticiye ait alım fişi için itiraz oluşturamazsınız.';
          pushToast('error', 'Yetkisiz İtiraz Engellendi', msg);
          return { ok: false, error: msg };
        }
      }

      const record: DisputeRecord = {
        id: createUniqueId('ITR'),
        receiptNo: input.receiptNo?.trim() || undefined,
        producerName: currentUser?.fullName ?? permissions.label,
        createdByEmail: currentUser?.email ?? 'anonim@fistikpro.com',
        targetBuyerName: targetDelivery?.buyerName,
        targetBuyerEmail: targetDelivery?.buyerEmail,
        category: input.category,
        requestedUnitPriceTl: input.requestedUnitPriceTl,
        description: input.description.trim(),
        status: 'ACIK',
        createdAt: new Date().toISOString(),
        messages: [],
      };

      setState((prev) => ({
        ...prev,
        disputes: [record, ...prev.disputes],
        auditLogs: [
          makeAudit(
            currentRole,
            'DISPUTE_CREATED',
            record.id,
            `${record.producerName} yeni itiraz açtı (${record.category}${record.requestedUnitPriceTl ? ` — Talep: ${record.requestedUnitPriceTl} TL/kg` : ''})`
          ),
          ...prev.auditLogs,
        ],
      }));

      pushToast(
        'success',
        'İtiraz Talebi İletildi',
        targetDelivery?.buyerName
          ? `Alıcı (${targetDelivery.buyerName}) onayına gönderildi.`
          : 'İlgili alıcı incelemesine alındı.'
      );
      return { ok: true, data: record };
    },
    [currentUser, permissions.label, currentRole, linkedProducer, state.deliveries, pushToast]
  );

  const resolveDispute = useCallback(
    (
      disputeId: string,
      status: 'INCELENIYOR' | 'ONAYLANDI' | 'REDDEDILDI',
      resolutionNote: string
    ): ActionResult<DisputeRecord> => {
      const target = state.disputes.find((d) => d.id === disputeId);
      if (!target) {
        return { ok: false, error: 'İtiraz kaydı bulunamadı.' };
      }
      const isOwningBuyer =
        currentRole === 'ALICI' &&
        Boolean(target.targetBuyerEmail) &&
        target.targetBuyerEmail?.toLowerCase() === currentUser?.email.toLowerCase();

      if (!isOwningBuyer) {
        const msg =
          'İtirazları yalnızca ilgili Alıcı onaylayabilir veya reddedebilir. Yönetici yalnızca izleme yetkisine sahiptir.';
        pushToast('error', 'Yetki Engeli (RBAC)', msg);
        return { ok: false, error: msg };
      }

      let updated: DisputeRecord | undefined;
      setState((prev) => ({
        ...prev,
        disputes: prev.disputes.map((d) => {
          if (d.id !== disputeId) return d;
          updated = {
            ...d,
            status,
            resolutionNote: resolutionNote.trim() || undefined,
            resolvedAt: new Date().toISOString(),
            resolvedBy: currentUser?.fullName ?? 'Alıcı',
          };
          return updated;
        }),
        auditLogs: [
          makeAudit(
            currentRole,
            'DISPUTE_RESOLVED',
            disputeId,
            `Alıcı itiraz durumunu güncelledi -> ${status} (${resolutionNote.trim()})`
          ),
          ...prev.auditLogs,
        ],
      }));

      pushToast(
        status === 'ONAYLANDI' ? 'success' : 'info',
        status === 'ONAYLANDI' ? 'İtiraz Onaylandı — Sohbet Açıldı' : 'İtiraz Güncellendi',
        status === 'ONAYLANDI'
          ? 'Üretici ile aranızda kayıt altına alınan sohbet kanalı aktif edildi.'
          : `Yeni durum: ${status}`
      );
      return { ok: true, data: updated };
    },
    [currentRole, currentUser, state.disputes, pushToast]
  );

  const sendDisputeMessage = useCallback(
    (disputeId: string, text: string): ActionResult<DisputeChatMessage> => {
      const clean = text.trim();
      if (!clean) {
        return { ok: false, error: 'Boş mesaj gönderilemez.' };
      }
      const target = state.disputes.find((d) => d.id === disputeId);
      if (!target) {
        return { ok: false, error: 'İtiraz kaydı bulunamadı.' };
      }
      if (target.status !== 'ONAYLANDI') {
        const msg = 'Sohbet yalnızca Alıcı tarafından onaylanan itirazlarda kullanılabilir.';
        pushToast('error', 'Sohbet Kapalı', msg);
        return { ok: false, error: msg };
      }

      const myEmail = currentUser?.email.toLowerCase();
      const isOwningProducer =
        currentRole === 'URETICI' && target.createdByEmail.toLowerCase() === myEmail;
      const isOwningBuyer =
        currentRole === 'ALICI' &&
        Boolean(target.targetBuyerEmail) &&
        target.targetBuyerEmail?.toLowerCase() === myEmail;

      if (!isOwningProducer && !isOwningBuyer) {
        const msg =
          'Bu sohbete yalnızca itirazın tarafı olan Üretici ve Alıcı mesaj yazabilir (Yönetici yalnızca izleyebilir).';
        pushToast('error', 'Yetkisiz Mesaj', msg);
        return { ok: false, error: msg };
      }

      const message: DisputeChatMessage = {
        id: createUniqueId('MSG'),
        senderRole: isOwningProducer ? 'URETICI' : 'ALICI',
        senderName: currentUser?.fullName ?? (isOwningProducer ? 'Üretici' : 'Alıcı'),
        senderEmail: currentUser?.email ?? '',
        text: clean,
        sentAt: new Date().toISOString(),
      };

      setState((prev) => ({
        ...prev,
        disputes: prev.disputes.map((d) =>
          d.id === disputeId ? { ...d, messages: [...(d.messages ?? []), message] } : d
        ),
        auditLogs: [
          makeAudit(
            currentRole,
            'DISPUTE_MESSAGE_SENT',
            disputeId,
            `${message.senderName} (${message.senderRole}) sohbete mesaj gönderdi.`
          ),
          ...prev.auditLogs,
        ],
      }));

      return { ok: true, data: message };
    },
    [currentRole, currentUser, state.disputes, pushToast]
  );

  const updateRules = useCallback(
    (patch: Partial<SystemRules>) => {
      if (!permissions.canManageRules) {
        pushToast('error', 'Yetki Engeli (RBAC)', `${permissions.label} kural motorunu değiştiremez.`);
        return;
      }
      // Sanitize & clamp numeric rule inputs so NaN or negative values can never crash calculations
      const safePatch: Partial<SystemRules> = { ...patch };
      const clampNum = (val: number | undefined, min: number, max: number) =>
        val === undefined || !Number.isFinite(val) ? undefined : Math.min(max, Math.max(min, val));

      if (safePatch.stopajRateBps !== undefined)
        safePatch.stopajRateBps = clampNum(safePatch.stopajRateBps, 0, 5000);
      if (safePatch.cooperativeStopajRateBps !== undefined)
        safePatch.cooperativeStopajRateBps = clampNum(safePatch.cooperativeStopajRateBps, 0, 5000);
      if (safePatch.borsaTescilRateBps !== undefined)
        safePatch.borsaTescilRateBps = clampNum(safePatch.borsaTescilRateBps, 0, 2000);
      if (safePatch.bagkurKesintiRateBps !== undefined)
        safePatch.bagkurKesintiRateBps = clampNum(safePatch.bagkurKesintiRateBps, 0, 2000);
      if (safePatch.moistureThresholdPercent !== undefined)
        safePatch.moistureThresholdPercent = clampNum(safePatch.moistureThresholdPercent, 0, 30);
      if (safePatch.moistureFireMultiplier !== undefined)
        safePatch.moistureFireMultiplier = clampNum(safePatch.moistureFireMultiplier, 0, 10);
      if (safePatch.advanceMaxCapPercent !== undefined)
        safePatch.advanceMaxCapPercent = clampNum(safePatch.advanceMaxCapPercent, 0, 100);
      if (safePatch.warehouseCapacityKg !== undefined)
        safePatch.warehouseCapacityKg = clampNum(safePatch.warehouseCapacityKg, 100, 100_000_000);

      // Remove any undefined fields resulting from NaN input
      (Object.keys(safePatch) as (keyof SystemRules)[]).forEach((k) => {
        if (safePatch[k] === undefined) delete safePatch[k];
      });

      setState((prev) => ({
        ...prev,
        rules: { ...prev.rules, ...safePatch },
        auditLogs: [
          makeAudit(
            currentRole,
            'RULES_UPDATED',
            'SYSTEM_RULES',
            `Kural güncellendi: ${Object.keys(safePatch).join(', ')}`
          ),
          ...prev.auditLogs,
        ],
      }));
      pushToast('info', 'Kural Motoru Güncellendi', 'Yeni iş kuralları anında devreye alındı.');
    },
    [permissions, currentRole, pushToast]
  );

  const exportBackupJson = useCallback(() => {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        app: 'FistikPro',
        version: 2,
        state,
      },
      null,
      2
    );
  }, [state]);

  const importBackupJson = useCallback(
    (rawJson: string): ActionResult => {
      if (!permissions.canManageRules) {
        const msg = 'Yedek geri yükleme sadece Yönetici yetkisiyle yapılabilir.';
        pushToast('error', 'Yetki Engeli', msg);
        return { ok: false, error: msg };
      }
      try {
        const parsed = JSON.parse(rawJson);
        const restored = (parsed.state ?? parsed) as Partial<PersistedState>;
        if (
          !Array.isArray(restored.producers) ||
          !Array.isArray(restored.prices) ||
          !Array.isArray(restored.deliveries)
        ) {
          throw new Error('Geçersiz yedek dosyası formatı (dizi alanları eksik).');
        }
        const mergedRules: SystemRules = { ...DEFAULT_SYSTEM_RULES, ...(restored.rules ?? {}) };
        mergedRules.stopajRateBps = Math.max(0, Math.min(5000, Number(mergedRules.stopajRateBps) || 0));
        mergedRules.cooperativeStopajRateBps = Math.max(
          0,
          Math.min(5000, Number(mergedRules.cooperativeStopajRateBps) || 0)
        );
        mergedRules.borsaTescilRateBps = Math.max(
          0,
          Math.min(2000, Number(mergedRules.borsaTescilRateBps) || 0)
        );
        mergedRules.bagkurKesintiRateBps = Math.max(
          0,
          Math.min(2000, Number(mergedRules.bagkurKesintiRateBps) || 0)
        );
        mergedRules.warehouseCapacityKg = Math.max(100, Number(mergedRules.warehouseCapacityKg) || 100000);

        setState({
          producers: restored.producers,
          prices: restored.prices,
          advances: Array.isArray(restored.advances) ? restored.advances : [],
          deliveries: restored.deliveries,
          payments: Array.isArray(restored.payments) ? restored.payments : [],
          stockMovements: Array.isArray(restored.stockMovements) ? restored.stockMovements : [],
          stockVersions: { ...DEFAULT_STOCK_VERSIONS, ...(restored.stockVersions ?? {}) },
          processedIdempotencyKeys: Array.isArray(restored.processedIdempotencyKeys)
            ? restored.processedIdempotencyKeys
            : [],
          auditLogs: [
            makeAudit(currentRole, 'BACKUP_RESTORED', 'SYSTEM', 'JSON yedeğinden veri geri yüklendi.'),
            ...(Array.isArray(restored.auditLogs) ? restored.auditLogs : []),
          ],
          disputes: Array.isArray(restored.disputes) ? restored.disputes : [],
          rules: mergedRules,
        });
        pushToast('success', 'Yedek Geri Yüklendi', 'Tüm veriler yedek dosyasından başarıyla aktarıldı.');
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Yedek dosyası okunamadı.';
        pushToast('error', 'Geri Yükleme Başarısız', msg);
        return { ok: false, error: msg };
      }
    },
    [permissions, currentRole, pushToast]
  );

  const resetDemoData = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setState(buildCleanState());
    pushToast('info', 'Veriler Sıfırlandı', 'Sistem temiz başlangıç durumuna döndürüldü.');
  }, [pushToast]);

  const value = useMemo<AppContextValue>(
    () => ({
      activeTab,
      setActiveTab,
      darkMode,
      toggleDarkMode,
      currentRole,
      setCurrentRole,
      permissions,
      currentUser,
      linkedProducer,
      login,
      register,
      logout,
      updateCurrentUserAddress,
      pendingProducerUsers,
      approveProducerRegistration,
      rejectProducerRegistration,
      producers: state.producers,
      prices: state.prices,
      advances: state.advances,
      deliveries: state.deliveries,
      payments: state.payments,
      stockMovements: state.stockMovements,
      stockVersions: state.stockVersions,
      auditLogs: state.auditLogs,
      disputes: state.disputes,
      rules: state.rules,
      toasts,
      dismissToast,
      pushToast,
      selectedReceiptDelivery: selectedReceiptDelivery
        ? (state.deliveries.find((d) => d.id === selectedReceiptDelivery.id) ??
          selectedReceiptDelivery)
        : null,
      setSelectedReceiptDelivery,
      preselectedPosProducerId,
      openPosForProducer,
      clearPreselectedPosProducer,
      addProducer,
      updateProducer,
      publishDailyPrice,
      issueAdvance,
      recordScaleDelivery,
      cancelDeliveryStorno,
      recordPayment,
      recordStockMovement,
      createDispute,
      resolveDispute,
      sendDisputeMessage,
      updateRules,
      exportBackupJson,
      importBackupJson,
      resetDemoData,
      getCurrentPriceForGrade,
      getEffectivePriceForProducer,
      setProducerCustomPrice,
      setProducerCustomPricesBatch,
    }),
    [
      activeTab,
      darkMode,
      toggleDarkMode,
      currentRole,
      permissions,
      currentUser,
      linkedProducer,
      login,
      register,
      logout,
      updateCurrentUserAddress,
      pendingProducerUsers,
      approveProducerRegistration,
      rejectProducerRegistration,
      state,
      toasts,
      dismissToast,
      pushToast,
      selectedReceiptDelivery,
      preselectedPosProducerId,
      openPosForProducer,
      clearPreselectedPosProducer,
      addProducer,
      updateProducer,
      publishDailyPrice,
      issueAdvance,
      recordScaleDelivery,
      cancelDeliveryStorno,
      recordPayment,
      recordStockMovement,
      createDispute,
      resolveDispute,
      sendDisputeMessage,
      updateRules,
      exportBackupJson,
      importBackupJson,
      resetDemoData,
      getCurrentPriceForGrade,
      getEffectivePriceForProducer,
      setProducerCustomPrice,
      setProducerCustomPricesBatch,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

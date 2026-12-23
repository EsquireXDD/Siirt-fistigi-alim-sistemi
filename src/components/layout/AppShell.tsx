import React, { useState } from 'react';
import {
  Home,
  Scale,
  Users,
  ClipboardList,
  TrendingUp,
  CreditCard,
  SlidersHorizontal,
  Sun,
  Moon,
  Menu,
  X,
  Sprout,
  LogOut,
  MessageSquareWarning,
  UserCog,
} from 'lucide-react';
import { ROLE_PERMISSIONS, type UserRole } from '../../domain/types';
import { useApp, type ActiveTab } from '../../store/AppContext';

interface NavItem {
  id: ActiveTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const PRIMARY_NAV: NavItem[] = [
  { id: 'home', label: 'Ana Sayfa', icon: Home },
  { id: 'pos', label: 'Hızlı Alım', icon: Scale },
  { id: 'deliveries', label: 'Alım Fişleri', icon: ClipboardList },
  { id: 'payments', label: 'Ödemeler', icon: CreditCard },
  { id: 'producers', label: 'Üreticiler', icon: Users },
  { id: 'profile', label: 'Üretici Profili', icon: UserCog },
  { id: 'disputes', label: 'İtiraz & Talepler', icon: MessageSquareWarning },
];

const SECONDARY_NAV: NavItem[] = [
  { id: 'prices', label: 'Yıllık Taban Fiyatlar', icon: TrendingUp },
  { id: 'rules', label: 'Kural Ayarları', icon: SlidersHorizontal },
];

const ALL_NAV = [...PRIMARY_NAV, ...SECONDARY_NAV];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    activeTab,
    setActiveTab,
    darkMode,
    toggleDarkMode,
    currentRole,
    setCurrentRole,
    currentUser,
    logout,
  } = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const visiblePrimaryNav = PRIMARY_NAV.filter(
    (item) => !(item.id === 'profile' && currentRole === 'ALICI')
  );

  const currentNav = ALL_NAV.find((n) => n.id === activeTab);

  const renderNavButton = (item: NavItem, onSelect?: () => void) => {
    const Icon = item.icon;
    const isActive = activeTab === item.id;
    return (
      <button
        key={item.id}
        onClick={() => {
          setActiveTab(item.id);
          onSelect?.();
        }}
        className={`relative w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-all ${
          isActive
            ? 'bg-emerald-50/90 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 shadow-2xs'
            : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-200'
        }`}
      >
        {isActive && (
          <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-emerald-600 dark:bg-emerald-400" />
        )}
        <Icon
          className={`w-4 h-4 ${
            isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'
          }`}
        />
        {item.label}
      </button>
    );
  };

  return (
    <div className="min-h-screen flex bg-[#F7F8FA] dark:bg-slate-950 text-slate-800 dark:text-slate-100">
      {/* Minimal Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-56 shrink-0 border-r border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900 sticky top-0 h-screen">
        <div className="h-14 px-4 flex items-center gap-2.5 border-b border-slate-100 dark:border-slate-800/80">
          <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
            <Sprout className="w-4 h-4" />
          </div>
          <span className="font-bold tracking-tight text-sm text-slate-900 dark:text-white">
            Fıstık<span className="text-emerald-600 dark:text-emerald-400">Pro</span>
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-5 overflow-y-auto">
          <div className="space-y-0.5">
            <div className="px-3 pb-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
              Menü
            </div>
            {visiblePrimaryNav.map((item) => renderNavButton(item))}
          </div>

          {currentRole === 'YONETICI' && (
            <div className="space-y-0.5">
              <div className="px-3 pb-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                Yönetim
              </div>
              {SECONDARY_NAV.map((item) => renderNavButton(item))}
            </div>
          )}
        </nav>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-64 bg-white dark:bg-[#11161D] h-full p-4 flex flex-col shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Sprout className="w-4 h-4 text-emerald-600" />
                FıstıkPro
              </div>
              <button onClick={() => setMobileMenuOpen(false)} className="p-1.5 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 py-4 space-y-4 overflow-y-auto">
              <div className="space-y-0.5">
                <div className="px-3 pb-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                  Menü
                </div>
                {visiblePrimaryNav.map((item) => renderNavButton(item, () => setMobileMenuOpen(false)))}
              </div>
              {currentRole === 'YONETICI' && (
                <div className="space-y-0.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="px-3 pb-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                    Yönetim
                  </div>
                  {SECONDARY_NAV.map((item) =>
                    renderNavButton(item, () => setMobileMenuOpen(false))
                  )}
                </div>
              )}
            </nav>
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Single-Row Top Bar */}
        <header className="sticky top-0 z-20 h-14 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80 px-4 lg:px-8 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              aria-label="Menüyü aç"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white truncate">
              {currentNav?.label}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {currentUser && (
              <div className="hidden md:flex items-center gap-2 pr-1">
                <div className="w-7 h-7 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center justify-center shrink-0">
                  {currentUser.fullName
                    .split(' ')
                    .map((n) => n[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
                </div>
                <span className="text-xs text-slate-600 dark:text-slate-300 font-medium max-w-[130px] truncate">
                  {currentUser.fullName}
                </span>
              </div>
            )}
            {currentUser?.role === 'YONETICI' ? (
              <select
                value={currentRole}
                onChange={(e) => setCurrentRole(e.target.value as UserRole)}
                title="Yönetici Rol Önizleme (RBAC)"
                className="max-w-[135px] sm:max-w-none truncate px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-emerald-500"
              >
                {(Object.keys(ROLE_PERMISSIONS) as UserRole[]).map((role) => (
                  <option key={role} value={role}>
                    {ROLE_PERMISSIONS[role].label}
                  </option>
                ))}
              </select>
            ) : (
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/70 dark:border-emerald-500/25 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                {ROLE_PERMISSIONS[currentRole].label}
              </span>
            )}
            {activeTab !== 'pos' && (
              <button
                onClick={() => setActiveTab('pos')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors"
              >
                <Scale className="w-3.5 h-3.5" />
                Yeni Alım
              </button>
            )}
            <button
              onClick={toggleDarkMode}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title={darkMode ? 'Aydınlık Tema' : 'Karanlık Tema'}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              onClick={logout}
              className="p-2 rounded-lg text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
              title="Çıkış Yap"
              aria-label="Çıkış Yap"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Page Content with generous calm spacing */}
        <main className="flex-1 p-5 lg:p-8 max-w-6xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}

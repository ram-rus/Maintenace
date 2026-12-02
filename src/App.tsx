/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ReactNode, useMemo, useState } from 'react';
import {
  ClipboardList,
  Download,
  Gauge,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings,
  Truck,
  User,
  Users,
  X,
} from 'lucide-react';
import { AuditLogView } from './components/AuditLogView';
import { BulkOdometerView } from './components/BulkOdometerView';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  ActiveStatusExportFilter,
  ExportModal,
} from './components/ExportModal';
import { ImportUnitsModal } from './components/ImportUnitsModal';
import { LoginGateView } from './components/LoginGateView';
import { ServiceLogModal } from './components/ServiceLogModal';
import { ServiceTypesView } from './components/ServiceTypesView';
import { SettingsView } from './components/SettingsView';
import { UnitDetailView } from './components/UnitDetailView';
import { UnitFormModal } from './components/UnitFormModal';
import { UnitListView } from './components/UnitListView';
import { UsersManagementView } from './components/UsersManagementView';
import { FleetProvider, useFleet } from './context/FleetContext';
import { FleetUnit, ServiceLog } from './types/fleet';

type NavTab =
  | 'dashboard'
  | 'units'
  | 'odometer'
  | 'services'
  | 'users'
  | 'audit'
  | 'settings';

function ArmadaWorkspace() {
  const { user, currentUserProfile, userRole, units, signOutGoogle } =
    useFleet();
  const isAdmin = userRole === 'Admin';
  const canInput = userRole === 'Input' || userRole === 'Admin';

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [headerSearch, setHeaderSearch] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('mms_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('mms_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // Abaikan jika storage tidak tersedia
      }
      return next;
    });
  };

  const [showServiceModal, setShowServiceModal] = useState(false);
  const [serviceModalUnitId, setServiceModalUnitId] = useState<string | null>(
    null
  );
  const [serviceModalTypeId, setServiceModalTypeId] = useState<string | null>(
    null
  );
  const [editingServiceLog, setEditingServiceLog] = useState<ServiceLog | null>(
    null
  );

  const [showImportModal, setShowImportModal] = useState(false);
  const [showUnitForm, setShowUnitForm] = useState(false);
  const [editingUnit, setEditingUnit] = useState<FleetUnit | null>(null);

  const [showExportModal, setShowExportModal] = useState(false);
  const [exportStatusFilter, setExportStatusFilter] = useState<
    ActiveStatusExportFilter | undefined
  >(undefined);
  const [recentSavedService, setRecentSavedService] = useState<{
    log: ServiceLog;
    mode: 'create' | 'update';
  } | null>(null);

  const openCatatServis = (unitId?: string, serviceTypeId?: string) => {
    if (!canInput) return;
    setEditingServiceLog(null);
    setServiceModalUnitId(unitId ?? null);
    setServiceModalTypeId(serviceTypeId ?? null);
    setShowServiceModal(true);
  };

  const openEditServiceLog = (log: ServiceLog) => {
    if (!isAdmin) return;
    setEditingServiceLog(log);
    setServiceModalUnitId(log.unitId);
    setServiceModalTypeId(log.serviceTypeId);
    setShowServiceModal(true);
  };

  const openExport = (filter?: ActiveStatusExportFilter) => {
    setExportStatusFilter(filter);
    setShowExportModal(true);
  };

  const openUnitDetail = (unitId: string) => {
    setSelectedUnitId(unitId);
    setHeaderSearch('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavClick = (tab: NavTab) => {
    setSelectedUnitId(null);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activeUnitsCount = useMemo(
    () => units.filter((u) => !u.isDeleted && u.aktif).length,
    [units]
  );

  const quickSearchResults = useMemo(() => {
    const q = headerSearch.trim().toUpperCase();
    if (!q) return [];
    return units
      .filter((u) => {
        if (u.isDeleted) return false;
        return (
          u.noPol.toUpperCase().includes(q) ||
          (u.sopir || '').toUpperCase().includes(q) ||
          (u.merkType || '').toUpperCase().includes(q) ||
          (u.tipe || '').toUpperCase().includes(q)
        );
      })
      .sort((a, b) => a.noPol.localeCompare(b.noPol))
      .slice(0, 8);
  }, [headerSearch, units]);

  const navItems: Array<{
    id: NavTab;
    label: string;
    shortLabel: string;
    icon: ReactNode;
  }> = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      shortLabel: 'Dashboard',
      icon: <LayoutDashboard className="w-5 h-5" />,
    },
    {
      id: 'units',
      label: 'Data Unit',
      shortLabel: 'Unit',
      icon: <Truck className="w-5 h-5" />,
    },
    ...(canInput
      ? [
          {
            id: 'odometer' as NavTab,
            label: 'Odometer',
            shortLabel: 'Odometer',
            icon: <Gauge className="w-5 h-5" />,
          },
        ]
      : []),
    ...(isAdmin
      ? [
          {
            id: 'services' as NavTab,
            label: 'Jenis Servis',
            shortLabel: 'Servis',
            icon: <ClipboardList className="w-5 h-5" />,
          },
          {
            id: 'users' as NavTab,
            label: 'Pengguna',
            shortLabel: 'Pengguna',
            icon: <Users className="w-5 h-5" />,
          },
          {
            id: 'audit' as NavTab,
            label: 'Audit Log',
            shortLabel: 'Audit',
            icon: <History className="w-5 h-5" />,
          },
          {
            id: 'settings' as NavTab,
            label: 'Pengaturan',
            shortLabel: 'Atur',
            icon: <Settings className="w-5 h-5" />,
          },
        ]
      : []),
  ];

  const effectiveTab: NavTab = navItems.some((item) => item.id === activeTab)
    ? activeTab
    : 'dashboard';

  const displayName =
    currentUserProfile?.displayName || user?.displayName || 'Pengguna';
  const displayEmail = currentUserProfile?.email || user?.email || '';

  return (
    <div className="min-h-screen bg-[#f7f9fb] text-[#0f172a] flex">
      {/* Desktop Left Sidebar (bisa diperkecil ke mode ikon & logo saja + pop-up label) */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:justify-between fixed left-0 top-0 h-full bg-white z-40 shadow-[0_1px_8px_rgba(0,0,0,0.04)] border-r border-slate-200/70 transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-20' : 'w-72'
        }`}
      >
        <div className="flex flex-col min-h-0 flex-1">
          {/* Brand Header */}
          <div
            className={`h-16 flex items-center shrink-0 ${
              sidebarCollapsed ? 'px-2 justify-center' : 'px-4'
            }`}
          >
            <button
              type="button"
              onClick={() => handleNavClick('dashboard')}
              title="Dashboard MMS Fleet"
              className={`flex items-center text-left min-w-0 ${
                sidebarCollapsed ? 'justify-center' : 'gap-2.5 w-full'
              }`}
            >
              <div className="w-10 h-10 p-1.5 rounded-lg bg-white border border-slate-200/80 flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
                <img
                  src="/assets/aistudio/LOGO_497374b6.png"
                  alt="Logo MMS"
                  className="w-full h-full object-contain"
                />
              </div>
              {!sidebarCollapsed && (
                <div className="min-w-0 flex-1">
                  <span className="font-display text-sm font-bold text-[#0f172a] tracking-tight block leading-tight">
                    MMS FLEET
                  </span>
                  <span className="text-[10px] font-semibold text-[#64748b] uppercase tracking-[0.02em] block leading-tight mt-0.5">
                    PT MANDIRI MAKMUR SEMPURNA
                  </span>
                </div>
              )}
            </button>
          </div>

          {/* Operational Context Summary */}
          <div className={sidebarCollapsed ? 'px-2 py-2 shrink-0' : 'px-4 py-2 shrink-0'}>
            {sidebarCollapsed ? (
              <div
                className="relative group bg-[#f2f4f6] rounded-lg py-2 flex flex-col items-center justify-center cursor-default"
                title={`${activeUnitsCount} Unit Aktif (${userRole})`}
              >
                <span className="text-xs font-bold text-[#0f172a] tabular-nums leading-none">
                  {activeUnitsCount}
                </span>
                <span className="text-[9px] font-semibold text-[#64748b] uppercase mt-0.5">
                  Unit
                </span>
                <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-full ml-3 px-3 py-1.5 rounded-lg bg-[#0f172a] text-white text-xs font-semibold shadow-lg whitespace-nowrap z-50">
                  {activeUnitsCount} Unit Aktif · {userRole}
                </div>
              </div>
            ) : (
              <div className="bg-[#f2f4f6] rounded-lg px-3 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-[#0f172a] block truncate tabular-nums">
                    {activeUnitsCount} Unit Aktif
                  </span>
                  <span className="text-[11px] text-[#64748b] block truncate">
                    Jadwal Servis Armada
                  </span>
                </div>
                <span
                  className={`px-2 py-0.5 text-[10px] font-bold rounded shrink-0 ${
                    userRole === 'Admin'
                      ? 'bg-[#0037b0] text-white'
                      : userRole === 'Input'
                        ? 'bg-[#dce1ff] text-[#0037b0]'
                        : 'bg-white text-[#434655] border border-slate-200'
                  }`}
                >
                  {userRole}
                </span>
              </div>
            )}
          </div>

          {/* Primary Sidebar Navigation */}
          <div
            className={`pt-2 flex-1 ${
              sidebarCollapsed
                ? 'px-2 overflow-visible'
                : 'px-4 overflow-y-auto'
            }`}
          >
            {!sidebarCollapsed && (
              <span className="px-3 text-[11px] font-semibold text-[#64748b] uppercase tracking-wider block mb-1.5">
                Navigasi Operasional
              </span>
            )}
            <nav aria-label="Navigasi utama" className="flex flex-col gap-1.5">
              {navItems.map((item) => {
                const active =
                  item.id === 'units'
                    ? Boolean(selectedUnitId) || effectiveTab === 'units'
                    : !selectedUnitId && effectiveTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    aria-label={item.label}
                    onClick={() => handleNavClick(item.id)}
                    className={`relative group min-h-[44px] flex items-center rounded-lg text-sm transition-colors whitespace-nowrap shrink-0 ${
                      sidebarCollapsed
                        ? 'w-12 h-11 mx-auto justify-center px-0'
                        : 'gap-3 px-3.5 py-2.5 text-left'
                    } ${
                      active
                        ? 'bg-[#0037b0] text-white font-semibold shadow-xs'
                        : 'text-[#434655] hover:bg-[#e6e8ea]/70 hover:text-[#0f172a] font-medium'
                    }`}
                  >
                    <span className="shrink-0">{item.icon}</span>
                    {!sidebarCollapsed && (
                      <span className="truncate">{item.label}</span>
                    )}
                    {sidebarCollapsed && (
                      <span className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity absolute left-full ml-3 px-3 py-1.5 rounded-lg bg-[#0f172a] text-white text-xs font-semibold shadow-lg whitespace-nowrap z-50">
                        {item.label}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>

        {/* Bottom User Profile Card */}
        <div className={sidebarCollapsed ? 'p-2.5 shrink-0' : 'p-4 shrink-0'}>
          {sidebarCollapsed ? (
            <div className="flex flex-col items-center gap-2">
              <div className="relative group">
                <button
                  type="button"
                  onClick={toggleSidebarCollapsed}
                  title="Perbesar menu samping"
                  aria-label="Perbesar menu samping"
                  className="w-10 h-10 rounded-full bg-[#0037b0] text-white flex items-center justify-center shadow-xs hover:bg-[#1d4ed8] transition-colors"
                >
                  <User className="w-4 h-4" />
                </button>
                <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-full top-1/2 -translate-y-1/2 ml-3 px-3 py-1.5 rounded-lg bg-[#0f172a] text-white text-xs shadow-lg whitespace-nowrap z-50">
                  <div className="font-semibold">{displayName}</div>
                  <div className="text-[10px] text-slate-300">
                    {userRole} · Klik untuk perbesar menu
                  </div>
                </div>
              </div>
              <div className="relative group">
                <button
                  type="button"
                  onClick={signOutGoogle}
                  title="Keluar"
                  aria-label="Keluar"
                  className="w-10 h-10 rounded-lg bg-[#f2f4f6] flex items-center justify-center text-[#434655] hover:bg-red-50 hover:text-red-700 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                </button>
                <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-full top-1/2 -translate-y-1/2 ml-3 px-3 py-1.5 rounded-lg bg-[#0f172a] text-white text-xs font-semibold shadow-lg whitespace-nowrap z-50">
                  Keluar
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-[#f2f4f6] rounded-xl p-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-[#0037b0] text-white flex items-center justify-center shrink-0">
                  <User className="w-4 h-4" />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-xs font-semibold text-[#0f172a] truncate">
                    {displayName}
                  </span>
                  <span className="text-[11px] text-[#64748b] truncate">
                    {displayEmail || userRole}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={signOutGoogle}
                title="Keluar"
                aria-label="Keluar"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#434655] hover:bg-[#e6e8ea] hover:text-red-700 transition-colors shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Right Workspace Column */}
      <div
        className={`flex-1 flex flex-col min-w-0 min-h-screen transition-[padding] duration-200 ${
          sidebarCollapsed ? 'lg:pl-20' : 'lg:pl-72'
        }`}
      >
        {/* Top Header Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-md shadow-[0_1px_8px_rgba(0,0,0,0.04)] border-b border-slate-200/70 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
          {/* Desktop Sidebar Collapse / Expand Toggle (Garis 3 Modern) */}
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            title={sidebarCollapsed ? 'Tampilkan menu lengkap' : 'Kecilkan menu samping'}
            aria-label={sidebarCollapsed ? 'Tampilkan menu lengkap' : 'Kecilkan menu samping'}
            className="hidden lg:inline-flex w-10 h-10 rounded-lg bg-[#f2f4f6] hover:bg-[#e6e8ea] text-[#0f172a] items-center justify-center transition-colors shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>

          {/* Mobile Brand Mark */}
          <button
            type="button"
            onClick={() => handleNavClick('dashboard')}
            className="lg:hidden flex items-center gap-2 shrink-0 text-left"
          >
            <div className="w-9 h-9 p-1.5 rounded-lg bg-white border border-slate-200/80 flex items-center justify-center shrink-0">
              <img
                src="/assets/aistudio/LOGO_497374b6.png"
                alt="Logo MMS"
                className="w-full h-full object-contain"
              />
            </div>
            <span className="font-display text-sm font-bold text-[#0f172a] whitespace-nowrap hidden sm:inline">
              MMS FLEET
            </span>
          </button>

          {/* Quick Unit Search */}
          <div className="relative flex-1 max-w-xl">
            <Search className="w-4 h-4 text-[#64748b] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={headerSearch}
              onChange={(e) => setHeaderSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && quickSearchResults.length > 0) {
                  openUnitDetail(quickSearchResults[0].id);
                } else if (e.key === 'Escape') {
                  setHeaderSearch('');
                }
              }}
              placeholder="Cari No Polisi (B 9526 FXT), sopir, atau tipe..."
              className="w-full h-10 pl-9 pr-8 bg-[#f2f4f6] text-[#0f172a] placeholder:text-[#64748b] rounded-lg text-xs sm:text-sm outline-none focus:bg-white focus:ring-2 focus:ring-[#0037b0] transition-all"
            />
            {headerSearch && (
              <button
                type="button"
                onClick={() => setHeaderSearch('')}
                aria-label="Hapus pencarian"
                className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded flex items-center justify-center text-[#64748b] hover:text-[#0f172a]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {headerSearch.trim() !== '' && (
              <div className="absolute left-0 right-0 top-11 bg-white rounded-xl shadow-lg border border-slate-200 overflow-hidden z-50 max-h-80 overflow-y-auto">
                {quickSearchResults.length === 0 ? (
                  <div className="p-3 text-xs text-[#64748b]">
                    Tidak ada unit yang cocok dengan "{headerSearch}".
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {quickSearchResults.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => openUnitDetail(u.id)}
                        className="w-full min-h-[44px] px-3.5 py-2.5 text-left hover:bg-[#f2f4f6] flex items-center justify-between gap-2 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="font-mono-tabular text-xs sm:text-sm font-bold text-[#0f172a]">
                            {u.noPol}
                          </div>
                          <div className="text-[11px] text-[#64748b] truncate">
                            {u.tipe}
                            {u.merkType ? ` · ${u.merkType}` : ''}
                            {u.sopir ? ` · ${u.sopir}` : ''}
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                            u.aktif
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {u.aktif ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Header Actions */}
          <div className="flex items-center gap-2 shrink-0">
            {canInput ? (
              <button
                type="button"
                onClick={() =>
                  openCatatServis(selectedUnitId || undefined, undefined)
                }
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 text-xs font-semibold text-white bg-[#0037b0] rounded-lg hover:bg-[#1d4ed8] transition-colors whitespace-nowrap shrink-0 shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">Catat Servis</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openExport()}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0f172a] bg-[#f2f4f6] rounded-lg hover:bg-[#e6e8ea] transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Ekspor</span>
              </button>
            )}

            <button
              type="button"
              onClick={signOutGoogle}
              title="Keluar"
              aria-label="Keluar"
              className="lg:hidden min-h-[40px] min-w-[40px] inline-flex items-center justify-center px-2.5 py-2 text-xs font-semibold text-[#434655] bg-[#f2f4f6] rounded-lg hover:bg-red-50 hover:text-red-700 transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 w-full max-w-[1560px] mx-auto px-3.5 sm:px-6 py-5 sm:py-6 pb-24 lg:pb-10">
          {selectedUnitId ? (
            <UnitDetailView
              unitId={selectedUnitId}
              onBack={() => setSelectedUnitId(null)}
              onOpenCatatServis={(uId, stId) => openCatatServis(uId, stId)}
              onEditServiceLog={openEditServiceLog}
              onEditUnit={(u) => {
                if (!isAdmin) return;
                setEditingUnit(u);
                setShowUnitForm(true);
              }}
            />
          ) : effectiveTab === 'dashboard' ? (
            <DashboardView
              onSelectUnit={openUnitDetail}
              onOpenCatatServis={(uId, stId) => openCatatServis(uId, stId)}
              onOpenImport={() => {
                if (isAdmin) setShowImportModal(true);
              }}
              onOpenAddUnit={() => {
                if (!isAdmin) return;
                setEditingUnit(null);
                setShowUnitForm(true);
              }}
              onOpenExport={(filter) => openExport(filter)}
              recentSavedService={recentSavedService}
              onDismissRecentSaved={() => setRecentSavedService(null)}
            />
          ) : effectiveTab === 'units' ? (
            <UnitListView
              onSelectUnit={openUnitDetail}
              onOpenAddUnit={() => {
                if (!isAdmin) return;
                setEditingUnit(null);
                setShowUnitForm(true);
              }}
              onOpenImport={() => {
                if (isAdmin) setShowImportModal(true);
              }}
              onOpenExport={(filter) => openExport(filter)}
            />
          ) : effectiveTab === 'odometer' ? (
            <BulkOdometerView onSelectUnit={openUnitDetail} />
          ) : effectiveTab === 'services' ? (
            <ServiceTypesView />
          ) : effectiveTab === 'users' ? (
            <UsersManagementView />
          ) : effectiveTab === 'audit' ? (
            <AuditLogView />
          ) : (
            <SettingsView />
          )}
        </main>
      </div>

      {/* Mobile / Tablet Bottom Tab Navigation */}
      <nav
        aria-label="Navigasi seluler"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 flex items-center justify-around overflow-x-auto h-16 px-1 shadow-[0_-2px_10px_rgba(15,23,42,0.05)]"
      >
        {navItems.map((item) => {
          const active =
            item.id === 'units'
              ? Boolean(selectedUnitId) || effectiveTab === 'units'
              : !selectedUnitId && effectiveTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`flex-1 min-w-[54px] flex flex-col items-center justify-center min-h-[44px] px-1 rounded-lg transition-colors ${
                active
                  ? 'text-[#0037b0] font-semibold'
                  : 'text-[#64748b] hover:text-[#0f172a]'
              }`}
            >
              {item.icon}
              <span className="text-[10px] mt-1 whitespace-nowrap">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      {canInput && (
        <ServiceLogModal
          open={showServiceModal}
          initialUnitId={serviceModalUnitId}
          initialServiceTypeId={serviceModalTypeId}
          editingLog={editingServiceLog}
          onSaved={(log, mode) => setRecentSavedService({ log, mode })}
          onClose={() => {
            setShowServiceModal(false);
            setEditingServiceLog(null);
          }}
        />
      )}
      {isAdmin && (
        <>
          <ImportUnitsModal
            open={showImportModal}
            onClose={() => setShowImportModal(false)}
          />
          <UnitFormModal
            open={showUnitForm}
            editingUnit={editingUnit}
            onClose={() => {
              setShowUnitForm(false);
              setEditingUnit(null);
            }}
          />
        </>
      )}
      <ExportModal
        open={showExportModal}
        activeStatusFilter={exportStatusFilter}
        onClose={() => setShowExportModal(false)}
      />
    </div>
  );
}

function AuthGate() {
  const { authStatus } = useFleet();
  if (authStatus !== 'authenticated') {
    return <LoginGateView />;
  }
  return <ArmadaWorkspace />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <FleetProvider>
        <AuthGate />
      </FleetProvider>
    </ErrorBoundary>
  );
}

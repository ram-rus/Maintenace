/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ReactNode, useState } from 'react';
import {
  ClipboardList,
  Download,
  Gauge,
  History,
  LayoutDashboard,
  LogOut,
  Plus,
  Settings,
  Truck,
  Users,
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
  const { user, currentUserProfile, userRole, signOutGoogle } = useFleet();
  const isAdmin = userRole === 'Admin';
  const canInput = userRole === 'Input' || userRole === 'Admin';

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);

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
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavClick = (tab: NavTab) => {
    setSelectedUnitId(null);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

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
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="min-w-0 flex items-center gap-3">
            <button
              type="button"
              onClick={() => handleNavClick('dashboard')}
              className="text-sm sm:text-base lg:text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left"
            >
              Jadwal Servis Armada MMS
            </button>
          </div>

          <nav
            aria-label="Navigasi utama"
            className="hidden lg:flex items-center gap-4 xl:gap-5 text-xs xl:text-sm font-medium overflow-x-auto"
          >
            {navItems.map((item) => {
              const active = !selectedUnitId && effectiveTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                    active
                      ? 'text-blue-700 border-blue-700 font-semibold'
                      : 'text-slate-600 border-transparent hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0 min-w-0">
            <div className="text-right min-w-0 max-w-[140px] sm:max-w-[220px]">
              <div className="flex items-center justify-end gap-1.5">
                <span className="text-[11px] sm:text-xs font-bold text-slate-900 truncate">
                  {displayName}
                </span>
                <span
                  className={`px-1.5 py-0.5 text-[10px] font-bold rounded border shrink-0 ${
                    userRole === 'Admin'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : userRole === 'Input'
                        ? 'bg-blue-50 text-blue-800 border-blue-200'
                        : 'bg-slate-100 text-slate-700 border-slate-300'
                  }`}
                >
                  {userRole}
                </span>
              </div>
              <div className="text-[10px] sm:text-[11px] text-slate-500 truncate">
                {displayEmail}
              </div>
            </div>

            {canInput ? (
              <button
                type="button"
                onClick={() =>
                  openCatatServis(selectedUnitId || undefined, undefined)
                }
                className="min-h-[38px] sm:min-h-[40px] inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">Catat Servis</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openExport()}
                className="min-h-[38px] sm:min-h-[40px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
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
              className="min-h-[38px] sm:min-h-[40px] inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-7 pb-24 lg:pb-10">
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
          <BulkOdometerView />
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

      {/* Mobile / Tablet Bottom Tab Navigation */}
      <nav
        aria-label="Navigasi seluler"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 flex items-center justify-around overflow-x-auto h-16 px-1"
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
              className={`flex-1 min-w-[54px] flex flex-col items-center justify-center min-h-[44px] px-1 ${
                active ? 'text-blue-700 font-semibold' : 'text-slate-500'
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

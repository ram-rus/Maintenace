import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Download,
  Droplets,
  FileSpreadsheet,
  Filter,
  FlaskConical,
  Plus,
  RefreshCw,
  Search,
  Wrench,
  X,
} from 'lucide-react';
import { useFleet } from '../context/FleetContext';
import { getFriendlyFirestoreErrorMessage } from '../firebase';
import { ActiveStatusExportFilter } from './ExportModal';
import {
  ServiceStatusCode,
  ServiceType,
  UnitServiceEvaluation,
} from '../types/fleet';
import {
  evaluateUnitLeak,
  evaluateUnitService,
  formatKm,
  formatTanggalId,
  getAllAvailableUnitTypes,
  isCoolantService,
  isOliMesinService,
  sortEvaluationsForPriorityList,
  todayIso,
} from '../utils/statusEngine';
import { STATUS_META, StatusBadge } from './StatusBadge';

const CORE_STATUS_ORDER: ServiceStatusCode[] = [
  'Lewat Jadwal',
  'Segera',
  'Waspada',
  'Aman',
  'Cek Data',
  'Belum Diisi',
];

export function DashboardView({
  onSelectUnit,
  onOpenCatatServis,
  onOpenImport,
  onOpenAddUnit,
  onOpenExport,
}: {
  onSelectUnit: (unitId: string) => void;
  onOpenCatatServis: (unitId?: string, serviceTypeId?: string) => void;
  onOpenImport: () => void;
  onOpenAddUnit: () => void;
  onOpenExport: (filter: ActiveStatusExportFilter) => void;
}) {
  const {
    units,
    serviceTypes,
    serviceLogs,
    odometerLogs,
    settings,
    userRole,
    loadSampleData,
    loading,
    syncError,
    clearSyncError,
    lastAutoSyncNotice,
    clearAutoSyncNotice,
    importAttachedRunningData,
    localRecoveryStats,
    recoverStage1LocalData,
    dismissLocalRecovery,
  } = useFleet();

  const isAdmin = userRole === 'Admin';
  const canInput = userRole === 'Input' || userRole === 'Admin';

  const [searchPol, setSearchPol] = useState('');
  const [filterTipe, setFilterTipe] = useState('SEMUA');
  const [filterStatus, setFilterStatus] = useState<'SEMUA' | ServiceStatusCode>(
    'SEMUA'
  );
  const [onlyDoubleOverdue, setOnlyDoubleOverdue] = useState(false);
  const [onlyCurigaBocor, setOnlyCurigaBocor] = useState(false);
  const [focusedServiceId, setFocusedServiceId] = useState<string | 'SEMUA'>(
    'SEMUA'
  );
  const [loadingSample, setLoadingSample] = useState(false);
  const [sampleError, setSampleError] = useState<string | null>(null);
  const [retryingSync, setRetryingSync] = useState(false);
  const [recoveringLocal, setRecoveringLocal] = useState(false);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [bannerErr, setBannerErr] = useState<string | null>(null);

  const today = todayIso();
  const activeUnits = useMemo(
    () => units.filter((u) => !u.isDeleted && u.aktif),
    [units]
  );

  const availableTypes = useMemo(
    () => getAllAvailableUnitTypes(units, settings),
    [units, settings]
  );

  // Hitung status curiga bocor per unit sekali di memori
  const leakByUnitId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof evaluateUnitLeak>>();
    activeUnits.forEach((u) => {
      map.set(u.id, evaluateUnitLeak(u.id, serviceLogs, settings, today));
    });
    return map;
  }, [activeUnits, serviceLogs, settings, today]);

  // Hitung evaluasi per jenis servis (dipisah per servis)
  const evaluationsByService = useMemo(() => {
    const map = new Map<string, UnitServiceEvaluation[]>();
    serviceTypes.forEach((st) => {
      const list = activeUnits.map((u) =>
        evaluateUnitService(u, st, serviceLogs, odometerLogs, settings, today)
      );
      map.set(st.id, sortEvaluationsForPriorityList(list));
    });
    return map;
  }, [activeUnits, odometerLogs, serviceLogs, serviceTypes, settings, today]);

  // Identifikasi unit lewat jadwal di dua servis sekaligus (Coolant & Oli Mesin)
  const doubleOverdueUnitIds = useMemo(() => {
    const coolantSvc = serviceTypes.find(isCoolantService);
    const oliSvc = serviceTypes.find(isOliMesinService);
    if (!coolantSvc || !oliSvc) return new Set<string>();

    const coolantOverdue = new Set(
      (evaluationsByService.get(coolantSvc.id) || [])
        .filter((e) => e.status === 'Lewat Jadwal')
        .map((e) => e.unit.id)
    );
    const both = new Set<string>();
    (evaluationsByService.get(oliSvc.id) || []).forEach((e) => {
      if (e.status === 'Lewat Jadwal' && coolantOverdue.has(e.unit.id)) {
        both.add(e.unit.id);
      }
    });
    return both;
  }, [evaluationsByService, serviceTypes]);

  const curigaBocorCount = useMemo(() => {
    let count = 0;
    leakByUnitId.forEach((info) => {
      if (info.isCurigaBocor) count++;
    });
    return count;
  }, [leakByUnitId]);

  const handleLoadSample = async () => {
    setSampleError(null);
    setLoadingSample(true);
    try {
      await loadSampleData();
    } catch (err) {
      setSampleError(
        getFriendlyFirestoreErrorMessage(err, 'Gagal memuat data contoh.')
      );
    } finally {
      setLoadingSample(false);
    }
  };

  const handleRetryCoolantSync = async () => {
    setBannerErr(null);
    setBannerSuccess(null);
    setRetryingSync(true);
    try {
      const res = await importAttachedRunningData();
      setBannerSuccess(
        `Sinkronisasi data coolant selesai (${res.unitsCount} unit, ${res.logsCount} riwayat servis, ${res.odoCount} odometer diperbarui).`
      );
    } catch (err) {
      setBannerErr(
        getFriendlyFirestoreErrorMessage(
          err,
          'Gagal menyinkronkan ulang data coolant.'
        )
      );
    } finally {
      setRetryingSync(false);
    }
  };

  const handleRecoverStage1Local = async () => {
    setBannerErr(null);
    setBannerSuccess(null);
    setRecoveringLocal(true);
    try {
      const res = await recoverStage1LocalData();
      setBannerSuccess(
        `Data dari penyimpanan lokal perangkat berhasil dipulihkan ke Firestore (${res.units} unit, ${res.logs} riwayat servis, ${res.odometerLogs} odometer).`
      );
    } catch (err) {
      setBannerErr(
        getFriendlyFirestoreErrorMessage(
          err,
          'Gagal memulihkan data lokal perangkat.'
        )
      );
    } finally {
      setRecoveringLocal(false);
    }
  };

  const handleSummaryCardClick = (
    serviceType: ServiceType,
    status: ServiceStatusCode
  ) => {
    setOnlyDoubleOverdue(false);
    setOnlyCurigaBocor(false);
    setFocusedServiceId(serviceType.id);
    setFilterStatus(status);
    const el = document.getElementById(`priority-section-${serviceType.id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleDoubleOverdueClick = () => {
    setOnlyDoubleOverdue((prev) => {
      const next = !prev;
      if (next) {
        setFilterStatus('SEMUA');
        setFocusedServiceId('SEMUA');
        setOnlyCurigaBocor(false);
      }
      return next;
    });
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-44 bg-white border border-slate-200 rounded-xl animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  // Empty state (belum ada unit sama sekali, tanpa data palsu)
  if (units.filter((u) => !u.isDeleted).length === 0) {
    return (
      <div className="space-y-4 max-w-3xl mx-auto">
        {isAdmin && localRecoveryStats.hasRecoverableData && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-amber-950 space-y-1">
              <div className="font-bold text-sm">
                Ditemukan data lokal sebelum pembaruan akun
              </div>
              <p>
                Tersedia {localRecoveryStats.units} unit,{' '}
                {localRecoveryStats.logs} riwayat servis, dan{' '}
                {localRecoveryStats.odometerLogs} catatan odometer di browser
                ini yang belum masuk ke Firestore.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={recoveringLocal}
                onClick={handleRecoverStage1Local}
                className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-white bg-amber-700 rounded-lg hover:bg-amber-800 disabled:opacity-50"
              >
                {recoveringLocal ? 'Memulihkan...' : 'Pulihkan ke Firestore'}
              </button>
              <button
                type="button"
                onClick={dismissLocalRecovery}
                className="min-h-[40px] px-3 py-2 text-xs font-medium text-amber-900 bg-white border border-amber-300 rounded-lg hover:bg-amber-100"
              >
                Abaikan
              </button>
            </div>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-10 text-center space-y-6">
          <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center mx-auto">
            <Wrench className="w-6 h-6" />
          </div>
          <div className="space-y-2 max-w-xl mx-auto">
            <h2 className="text-xl font-bold text-slate-900">
              Selamat Datang di Jadwal Servis Armada MMS
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {isAdmin
                ? 'Belum ada data unit armada. Mulai dengan mengimpor daftar unit dari file Excel/CSV PT Mandiri Makmur Sempurna, menambahkan unit secara manual, atau memuat data contoh khusus untuk uji coba.'
                : 'Belum ada data unit armada yang tersimpan. Silakan hubungi Admin untuk mengimpor atau menambahkan data unit terlebih dahulu.'}
            </p>
          </div>

          {(sampleError || bannerErr || syncError) && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700 max-w-md mx-auto">
              {sampleError || bannerErr || syncError}
            </div>
          )}
          {bannerSuccess && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 max-w-md mx-auto">
              {bannerSuccess}
            </div>
          )}

          {isAdmin && (
            <>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={onOpenImport}
                  className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-700 text-white text-sm font-semibold rounded-lg hover:bg-blue-800 transition-colors"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  Impor Unit Excel / CSV
                </button>
                <button
                  type="button"
                  onClick={onOpenAddUnit}
                  className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white text-slate-800 border border-slate-300 text-sm font-semibold rounded-lg hover:bg-slate-50 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  Tambah Unit Manual
                </button>
              </div>

              <div className="pt-4 border-t border-slate-200">
                <p className="text-xs text-slate-500 mb-2.5">
                  Ingin melihat simulasi jadwal, curiga bocor, dan status
                  sebelum mengimpor data asli?
                </p>
                <button
                  type="button"
                  disabled={loadingSample}
                  onClick={handleLoadSample}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 transition-colors disabled:opacity-50"
                >
                  <FlaskConical className="w-4 h-4" />
                  {loadingSample
                    ? 'Memuat Data Contoh...'
                    : 'Muat Data Contoh (Khusus Uji Coba)'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  const visibleServices =
    focusedServiceId === 'SEMUA'
      ? serviceTypes
      : serviceTypes.filter((s) => s.id === focusedServiceId);

  const hasActiveFilters =
    searchPol.trim() !== '' ||
    filterTipe !== 'SEMUA' ||
    filterStatus !== 'SEMUA' ||
    onlyDoubleOverdue ||
    onlyCurigaBocor ||
    focusedServiceId !== 'SEMUA';

  const resetFilters = () => {
    setSearchPol('');
    setFilterTipe('SEMUA');
    setFilterStatus('SEMUA');
    setOnlyDoubleOverdue(false);
    setOnlyCurigaBocor(false);
    setFocusedServiceId('SEMUA');
  };

  return (
    <div className="space-y-6">
      {/* Banner peringatan sinkronisasi atau pemulihan data lokal Tahap 1 */}
      {isAdmin && (syncError || bannerErr) && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-red-800">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-sm">
                Sinkronisasi Data Coolant Belum Lengkap
              </div>
              <p className="mt-0.5">{bannerErr || syncError}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={retryingSync}
              onClick={handleRetryCoolantSync}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${retryingSync ? 'animate-spin' : ''}`}
              />
              {retryingSync
                ? 'Menyinkronkan...'
                : 'Sinkronkan Ulang Data Coolant'}
            </button>
            <button
              type="button"
              onClick={() => {
                setBannerErr(null);
                clearSyncError();
              }}
              aria-label="Tutup peringatan"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center text-red-700 hover:bg-red-100 rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {isAdmin && localRecoveryStats.hasRecoverableData && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-amber-950 space-y-0.5">
            <div className="font-bold text-sm">
              Ditemukan data lokal dari browser yang belum tersinkron ke Firestore
            </div>
            <p>
              Ada {localRecoveryStats.units} pembaruan unit,{' '}
              {localRecoveryStats.logs} riwayat servis, dan{' '}
              {localRecoveryStats.odometerLogs} catatan odometer di perangkat
              ini yang belum tersimpan di server.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={recoveringLocal}
              onClick={handleRecoverStage1Local}
              className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-white bg-amber-700 rounded-lg hover:bg-amber-800 disabled:opacity-50"
            >
              {recoveringLocal ? 'Memulihkan...' : 'Pulihkan ke Firestore'}
            </button>
            <button
              type="button"
              onClick={dismissLocalRecovery}
              className="min-h-[40px] px-3 py-2 text-xs font-medium text-amber-900 bg-white border border-amber-300 rounded-lg hover:bg-amber-100"
            >
              Abaikan
            </button>
          </div>
        </div>
      )}

      {(bannerSuccess || lastAutoSyncNotice) && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs font-medium text-emerald-800">
          <span>{bannerSuccess || lastAutoSyncNotice}</span>
          <button
            type="button"
            onClick={() => {
              setBannerSuccess(null);
              clearAutoSyncNotice();
            }}
            aria-label="Tutup info"
            className="text-emerald-700 hover:text-emerald-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header ringkas dashboard */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Pantauan Jadwal Servis Armada
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {activeUnits.length} unit aktif dipantau · Diurutkan dari prioritas
            servis paling mendesak
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onOpenExport({
                searchPol,
                filterTipe,
                filterStatus,
                focusedServiceId,
                onlyDoubleOverdue,
                onlyCurigaBocor,
                unitAktifMode: 'aktif',
              })
            }
            className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <Download className="w-4 h-4" />
            Ekspor Excel / CSV
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={onOpenImport}
              className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Impor Excel
            </button>
          )}
        </div>
      </div>

      {/* 1. Kartu Ringkasan per Jenis Servis + 2. Kartu Khusus Lewat 2 Servis */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {serviceTypes.map((st) => {
          const evals = evaluationsByService.get(st.id) || [];
          const counts: Record<ServiceStatusCode, number> = {
            'Lewat Jadwal': 0,
            Segera: 0,
            Waspada: 0,
            Aman: 0,
            'Belum Diisi': 0,
            'Air Biasa': 0,
            'Cek Data': 0,
          };
          evals.forEach((ev) => {
            counts[ev.status]++;
          });
          const statusesToShow: ServiceStatusCode[] = isCoolantService(st)
            ? [...CORE_STATUS_ORDER, 'Air Biasa']
            : CORE_STATUS_ORDER;

          return (
            <div
              key={st.id}
              className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {st.nama}
                  </h2>
                  <p className="text-xs text-slate-500 font-mono-tabular">
                    {st.intervalKm
                      ? `${st.intervalKm.toLocaleString('id-ID')} km`
                      : 'Tanpa batas KM'}{' '}
                    / {st.intervalBulan ? `${st.intervalBulan} bln` : '-'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFocusedServiceId(
                      focusedServiceId === st.id ? 'SEMUA' : st.id
                    );
                    setFilterStatus('SEMUA');
                    setOnlyDoubleOverdue(false);
                  }}
                  className={`min-h-[36px] px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors ${
                    focusedServiceId === st.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {focusedServiceId === st.id ? 'Tampilkan Semua' : 'Fokus Daftar'}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {statusesToShow.map((statusCode) => {
                  const meta = STATUS_META[statusCode];
                  const count = counts[statusCode];
                  return (
                    <button
                      key={statusCode}
                      type="button"
                      onClick={() => handleSummaryCardClick(st, statusCode)}
                      className={`min-h-[54px] text-left p-2 rounded-lg border transition-colors ${meta.cardClass}`}
                    >
                      <div className="text-lg font-bold font-mono-tabular leading-none">
                        {count}
                      </div>
                      <div className="text-[11px] font-medium mt-1 truncate">
                        {meta.label}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}

        {/* Kartu Khusus: Lewat Jadwal di Dua Servis Sekaligus + Info Curiga Bocor */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Peringatan Gabungan
            </h2>
            <p className="text-xs text-slate-500">
              Prioritas tindakan bengkel segera
            </p>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleDoubleOverdueClick}
              className={`w-full min-h-[64px] flex items-center justify-between gap-3 p-3 rounded-lg border text-left transition-colors ${
                onlyDoubleOverdue
                  ? 'bg-red-700 text-white border-red-800'
                  : 'bg-red-50/80 hover:bg-red-100/80 text-red-900 border-red-200'
              }`}
            >
              <div className="space-y-0.5">
                <div className="text-xs font-bold">
                  Lewat jadwal di dua servis sekaligus
                </div>
                <div
                  className={`text-[11px] ${
                    onlyDoubleOverdue ? 'text-red-100' : 'text-red-700'
                  }`}
                >
                  Coolant & Oli Mesin sama-sama lewat jadwal
                </div>
              </div>
              <div className="text-2xl font-bold font-mono-tabular shrink-0">
                {doubleOverdueUnitIds.size}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setOnlyCurigaBocor((prev) => !prev);
                setOnlyDoubleOverdue(false);
              }}
              className={`w-full min-h-[52px] flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border text-left transition-colors ${
                onlyCurigaBocor
                  ? 'bg-amber-700 text-white border-amber-800'
                  : 'bg-amber-50/80 hover:bg-amber-100/80 text-amber-900 border-amber-300'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Droplets className="w-4 h-4 shrink-0" />
                <div className="truncate">
                  <div className="text-xs font-bold truncate">
                    Unit Curiga Bocor
                  </div>
                  <div
                    className={`text-[11px] truncate ${
                      onlyCurigaBocor ? 'text-amber-100' : 'text-amber-800'
                    }`}
                  >
                    &ge; {settings.leakThresholdCount}x tambah dalam{' '}
                    {settings.leakThresholdDays} hari
                  </div>
                </div>
              </div>
              <div className="text-xl font-bold font-mono-tabular shrink-0">
                {curigaBocorCount}
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* 3. Filter & Pencarian Cepat No Pol */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchPol}
              onChange={(e) => setSearchPol(e.target.value)}
              placeholder="Cari No Pol atau Sopir..."
              className="w-full min-h-[44px] pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <select
            value={filterTipe}
            onChange={(e) => setFilterTipe(e.target.value)}
            aria-label="Filter Tipe Unit"
            className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="SEMUA">Semua Tipe Unit</option>
            {availableTypes.map((t) => (
              <option key={t} value={t}>
                Tipe: {t}
              </option>
            ))}
          </select>

          <select
            value={filterStatus}
            onChange={(e) =>
              setFilterStatus(e.target.value as 'SEMUA' | ServiceStatusCode)
            }
            aria-label="Filter Status Servis"
            className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="SEMUA">Semua Status</option>
            <option value="Lewat Jadwal">Lewat Jadwal</option>
            <option value="Segera">Segera</option>
            <option value="Waspada">Waspada</option>
            <option value="Aman">Aman</option>
            <option value="Cek Data">Cek Data</option>
            <option value="Belum Diisi">Belum Diisi</option>
            <option value="Air Biasa">Air Biasa</option>
          </select>

          <select
            value={focusedServiceId}
            onChange={(e) => setFocusedServiceId(e.target.value)}
            aria-label="Pilih Jenis Servis"
            className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="SEMUA">Semua Jenis Servis</option>
            {serviceTypes.map((st) => (
              <option key={st.id} value={st.id}>
                Daftar: {st.nama}
              </option>
            ))}
          </select>
        </div>

        {hasActiveFilters && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-600">
            <div className="flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-blue-700" />
              <span>Filter aktif:</span>
              {onlyDoubleOverdue && (
                <strong className="text-red-700">
                  Lewat Jadwal di 2 Servis
                </strong>
              )}
              {onlyCurigaBocor && (
                <strong className="text-amber-800">Curiga Bocor</strong>
              )}
              {filterStatus !== 'SEMUA' && (
                <strong className="text-slate-900">{filterStatus}</strong>
              )}
              {filterTipe !== 'SEMUA' && (
                <strong className="text-slate-900">{filterTipe}</strong>
              )}
            </div>
            <button
              type="button"
              onClick={resetFilters}
              className="text-blue-700 font-semibold hover:underline"
            >
              Reset Filter
            </button>
          </div>
        )}
      </div>

      {/* 4. Daftar Prioritas per Jenis Servis (DIPISAH per servis, tidak pernah digabung) */}
      <div className="space-y-6">
        {visibleServices.map((st) => {
          const rawList = evaluationsByService.get(st.id) || [];
          const q = searchPol.trim().toUpperCase();

          const filteredList = rawList.filter((ev) => {
            if (
              q &&
              !ev.unit.noPol.includes(q) &&
              !ev.unit.sopir.toUpperCase().includes(q)
            ) {
              return false;
            }
            if (filterTipe !== 'SEMUA' && ev.unit.tipe !== filterTipe) {
              return false;
            }
            if (filterStatus !== 'SEMUA' && ev.status !== filterStatus) {
              return false;
            }
            if (onlyDoubleOverdue && !doubleOverdueUnitIds.has(ev.unit.id)) {
              return false;
            }
            if (onlyCurigaBocor) {
              const leak = leakByUnitId.get(ev.unit.id);
              if (!leak?.isCurigaBocor) return false;
            }
            return true;
          });

          // Untuk Coolant, pisahkan unit Air Biasa jika tidak sedang memfilter Air Biasa secara khusus
          const isCoolant = isCoolantService(st);
          const primaryRows =
            isCoolant && filterStatus !== 'Air Biasa'
              ? filteredList.filter((ev) => ev.status !== 'Air Biasa')
              : filteredList;
          const airBiasaRows =
            isCoolant && filterStatus === 'SEMUA'
              ? filteredList.filter((ev) => ev.status === 'Air Biasa')
              : [];

          return (
            <section
              key={st.id}
              id={`priority-section-${st.id}`}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden"
            >
              <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">
                    Daftar Prioritas — {st.nama}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {primaryRows.length} unit ditampilkan
                    {isCoolant && airBiasaRows.length > 0
                      ? ` · ${airBiasaRows.length} unit Air Biasa dipisahkan di bawah`
                      : ''}
                  </p>
                </div>
                {canInput && (
                  <button
                    type="button"
                    onClick={() => onOpenCatatServis(undefined, st.id)}
                    className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
                  >
                    + Catat {st.nama}
                  </button>
                )}
              </div>

              {primaryRows.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-500">
                  Tidak ada unit yang cocok dengan filter saat ini pada daftar{' '}
                  {st.nama}.
                </div>
              ) : (
                <>
                  {/* Tampilan Tabel Desktop */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                        <tr>
                          <th className="py-2.5 px-4 font-semibold">
                            No Pol / Unit
                          </th>
                          <th className="py-2.5 px-3 font-semibold">Status</th>
                          <th className="py-2.5 px-3 font-semibold text-right">
                            % Terpakai
                          </th>
                          <th className="py-2.5 px-3 font-semibold">Pemicu</th>
                          <th className="py-2.5 px-3 font-semibold text-right">
                            KM Saat Ini
                          </th>
                          <th className="py-2.5 px-3 font-semibold">
                            Ganti Terakhir
                          </th>
                          {canInput && (
                            <th className="py-2.5 px-4 font-semibold text-right">
                              Aksi
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {primaryRows.map((ev) => {
                          const leak = leakByUnitId.get(ev.unit.id);
                          return (
                            <tr
                              key={ev.unit.id}
                              className="hover:bg-slate-50/90 transition-colors"
                            >
                              <td className="py-3 px-4">
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => onSelectUnit(ev.unit.id)}
                                    className="font-mono-tabular font-bold text-slate-900 hover:text-blue-700 hover:underline text-left"
                                  >
                                    {ev.unit.noPol}
                                  </button>
                                  {leak?.isCurigaBocor && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-semibold bg-amber-100 text-amber-900 border border-amber-300 rounded">
                                      <Droplets className="w-3 h-3" />
                                      Curiga Bocor ({leak.recentTambahCount}x)
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-slate-500 mt-0.5">
                                  {ev.unit.tipe}
                                  {ev.unit.sopir ? ` · ${ev.unit.sopir}` : ''}
                                  {!ev.unit.odometerBerfungsi &&
                                    ' · Odo tidak berfungsi'}
                                </div>
                              </td>
                              <td className="py-3 px-3">
                                <div className="flex flex-col items-start gap-1">
                                  <StatusBadge status={ev.status} />
                                  {ev.cekTanggalGanti && (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700">
                                      <AlertCircle className="w-3 h-3" />
                                      Cek tanggal ganti
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-3 px-3 text-right font-mono-tabular">
                                {ev.pctTerpakai !== null ? (
                                  <div>
                                    <span className="font-bold text-slate-900">
                                      {ev.pctTerpakai.toFixed(0)}%
                                    </span>
                                    {ev.pctKm !== null &&
                                      ev.pctWaktu !== null && (
                                        <div className="text-[11px] text-slate-500">
                                          KM {ev.pctKm.toFixed(0)}% · Wkt{' '}
                                          {ev.pctWaktu.toFixed(0)}%
                                        </div>
                                      )}
                                  </div>
                                ) : (
                                  <span className="text-slate-400">-</span>
                                )}
                              </td>
                              <td className="py-3 px-3 text-xs font-medium text-slate-700">
                                {ev.pemicu || '-'}
                              </td>
                              <td className="py-3 px-3 text-right font-mono-tabular text-slate-700">
                                {ev.unit.odometerBerfungsi
                                  ? formatKm(ev.kmSaatIni)
                                  : 'Nonaktif'}
                              </td>
                              <td className="py-3 px-3 text-xs text-slate-600">
                                {ev.status === 'Air Biasa' ? (
                                  ev.bilasRadiator?.tanggalTerakhir ? (
                                    <div>
                                      <div>
                                        Bilas:{' '}
                                        {formatTanggalId(
                                          ev.bilasRadiator.tanggalTerakhir
                                        )}
                                      </div>
                                      <div className="text-slate-500">
                                        Status bilas: {ev.bilasRadiator.status}
                                      </div>
                                    </div>
                                  ) : (
                                    <span className="text-slate-400">
                                      Jadwal bilas opsional belum diisi
                                    </span>
                                  )
                                ) : ev.lastGantiLog ? (
                                  <div>
                                    <div className="font-medium text-slate-800">
                                      {formatTanggalId(ev.lastGantiLog.tanggal)}
                                    </div>
                                    <div className="font-mono-tabular text-slate-500">
                                      {formatKm(ev.lastGantiLog.kmSaatServis)}
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-slate-400">
                                    Belum tercatat
                                  </span>
                                )}
                              </td>
                              {canInput && (
                                <td className="py-3 px-4 text-right">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onOpenCatatServis(ev.unit.id, st.id)
                                    }
                                    className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                                  >
                                    Catat
                                  </button>
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Tampilan Kartu Mobile (nyaman di HP untuk mekanik) */}
                  <div className="md:hidden divide-y divide-slate-200">
                    {primaryRows.map((ev) => {
                      const leak = leakByUnitId.get(ev.unit.id);
                      return (
                        <div key={ev.unit.id} className="p-4 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onSelectUnit(ev.unit.id)}
                                className="font-mono-tabular text-base font-bold text-slate-900 hover:text-blue-700 text-left"
                              >
                                {ev.unit.noPol}
                              </button>
                              <div className="text-xs text-slate-500 truncate">
                                {ev.unit.tipe}
                                {ev.unit.sopir ? ` · ${ev.unit.sopir}` : ''}
                              </div>
                            </div>
                            <StatusBadge status={ev.status} compact />
                          </div>

                          {(ev.cekTanggalGanti || leak?.isCurigaBocor) && (
                            <div className="flex flex-wrap gap-2 text-xs">
                              {ev.cekTanggalGanti && (
                                <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                                  <AlertCircle className="w-3.5 h-3.5" />
                                  Cek tanggal ganti (&gt;200%)
                                </span>
                              )}
                              {leak?.isCurigaBocor && (
                                <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                                  <Droplets className="w-3.5 h-3.5" />
                                  Curiga Bocor ({leak.recentTambahCount}x)
                                </span>
                              )}
                            </div>
                          )}

                          <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                            <div>
                              <div className="text-slate-500">Terpakai</div>
                              <div className="font-mono-tabular font-bold text-slate-900">
                                {ev.pctTerpakai !== null
                                  ? `${ev.pctTerpakai.toFixed(0)}%`
                                  : '-'}
                                {ev.pemicu ? ` (${ev.pemicu})` : ''}
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-500">KM Kini</div>
                              <div className="font-mono-tabular font-medium text-slate-800">
                                {ev.unit.odometerBerfungsi
                                  ? formatKm(ev.kmSaatIni)
                                  : 'Nonaktif'}
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-500">Ganti Akhir</div>
                              <div className="font-medium text-slate-800 truncate">
                                {ev.lastGantiLog
                                  ? formatTanggalId(ev.lastGantiLog.tanggal)
                                  : '-'}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-end gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() => onSelectUnit(ev.unit.id)}
                              className="min-h-[40px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                            >
                              Detail Unit
                            </button>
                            {canInput && (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenCatatServis(ev.unit.id, st.id)
                                }
                                className="min-h-[40px] px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg"
                              >
                                Catat Servis
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {/* Bagian terpisah untuk unit Air Biasa di bawah daftar Coolant */}
              {isCoolant && airBiasaRows.length > 0 && (
                <div className="border-t border-sky-200 bg-sky-50/40 p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <StatusBadge status="Air Biasa" compact />
                      <h3 className="text-sm font-bold text-slate-900">
                        Unit Memakai Air Biasa ({airBiasaRows.length} unit)
                      </h3>
                    </div>
                    <span className="text-xs text-slate-600">
                      Dipisahkan dari jadwal ganti Coolant · Hanya pantau bilas
                      radiator opsional
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {airBiasaRows.map((ev) => {
                      const leak = leakByUnitId.get(ev.unit.id);
                      const bilas = ev.bilasRadiator;
                      return (
                        <div
                          key={ev.unit.id}
                          className="bg-white border border-sky-200 rounded-lg p-3 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onSelectUnit(ev.unit.id)}
                              className="font-mono-tabular font-bold text-sm text-slate-900 hover:text-blue-700 hover:underline"
                            >
                              {ev.unit.noPol}
                            </button>
                            <div className="text-xs text-slate-500 truncate">
                              {ev.unit.tipe}
                              {ev.unit.sopir ? ` · ${ev.unit.sopir}` : ''}
                            </div>
                            <div className="text-xs text-slate-700 mt-1">
                              Bilas:{' '}
                              <strong>
                                {bilas?.status || 'Belum Diisi'}
                              </strong>
                              {bilas?.jatuhTempoTanggal &&
                                ` (Tempo ${formatTanggalId(
                                  bilas.jatuhTempoTanggal
                                )})`}
                            </div>
                            {leak?.isCurigaBocor && (
                              <div className="text-[11px] font-semibold text-amber-800 mt-0.5">
                                Curiga Bocor ({leak.recentTambahCount}x)
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => onSelectUnit(ev.unit.id)}
                            className="min-h-[38px] px-2.5 py-1 text-xs font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 shrink-0"
                          >
                            Buka
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

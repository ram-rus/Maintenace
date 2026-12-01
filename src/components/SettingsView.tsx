import React, { useEffect, useState } from 'react';
import {
  Check,
  Database,
  FlaskConical,
  Lock,
  LogOut,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useFleet } from '../context/FleetContext';
import { getFriendlyFirestoreErrorMessage } from '../firebase';
import { ConfirmDialog } from './ConfirmDialog';

export function SettingsView() {
  const {
    settings,
    updateSettings,
    user,
    currentUserProfile,
    userRole,
    signOutGoogle,
    refreshFromFirestore,
    syncing,
    loadSampleData,
    importAttachedRunningData,
    clearLocalOrSampleData,
    auditLogs,
    units,
    localRecoveryStats,
    recoverStage1LocalData,
    syncError,
  } = useFleet();
  const isAdmin = userRole === 'Admin';

  const [leakCount, setLeakCount] = useState(
    String(settings.leakThresholdCount)
  );
  const [leakDays, setLeakDays] = useState(String(settings.leakThresholdDays));
  const [defaultKmDay, setDefaultKmDay] = useState(
    String(settings.defaultKmPerDay)
  );
  const [defaultWaspada, setDefaultWaspada] = useState(
    String(settings.defaultWaspadaPct)
  );
  const [defaultSegera, setDefaultSegera] = useState(
    String(settings.defaultSegeraPct)
  );
  const [newUnitType, setNewUnitType] = useState('');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);

  useEffect(() => {
    setLeakCount(String(settings.leakThresholdCount));
    setLeakDays(String(settings.leakThresholdDays));
    setDefaultKmDay(String(settings.defaultKmPerDay));
    setDefaultWaspada(String(settings.defaultWaspadaPct));
    setDefaultSegera(String(settings.defaultSegeraPct));
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg(null);
    setErrMsg(null);

    const n = Number(leakCount);
    const x = Number(leakDays);
    const kmDay = Number(defaultKmDay);
    const w = Number(defaultWaspada);
    const s = Number(defaultSegera);

    if (n < 1 || x < 1 || kmDay <= 0 || w < 1 || w >= s || s > 100) {
      setErrMsg('Periksa kembali angka pengaturan agar semua bernilai valid.');
      return;
    }

    try {
      await updateSettings({
        leakThresholdCount: Math.round(n),
        leakThresholdDays: Math.round(x),
        defaultKmPerDay: kmDay,
        defaultWaspadaPct: w,
        defaultSegeraPct: s,
      });
      setSavedMsg('Pengaturan berhasil disimpan.');
    } catch (err) {
      setErrMsg(
        getFriendlyFirestoreErrorMessage(err, 'Gagal menyimpan pengaturan.')
      );
    }
  };

  const handleAddUnitType = async () => {
    setSavedMsg(null);
    setErrMsg(null);
    const clean = newUnitType.toUpperCase().replace(/\s+/g, ' ').trim();
    if (!clean) return;
    try {
      await updateSettings({
        customUnitTypes: {
          ...(settings.customUnitTypes || {}),
          [clean]: true,
        },
      });
      setNewUnitType('');
      setSavedMsg(`Tipe unit "${clean}" ditambahkan.`);
    } catch (err) {
      setErrMsg(
        getFriendlyFirestoreErrorMessage(err, 'Gagal menambah tipe unit.')
      );
    }
  };

  if (!isAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-xl mx-auto text-center space-y-3">
        <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center mx-auto">
          <Lock className="w-5 h-5" />
        </div>
        <h2 className="text-lg font-bold text-slate-900">
          Anda tidak punya hak untuk aksi ini
        </h2>
        <p className="text-sm text-slate-600">
          Halaman pengaturan dan sinkronisasi sistem hanya tersedia untuk{' '}
          <strong>Admin</strong>.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
          Pengaturan & Sinkronisasi
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Sesuaikan ambang batas placeholder, parameter Curiga Bocor, dan
          koneksi Firestore
        </p>
      </div>

      {/* Status Koneksi Firebase */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-blue-700" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Penyimpanan Data: Firebase Firestore (Tersinkron)
              </h2>
              <p className="text-xs text-slate-500">
                Masuk sebagai{' '}
                <strong>
                  {currentUserProfile?.displayName ||
                    user?.displayName ||
                    user?.email}
                </strong>{' '}
                ({user?.email}) · Peran: {userRole}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncing}
              onClick={refreshFromFirestore}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`}
              />
              Muat Ulang Data
            </button>
            <button
              type="button"
              onClick={signOutGoogle}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar
            </button>
          </div>
        </div>
      </div>

      {/* Form Parameter Perhitungan */}
      <form
        onSubmit={handleSave}
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
      >
        <h2 className="text-base font-bold text-slate-900">
          Parameter Perhitungan & Peringatan
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">
              Curiga Bocor: Minimal Jumlah Tambah (N kali)
            </label>
            <input
              type="number"
              min="1"
              max="100"
              value={leakCount}
              onChange={(e) => setLeakCount(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">
              Curiga Bocor: Rentang Hari (X hari)
            </label>
            <input
              type="number"
              min="1"
              max="365"
              value={leakDays}
              onChange={(e) => setLeakDays(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">
              Default Rata-rata KM per Hari (jika riwayat belum cukup)
            </label>
            <input
              type="number"
              min="1"
              value={defaultKmDay}
              onChange={(e) => setDefaultKmDay(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">
                Default Waspada (%)
              </label>
              <input
                type="number"
                min="1"
                max="99"
                value={defaultWaspada}
                onChange={(e) => setDefaultWaspada(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">
                Default Segera (%)
              </label>
              <input
                type="number"
                min="2"
                max="100"
                value={defaultSegera}
                onChange={(e) => setDefaultSegera(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        </div>

        {savedMsg && (
          <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
            {savedMsg}
          </div>
        )}
        {errMsg && (
          <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
            {errMsg}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
          >
            <Check className="w-4 h-4" />
            Simpan Pengaturan
          </button>
        </div>
      </form>

      {/* Tambah Tipe Unit Custom */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <h2 className="text-base font-bold text-slate-900">
          Tambah Tipe Unit Baru
        </h2>
        <div className="flex gap-2">
          <input
            type="text"
            value={newUnitType}
            onChange={(e) => setNewUnitType(e.target.value.toUpperCase())}
            placeholder="Misal: TRONTON, WINGBOX 6X2"
            className="flex-1 min-h-[44px] px-3 py-2 text-sm uppercase border border-slate-300 rounded-lg"
          />
          <button
            type="button"
            onClick={handleAddUnitType}
            className="min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
          >
            Tambah
          </button>
        </div>
      </div>

      {/* Uji Coba Data Contoh & Reset */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <h2 className="text-base font-bold text-slate-900">
          Data Contoh & Pemeliharaan Data
        </h2>
        <p className="text-xs text-slate-600">
          Gunakan tombol di bawah untuk menyinkronkan dataset coolant berjalan,
          memulihkan data lokal perangkat (jika ada), memuat simulasi uji coba,
          atau mengosongkan seluruh data unit.
        </p>
        {syncError && (
          <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
            Sinkronisasi otomatis sebelumnya melaporkan galat: {syncError}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={loadingSample}
            onClick={async () => {
              setSavedMsg(null);
              setErrMsg(null);
              setLoadingSample(true);
              try {
                const res = await importAttachedRunningData();
                setSavedMsg(
                  `Sinkronisasi dataset berjalan selesai: ${res.unitsCount} unit diperbarui, ${res.logsCount} riwayat & ${res.odoCount} odometer ditambahkan.`
                );
              } catch (err) {
                setErrMsg(
                  getFriendlyFirestoreErrorMessage(
                    err,
                    'Gagal menyinkronkan data berjalan.'
                  )
                );
              } finally {
                setLoadingSample(false);
              }
            }}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
          >
            <RefreshCw className="w-4 h-4" />
            {loadingSample
              ? 'Memuat...'
              : 'Sinkronkan Data Coolant Berjalan (180 Unit)'}
          </button>

          {localRecoveryStats.hasRecoverableData && (
            <button
              type="button"
              disabled={loadingSample}
              onClick={async () => {
                setSavedMsg(null);
                setErrMsg(null);
                setLoadingSample(true);
                try {
                  const res = await recoverStage1LocalData();
                  setSavedMsg(
                    `Data lokal berhasil dipulihkan ke Firestore: ${res.units} unit, ${res.logs} servis, ${res.odometerLogs} odometer.`
                  );
                } catch (err) {
                  setErrMsg(
                    getFriendlyFirestoreErrorMessage(
                      err,
                      'Gagal memulihkan data lokal.'
                    )
                  );
                } finally {
                  setLoadingSample(false);
                }
              }}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-amber-950 bg-amber-100 border border-amber-300 rounded-lg hover:bg-amber-200"
            >
              <Database className="w-4 h-4" />
              Pulihkan Data Lokal Browser ({localRecoveryStats.logs} Servis)
            </button>
          )}

          <button
            type="button"
            disabled={loadingSample}
            onClick={async () => {
              setSavedMsg(null);
              setErrMsg(null);
              setLoadingSample(true);
              try {
                await loadSampleData();
                setSavedMsg('8 unit data contoh uji coba berhasil dimuat.');
              } catch (err) {
                setErrMsg(
                  getFriendlyFirestoreErrorMessage(
                    err,
                    'Gagal memuat data contoh.'
                  )
                );
              } finally {
                setLoadingSample(false);
              }
            }}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100"
          >
            <FlaskConical className="w-4 h-4" />
            {loadingSample ? 'Memuat...' : 'Muat Data Contoh (Uji Coba)'}
          </button>

          {units.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50"
            >
              <Trash2 className="w-4 h-4" />
              Kosongkan Semua Unit ({units.length})
            </button>
          )}
        </div>
      </div>

      {/* Ringkasan Audit Log Terbaru */}
      {auditLogs.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-base font-bold text-slate-900">
              Catatan Aktivitas (Audit Log Terbaru)
            </h2>
          </div>
          <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
            {auditLogs.slice(0, 30).map((a) => (
              <div
                key={a.id}
                className="px-5 py-2.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-1"
              >
                <div>
                  <span className="font-semibold text-slate-900">
                    {a.summary}
                  </span>
                  <div className="text-slate-500">
                    {a.actorEmail} · {a.action}
                  </div>
                </div>
                <span className="font-mono-tabular text-slate-400 shrink-0">
                  {new Date(a.timestamp).toLocaleString('id-ID')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmClear}
        title="Kosongkan Semua Unit?"
        message="Seluruh unit dan riwayat servis/odometer saat ini akan dihapus (soft delete di Firestore jika terhubung)."
        confirmLabel="Ya, Kosongkan"
        danger
        onCancel={() => setConfirmClear(false)}
        onConfirm={async () => {
          try {
            await clearLocalOrSampleData();
            setConfirmClear(false);
            setSavedMsg('Seluruh data unit telah dikosongkan.');
          } catch (err) {
            setConfirmClear(false);
            setErrMsg(
              getFriendlyFirestoreErrorMessage(
                err,
                'Gagal mengosongkan data unit.'
              )
            );
          }
        }}
      />
    </div>
  );
}

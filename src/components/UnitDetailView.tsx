import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Droplets,
  Edit3,
  Gauge,
  Plus,
  Settings2,
  Trash2,
} from 'lucide-react';
import { useFleet } from '../context/FleetContext';
import { getFriendlyFirestoreErrorMessage } from '../firebase';
import { FleetUnit, ServiceLog } from '../types/fleet';
import {
  evaluateBilasRadiator,
  evaluateUnitLeak,
  evaluateUnitService,
  formatKm,
  formatTanggalId,
  getLatestOdometerForUnit,
  isCoolantService,
  todayIso,
} from '../utils/statusEngine';
import { ConfirmDialog } from './ConfirmDialog';
import { OdometerChart } from './OdometerChart';
import { StatusBadge } from './StatusBadge';

export function UnitDetailView({
  unitId,
  onBack,
  onOpenCatatServis,
  onEditServiceLog,
  onEditUnit,
}: {
  unitId: string;
  onBack: () => void;
  onOpenCatatServis: (unitId: string, serviceTypeId?: string) => void;
  onEditServiceLog: (log: ServiceLog) => void;
  onEditUnit: (unit: FleetUnit) => void;
}) {
  const {
    units,
    serviceTypes,
    serviceLogs,
    odometerLogs,
    settings,
    userRole,
    user,
    updateUnit,
    softDeleteUnit,
    addServiceLog,
    softDeleteServiceLog,
    addOdometerBatch,
  } = useFleet();

  const isAdmin = userRole === 'Admin';
  const canInput = userRole === 'Input' || userRole === 'Admin';
  const [actionError, setActionError] = useState<string | null>(null);

  const unit = useMemo(
    () => units.find((u) => u.id === unitId && !u.isDeleted) || null,
    [units, unitId]
  );

  const [showOdoModal, setShowOdoModal] = useState(false);
  const [odoKmInput, setOdoKmInput] = useState('');
  const [odoDateInput, setOdoDateInput] = useState(todayIso());
  const [odoConfirmDrop, setOdoConfirmDrop] = useState(false);
  const [odoErr, setOdoErr] = useState<string | null>(null);
  const [savingOdo, setSavingOdo] = useState(false);

  const [overrideServiceId, setOverrideServiceId] = useState<string | null>(
    null
  );
  const [overrideKm, setOverrideKm] = useState('');
  const [overrideBulan, setOverrideBulan] = useState('');

  const [confirmDeleteUnit, setConfirmDeleteUnit] = useState(false);
  const [deleteLogId, setDeleteLogId] = useState<string | null>(null);

  const today = todayIso();

  const unitOdoLogs = useMemo(
    () =>
      odometerLogs
        .filter((l) => !l.isDeleted && l.unitId === unitId)
        .sort((a, b) => {
          if (a.tanggal !== b.tanggal) return b.tanggal.localeCompare(a.tanggal);
          return b.createdAt.localeCompare(a.createdAt);
        }),
    [odometerLogs, unitId]
  );

  const unitServiceLogs = useMemo(
    () =>
      serviceLogs
        .filter((l) => !l.isDeleted && l.unitId === unitId)
        .sort((a, b) => {
          if (a.tanggal !== b.tanggal) return b.tanggal.localeCompare(a.tanggal);
          return b.createdAt.localeCompare(a.createdAt);
        }),
    [serviceLogs, unitId]
  );

  if (!unit) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 text-center space-y-3">
        <p className="text-sm text-slate-600">Unit tidak ditemukan atau sudah dihapus.</p>
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali
        </button>
      </div>
    );
  }

  const latestOdo = getLatestOdometerForUnit(unit, odometerLogs);
  const leakInfo = evaluateUnitLeak(unit.id, serviceLogs, settings, today);
  const evaluations = serviceTypes.map((st) =>
    evaluateUnitService(unit, st, serviceLogs, odometerLogs, settings, today)
  );

  const bilasStatus =
    unit.jenisCairan === 'Air Biasa'
      ? evaluateBilasRadiator(
          unit,
          settings.defaultWaspadaPct,
          settings.defaultSegeraPct,
          today,
          serviceLogs
        )
      : null;

  const parsedNewOdo = odoKmInput.trim() === '' ? null : Number(odoKmInput);
  const hasOdoDrop =
    parsedNewOdo !== null &&
    !Number.isNaN(parsedNewOdo) &&
    parsedNewOdo >= 0 &&
    latestOdo.km !== null &&
    parsedNewOdo < latestOdo.km;

  const handleSaveOdo = async (e: React.FormEvent) => {
    e.preventDefault();
    setOdoErr(null);
    if (!odoDateInput || odoDateInput > today) {
      setOdoErr('Tanggal tidak boleh di masa depan.');
      return;
    }
    if (parsedNewOdo === null || Number.isNaN(parsedNewOdo) || parsedNewOdo < 0) {
      setOdoErr('Nilai KM tidak boleh negatif atau kosong.');
      return;
    }
    if (hasOdoDrop && !odoConfirmDrop) {
      setOdoErr(
        'KM baru lebih kecil dari pembacaan sebelumnya. Centang konfirmasi jika angka sudah benar.'
      );
      return;
    }

    setSavingOdo(true);
    try {
      await addOdometerBatch(
        [{ unitId: unit.id, km: parsedNewOdo, tanggal: odoDateInput }],
        'manual'
      );
      setShowOdoModal(false);
      setOdoKmInput('');
      setOdoConfirmDrop(false);
    } catch (err) {
      setOdoErr(
        getFriendlyFirestoreErrorMessage(err, 'Gagal menyimpan odometer.')
      );
    } finally {
      setSavingOdo(false);
    }
  };

  const handleBilasToday = async () => {
    setActionError(null);
    const coolantSvc =
      serviceTypes.find(isCoolantService) || serviceTypes[0] || null;
    if (!coolantSvc) return;
    try {
      await addServiceLog({
        unitId: unit.id,
        serviceTypeId: coolantSvc.id,
        tanggal: todayIso(),
        kmSaatServis: null,
        jenisKegiatan: 'Bilas',
        catatan: 'Bilas radiator',
        dicatatOleh: user?.email || undefined,
      });
    } catch (err) {
      setActionError(
        getFriendlyFirestoreErrorMessage(err, 'Gagal mencatat bilas radiator.')
      );
    }
  };

  const openOverrideEditor = (stId: string) => {
    const ov = unit.customIntervals?.[stId];
    setOverrideServiceId(stId);
    setOverrideKm(
      ov?.intervalKm !== undefined && ov?.intervalKm !== null
        ? String(ov.intervalKm)
        : ''
    );
    setOverrideBulan(
      ov?.intervalBulan !== undefined && ov?.intervalBulan !== null
        ? String(ov.intervalBulan)
        : ''
    );
  };

  const handleSaveOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideServiceId) return;
    setActionError(null);
    const nextOverrides = { ...(unit.customIntervals || {}) };
    const kmVal = overrideKm.trim() === '' ? null : Number(overrideKm);
    const blnVal = overrideBulan.trim() === '' ? null : Number(overrideBulan);

    if (kmVal === null && blnVal === null) {
      delete nextOverrides[overrideServiceId];
    } else {
      nextOverrides[overrideServiceId] = {
        intervalKm: kmVal && kmVal > 0 ? kmVal : null,
        intervalBulan: blnVal && blnVal > 0 ? blnVal : null,
      };
    }
    try {
      await updateUnit(unit.id, { customIntervals: nextOverrides });
      setOverrideServiceId(null);
    } catch (err) {
      setActionError(
        getFriendlyFirestoreErrorMessage(
          err,
          'Gagal menyimpan interval khusus unit.'
        )
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Bar Navigasi Kembali & Aksi Cepat */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="self-start min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Daftar
        </button>

        {canInput && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenCatatServis(unit.id)}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
            >
              <Plus className="w-4 h-4" />
              Catat Servis
            </button>
            <button
              type="button"
              onClick={() => {
                setOdoDateInput(todayIso());
                setOdoKmInput(latestOdo.km !== null ? String(latestOdo.km) : '');
                setOdoConfirmDrop(false);
                setOdoErr(null);
                setShowOdoModal(true);
              }}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <Gauge className="w-4 h-4" />
              Update Odometer
            </button>
            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => onEditUnit(unit)}
                  className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  <Edit3 className="w-4 h-4" />
                  Ubah
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteUnit(true)}
                  className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50"
                >
                  <Trash2 className="w-4 h-4" />
                  Hapus
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {actionError && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm font-medium text-red-700">
          {actionError}
        </div>
      )}

      {/* Ringkasan Identitas Unit */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl sm:text-3xl font-bold font-mono-tabular text-slate-900">
                {unit.noPol}
              </h1>
              <span
                className={`text-xs font-semibold px-2.5 py-1 rounded-md border ${
                  unit.aktif
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                {unit.aktif ? 'Aktif' : 'Nonaktif'}
              </span>
              {unit.jenisCairan === 'Air Biasa' && (
                <StatusBadge status="Air Biasa" compact />
              )}
            </div>
            <p className="text-sm text-slate-600 mt-1">
              {unit.tipe}
              {unit.merkType ? ` · ${unit.merkType}` : ''}
              {unit.tahun ? ` · Tahun ${unit.tahun}` : ''}
              {unit.sopir ? ` · Sopir: ${unit.sopir}` : ''}
            </p>
          </div>

          <div className="text-left sm:text-right">
            <div className="text-xs text-slate-500">KM Saat Ini</div>
            <div className="text-xl font-bold font-mono-tabular text-slate-900">
              {unit.odometerBerfungsi
                ? formatKm(latestOdo.km)
                : 'Odometer Tidak Berfungsi'}
            </div>
            {unit.odometerBerfungsi && latestOdo.tanggal && (
              <div className="text-xs text-slate-500">
                Update terakhir: {formatTanggalId(latestOdo.tanggal)}
              </div>
            )}
          </div>
        </div>

        {leakInfo.isCurigaBocor && (
          <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-300 flex items-start gap-2.5 text-sm text-amber-950">
            <Droplets className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <strong>Penanda Curiga Bocor:</strong> Unit ini tercatat{' '}
              <strong>{leakInfo.recentTambahCount} kali</strong> penambahan
              cairan/oli dalam {leakInfo.windowDays} hari terakhir (total{' '}
              <span className="font-mono-tabular">
                {leakInfo.totalLiterRecent} liter
              </span>
              ). Periksa kebocoran radiator, selang, atau seal mesin.
            </div>
          </div>
        )}

        {/* Jadwal Bilas Radiator khusus unit Air Biasa */}
        {unit.jenisCairan === 'Air Biasa' && bilasStatus && (
          <div className="p-4 rounded-lg bg-sky-50/70 border border-sky-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  Jadwal Bilas Radiator (Unit Air Biasa)
                </h3>
                <StatusBadge
                  status={
                    bilasStatus.status === 'Belum Diisi'
                      ? 'Belum Diisi'
                      : bilasStatus.status
                  }
                  compact
                />
              </div>
              <p className="text-xs text-slate-700">
                Interval:{' '}
                <strong>
                  {bilasStatus.intervalBulan
                    ? `${bilasStatus.intervalBulan} bulan`
                    : 'Belum diatur'}
                </strong>{' '}
                · Bilas terakhir:{' '}
                <strong>{formatTanggalId(bilasStatus.tanggalTerakhir)}</strong>
                {bilasStatus.jatuhTempoTanggal &&
                  ` · Jatuh tempo: ${formatTanggalId(
                    bilasStatus.jatuhTempoTanggal
                  )}`}
              </p>
            </div>
            {canInput && (
              <button
                type="button"
                onClick={handleBilasToday}
                className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 shrink-0"
              >
                Catat Bilas Hari Ini
              </button>
            )}
          </div>
        )}
      </div>

      {/* Status Semua Jenis Servis */}
      <div className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900">
          Status Semua Jenis Servis
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {evaluations.map((ev) => {
            const targetKm =
              ev.unit.odometerBerfungsi &&
              ev.intervalKmDipakai &&
              ev.intervalKmDipakai > 0 &&
              ev.lastGantiLog?.kmSaatServis !== null &&
              ev.lastGantiLog?.kmSaatServis !== undefined
                ? ev.lastGantiLog.kmSaatServis + ev.intervalKmDipakai
                : null;
            const sisaKm =
              targetKm !== null && ev.kmSaatIni !== null
                ? targetKm - ev.kmSaatIni
                : null;

            return (
            <div
              key={ev.serviceType.id}
              className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900">
                      {ev.serviceType.nama}
                    </h3>
                    {ev.isOverride && (
                      <span className="text-[11px] font-medium text-blue-700">
                        (Interval khusus unit)
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 font-mono-tabular">
                    Interval:{' '}
                    {ev.intervalKmDipakai
                      ? `${ev.intervalKmDipakai.toLocaleString('id-ID')} km`
                      : '-'}{' '}
                    /{' '}
                    {ev.intervalBulanDipakai
                      ? `${ev.intervalBulanDipakai} bln`
                      : '-'}
                  </p>
                </div>
                <StatusBadge status={ev.status} />
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 rounded-lg p-3 border border-slate-100">
                <div>
                  <div className="text-slate-500">% Terpakai</div>
                  <div className="font-mono-tabular font-bold text-sm text-slate-900">
                    {ev.pctTerpakai !== null
                      ? `${ev.pctTerpakai.toFixed(0)}%`
                      : '-'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Pemicu: {ev.pemicu || '-'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">% KM / % Waktu</div>
                  <div className="font-mono-tabular font-semibold text-slate-800">
                    {ev.pctKm !== null ? `${ev.pctKm.toFixed(0)}%` : '-'} /{' '}
                    {ev.pctWaktu !== null ? `${ev.pctWaktu.toFixed(0)}%` : '-'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Ganti Terakhir</div>
                  <div className="font-medium text-slate-900">
                    {ev.lastGantiLog
                      ? formatTanggalId(ev.lastGantiLog.tanggal)
                      : 'Belum ada'}
                  </div>
                  <div className="font-mono-tabular text-[11px] text-slate-500">
                    {ev.lastGantiLog?.kmSaatServis !== null &&
                    ev.lastGantiLog?.kmSaatServis !== undefined
                      ? formatKm(ev.lastGantiLog.kmSaatServis)
                      : '-'}
                  </div>
                </div>
              </div>

              {(ev.jatuhTempoTanggal ||
                targetKm !== null ||
                ev.estimasiJatuhTempoKmTanggal) && (
                <div className="text-xs text-slate-600 flex flex-col gap-1">
                  {ev.jatuhTempoTanggal && (
                    <span>
                      Jatuh tempo bulan:{' '}
                      <strong className="font-mono-tabular text-slate-800">
                        {formatTanggalId(ev.jatuhTempoTanggal)}
                      </strong>
                    </span>
                  )}
                  {(targetKm !== null || ev.estimasiJatuhTempoKmTanggal) && (
                    <span>
                      Jatuh tempo KM:{' '}
                      {targetKm !== null && (
                        <strong className="font-mono-tabular text-slate-800">
                          {formatKm(targetKm)}
                        </strong>
                      )}
                      {sisaKm !== null && (
                        <span
                          className={`ml-1 font-mono-tabular ${
                            sisaKm <= 0
                              ? 'text-red-700 font-semibold'
                              : 'text-slate-600'
                          }`}
                        >
                          (
                          {sisaKm > 0
                            ? `sisa ${sisaKm.toLocaleString('id-ID')} km`
                            : sisaKm === 0
                              ? 'tepat di batas KM'
                              : `lewat ${Math.abs(sisaKm).toLocaleString('id-ID')} km`}
                          )
                        </span>
                      )}
                      {ev.estimasiJatuhTempoKmTanggal && (
                        <span className="text-slate-500">
                          {' '}
                          · perkiraan tgl capai KM:{' '}
                          <strong className="font-mono-tabular text-slate-700">
                            {formatTanggalId(ev.estimasiJatuhTempoKmTanggal)}
                          </strong>
                        </span>
                      )}
                    </span>
                  )}
                </div>
              )}

              {ev.cekTanggalGanti && (
                <div className="text-xs font-semibold text-red-700">
                  Cek tanggal ganti: pemakaian di atas 200%, kemungkinan ganti
                  terbaru belum dicatat.
                </div>
              )}

              {isAdmin && overrideServiceId === ev.serviceType.id ? (
                <form
                  onSubmit={handleSaveOverride}
                  className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5"
                >
                  <div className="text-xs font-semibold text-slate-800">
                    Ubah Interval Khusus Unit ({ev.serviceType.nama})
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min="1"
                      value={overrideKm}
                      onChange={(e) => setOverrideKm(e.target.value)}
                      placeholder={`Bawaan: ${ev.serviceType.intervalKm ?? '-'}`}
                      className="min-h-[38px] px-2.5 py-1 text-xs font-mono-tabular border border-slate-300 rounded bg-white"
                    />
                    <input
                      type="number"
                      min="1"
                      value={overrideBulan}
                      onChange={(e) => setOverrideBulan(e.target.value)}
                      placeholder={`Bln bawaan: ${ev.serviceType.intervalBulan ?? '-'}`}
                      className="min-h-[38px] px-2.5 py-1 text-xs font-mono-tabular border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setOverrideServiceId(null)}
                      className="px-2.5 py-1 text-xs text-slate-600"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      className="px-3 py-1 text-xs font-semibold bg-slate-900 text-white rounded"
                    >
                      Simpan Override
                    </button>
                  </div>
                </form>
              ) : (isAdmin || canInput) && (
                <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                  {isAdmin ? (
                    <button
                      type="button"
                      onClick={() => openOverrideEditor(ev.serviceType.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      <Settings2 className="w-3.5 h-3.5" />
                      Atur interval khusus unit
                    </button>
                  ) : (
                    <span />
                  )}
                  {canInput && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenCatatServis(unit.id, ev.serviceType.id)
                      }
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      + Catat {ev.serviceType.nama}
                    </button>
                  )}
                </div>
              )}
            </div>
            );
          })}
        </div>
      </div>

      {/* Grafik Odometer & Riwayat Odometer */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900">Grafik Odometer</h2>
          {canInput && (
            <button
              type="button"
              onClick={() => {
                setOdoDateInput(todayIso());
                setOdoKmInput(latestOdo.km !== null ? String(latestOdo.km) : '');
                setOdoConfirmDrop(false);
                setOdoErr(null);
                setShowOdoModal(true);
              }}
              className="text-xs font-semibold text-blue-700 hover:underline"
            >
              + Tambah Pembacaan KM
            </button>
          )}
        </div>

        <OdometerChart
          logs={unitOdoLogs}
          avgKmPerDay={evaluations[0]?.avgKmPerDay ?? settings.defaultKmPerDay}
          avgKmIsDefault={evaluations[0]?.avgKmIsDefault ?? true}
        />

        {unitOdoLogs.length > 0 && (
          <div className="border-t border-slate-100 pt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-500">
                <tr>
                  <th className="py-1.5 pr-4 font-medium">Tanggal</th>
                  <th className="py-1.5 pr-4 font-medium text-right">KM</th>
                  <th className="py-1.5 pr-4 font-medium">Sumber</th>
                  <th className="py-1.5 font-medium">Dicatat Oleh</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {unitOdoLogs.slice(0, 8).map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 pr-4 font-mono-tabular text-slate-800">
                      {formatTanggalId(log.tanggal)}
                    </td>
                    <td className="py-2 pr-4 text-right font-mono-tabular font-semibold text-slate-900">
                      {formatKm(log.km)}
                    </td>
                    <td className="py-2 pr-4 capitalize text-slate-600">
                      {log.sumber}
                    </td>
                    <td className="py-2 text-slate-500">{log.dicatatOleh}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Riwayat Servis (urut tanggal terbaru) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">
            Riwayat Servis ({unitServiceLogs.length})
          </h2>
          {canInput && (
            <button
              type="button"
              onClick={() => onOpenCatatServis(unit.id)}
              className="text-xs font-semibold text-blue-700 hover:underline"
            >
              + Catat Servis
            </button>
          )}
        </div>

        {unitServiceLogs.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500">
            Belum ada catatan servis untuk unit ini.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {unitServiceLogs.map((log) => (
              <div
                key={log.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-tabular text-xs font-semibold text-slate-900">
                      {formatTanggalId(log.tanggal)}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span className="text-sm font-bold text-slate-900">
                      {log.serviceTypeName}
                    </span>
                    <span
                      className={`text-xs font-semibold px-2 py-0.5 rounded border ${
                        log.jenisKegiatan === 'Ganti'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : log.jenisKegiatan === 'Bilas'
                            ? 'bg-sky-50 text-sky-800 border-sky-200'
                            : 'bg-amber-50 text-amber-900 border-amber-300'
                      }`}
                    >
                      {log.jenisKegiatan}
                      {log.jenisKegiatan === 'Tambah' && log.itemDitambahkan
                        ? ` ${log.itemDitambahkan}`
                        : ''}
                    </span>
                    {log.jumlahLiter !== null &&
                      log.jumlahLiter !== undefined && (
                        <span className="text-xs font-mono-tabular text-slate-700">
                          {log.jumlahLiter} L
                        </span>
                      )}
                  </div>
                  <div className="text-xs text-slate-600 flex flex-wrap gap-2">
                    {log.kmSaatServis !== null &&
                      log.kmSaatServis !== undefined && (
                        <span className="font-mono-tabular">
                          KM: {formatKm(log.kmSaatServis)}
                        </span>
                      )}
                    <span>Oleh: {log.dicatatOleh}</span>
                    {log.catatan && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-700">{log.catatan}</span>
                      </>
                    )}
                  </div>
                </div>

                {isAdmin && (
                  <div className="flex items-center gap-1 self-start sm:self-center">
                    <button
                      type="button"
                      onClick={() => onEditServiceLog(log)}
                      className="min-h-[36px] px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
                    >
                      Ubah
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteLogId(log.id)}
                      className="min-h-[36px] px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 rounded-lg"
                    >
                      Hapus
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal Update Odometer Tunggal */}
      {showOdoModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4">
          <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl w-full max-w-md p-5 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">
              Update Odometer — {unit.noPol}
            </h3>
            <form onSubmit={handleSaveOdo} className="space-y-3.5">
              <div className="space-y-1">
                <label className="block text-sm font-medium text-slate-700">
                  KM Terbaru
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={odoKmInput}
                  onChange={(e) => {
                    setOdoKmInput(e.target.value);
                    setOdoConfirmDrop(false);
                  }}
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                />
                {latestOdo.km !== null && (
                  <p className="text-xs text-slate-500">
                    Pembacaan sebelumnya: {formatKm(latestOdo.km)}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label className="block text-sm font-medium text-slate-700">
                  Tanggal Pembacaan
                </label>
                <input
                  type="date"
                  max={todayIso()}
                  required
                  value={odoDateInput}
                  onChange={(e) => setOdoDateInput(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                />
              </div>

              {hasOdoDrop && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 space-y-2 text-xs text-amber-900">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                    <span>
                      KM baru lebih kecil dari {formatKm(latestOdo.km)}.
                    </span>
                  </div>
                  <label className="flex items-center gap-2 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={odoConfirmDrop}
                      onChange={(e) => setOdoConfirmDrop(e.target.checked)}
                    />
                    Saya pastikan angka ini benar
                  </label>
                </div>
              )}

              {odoErr && (
                <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {odoErr}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowOdoModal(false)}
                  className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingOdo}
                  className="min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
                >
                  {savingOdo ? 'Menyimpan...' : 'Simpan KM'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmDeleteUnit}
        title={`Hapus Unit ${unit.noPol}?`}
        message="Unit akan ditandai terhapus (soft delete) dan disembunyikan dari jadwal aktif, namun riwayat audit tetap tersimpan."
        confirmLabel="Ya, Hapus Unit"
        danger
        onCancel={() => setConfirmDeleteUnit(false)}
        onConfirm={async () => {
          try {
            await softDeleteUnit(unit.id);
            setConfirmDeleteUnit(false);
            onBack();
          } catch (err) {
            setConfirmDeleteUnit(false);
            setActionError(
              getFriendlyFirestoreErrorMessage(err, 'Gagal menghapus unit.')
            );
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteLogId)}
        title="Hapus Catatan Servis?"
        message="Catatan servis ini akan dihapus (soft delete) dan status jadwal unit akan dihitung ulang berdasarkan catatan Ganti sebelumnya."
        confirmLabel="Ya, Hapus Catatan"
        danger
        onCancel={() => setDeleteLogId(null)}
        onConfirm={async () => {
          if (deleteLogId) {
            try {
              await softDeleteServiceLog(deleteLogId);
            } catch (err) {
              setActionError(
                getFriendlyFirestoreErrorMessage(
                  err,
                  'Gagal menghapus catatan servis.'
                )
              );
            }
          }
          setDeleteLogId(null);
        }}
      />
    </div>
  );
}

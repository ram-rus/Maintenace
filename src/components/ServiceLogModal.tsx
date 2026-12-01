import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, Search, X } from 'lucide-react';
import { useFleet } from '../context/FleetContext';
import { getFriendlyFirestoreErrorMessage } from '../firebase';
import { ItemDitambahkan, JenisKegiatan, ServiceLog } from '../types/fleet';
import {
  formatKm,
  getLatestOdometerForUnit,
  isCoolantService,
  todayIso,
} from '../utils/statusEngine';

export function ServiceLogModal({
  open,
  initialUnitId,
  initialServiceTypeId,
  editingLog,
  onClose,
}: {
  open: boolean;
  initialUnitId?: string | null;
  initialServiceTypeId?: string | null;
  editingLog?: ServiceLog | null;
  onClose: () => void;
}) {
  const {
    units,
    serviceTypes,
    odometerLogs,
    addServiceLog,
    updateServiceLog,
    user,
  } = useFleet();
  const activeUnits = useMemo(
    () =>
      units
        .filter((u) => !u.isDeleted)
        .sort((a, b) => a.noPol.localeCompare(b.noPol)),
    [units]
  );

  const [unitSearch, setUnitSearch] = useState('');
  const [unitId, setUnitId] = useState('');
  const [serviceTypeId, setServiceTypeId] = useState('');
  const [jenisKegiatan, setJenisKegiatan] = useState<JenisKegiatan>('Ganti');
  const [itemDitambahkan, setItemDitambahkan] =
    useState<ItemDitambahkan>('Coolant');
  const [jumlahLiter, setJumlahLiter] = useState('');
  const [tanggal, setTanggal] = useState(todayIso());
  const [kmStr, setKmStr] = useState('');
  const [catatan, setCatatan] = useState('');
  const [dicatatOleh, setDicatatOleh] = useState('');
  const [confirmKmDrop, setConfirmKmDrop] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const prevOpenRef = useRef(false);
  const prevEditingIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      prevOpenRef.current = false;
      prevEditingIdRef.current = null;
      return;
    }

    const editingId = editingLog?.id || null;
    const justOpened = !prevOpenRef.current;
    const targetChanged = editingId !== prevEditingIdRef.current;
    prevOpenRef.current = true;
    prevEditingIdRef.current = editingId;

    if (!justOpened && !targetChanged) {
      return;
    }

    if (editingLog) {
      setUnitId(editingLog.unitId);
      setServiceTypeId(editingLog.serviceTypeId);
      setJenisKegiatan(editingLog.jenisKegiatan);
      setItemDitambahkan(editingLog.itemDitambahkan || 'Coolant');
      setJumlahLiter(
        editingLog.jumlahLiter !== null && editingLog.jumlahLiter !== undefined
          ? String(editingLog.jumlahLiter)
          : ''
      );
      setTanggal(editingLog.tanggal);
      setKmStr(
        editingLog.kmSaatServis !== null &&
          editingLog.kmSaatServis !== undefined
          ? String(editingLog.kmSaatServis)
          : ''
      );
      setCatatan(editingLog.catatan || '');
      setDicatatOleh(editingLog.dicatatOleh || user?.email || '');
      setUnitSearch('');
      setConfirmKmDrop(false);
      setErrorMsg(null);
      return;
    }
    setUnitId(initialUnitId || activeUnits[0]?.id || '');
    setServiceTypeId(initialServiceTypeId || serviceTypes[0]?.id || '');
    setJenisKegiatan('Ganti');
    setItemDitambahkan('Coolant');
    setJumlahLiter('');
    setTanggal(todayIso());
    setKmStr('');
    setCatatan('');
    setDicatatOleh(user?.email || '');
    setUnitSearch('');
    setConfirmKmDrop(false);
    setErrorMsg(null);
  }, [
    open,
    editingLog,
    initialUnitId,
    initialServiceTypeId,
    activeUnits,
    serviceTypes,
    user,
  ]);

  // Sesuaikan default itemDitambahkan berdasarkan jenis servis saat memilih Tambah (hanya mode buat baru)
  useEffect(() => {
    if (editingLog) return;
    const st = serviceTypes.find((s) => s.id === serviceTypeId);
    if (!st) return;
    if (st.nama.toLowerCase().includes('oli')) {
      setItemDitambahkan('Oli');
    } else if (isCoolantService(st)) {
      const u = activeUnits.find((item) => item.id === unitId);
      setItemDitambahkan(u?.jenisCairan === 'Air Biasa' ? 'Air Biasa' : 'Coolant');
    }
  }, [editingLog, serviceTypeId, unitId, serviceTypes, activeUnits]);

  const filteredUnits = useMemo(() => {
    const q = unitSearch.trim().toUpperCase();
    if (!q) return activeUnits;
    return activeUnits.filter(
      (u) =>
        u.noPol.includes(q) ||
        u.sopir.toUpperCase().includes(q) ||
        u.tipe.includes(q)
    );
  }, [activeUnits, unitSearch]);

  const selectedUnit = useMemo(
    () => activeUnits.find((u) => u.id === unitId) || null,
    [activeUnits, unitId]
  );

  const selectedService = useMemo(
    () => serviceTypes.find((s) => s.id === serviceTypeId) || null,
    [serviceTypes, serviceTypeId]
  );

  const latestOdo = useMemo(() => {
    if (!selectedUnit) return { km: null, tanggal: null };
    return getLatestOdometerForUnit(selectedUnit, odometerLogs);
  }, [odometerLogs, selectedUnit]);

  const parsedKm = kmStr.trim() === '' ? null : Number(kmStr);
  const hasKmDropWarning =
    parsedKm !== null &&
    !Number.isNaN(parsedKm) &&
    parsedKm >= 0 &&
    latestOdo.km !== null &&
    parsedKm < latestOdo.km;

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const today = todayIso();

    if (!unitId) {
      setErrorMsg('Pilih unit terlebih dahulu.');
      return;
    }
    if (!serviceTypeId) {
      setErrorMsg('Pilih jenis servis terlebih dahulu.');
      return;
    }
    if (!tanggal) {
      setErrorMsg('Tanggal servis wajib diisi.');
      return;
    }
    if (tanggal > today) {
      setErrorMsg('Tanggal tidak boleh di masa depan.');
      return;
    }
    if (kmStr.trim() !== '') {
      if (Number.isNaN(parsedKm!) || parsedKm! < 0) {
        setErrorMsg('Nilai KM tidak boleh negatif.');
        return;
      }
      if (hasKmDropWarning && !confirmKmDrop) {
        setErrorMsg(
          'KM baru lebih kecil dari KM sebelumnya. Centang konfirmasi di bawah jika angka sudah benar.'
        );
        return;
      }
    }

    const literVal =
      jumlahLiter.trim() === '' ? null : Number(jumlahLiter.replace(',', '.'));
    if (literVal !== null && (Number.isNaN(literVal) || literVal < 0)) {
      setErrorMsg('Jumlah liter tidak valid.');
      return;
    }

    setSubmitting(true);
    try {
      if (editingLog) {
        await updateServiceLog(editingLog.id, {
          tanggal,
          kmSaatServis: parsedKm,
          jenisKegiatan,
          itemDitambahkan:
            jenisKegiatan === 'Tambah' ? itemDitambahkan : null,
          jumlahLiter: literVal,
          catatan,
          dicatatOleh,
        });
      } else {
        await addServiceLog({
          unitId,
          serviceTypeId,
          tanggal,
          kmSaatServis: parsedKm,
          jenisKegiatan,
          itemDitambahkan:
            jenisKegiatan === 'Tambah' ? itemDitambahkan : null,
          jumlahLiter: literVal,
          catatan,
          dicatatOleh,
        });
      }
      onClose();
    } catch (err) {
      setErrorMsg(
        getFriendlyFirestoreErrorMessage(
          err,
          'Gagal menyimpan catatan servis.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4">
      <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {editingLog ? 'Ubah Catatan Servis' : 'Catat Servis'}
            </h2>
            <p className="text-xs text-slate-500">
              {editingLog
                ? `Perbarui riwayat ${editingLog.serviceTypeName} untuk ${editingLog.noPol}`
                : 'Catat penggantian (reset jadwal) atau penambahan cairan/oli'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-4">
          {activeUnits.length === 0 ? (
            <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-800">
              Belum ada unit terdaftar. Tambahkan atau impor unit terlebih dahulu.
            </div>
          ) : (
            <>
              {/* Cari & Pilih Unit */}
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700">
                  Pilih Unit (No Pol)
                </label>
                {!editingLog && (
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={unitSearch}
                      onChange={(e) => {
                        const val = e.target.value;
                        setUnitSearch(val);
                        const q = val.trim().toUpperCase();
                        const match = activeUnits.find((u) =>
                          u.noPol.includes(q)
                        );
                        if (match && q.length >= 2) {
                          setUnitId(match.id);
                        }
                      }}
                      placeholder="Cari cepat No Pol atau sopir..."
                      className="w-full min-h-[44px] pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                )}
                <select
                  value={unitId}
                  disabled={Boolean(editingLog)}
                  onChange={(e) => {
                    setUnitId(e.target.value);
                    setConfirmKmDrop(false);
                  }}
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-medium border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {filteredUnits.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.noPol} — {u.tipe}
                      {u.sopir ? ` (${u.sopir})` : ''}
                      {!u.aktif ? ' [Nonaktif]' : ''}
                    </option>
                  ))}
                </select>
                {selectedUnit && (
                  <p className="text-xs text-slate-500 flex flex-wrap gap-2">
                    <span>
                      KM terakhir:{' '}
                      <strong className="font-mono-tabular text-slate-800">
                        {formatKm(latestOdo.km)}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Cairan: {selectedUnit.jenisCairan}</span>
                    {!selectedUnit.odometerBerfungsi && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-700 font-medium">
                          Odometer tidak berfungsi
                        </span>
                      </>
                    )}
                  </p>
                )}
              </div>

              {/* Jenis Servis */}
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700">
                  Jenis Servis
                </label>
                <select
                  value={serviceTypeId}
                  disabled={Boolean(editingLog)}
                  onChange={(e) => setServiceTypeId(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-medium border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {serviceTypes.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.nama}
                    </option>
                  ))}
                </select>
              </div>

              {/* Jenis Kegiatan: Ganti vs Tambah vs Bilas */}
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700">
                  Jenis Kegiatan
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setJenisKegiatan('Ganti')}
                    className={`min-h-[44px] px-2.5 py-2 text-xs sm:text-sm font-semibold rounded-lg border transition-colors ${
                      jenisKegiatan === 'Ganti'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    Ganti (Reset)
                  </button>
                  <button
                    type="button"
                    onClick={() => setJenisKegiatan('Tambah')}
                    className={`min-h-[44px] px-2.5 py-2 text-xs sm:text-sm font-semibold rounded-lg border transition-colors ${
                      jenisKegiatan === 'Tambah'
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    Tambah
                  </button>
                  <button
                    type="button"
                    onClick={() => setJenisKegiatan('Bilas')}
                    className={`min-h-[44px] px-2.5 py-2 text-xs sm:text-sm font-semibold rounded-lg border transition-colors ${
                      jenisKegiatan === 'Bilas'
                        ? 'bg-sky-700 text-white border-sky-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    Bilas
                  </button>
                </div>
                {jenisKegiatan === 'Tambah' && (
                  <p className="text-xs text-slate-500">
                    Kegiatan Tambah tidak mereset jadwal dan ikut dihitung untuk
                    deteksi Curiga Bocor.
                  </p>
                )}
                {jenisKegiatan === 'Bilas' && (
                  <p className="text-xs text-sky-700">
                    Kegiatan Bilas memperbarui tanggal bilas radiator terakhir
                    unit.
                  </p>
                )}
              </div>

              {/* Peringatan jika Air Biasa dicatat Ganti Coolant */}
              {selectedUnit?.jenisCairan === 'Air Biasa' &&
                selectedService &&
                isCoolantService(selectedService) &&
                jenisKegiatan === 'Ganti' && (
                  <div className="p-3 rounded-lg bg-sky-50 border border-sky-200 text-xs text-sky-800">
                    Unit ini tercatat memakai <strong>Air Biasa</strong>. Jika
                    unit sudah beralih ke Coolant, ubah Jenis Cairan di Detail
                    Unit; jika hanya bilas radiator, perbarui tanggal bilas di
                    Detail Unit.
                  </div>
                )}

              {/* Field khusus Tambah */}
              {jenisKegiatan === 'Tambah' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700">
                      Cairan / Oli yang Ditambahkan
                    </label>
                    <select
                      value={itemDitambahkan}
                      onChange={(e) =>
                        setItemDitambahkan(e.target.value as ItemDitambahkan)
                      }
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Coolant">Coolant</option>
                      <option value="Air Biasa">Air Biasa</option>
                      <option value="Oli">Oli</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700">
                      Jumlah (Liter)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={jumlahLiter}
                      onChange={(e) => setJumlahLiter(e.target.value)}
                      placeholder="Contoh: 1.5"
                      className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>
              )}

              {/* Tanggal & KM */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-slate-700">
                    Tanggal Servis
                  </label>
                  <input
                    type="date"
                    max={todayIso()}
                    value={tanggal}
                    onChange={(e) => setTanggal(e.target.value)}
                    required
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-slate-700">
                    KM Saat Servis (Opsional)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={kmStr}
                    onChange={(e) => {
                      setKmStr(e.target.value);
                      setConfirmKmDrop(false);
                    }}
                    placeholder={
                      latestOdo.km !== null
                        ? `Terakhir: ${latestOdo.km}`
                        : 'Contoh: 125000'
                    }
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {hasKmDropWarning && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 space-y-2">
                  <div className="flex items-start gap-2 text-xs text-amber-900">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <span>
                      KM baru (
                      <strong className="font-mono-tabular">
                        {formatKm(parsedKm)}
                      </strong>
                      ) lebih kecil dari pembacaan sebelumnya (
                      <strong className="font-mono-tabular">
                        {formatKm(latestOdo.km)}
                      </strong>
                      ). Pastikan angka odometer tidak salah ketik.
                    </span>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-medium text-amber-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={confirmKmDrop}
                      onChange={(e) => setConfirmKmDrop(e.target.checked)}
                      className="w-4 h-4 rounded border-amber-400"
                    />
                    Saya yakin angka KM ini benar (misal reset/ganti spidometer)
                  </label>
                </div>
              )}

              {/* Jumlah Liter opsional untuk Ganti / Bilas */}
              {jenisKegiatan !== 'Tambah' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium text-slate-700">
                      Jumlah Liter (Opsional)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={jumlahLiter}
                      onChange={(e) => setJumlahLiter(e.target.value)}
                      placeholder="Contoh: 12"
                      className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium text-slate-700">
                      Dicatat Oleh
                    </label>
                    <input
                      type="text"
                      value={dicatatOleh}
                      onChange={(e) => setDicatatOleh(e.target.value)}
                      placeholder="Nama mekanik / staf"
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              )}

              {jenisKegiatan === 'Tambah' && (
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium text-slate-700">
                    Dicatat Oleh
                  </label>
                  <input
                    type="text"
                    value={dicatatOleh}
                    onChange={(e) => setDicatatOleh(e.target.value)}
                    placeholder="Nama mekanik / staf"
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700">
                  Catatan (Opsional)
                </label>
                <textarea
                  rows={2}
                  maxLength={480}
                  value={catatan}
                  onChange={(e) => setCatatan(e.target.value)}
                  placeholder="Contoh: Ganti filter oli sekalian, atau cek kebocoran selang"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg resize-none"
                />
              </div>

              {errorMsg && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
                  {errorMsg}
                </div>
              )}
            </>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            {activeUnits.length > 0 && (
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                {submitting ? 'Menyimpan...' : 'Simpan Catatan'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

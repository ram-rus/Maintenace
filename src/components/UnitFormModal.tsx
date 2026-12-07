import React, { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { useFleet } from '../context/FleetContext';
import { getFriendlyFirestoreErrorMessage } from '../firebase';
import {
  FILTER_SOLAR_OPTIONS,
  FilterSolarItem,
  FleetUnit,
  JenisCairan,
} from '../types/fleet';
import {
  getAllAvailableUnitTypes,
  getUnitAccuCount,
  getUnitFilterOliInterval,
  getUnitFilterSolarList,
  normalizeNoPol,
  todayIso,
} from '../utils/statusEngine';

export function UnitFormModal({
  open,
  editingUnit,
  onClose,
}: {
  open: boolean;
  editingUnit?: FleetUnit | null;
  onClose: () => void;
}) {
  const { units, settings, addUnit, updateUnit, updateSettings } = useFleet();
  const availableTypes = getAllAvailableUnitTypes(units, settings);

  const [noPol, setNoPol] = useState('');
  const [sopir, setSopir] = useState('');
  const [tipe, setTipe] = useState('CDD');
  const [customTipe, setCustomTipe] = useState('');
  const [useCustomTipe, setUseCustomTipe] = useState(false);
  const [merkType, setMerkType] = useState('');
  const [tahun, setTahun] = useState('');
  const [aktif, setAktif] = useState(true);
  const [odometerBerfungsi, setOdometerBerfungsi] = useState(true);
  const [jenisCairan, setJenisCairan] = useState<JenisCairan>('Coolant');
  const [bilasInterval, setBilasInterval] = useState('6');
  const [bilasTerakhir, setBilasTerakhir] = useState('');
  const [rata2KmPerHari, setRata2KmPerHari] = useState('');
  const [initialKm, setInitialKm] = useState('');
  const [filterSolarList, setFilterSolarList] = useState<FilterSolarItem[]>([
    ...FILTER_SOLAR_OPTIONS,
  ]);
  const [filterOliIntervalOli, setFilterOliIntervalOli] = useState<1 | 2>(2);
  const [accuCount, setAccuCount] = useState<1 | 2>(2);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    if (editingUnit) {
      setNoPol(editingUnit.noPol);
      setSopir(editingUnit.sopir);
      setTipe(editingUnit.tipe);
      setUseCustomTipe(false);
      setCustomTipe('');
      setMerkType(editingUnit.merkType);
      setTahun(editingUnit.tahun ? String(editingUnit.tahun) : '');
      setAktif(editingUnit.aktif);
      setOdometerBerfungsi(editingUnit.odometerBerfungsi);
      setJenisCairan(editingUnit.jenisCairan);
      setBilasInterval(
        editingUnit.bilasRadiatorIntervalBulan
          ? String(editingUnit.bilasRadiatorIntervalBulan)
          : ''
      );
      setBilasTerakhir(editingUnit.bilasRadiatorTerakhir || '');
      setRata2KmPerHari(
        editingUnit.rata2KmPerHari ? String(editingUnit.rata2KmPerHari) : ''
      );
      setInitialKm('');
      setFilterSolarList(getUnitFilterSolarList(editingUnit));
      setFilterOliIntervalOli(getUnitFilterOliInterval(editingUnit));
      setAccuCount(getUnitAccuCount(editingUnit));
    } else {
      setNoPol('');
      setSopir('');
      setTipe(availableTypes[0] || 'WB');
      setUseCustomTipe(false);
      setCustomTipe('');
      setMerkType('');
      setTahun('');
      setAktif(true);
      setOdometerBerfungsi(true);
      setJenisCairan('Coolant');
      setBilasInterval('6');
      setBilasTerakhir('');
      setRata2KmPerHari('');
      setInitialKm('');
      setFilterSolarList([...FILTER_SOLAR_OPTIONS]);
      setFilterOliIntervalOli(2);
      setAccuCount(2);
    }
  }, [open, editingUnit]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const normalizedPol = normalizeNoPol(noPol);
    if (!normalizedPol || normalizedPol.length < 2) {
      setErrorMsg('No Pol wajib diisi.');
      return;
    }
    if (!/^[A-Z0-9 ]+$/.test(normalizedPol)) {
      setErrorMsg('No Pol hanya boleh memuat huruf, angka, dan spasi.');
      return;
    }

    const finalTipe = (useCustomTipe ? customTipe : tipe)
      .toUpperCase()
      .replace(/\s+/g, ' ')
      .trim();
    if (!finalTipe) {
      setErrorMsg('Tipe unit wajib diisi.');
      return;
    }

    const tahunNum = tahun.trim() ? Number(tahun) : null;
    if (
      tahunNum !== null &&
      (Number.isNaN(tahunNum) || tahunNum < 1950 || tahunNum > 2100)
    ) {
      setErrorMsg('Tahun pembuatan harus antara 1950 dan 2100.');
      return;
    }

    const bilasIntervalNum =
      jenisCairan === 'Air Biasa' && bilasInterval.trim()
        ? Number(bilasInterval)
        : null;
    if (
      bilasIntervalNum !== null &&
      (Number.isNaN(bilasIntervalNum) || bilasIntervalNum <= 0)
    ) {
      setErrorMsg('Interval bilas radiator harus lebih dari 0 bulan.');
      return;
    }
    if (
      jenisCairan === 'Air Biasa' &&
      bilasTerakhir &&
      bilasTerakhir > todayIso()
    ) {
      setErrorMsg('Tanggal bilas radiator terakhir tidak boleh di masa depan.');
      return;
    }

    const rata2Num = rata2KmPerHari.trim() ? Number(rata2KmPerHari) : null;
    if (rata2Num !== null && (Number.isNaN(rata2Num) || rata2Num <= 0)) {
      setErrorMsg('Rata-rata KM per hari harus lebih dari 0.');
      return;
    }

    const kmNum = !editingUnit && initialKm.trim() ? Number(initialKm) : null;
    if (kmNum !== null && (Number.isNaN(kmNum) || kmNum < 0)) {
      setErrorMsg('KM awal tidak boleh negatif.');
      return;
    }

    if (filterSolarList.length === 0) {
      setErrorMsg(
        'Pilih minimal 1 posisi Filter Solar yang terpasang pada unit ini.'
      );
      return;
    }

    setSubmitting(true);
    try {
      if (useCustomTipe && finalTipe) {
        await updateSettings({
          customUnitTypes: {
            ...(settings.customUnitTypes || {}),
            [finalTipe]: true,
          },
        });
      }

      if (editingUnit) {
        await updateUnit(editingUnit.id, {
          noPol: normalizedPol,
          sopir: sopir.trim(),
          tipe: finalTipe,
          merkType: merkType.trim(),
          tahun: tahunNum,
          aktif,
          odometerBerfungsi,
          jenisCairan,
          bilasRadiatorIntervalBulan: bilasIntervalNum,
          bilasRadiatorTerakhir:
            jenisCairan === 'Air Biasa' ? bilasTerakhir || null : null,
          rata2KmPerHari: rata2Num,
          filterSolarList,
          filterOliIntervalOli,
          accuCount,
        });
      } else {
        await addUnit({
          noPol: normalizedPol,
          sopir: sopir.trim(),
          tipe: finalTipe,
          merkType: merkType.trim(),
          tahun: tahunNum,
          aktif,
          odometerBerfungsi,
          jenisCairan,
          bilasRadiatorIntervalBulan: bilasIntervalNum,
          bilasRadiatorTerakhir:
            jenisCairan === 'Air Biasa' ? bilasTerakhir || null : null,
          rata2KmPerHari: rata2Num,
          initialKm: kmNum,
          initialKmDate: kmNum !== null ? todayIso() : null,
          filterSolarList,
          filterOliIntervalOli,
          accuCount,
        });
      }
      onClose();
    } catch (err) {
      setErrorMsg(
        getFriendlyFirestoreErrorMessage(err, 'Gagal menyimpan data unit.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4">
      <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h2 className="text-lg font-bold text-slate-900">
            {editingUnit ? `Ubah Unit ${editingUnit.noPol}` : 'Tambah Unit Baru'}
          </h2>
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                No Pol
              </label>
              <input
                type="text"
                value={noPol}
                onChange={(e) => setNoPol(e.target.value.toUpperCase())}
                placeholder="Contoh: B 9102 KXS"
                required
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular uppercase border border-slate-300 rounded-lg"
              />
              <p className="text-[11px] text-slate-500">
                Otomatis huruf kapital & spasi berlebih dirapikan.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Sopir
              </label>
              <input
                type="text"
                value={sopir}
                onChange={(e) => setSopir(e.target.value)}
                placeholder="Nama sopir"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-sm font-medium text-slate-700">
                  Tipe Unit
                </label>
                <button
                  type="button"
                  onClick={() => setUseCustomTipe((v) => !v)}
                  className="text-xs font-medium text-blue-700 hover:underline"
                >
                  {useCustomTipe ? 'Pilih dari daftar' : '+ Tipe baru'}
                </button>
              </div>
              {useCustomTipe ? (
                <input
                  type="text"
                  value={customTipe}
                  onChange={(e) => setCustomTipe(e.target.value.toUpperCase())}
                  placeholder="Misal: TRONTON"
                  className="w-full min-h-[44px] px-3 py-2 text-sm uppercase border border-slate-300 rounded-lg"
                />
              ) : (
                <select
                  value={tipe}
                  onChange={(e) => setTipe(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {availableTypes.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Tahun Pembuatan
              </label>
              <input
                type="number"
                min="1950"
                max="2100"
                value={tahun}
                onChange={(e) => setTahun(e.target.value)}
                placeholder="Contoh: 2021"
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">
              Merk / Type Kendaraan
            </label>
            <input
              type="text"
              value={merkType}
              onChange={(e) => setMerkType(e.target.value)}
              placeholder="Contoh: Hino Ranger FL 235 JW"
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Status Operasional
              </label>
              <select
                value={aktif ? 'aktif' : 'nonaktif'}
                onChange={(e) => setAktif(e.target.value === 'aktif')}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="aktif">Aktif Beroperasi</option>
                <option value="nonaktif">Nonaktif</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                Odometer Berfungsi
              </label>
              <select
                value={odometerBerfungsi ? 'ya' : 'tidak'}
                onChange={(e) =>
                  setOdometerBerfungsi(e.target.value === 'ya')
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="ya">Ya (Jadwal KM & Bulan)</option>
                <option value="tidak">Tidak (Jadwal Bulan Saja)</option>
              </select>
            </div>
          </div>

          {/* Jenis Cairan Pendingin */}
          <div className="space-y-2 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <label className="block text-sm font-medium text-slate-800">
              Jenis Cairan Pendingin
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setJenisCairan('Coolant')}
                className={`min-h-[44px] px-3 py-2 text-sm font-semibold rounded-lg border transition-colors ${
                  jenisCairan === 'Coolant'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                Coolant
              </button>
              <button
                type="button"
                onClick={() => setJenisCairan('Air Biasa')}
                className={`min-h-[44px] px-3 py-2 text-sm font-semibold rounded-lg border transition-colors ${
                  jenisCairan === 'Air Biasa'
                    ? 'bg-sky-700 text-white border-sky-700'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                Air Biasa
              </button>
            </div>

            {jenisCairan === 'Air Biasa' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Interval Bilas Radiator (Bulan, Opsional)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={bilasInterval}
                    onChange={(e) => setBilasInterval(e.target.value)}
                    placeholder="Contoh: 6"
                    className="w-full min-h-[40px] px-3 py-1.5 text-sm font-mono-tabular border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Tanggal Bilas Terakhir
                  </label>
                  <input
                    type="date"
                    max={todayIso()}
                    value={bilasTerakhir}
                    onChange={(e) => setBilasTerakhir(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 text-sm font-mono-tabular border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Pengaturan Filter Oli & Filter Solar */}
          <div className="space-y-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <div>
              <div className="text-sm font-medium text-slate-800">
                Pengaturan Filter Oli & Filter Solar
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Menentukan checklist dan pengingat otomatis saat mencatat ganti
                oli mesin.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">
                Posisi Filter Solar pada Unit Ini
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {FILTER_SOLAR_OPTIONS.map((pos) => {
                  const checked = filterSolarList.includes(pos);
                  return (
                    <label
                      key={pos}
                      className={`min-h-[44px] px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors ${
                        checked
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setFilterSolarList((prev) => {
                            const next = prev.includes(pos)
                              ? prev.filter((item) => item !== pos)
                              : [...prev, pos];
                            return FILTER_SOLAR_OPTIONS.filter((opt) =>
                              next.includes(opt)
                            );
                          });
                        }}
                        className="w-4 h-4 rounded accent-blue-600"
                      />
                      <span>Filter Solar {pos}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">
                Jadwal Ganti Filter Oli
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setFilterOliIntervalOli(1)}
                  className={`min-h-[44px] px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                    filterOliIntervalOli === 1
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  Setiap 1x Ganti Oli
                </button>
                <button
                  type="button"
                  onClick={() => setFilterOliIntervalOli(2)}
                  className={`min-h-[44px] px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                    filterOliIntervalOli === 2
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  Setiap 2x Ganti Oli
                </button>
              </div>
            </div>
          </div>

          {/* Jumlah Accu Terpasang */}
          <div className="space-y-2 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <div>
              <div className="text-sm font-medium text-slate-800">
                Jumlah Accu Terpasang
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Seri NS70 / N120 memakai 2 accu (Accu 1 &amp; Accu 2 dipantau
                terpisah). Seri N100 / NS40 memakai 1 accu.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAccuCount(2)}
                className={`min-h-[44px] px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                  accuCount === 2
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                2 Accu (NS70 / N120)
              </button>
              <button
                type="button"
                onClick={() => setAccuCount(1)}
                className={`min-h-[44px] px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                  accuCount === 1
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                1 Accu (N100 / NS40)
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">
              Rata-rata KM per Hari (Opsional)
            </label>
            <input
              type="number"
              min="1"
              value={rata2KmPerHari}
              onChange={(e) => setRata2KmPerHari(e.target.value)}
              placeholder={`Default pengaturan: ${settings.defaultKmPerDay} km/hari`}
              className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
            />
          </div>

          {!editingUnit && (
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">
                KM Odometer Awal (Opsional)
              </label>
              <input
                type="number"
                min="0"
                value={initialKm}
                onChange={(e) => setInitialKm(e.target.value)}
                placeholder="Contoh: 120000"
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
              />
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              {submitting ? 'Menyimpan...' : 'Simpan Unit'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, Search, X } from 'lucide-react';
import { useFleet } from '../context/FleetContext';
import { getFriendlyFirestoreErrorMessage } from '../firebase';
import {
  FILTER_SOLAR_OPTIONS,
  FilterSolarItem,
  ItemDitambahkan,
  JenisKegiatan,
  KondisiTemuan,
  ServiceLog,
} from '../types/fleet';
import {
  formatKm,
  formatTanggalId,
  getFilterComponentHistory,
  getLatestOdometerForUnit,
  getUnitFilterSolarList,
  isCoolantService,
  isFilterUdaraService,
  isOliMesinService,
  todayIso,
} from '../utils/statusEngine';

type QuickFilterUdaraAction =
  | 'none'
  | 'cek_baik'
  | 'cek_kotor'
  | 'cek_ganti'
  | 'ganti';

export function ServiceLogModal({
  open,
  initialUnitId,
  initialServiceTypeId,
  editingLog,
  onSaved,
  onClose,
}: {
  open: boolean;
  initialUnitId?: string | null;
  initialServiceTypeId?: string | null;
  editingLog?: ServiceLog | null;
  onSaved?: (log: ServiceLog, mode: 'create' | 'update') => void;
  onClose: () => void;
}) {
  const {
    units,
    serviceTypes,
    serviceLogs,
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
  const [filterOliDiganti, setFilterOliDiganti] = useState(false);
  const [filterSolarDiganti, setFilterSolarDiganti] = useState<
    FilterSolarItem[]
  >([]);
  const [kondisiTemuan, setKondisiTemuan] = useState<KondisiTemuan>('Baik');
  const [quickFilterUdaraAction, setQuickFilterUdaraAction] =
    useState<QuickFilterUdaraAction>('none');
  const [tanggal, setTanggal] = useState(todayIso());
  const [kmStr, setKmStr] = useState('');
  const [catatan, setCatatan] = useState('');
  const [dicatatOleh, setDicatatOleh] = useState('');
  const [confirmKmDrop, setConfirmKmDrop] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const prevOpenRef = useRef(false);
  const prevEditingIdRef = useRef<string | null>(null);
  const prevUnitIdRef = useRef<string>('');
  const kmManuallyEditedRef = useRef(false);
  const errorBoxRef = useRef<HTMLDivElement | null>(null);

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
      kmManuallyEditedRef.current = true;
      prevUnitIdRef.current = editingLog.unitId;
      setUnitId(editingLog.unitId);
      setServiceTypeId(editingLog.serviceTypeId);
      setJenisKegiatan(editingLog.jenisKegiatan);
      setItemDitambahkan(editingLog.itemDitambahkan || 'Coolant');
      setJumlahLiter(
        editingLog.jumlahLiter !== null && editingLog.jumlahLiter !== undefined
          ? String(editingLog.jumlahLiter)
          : ''
      );
      setFilterOliDiganti(Boolean(editingLog.filterOliDiganti));
      setFilterSolarDiganti(
        Array.isArray(editingLog.filterSolarDiganti)
          ? [...editingLog.filterSolarDiganti]
          : []
      );
      setKondisiTemuan(editingLog.kondisiTemuan || 'Baik');
      setQuickFilterUdaraAction('none');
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
    const nextUnitId = initialUnitId || activeUnits[0]?.id || '';
    const nextUnit = activeUnits.find((u) => u.id === nextUnitId) || null;
    const nextOdo = nextUnit
      ? getLatestOdometerForUnit(nextUnit, odometerLogs)
      : { km: null, tanggal: null };
    kmManuallyEditedRef.current = false;
    prevUnitIdRef.current = nextUnitId;
    setUnitId(nextUnitId);
    setServiceTypeId(initialServiceTypeId || serviceTypes[0]?.id || '');
    setJenisKegiatan('Ganti');
    setItemDitambahkan('Coolant');
    setJumlahLiter('');
    setFilterOliDiganti(false);
    setFilterSolarDiganti([]);
    setKondisiTemuan('Baik');
    setQuickFilterUdaraAction('none');
    setTanggal(todayIso());
    setKmStr(
      nextOdo.km !== null && nextOdo.km !== undefined ? String(nextOdo.km) : ''
    );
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
    odometerLogs,
    user,
  ]);

  // Sesuaikan default itemDitambahkan & jenisKegiatan berdasarkan jenis servis (mode buat baru)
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

    const allowed: JenisKegiatan[] = isCoolantService(st)
      ? ['Ganti', 'Tambah', 'Bilas']
      : isFilterUdaraService(st)
        ? ['Ganti', 'Cek/Bersihkan']
        : isOliMesinService(st)
          ? ['Ganti', 'Tambah']
          : ['Ganti', 'Tambah', 'Cek/Bersihkan'];

    setJenisKegiatan((prev) => (allowed.includes(prev) ? prev : 'Ganti'));
  }, [editingLog, serviceTypeId, unitId, serviceTypes, activeUnits]);

  // Reset checklist manual setiap kali unit atau jenis servis berganti pada mode buat baru
  useEffect(() => {
    if (!open || editingLog) return;
    setFilterOliDiganti(false);
    setFilterSolarDiganti([]);
    setQuickFilterUdaraAction('none');
  }, [open, editingLog, unitId, serviceTypeId]);

  const filteredUnits = useMemo(() => {
    const q = unitSearch.trim().toUpperCase();
    if (!q) return activeUnits;
    const qCompact = q.replace(/[^A-Z0-9]+/g, '');
    return activeUnits.filter((u) => {
      const compactPol = u.noPol.toUpperCase().replace(/[^A-Z0-9]+/g, '');
      return (
        u.noPol.toUpperCase().includes(q) ||
        (qCompact.length > 0 && compactPol.includes(qCompact)) ||
        u.sopir.toUpperCase().includes(q) ||
        u.tipe.toUpperCase().includes(q)
      );
    });
  }, [activeUnits, unitSearch]);

  // Pastikan unitId selalu selaras dengan hasil pencarian unit pada dropdown
  useEffect(() => {
    if (!open || editingLog) return;
    if (filteredUnits.length === 0) return;
    if (!filteredUnits.some((u) => u.id === unitId)) {
      const next = filteredUnits[0];
      prevUnitIdRef.current = next.id;
      kmManuallyEditedRef.current = false;
      setUnitId(next.id);
      setConfirmKmDrop(false);
    }
  }, [open, editingLog, filteredUnits, unitId]);

  const selectedUnit = useMemo(
    () => activeUnits.find((u) => u.id === unitId) || null,
    [activeUnits, unitId]
  );

  const selectedService = useMemo(
    () => serviceTypes.find((s) => s.id === serviceTypeId) || null,
    [serviceTypes, serviceTypeId]
  );

  const filterUdaraService = useMemo(
    () => serviceTypes.find(isFilterUdaraService) || null,
    [serviceTypes]
  );

  const showFilterChecklist = jenisKegiatan === 'Ganti';

  const isSelectedFilterUdara = Boolean(
    selectedService && isFilterUdaraService(selectedService)
  );

  const unitSolarFilters = useMemo(() => {
    if (!selectedUnit) return [...FILTER_SOLAR_OPTIONS];
    const base = getUnitFilterSolarList(selectedUnit);
    if (editingLog?.filterSolarDiganti?.length) {
      return FILTER_SOLAR_OPTIONS.filter(
        (opt) =>
          base.includes(opt) || editingLog.filterSolarDiganti!.includes(opt)
      );
    }
    return base;
  }, [selectedUnit, editingLog]);

  const filterHistory = useMemo(() => {
    if (!selectedUnit || !showFilterChecklist) return null;
    return getFilterComponentHistory(selectedUnit, serviceLogs);
  }, [selectedUnit, showFilterChecklist, serviceLogs]);

  const allowedActivities = useMemo<JenisKegiatan[]>(() => {
    let base: JenisKegiatan[];
    if (selectedService && isCoolantService(selectedService)) {
      base = ['Ganti', 'Tambah', 'Bilas'];
    } else if (selectedService && isFilterUdaraService(selectedService)) {
      base = ['Ganti', 'Cek/Bersihkan'];
    } else if (selectedService && isOliMesinService(selectedService)) {
      base = ['Ganti', 'Tambah'];
    } else {
      base = ['Ganti', 'Tambah', 'Cek/Bersihkan'];
    }
    if (editingLog && !base.includes(editingLog.jenisKegiatan)) {
      return [...base, editingLog.jenisKegiatan];
    }
    return base;
  }, [selectedService, editingLog]);

  const latestOdo = useMemo(() => {
    if (!selectedUnit) return { km: null, tanggal: null };
    return getLatestOdometerForUnit(selectedUnit, odometerLogs);
  }, [odometerLogs, selectedUnit]);

  // Isi otomatis KM Saat Servis dari odometer terakhir saat memilih/mengganti unit (mode buat baru)
  useEffect(() => {
    if (!open || editingLog) return;
    if (!unitId) return;
    if (kmManuallyEditedRef.current) return;
    setKmStr(
      latestOdo.km !== null && latestOdo.km !== undefined
        ? String(latestOdo.km)
        : ''
    );
    setConfirmKmDrop(false);
  }, [open, editingLog, unitId, latestOdo.km, serviceTypeId, jenisKegiatan]);

  useEffect(() => {
    if (errorMsg) {
      errorBoxRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    }
  }, [errorMsg]);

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

    if (!editingLog && unitSearch.trim() !== '' && filteredUnits.length === 0) {
      setErrorMsg(
        `Tidak ada unit yang cocok dengan pencarian "${unitSearch.trim()}". Ubah atau hapus kata kunci pencarian.`
      );
      return;
    }
    if (!unitId || !selectedUnit) {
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
      if (
        parsedKm === null ||
        !Number.isFinite(parsedKm) ||
        parsedKm < 0
      ) {
        setErrorMsg('Nilai KM tidak valid atau negatif.');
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
    if (
      literVal !== null &&
      (!Number.isFinite(literVal) || literVal < 0)
    ) {
      setErrorMsg('Jumlah liter tidak valid.');
      return;
    }

    setSubmitting(true);
    try {
      let saved: ServiceLog;
      const filterOliPayload = showFilterChecklist ? filterOliDiganti : null;
      const filterSolarPayload =
        showFilterChecklist && filterSolarDiganti.length > 0
          ? filterSolarDiganti
          : null;
      const kondisiPayload =
        jenisKegiatan === 'Cek/Bersihkan' ? kondisiTemuan : null;

      if (editingLog) {
        saved = await updateServiceLog(editingLog.id, {
          tanggal,
          kmSaatServis: parsedKm,
          jenisKegiatan,
          itemDitambahkan:
            jenisKegiatan === 'Tambah' ? itemDitambahkan : null,
          jumlahLiter: jenisKegiatan === 'Cek/Bersihkan' ? null : literVal,
          filterOliDiganti: filterOliPayload,
          filterSolarDiganti: filterSolarPayload,
          kondisiTemuan: kondisiPayload,
          catatan,
          dicatatOleh,
        });
      } else {
        saved = await addServiceLog({
          unitId,
          serviceTypeId,
          tanggal,
          kmSaatServis: parsedKm,
          jenisKegiatan,
          itemDitambahkan:
            jenisKegiatan === 'Tambah' ? itemDitambahkan : null,
          jumlahLiter: jenisKegiatan === 'Cek/Bersihkan' ? null : literVal,
          filterOliDiganti: filterOliPayload,
          filterSolarDiganti: filterSolarPayload,
          kondisiTemuan: kondisiPayload,
          catatan,
          dicatatOleh,
        });

        if (
          showFilterChecklist &&
          !isSelectedFilterUdara &&
          filterUdaraService &&
          quickFilterUdaraAction !== 'none'
        ) {
          const isQuickGanti = quickFilterUdaraAction === 'ganti';
          const quickKondisi: KondisiTemuan | null =
            quickFilterUdaraAction === 'cek_baik'
              ? 'Baik'
              : quickFilterUdaraAction === 'cek_kotor'
                ? 'Mulai Kotor'
                : quickFilterUdaraAction === 'cek_ganti'
                  ? 'Harus Ganti'
                  : null;
          await addServiceLog({
            unitId,
            serviceTypeId: filterUdaraService.id,
            tanggal,
            kmSaatServis: parsedKm,
            jenisKegiatan: isQuickGanti ? 'Ganti' : 'Cek/Bersihkan',
            kondisiTemuan: quickKondisi,
            catatan: catatan.trim()
              ? `Dicatat saat ${selectedService?.nama || 'servis'}: ${catatan.trim()}`
              : `Dicatat bersamaan saat ganti ${selectedService?.nama || 'servis'}`,
            dicatatOleh,
          });
        }
      }
      onSaved?.(saved, editingLog ? 'update' : 'create');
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

        <form
          noValidate
          onSubmit={handleSubmit}
          className="overflow-y-auto p-5 space-y-4"
        >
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
                        const qCompact = q.replace(/[^A-Z0-9]+/g, '');
                        if (!q) return;
                        const match = activeUnits.find((u) => {
                          const compactPol = u.noPol
                            .toUpperCase()
                            .replace(/[^A-Z0-9]+/g, '');
                          return (
                            u.noPol.toUpperCase().includes(q) ||
                            (qCompact.length > 0 &&
                              compactPol.includes(qCompact)) ||
                            u.sopir.toUpperCase().includes(q) ||
                            u.tipe.toUpperCase().includes(q)
                          );
                        });
                        if (match) {
                          prevUnitIdRef.current = match.id;
                          kmManuallyEditedRef.current = false;
                          setUnitId(match.id);
                          setConfirmKmDrop(false);
                        }
                      }}
                      placeholder="Cari cepat No Pol atau sopir..."
                      className="w-full min-h-[44px] pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                )}
                <select
                  value={
                    filteredUnits.some((u) => u.id === unitId) ? unitId : ''
                  }
                  disabled={Boolean(editingLog) || filteredUnits.length === 0}
                  onChange={(e) => {
                    prevUnitIdRef.current = e.target.value;
                    kmManuallyEditedRef.current = false;
                    setUnitId(e.target.value);
                    setConfirmKmDrop(false);
                  }}
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-medium border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {filteredUnits.length === 0 ? (
                    <option value="">
                      -- Tidak ada unit cocok dengan pencarian --
                    </option>
                  ) : (
                    filteredUnits.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.noPol} — {u.tipe}
                        {u.sopir ? ` (${u.sopir})` : ''}
                        {!u.aktif ? ' [Nonaktif]' : ''}
                      </option>
                    ))
                  )}
                </select>
                {filteredUnits.length === 0 && unitSearch.trim() !== '' && (
                  <p className="text-xs text-red-700 font-medium">
                    Unit &ldquo;{unitSearch.trim()}&rdquo; tidak ditemukan. Ubah
                    atau kosongkan kolom pencarian di atas.
                  </p>
                )}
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

              {/* Jenis Kegiatan: adaptif sesuai jenis servis */}
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700">
                  Jenis Kegiatan
                </label>
                <div
                  className={`grid gap-2 ${
                    allowedActivities.length === 2
                      ? 'grid-cols-2'
                      : allowedActivities.length >= 4
                        ? 'grid-cols-2 sm:grid-cols-4'
                        : 'grid-cols-3'
                  }`}
                >
                  {allowedActivities.map((act) => {
                    const active = jenisKegiatan === act;
                    const label =
                      act === 'Ganti'
                        ? 'Ganti (Reset)'
                        : act === 'Cek/Bersihkan'
                          ? 'Cek / Bersihkan'
                          : act;
                    const activeClass =
                      act === 'Ganti'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : act === 'Tambah'
                          ? 'bg-blue-700 text-white border-blue-700'
                          : act === 'Bilas'
                            ? 'bg-sky-700 text-white border-sky-700'
                            : 'bg-teal-700 text-white border-teal-700';
                    return (
                      <button
                        key={act}
                        type="button"
                        onClick={() => setJenisKegiatan(act)}
                        className={`min-h-[44px] px-2.5 py-2 text-xs sm:text-sm font-semibold rounded-lg border transition-colors ${
                          active
                            ? activeClass
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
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
                {jenisKegiatan === 'Cek/Bersihkan' && (
                  <p className="text-xs text-teal-800">
                    Pemeriksaan atau pembersihan tidak mereset jadwal 40.000 km
                    / 12 bulan. Pilih &ldquo;Harus Ganti&rdquo; agar status
                    otomatis menjadi Segera.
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

              {/* Field kondisi saat Cek/Bersihkan (mis. Filter Udara) */}
              {jenisKegiatan === 'Cek/Bersihkan' && (
                <div className="space-y-2 p-3.5 rounded-lg bg-teal-50/70 border border-teal-200">
                  <label className="block text-xs font-semibold text-slate-800">
                    Kondisi Temuan Saat Dicek / Dibersihkan
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['Baik', 'Mulai Kotor', 'Harus Ganti'] as KondisiTemuan[]).map(
                      (cond) => {
                        const selected = kondisiTemuan === cond;
                        const activeClass =
                          cond === 'Harus Ganti'
                            ? 'bg-red-700 text-white border-red-700'
                            : cond === 'Mulai Kotor'
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-emerald-700 text-white border-emerald-700';
                        return (
                          <button
                            key={cond}
                            type="button"
                            onClick={() => setKondisiTemuan(cond)}
                            className={`min-h-[44px] px-2 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                              selected
                                ? activeClass
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            {cond}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>
              )}

              {/* Checklist Filter Solar & Filter Oli saat Ganti (seragam di semua tombol Catat Servis) */}
              {showFilterChecklist && selectedUnit && filterHistory && (
                <div className="space-y-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      Checklist Filter (Centang Manual)
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Kosong secara bawaan. Centang hanya filter yang ikut
                      diganti pada servis kali ini.
                    </p>
                  </div>

                  {/* Filter Solar (Atas / Bawah 1 / Bawah 2) */}
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-700">
                      Filter Solar (Unit ini: {unitSolarFilters.length} posisi)
                    </div>
                    <div className="space-y-2">
                      {unitSolarFilters.map((pos) => {
                        const checked = filterSolarDiganti.includes(pos);
                        const lastPosLog =
                          filterHistory.filterSolarLastByPos[pos];
                        return (
                          <label
                            key={pos}
                            className={`min-h-[44px] px-3 py-2 rounded-lg border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                              checked
                                ? 'bg-blue-50 border-blue-400 text-slate-900'
                                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  setFilterSolarDiganti((prev) => {
                                    const next = prev.includes(pos)
                                      ? prev.filter((item) => item !== pos)
                                      : [...prev, pos];
                                    return FILTER_SOLAR_OPTIONS.filter((opt) =>
                                      next.includes(opt)
                                    );
                                  });
                                }}
                                className="w-4 h-4 rounded accent-blue-700 shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-semibold">
                                  Filter Solar {pos}
                                </div>
                                <div className="text-[11px] text-slate-500 truncate">
                                  {lastPosLog
                                    ? `Terakhir: ${formatTanggalId(lastPosLog.tanggal)}${
                                        lastPosLog.kmSaatServis !== null &&
                                        lastPosLog.kmSaatServis !== undefined
                                          ? ` (${formatKm(lastPosLog.kmSaatServis)})`
                                          : ''
                                      }`
                                    : 'Belum pernah tercatat'}
                                </div>
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* Filter Oli */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="text-xs font-semibold text-slate-700">
                        Filter Oli (Aturan: setiap{' '}
                        {filterHistory.filterOliIntervalOli}x ganti oli)
                      </span>
                      {filterHistory.isFilterOliDueOnNextChange && (
                        <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300 rounded">
                          Giliran ganti Filter Oli
                        </span>
                      )}
                    </div>
                    <label
                      className={`min-h-[44px] px-3 py-2 rounded-lg border flex items-center gap-2.5 cursor-pointer transition-colors ${
                        filterOliDiganti
                          ? 'bg-blue-50 border-blue-400 text-slate-900'
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={filterOliDiganti}
                        onChange={(e) => setFilterOliDiganti(e.target.checked)}
                        className="w-4 h-4 rounded accent-blue-700 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold">
                          Filter Oli Ikut Diganti
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {filterHistory.lastFilterOliLog
                            ? `Terakhir: ${formatTanggalId(
                                filterHistory.lastFilterOliLog.tanggal
                              )}${
                                filterHistory.lastFilterOliLog.kmSaatServis !==
                                  null &&
                                filterHistory.lastFilterOliLog.kmSaatServis !==
                                  undefined
                                  ? ` (${formatKm(
                                      filterHistory.lastFilterOliLog
                                        .kmSaatServis
                                    )})`
                                  : ''
                              } · Sudah ${filterHistory.oliChangesSinceFilterOli}x ganti oli sejak terakhir`
                            : 'Belum pernah tercatat ganti Filter Oli'}
                        </div>
                      </div>
                    </label>
                  </div>

                  {/* Aksi cepat Filter Udara saat Ganti (mode buat baru, selain saat memilih Filter Udara itu sendiri) */}
                  {!editingLog &&
                    !isSelectedFilterUdara &&
                    filterUdaraService && (
                      <div className="space-y-1.5 pt-1 border-t border-slate-200">
                        <label className="block text-xs font-semibold text-slate-700">
                          Filter Udara Sekalian Dicek / Diganti? (Opsional)
                        </label>
                        <select
                          value={quickFilterUdaraAction}
                        onChange={(e) =>
                          setQuickFilterUdaraAction(
                            e.target.value as QuickFilterUdaraAction
                          )
                        }
                        className="w-full min-h-[44px] px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="none">Tidak dicatat sekarang</option>
                        <option value="cek_baik">
                          Cek / Bersihkan — Kondisi Baik
                        </option>
                        <option value="cek_kotor">
                          Cek / Bersihkan — Mulai Kotor
                        </option>
                        <option value="cek_ganti">
                          Cek / Bersihkan — Harus Ganti (Naik ke Segera)
                        </option>
                        <option value="ganti">
                          Ganti Filter Udara Baru (Reset 40.000 km / 12 bln)
                        </option>
                      </select>
                    </div>
                  )}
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
                      step="any"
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
                    step="any"
                    value={kmStr}
                    onChange={(e) => {
                      kmManuallyEditedRef.current = true;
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
                  {!editingLog &&
                    latestOdo.km !== null &&
                    kmStr === String(latestOdo.km) && (
                      <p className="text-[11px] text-emerald-700 font-medium">
                        Terisi otomatis dari odometer terakhir
                      </p>
                    )}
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

              {/* Jumlah Liter opsional untuk Ganti / Bilas (tidak dipakai pada Cek/Bersihkan) */}
              {jenisKegiatan !== 'Tambah' &&
                jenisKegiatan !== 'Cek/Bersihkan' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="block text-sm font-medium text-slate-700">
                        Jumlah Liter (Opsional)
                      </label>
                      <input
                        type="number"
                        step="any"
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

              {(jenisKegiatan === 'Tambah' ||
                jenisKegiatan === 'Cek/Bersihkan') && (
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
                <div
                  ref={errorBoxRef}
                  className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700"
                >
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

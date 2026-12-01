import React, { useState } from 'react';
import { Check, Edit3, Lock, Plus, Trash2, X } from 'lucide-react';
import { useFleet } from '../context/FleetContext';
import { getFriendlyFirestoreErrorMessage } from '../firebase';
import { ServiceType } from '../types/fleet';
import { ConfirmDialog } from './ConfirmDialog';

export function ServiceTypesView() {
  const {
    serviceTypes,
    settings,
    userRole,
    addServiceType,
    updateServiceType,
    softDeleteServiceType,
  } = useFleet();
  const isAdmin = userRole === 'Admin';

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ServiceType | null>(null);
  const [nama, setNama] = useState('');
  const [intervalKm, setIntervalKm] = useState('');
  const [intervalBulan, setIntervalBulan] = useState('');
  const [batasWaspada, setBatasWaspada] = useState(
    String(settings.defaultWaspadaPct)
  );
  const [batasSegera, setBatasSegera] = useState(
    String(settings.defaultSegeraPct)
  );
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ServiceType | null>(null);

  const openCreate = () => {
    setEditing(null);
    setNama('');
    setIntervalKm('');
    setIntervalBulan('');
    setBatasWaspada(String(settings.defaultWaspadaPct));
    setBatasSegera(String(settings.defaultSegeraPct));
    setErrMsg(null);
    setShowForm(true);
  };

  const openEdit = (st: ServiceType) => {
    setEditing(st);
    setNama(st.nama);
    setIntervalKm(st.intervalKm !== null ? String(st.intervalKm) : '');
    setIntervalBulan(st.intervalBulan !== null ? String(st.intervalBulan) : '');
    setBatasWaspada(String(st.batasWaspada));
    setBatasSegera(String(st.batasSegera));
    setErrMsg(null);
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    if (!nama.trim()) {
      setErrMsg('Nama jenis servis wajib diisi.');
      return;
    }
    const kmVal = intervalKm.trim() === '' ? null : Number(intervalKm);
    const blnVal = intervalBulan.trim() === '' ? null : Number(intervalBulan);
    if (kmVal === null && blnVal === null) {
      setErrMsg('Isi minimal salah satu: Interval KM atau Interval Bulan.');
      return;
    }
    if (kmVal !== null && (Number.isNaN(kmVal) || kmVal <= 0)) {
      setErrMsg('Interval KM harus lebih dari 0.');
      return;
    }
    if (blnVal !== null && (Number.isNaN(blnVal) || blnVal <= 0)) {
      setErrMsg('Interval bulan harus lebih dari 0.');
      return;
    }

    const waspada = Number(batasWaspada);
    const segera = Number(batasSegera);
    if (
      Number.isNaN(waspada) ||
      Number.isNaN(segera) ||
      waspada < 1 ||
      waspada >= segera ||
      segera > 100
    ) {
      setErrMsg(
        'Batas Waspada harus < Batas Segera dan maksimal 100%.'
      );
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await updateServiceType(editing.id, {
          nama: nama.trim(),
          intervalKm: kmVal,
          intervalBulan: blnVal,
          batasWaspada: waspada,
          batasSegera: segera,
        });
      } else {
        await addServiceType({
          nama: nama.trim(),
          intervalKm: kmVal,
          intervalBulan: blnVal,
          batasWaspada: waspada,
          batasSegera: segera,
        });
      }
      setShowForm(false);
    } catch (err) {
      setErrMsg(
        getFriendlyFirestoreErrorMessage(err, 'Gagal menyimpan jenis servis.')
      );
    } finally {
      setSaving(false);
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
          Pengelolaan jenis servis dan interval hanya tersedia untuk{' '}
          <strong>Admin</strong>.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            Jenis Servis & Interval
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Angka bawaan adalah placeholder awal dan dapat diubah kapan saja.
            Contoh tambahan: Oli Gardan, Oli Persneleng, Oli Hidrolik, Filter,
            Rem.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 shrink-0"
        >
          <Plus className="w-4 h-4" />
          Tambah Jenis Servis
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {serviceTypes.map((st) => (
          <div
            key={st.id}
            className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {st.nama}
                </h2>
                <p className="text-xs text-slate-500">
                  {st.isCore ? 'Servis Bawaan' : 'Servis Tambahan'}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => openEdit(st)}
                  className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
                  aria-label={`Ubah ${st.nama}`}
                >
                  <Edit3 className="w-4 h-4" />
                </button>
                {!st.isCore && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(st)}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-red-600 hover:bg-red-50"
                    aria-label={`Hapus ${st.nama}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 rounded-lg p-3 border border-slate-100">
              <div>
                <div className="text-slate-500">Interval KM</div>
                <div className="font-mono-tabular font-bold text-slate-900">
                  {st.intervalKm !== null
                    ? `${st.intervalKm.toLocaleString('id-ID')} km`
                    : 'Tidak dipakai'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Interval Bulan</div>
                <div className="font-mono-tabular font-bold text-slate-900">
                  {st.intervalBulan !== null
                    ? `${st.intervalBulan} bulan`
                    : 'Tidak dipakai'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Batas Waspada</div>
                <div className="font-mono-tabular font-semibold text-amber-800">
                  {st.batasWaspada}%
                </div>
              </div>
              <div>
                <div className="text-slate-500">Batas Segera</div>
                <div className="font-mono-tabular font-semibold text-orange-700">
                  {st.batasSegera}%
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4">
          <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {editing ? `Ubah ${editing.nama}` : 'Tambah Jenis Servis'}
              </h3>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="space-y-1">
                <label className="block text-sm font-medium text-slate-700">
                  Nama Jenis Servis
                </label>
                <input
                  type="text"
                  required
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  placeholder="Contoh: Oli Gardan"
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Interval KM (Opsional)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={intervalKm}
                    onChange={(e) => setIntervalKm(e.target.value)}
                    placeholder="Misal: 40000"
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Interval Bulan (Opsional)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={intervalBulan}
                    onChange={(e) => setIntervalBulan(e.target.value)}
                    placeholder="Misal: 12"
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Batas Waspada (%)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="99"
                    required
                    value={batasWaspada}
                    onChange={(e) => setBatasWaspada(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Batas Segera (%)
                  </label>
                  <input
                    type="number"
                    min="2"
                    max="100"
                    required
                    value={batasSegera}
                    onChange={(e) => setBatasSegera(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {errMsg && (
                <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {errMsg}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  {saving ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Hapus Jenis Servis "${deleteTarget?.nama}"?`}
        message="Jenis servis akan dinonaktifkan (soft delete) dari daftar pantauan."
        confirmLabel="Ya, Hapus"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            try {
              await softDeleteServiceType(deleteTarget.id);
              setDeleteTarget(null);
            } catch (err) {
              setDeleteTarget(null);
              setErrMsg(
                getFriendlyFirestoreErrorMessage(
                  err,
                  'Gagal menghapus jenis servis.'
                )
              );
            }
          }
        }}
      />
    </div>
  );
}

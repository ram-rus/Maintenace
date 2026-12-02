import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardPaste,
  Gauge,
  Lock,
  RefreshCw,
  Satellite,
} from 'lucide-react';
import { useFleet } from '../context/FleetContext';
import { getFriendlyFirestoreErrorMessage } from '../firebase';
import {
  formatKm,
  formatTanggalId,
  getLatestOdometerForUnit,
  normalizeNoPol,
  todayIso,
} from '../utils/statusEngine';
import { GpsIdTelemetryPanel } from './GpsIdTelemetryPanel';
import { McEasyTelemetryPanel } from './McEasyTelemetryPanel';

export function BulkOdometerView({
  onSelectUnit,
}: {
  onSelectUnit?: (unitId: string) => void;
}) {
  const {
    units,
    odometerLogs,
    addOdometerBatch,
    syncGpsOdometerNow,
    gpsSyncing,
    mcEasyVehicles,
    lastGpsSyncInfo,
    syncGpsIdNow,
    gpsIdSyncing,
    lastGpsIdSyncInfo,
    gpsIdVehicles,
    userRole,
    user,
  } = useFleet();
  const canInput = userRole === 'Input' || userRole === 'Admin';
  const [subTab, setSubTab] = useState<'odometer' | 'mceasy' | 'gpsid'>('odometer');
  const [tanggal, setTanggal] = useState(todayIso());
  const [search, setSearch] = useState('');
  const [draftKm, setDraftKm] = useState<Record<string, string>>({});
  const [gpsSyncedMeta, setGpsSyncedMeta] = useState<
    Record<
      string,
      { tanggal: string; status: string; provider: 'McEasy' | 'GPS.id' }
    >
  >({});
  const [excelPasteText, setExcelPasteText] = useState('');
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [confirmDropAll, setConfirmDropAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const activeUnits = useMemo(
    () =>
      units
        .filter((u) => !u.isDeleted && u.aktif)
        .sort((a, b) => a.noPol.localeCompare(b.noPol)),
    [units]
  );

  const visibleUnits = useMemo(() => {
    const q = search.trim().toUpperCase();
    if (!q) return activeUnits;
    return activeUnits.filter(
      (u) => u.noPol.includes(q) || u.sopir.toUpperCase().includes(q)
    );
  }, [activeUnits, search]);

  const latestKmMap = useMemo(() => {
    const map = new Map<string, number | null>();
    activeUnits.forEach((u) => {
      map.set(u.id, getLatestOdometerForUnit(u, odometerLogs).km);
    });
    return map;
  }, [activeUnits, odometerLogs]);

  const cleanNumberString = (raw: string): string => {
    // Mendukung format angka Excel seperti "125.400" atau "125,400"
    const trimmed = raw.trim();
    if (!trimmed) return '';
    // Jika ada koma atau titik sebagai pemisah ribuan (3 digit di belakang)
    if (/^\d{1,3}([.,]\d{3})+$/.test(trimmed)) {
      return trimmed.replace(/[.,]/g, '');
    }
    return trimmed.replace(/[^0-9.-]/g, '');
  };

  // Tempel langsung di sel KM baris tertentu -> isi berurutan ke bawah
  const handleCellPaste = (
    e: React.ClipboardEvent<HTMLInputElement>,
    startIndex: number
  ) => {
    const text = e.clipboardData.getData('text');
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l !== '');
    if (lines.length <= 1 && !text.includes('\t')) return;

    e.preventDefault();
    const nextDraft = { ...draftKm };
    lines.forEach((line, offset) => {
      const cols = line.split('\t');
      if (cols.length >= 2) {
        // Jika format 2 kolom: NO POL [tab] KM
        const pol = normalizeNoPol(cols[0]);
        const target = activeUnits.find((u) => u.noPol === pol);
        const val = cleanNumberString(cols[1]);
        if (target && val !== '') {
          nextDraft[target.id] = val;
        }
      } else {
        const target = visibleUnits[startIndex + offset];
        const val = cleanNumberString(cols[0]);
        if (target && val !== '') {
          nextDraft[target.id] = val;
        }
      }
    });
    setDraftKm(nextDraft);
    setFeedback({
      type: 'ok',
      text: `${lines.length} baris berhasil ditempel ke tabel.`,
    });
  };

  const handleApplyPasteBox = () => {
    const lines = excelPasteText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l !== '');
    if (lines.length === 0) return;

    const nextDraft = { ...draftKm };
    let matched = 0;

    lines.forEach((line, idx) => {
      const cols = line.split(/\t|;/);
      if (cols.length >= 2) {
        const pol = normalizeNoPol(cols[0]);
        const unit = activeUnits.find((u) => u.noPol === pol);
        const val = cleanNumberString(cols[1]);
        if (unit && val !== '') {
          nextDraft[unit.id] = val;
          matched++;
        }
      } else {
        const unit = visibleUnits[idx];
        const val = cleanNumberString(cols[0]);
        if (unit && val !== '') {
          nextDraft[unit.id] = val;
          matched++;
        }
      }
    });

    setDraftKm(nextDraft);
    setShowPasteBox(false);
    setExcelPasteText('');
    setFeedback({
      type: matched > 0 ? 'ok' : 'err',
      text:
        matched > 0
          ? `${matched} nilai KM berhasil diterapkan dari tempelan Excel.`
          : 'Tidak ada baris yang cocok. Gunakan format "NO POL [tab] KM" atau kolom KM berurutan.',
    });
  };

  const analysis = useMemo(() => {
    const entries: Array<{
      unitId: string;
      noPol: string;
      km: number;
      prevKm: number | null;
      isDrop: boolean;
    }> = [];
    const errors: string[] = [];

    Object.entries(draftKm).forEach(([unitId, raw]) => {
      if (!raw || raw.trim() === '') return;
      const num = Number(raw);
      const u = activeUnits.find((item) => item.id === unitId);
      if (!u) return;
      if (Number.isNaN(num) || num < 0) {
        errors.push(`${u.noPol}: KM tidak boleh negatif`);
        return;
      }
      const prevKm = latestKmMap.get(unitId) ?? null;
      entries.push({
        unitId,
        noPol: u.noPol,
        km: num,
        prevKm,
        isDrop: prevKm !== null && num < prevKm,
      });
    });

    return {
      entries,
      errors,
      dropCount: entries.filter((e) => e.isDrop).length,
    };
  }, [activeUnits, draftKm, latestKmMap]);

  const handleSaveBatch = async () => {
    setFeedback(null);
    if (!tanggal || tanggal > todayIso()) {
      setFeedback({ type: 'err', text: 'Tanggal tidak boleh di masa depan.' });
      return;
    }
    if (analysis.errors.length > 0) {
      setFeedback({ type: 'err', text: analysis.errors[0] });
      return;
    }
    if (analysis.entries.length === 0) {
      setFeedback({
        type: 'err',
        text: 'Belum ada angka KM baru yang diisi.',
      });
      return;
    }
    if (analysis.dropCount > 0 && !confirmDropAll) {
      setFeedback({
        type: 'err',
        text: `Ada ${analysis.dropCount} unit dengan KM lebih kecil dari sebelumnya. Centang kotak konfirmasi sebelum menyimpan.`,
      });
      return;
    }

    setSaving(true);
    try {
      const usedGps = Object.keys(gpsSyncedMeta).length > 0;
      const count = await addOdometerBatch(
        analysis.entries.map((e) => ({
          unitId: e.unitId,
          km: e.km,
          tanggal: gpsSyncedMeta[e.unitId]?.tanggal || tanggal,
        })),
        usedGps ? 'impor' : 'manual'
      );
      setDraftKm({});
      setGpsSyncedMeta({});
      setConfirmDropAll(false);
      setFeedback({
        type: 'ok',
        text: `Berhasil memperbarui odometer untuk ${count} unit.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: getFriendlyFirestoreErrorMessage(
          err,
          'Gagal menyimpan pembaruan odometer.'
        ),
      });
    } finally {
      setSaving(false);
    }
  };

  const handlePullFromMcEasy = async () => {
    if (!user) {
      setFeedback({
        type: 'err',
        text: 'Silakan login terlebih dahulu untuk menarik data GPS McEasy.',
      });
      return;
    }

    setFeedback(null);
    try {
      const result = await syncGpsOdometerNow({
        autoSaveHigher: true,
        silent: false,
      });

      if (result.dropCandidates.length > 0) {
        const nextDraft = { ...draftKm };
        const nextMeta = { ...gpsSyncedMeta };
        result.dropCandidates.forEach((d) => {
          nextDraft[d.unitId] = String(d.gpsKm);
          nextMeta[d.unitId] = {
            tanggal: d.tanggal || tanggal,
            status: d.status || '',
            provider: 'McEasy',
          };
        });
        setDraftKm(nextDraft);
        setGpsSyncedMeta(nextMeta);
        setConfirmDropAll(false);
      }

      const parts = [
        `${result.matched} unit cocok dari ${result.totalFetched} kendaraan McEasy`,
      ];
      if (result.updated > 0) parts.push(`${result.updated} disimpan otomatis`);
      if (result.unchanged > 0) parts.push(`${result.unchanged} sudah terbaru`);
      if (result.skippedDrops > 0)
        parts.push(`${result.skippedDrops} KM lebih rendah butuh konfirmasi di tabel`);
      if (result.skippedNoOdo > 0) parts.push(`${result.skippedNoOdo} tanpa nilai KM`);
      if (result.skippedOdoNonaktif > 0)
        parts.push(`${result.skippedOdoNonaktif} odometer tidak berfungsi`);
      if (result.unmatchedCount > 0)
        parts.push(`${result.unmatchedCount} No Pol belum ada di daftar unit aktif`);

      if (result.matched === 0) {
        const sampleSuffix =
          result.sampleUnmatched.length > 0
            ? ` Contoh data dari McEasy: ${result.sampleUnmatched.join(', ')}.`
            : '';
        setFeedback({
          type: 'err',
          text: `Terhubung ke McEasy, tetapi belum ada KM yang cocok (${parts.join(', ')}).${sampleSuffix}`,
        });
      } else if (result.updated > 0) {
        setFeedback({
          type: 'ok',
          text: `Sinkronisasi GPS McEasy selesai: ${result.updated} unit langsung diperbarui (${parts.join(', ')}).`,
        });
      } else if (result.skippedDrops > 0) {
        setFeedback({
          type: 'ok',
          text: `Data GPS McEasy diperiksa (${parts.join(', ')}). Periksa baris kuning di tabel jika ingin menyimpan KM yang lebih kecil.`,
        });
      } else {
        setFeedback({
          type: 'ok',
          text: `Terhubung ke McEasy: seluruh ${result.matched} unit yang cocok sudah menggunakan KM terbaru (${parts.join(', ')}).`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menarik data dari API McEasy.',
      });
    }
  };

  const handlePullFromGpsId = async () => {
    if (!user) {
      setFeedback({
        type: 'err',
        text: 'Silakan login terlebih dahulu untuk menarik data GPS.id.',
      });
      return;
    }

    setFeedback(null);
    try {
      const result = await syncGpsIdNow({
        autoSaveHigher: true,
        silent: false,
      });

      if (result.dropCandidates.length > 0) {
        const nextDraft = { ...draftKm };
        const nextMeta = { ...gpsSyncedMeta };
        result.dropCandidates.forEach((d) => {
          nextDraft[d.unitId] = String(d.gpsKm);
          nextMeta[d.unitId] = {
            tanggal: d.tanggal || tanggal,
            status: d.status || '',
            provider: 'GPS.id',
          };
        });
        setDraftKm(nextDraft);
        setGpsSyncedMeta(nextMeta);
        setConfirmDropAll(false);
      }

      const parts = [
        `${result.matched} unit cocok dari ${result.totalFetched} perangkat GPS.id`,
      ];
      if (result.updated > 0) parts.push(`${result.updated} disimpan otomatis`);
      if (result.unchanged > 0) parts.push(`${result.unchanged} sudah terbaru`);
      if (result.skippedDrops > 0)
        parts.push(
          `${result.skippedDrops} KM lebih rendah butuh konfirmasi di tabel`
        );
      if (result.skippedNoOdo > 0)
        parts.push(`${result.skippedNoOdo} tanpa nilai mileage`);
      if (result.skippedOdoNonaktif > 0)
        parts.push(`${result.skippedOdoNonaktif} odometer tidak berfungsi`);
      if (result.unmatchedCount > 0)
        parts.push(`${result.unmatchedCount} plate belum ada di unit aktif`);

      if (result.matched === 0) {
        const sampleSuffix =
          result.sampleUnmatched.length > 0
            ? ` Contoh data dari GPS.id: ${result.sampleUnmatched.join(', ')}.`
            : '';
        setFeedback({
          type: 'err',
          text: `Terhubung ke GPS.id, tetapi belum ada mileage yang cocok (${parts.join(', ')}).${sampleSuffix}`,
        });
      } else if (result.updated > 0) {
        setFeedback({
          type: 'ok',
          text: `Sinkronisasi GPS.id selesai: ${result.updated} unit langsung diperbarui (${parts.join(', ')}).`,
        });
      } else if (result.skippedDrops > 0) {
        setFeedback({
          type: 'ok',
          text: `Data GPS.id diperiksa (${parts.join(', ')}). Periksa baris kuning di tabel jika ingin menyimpan KM yang lebih kecil.`,
        });
      } else {
        setFeedback({
          type: 'ok',
          text: `Terhubung ke GPS.id: seluruh ${result.matched} unit yang cocok sudah menggunakan KM terbaru (${parts.join(', ')}).`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menarik data dari API GPS.id.',
      });
    }
  };

  if (!canInput) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-xl mx-auto text-center space-y-3">
        <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center mx-auto">
          <Lock className="w-5 h-5" />
        </div>
        <h2 className="text-lg font-bold text-slate-900">
          Anda tidak punya hak untuk aksi ini
        </h2>
        <p className="text-sm text-slate-600">
          Halaman update odometer massal hanya tersedia untuk peran{' '}
          <strong>Input</strong> dan <strong>Admin</strong>.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            Update Odometer &amp; GPS Live
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Sinkronkan KM otomatis dari McEasy / GPS.id atau tempel dari Excel
          </p>
        </div>

        <div className="inline-flex flex-wrap bg-slate-100 p-1 rounded-xl border border-slate-200 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSubTab('odometer')}
            className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              subTab === 'odometer'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Input &amp; Sinkron Odometer
          </button>
          <button
            type="button"
            onClick={() => setSubTab('mceasy')}
            className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              subTab === 'mceasy'
                ? 'bg-white text-emerald-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Pantau Live McEasy
            {mcEasyVehicles.length > 0 ? ` (${mcEasyVehicles.length})` : ''}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('gpsid')}
            className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              subTab === 'gpsid'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Pantau Live GPS.id
            {gpsIdVehicles.length > 0 ? ` (${gpsIdVehicles.length})` : ''}
          </button>
        </div>
      </div>

      {subTab === 'mceasy' ? (
        <McEasyTelemetryPanel onSelectUnit={onSelectUnit} />
      ) : subTab === 'gpsid' ? (
        <GpsIdTelemetryPanel onSelectUnit={onSelectUnit} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={gpsSyncing || gpsIdSyncing || saving}
              onClick={handlePullFromMcEasy}
              className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-lg hover:bg-emerald-100 disabled:opacity-50"
            >
              {gpsSyncing ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Satellite className="w-4 h-4" />
              )}
              {gpsSyncing
                ? 'Menyinkronkan McEasy...'
                : 'Sinkronkan GPS McEasy Sekarang'}
            </button>
            <button
              type="button"
              disabled={gpsIdSyncing || gpsSyncing || saving}
              onClick={handlePullFromGpsId}
              className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-300 rounded-lg hover:bg-blue-100 disabled:opacity-50"
            >
              {gpsIdSyncing ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Satellite className="w-4 h-4" />
              )}
              {gpsIdSyncing
                ? 'Menyinkronkan GPS.id...'
                : 'Sinkronkan GPS.id Sekarang'}
            </button>
            <button
              type="button"
              onClick={() => setShowPasteBox((v) => !v)}
              className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <ClipboardPaste className="w-4 h-4" />
              Tempel dari Excel
            </button>
            <button
              type="button"
              disabled={saving || analysis.entries.length === 0}
              onClick={handleSaveBatch}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              {saving
                ? 'Menyimpan...'
                : `Simpan ${analysis.entries.length} Pembaruan`}
            </button>
          </div>

          <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl px-4 py-2.5 flex flex-col gap-1.5 text-xs text-emerald-900">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Satellite className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  Sinkronisasi GPS (McEasy &amp; GPS.id yang terkonfigurasi)
                  berjalan <strong>otomatis</strong> saat aplikasi dibuka dan
                  setiap <strong>15 menit</strong> untuk KM yang lebih tinggi.
                </span>
              </div>
              {lastGpsSyncInfo && (
                <span className="font-mono-tabular text-[11px] text-emerald-800 shrink-0">
                  McEasy{' '}
                  {new Date(lastGpsSyncInfo.syncedAt).toLocaleTimeString(
                    'id-ID',
                    {
                      hour: '2-digit',
                      minute: '2-digit',
                    }
                  )}{' '}
                  · {lastGpsSyncInfo.matched}/{lastGpsSyncInfo.totalFetched}{' '}
                  cocok · {lastGpsSyncInfo.updated} diperbarui
                </span>
              )}
            </div>
            {lastGpsIdSyncInfo && (
              <div className="font-mono-tabular text-[11px] text-blue-800 sm:text-right">
                GPS.id{' '}
                {new Date(lastGpsIdSyncInfo.syncedAt).toLocaleTimeString(
                  'id-ID',
                  {
                    hour: '2-digit',
                    minute: '2-digit',
                  }
                )}{' '}
                · {lastGpsIdSyncInfo.matched}/{lastGpsIdSyncInfo.totalFetched}{' '}
                cocok · {lastGpsIdSyncInfo.updated} diperbarui
              </div>
            )}
          </div>

      {showPasteBox && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="text-sm font-semibold text-slate-900">
            Tempel Data dari Excel (Copy & Paste)
          </div>
          <p className="text-xs text-slate-600">
            Tempel daftar 2 kolom (<strong>NO POL [Tab] KM</strong>) untuk
            pencocokan otomatis berdasarkan No Pol, atau 1 kolom KM saja sesuai
            urutan tabel di bawah.
          </p>
          <textarea
            rows={5}
            value={excelPasteText}
            onChange={(e) => setExcelPasteText(e.target.value)}
            placeholder={'Contoh:\nB 9101 MMS\t246500\nB 9204 MMS\t185100'}
            className="w-full p-3 text-xs font-mono-tabular border border-slate-300 rounded-lg"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowPasteBox(false)}
              className="min-h-[40px] px-3 py-1.5 text-xs font-medium text-slate-600"
            >
              Tutup
            </button>
            <button
              type="button"
              onClick={handleApplyPasteBox}
              className="min-h-[40px] px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg"
            >
              Terapkan ke Tabel
            </button>
          </div>
        </div>
      )}

      {/* Kontrol Tanggal & Cari */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">
            Tanggal Pembacaan Odometer
          </label>
          <input
            type="date"
            max={todayIso()}
            value={tanggal}
            onChange={(e) => setTanggal(e.target.value)}
            className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">
            Filter No Pol / Sopir
          </label>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Ketik No Pol untuk menyaring..."
            className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      {analysis.dropCount > 0 && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 space-y-2 text-xs text-amber-950">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              Terdapat <strong>{analysis.dropCount} unit</strong> dengan nilai KM
              baru lebih kecil dari KM terakhir. Periksa baris yang ditandai
              kuning sebelum menyimpan.
            </span>
          </div>
          <label className="flex items-center gap-2 font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={confirmDropAll}
              onChange={(e) => setConfirmDropAll(e.target.checked)}
            />
            Konfirmasi simpan meskipun ada KM yang turun
          </label>
        </div>
      )}

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-sm font-medium ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Tabel Input Massal */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {visibleUnits.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            <Gauge className="w-6 h-6 mx-auto mb-2 text-slate-400" />
            Belum ada unit aktif untuk diperbarui odometernya.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">No Pol</th>
                  <th className="py-2.5 px-3 font-semibold hidden sm:table-cell">
                    Tipe · Sopir
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-right">
                    KM Sebelumnya
                  </th>
                  <th className="py-2.5 px-4 font-semibold">
                    KM Saat Ini (Tempel / Ketik)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleUnits.map((u, idx) => {
                  const prevKm = latestKmMap.get(u.id) ?? null;
                  const val = draftKm[u.id] ?? '';
                  const num = val.trim() === '' ? null : Number(val);
                  const isNeg = num !== null && (Number.isNaN(num) || num < 0);
                  const isDrop =
                    num !== null &&
                    !isNeg &&
                    prevKm !== null &&
                    num < prevKm;

                  return (
                    <tr
                      key={u.id}
                      className={
                        isNeg
                          ? 'bg-red-50/70'
                          : isDrop
                            ? 'bg-amber-50/70'
                            : 'hover:bg-slate-50/60'
                      }
                    >
                      <td className="py-2.5 px-4">
                        <div className="font-mono-tabular font-bold text-slate-900">
                          {u.noPol}
                        </div>
                        {!u.odometerBerfungsi && (
                          <div className="text-[11px] text-amber-700">
                            Odo tidak berfungsi
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-600 hidden sm:table-cell">
                        {u.tipe}
                        {u.sopir ? ` · ${u.sopir}` : ''}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-600">
                        {formatKm(prevKm)}
                      </td>
                      <td className="py-2 px-4">
                        <div className="flex flex-col gap-1">
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={val}
                            onPaste={(e) => handleCellPaste(e, idx)}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setDraftKm((prev) => ({
                                ...prev,
                                [u.id]: nextVal,
                              }));
                              setGpsSyncedMeta((prev) => {
                                if (!prev[u.id]) return prev;
                                const copy = { ...prev };
                                delete copy[u.id];
                                return copy;
                              });
                            }}
                            placeholder={
                              prevKm !== null ? String(prevKm) : 'Isi KM baru'
                            }
                            className={`w-full max-w-[200px] min-h-[42px] px-3 py-1.5 text-sm font-mono-tabular border rounded-lg bg-white ${
                              isNeg
                                ? 'border-red-400'
                                : isDrop
                                  ? 'border-amber-400'
                                  : gpsSyncedMeta[u.id]
                                    ? 'border-emerald-400'
                                    : 'border-slate-300'
                            }`}
                          />
                          {gpsSyncedMeta[u.id] && (
                            <span className="text-[11px] text-emerald-700 font-medium">
                              Dari GPS {gpsSyncedMeta[u.id].provider} (
                              {formatTanggalId(gpsSyncedMeta[u.id].tanggal)})
                            </span>
                          )}
                          {isNeg && (
                            <span className="text-[11px] text-red-700 font-medium">
                              KM tidak boleh negatif
                            </span>
                          )}
                          {isDrop && (
                            <span className="text-[11px] text-amber-800 font-medium">
                              Lebih kecil dari {formatKm(prevKm)}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
        </>
      )}
    </div>
  );
}

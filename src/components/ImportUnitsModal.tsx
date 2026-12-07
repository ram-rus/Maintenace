import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Lock, RefreshCw, Upload, X } from 'lucide-react';
import { useFleet } from '../context/FleetContext';
import { getFriendlyFirestoreErrorMessage } from '../firebase';
import {
  ParsedImportAccuRow,
  ParsedImportMasterCoolantRow,
  ParsedImportOliIntervalRow,
  ParsedImportServiceLogRow,
  ParsedImportSettingsRow,
  ParsedImportUnitRow,
  downloadOliIntervalTemplate,
  downloadUnitsImportTemplate,
  fetchAttachedAccuDataset,
  fetchAttachedFilterUdaraHistoryDataset,
  fetchAttachedOliHistoryDataset,
  fetchAttachedOliIntervalDataset,
  isAccuHistoryBuffer,
  parseAccuHistoryBuffer,
  parseMasterCoolantScheduleBuffer,
  parseOliIntervalBuffer,
  parseServiceHistoryBuffer,
  parseUnitSettingsBuffer,
  parseUnitsExcelOrCsv,
} from '../utils/excelImport';
import { formatTanggalId, normalizeNoPol } from '../utils/statusEngine';

type ImportMode =
  | 'units'
  | 'settings'
  | 'history'
  | 'coolant_master'
  | 'oli_interval';

export function ImportUnitsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const {
    units,
    userRole,
    importUnits,
    importUnitSettings,
    importServiceLogs,
    importMasterCoolant,
    importAttachedRunningData,
    importOliIntervals,
    importAccuHistoryLogs,
  } = useFleet();
  const isAdmin = userRole === 'Admin';

  const [mode, setMode] = useState<ImportMode>('units');
  const [unitRows, setUnitRows] = useState<ParsedImportUnitRow[]>([]);
  const [settingsRows, setSettingsRows] = useState<ParsedImportSettingsRow[]>(
    []
  );
  const [historyRows, setHistoryRows] = useState<ParsedImportServiceLogRow[]>(
    []
  );
  const [accuRows, setAccuRows] = useState<ParsedImportAccuRow[]>([]);
  const [masterRows, setMasterRows] = useState<ParsedImportMasterCoolantRow[]>(
    []
  );
  const [oliRows, setOliRows] = useState<ParsedImportOliIntervalRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [overwriteExisting, setOverwriteExisting] = useState(true);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  const existingPolSet = useMemo(
    () =>
      new Set(
        units.filter((u) => !u.isDeleted).map((u) => normalizeNoPol(u.noPol))
      ),
    [units]
  );

  const unitByPolMap = useMemo(() => {
    const map = new Map<string, (typeof units)[number]>();
    units
      .filter((u) => !u.isDeleted)
      .forEach((u) => map.set(normalizeNoPol(u.noPol), u));
    return map;
  }, [units]);

  if (!open) return null;

  if (!isAdmin) {
    return (
      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4">
        <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl w-full max-w-md p-6 text-center space-y-4">
          <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5" />
          </div>
          <h2 className="text-lg font-bold text-slate-900">
            Anda tidak punya hak untuk aksi ini
          </h2>
          <p className="text-sm text-slate-600">
            Impor Excel / CSV hanya dapat dilakukan oleh peran{' '}
            <strong>Admin</strong>.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
          >
            Tutup
          </button>
        </div>
      </div>
    );
  }

  const resetPreview = () => {
    setUnitRows([]);
    setSettingsRows([]);
    setHistoryRows([]);
    setAccuRows([]);
    setMasterRows([]);
    setOliRows([]);
    setFileName('');
    setParseError(null);
    setResultMsg(null);
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError(null);
    setResultMsg(null);
    setFileName(file.name);
    try {
      if (mode === 'units') {
        const parsed = await parseUnitsExcelOrCsv(file);
        setUnitRows(parsed);
      } else if (mode === 'settings') {
        const buf = await file.arrayBuffer();
        setSettingsRows(parseUnitSettingsBuffer(buf));
      } else if (mode === 'history') {
        const buf = await file.arrayBuffer();
        if (isAccuHistoryBuffer(buf)) {
          setHistoryRows([]);
          setAccuRows(parseAccuHistoryBuffer(buf));
        } else {
          setAccuRows([]);
          setHistoryRows(parseServiceHistoryBuffer(buf));
        }
      } else if (mode === 'coolant_master') {
        const buf = await file.arrayBuffer();
        setMasterRows(parseMasterCoolantScheduleBuffer(buf));
      } else {
        const buf = await file.arrayBuffer();
        setOliRows(parseOliIntervalBuffer(buf));
      }
    } catch (err) {
      setUnitRows([]);
      setSettingsRows([]);
      setHistoryRows([]);
      setAccuRows([]);
      setMasterRows([]);
      setOliRows([]);
      setParseError(
        err instanceof Error ? err.message : 'Gagal membaca file Excel/CSV.'
      );
    }
  };

  const handleLoadAttachedOliCsv = async () => {
    setParseError(null);
    setResultMsg(null);
    try {
      const parsed = await fetchAttachedOliIntervalDataset();
      setOliRows(parsed);
      setFileName('interval_oli_90e49e31.csv (Data Terlampir)');
    } catch (err) {
      setOliRows([]);
      setParseError(
        err instanceof Error
          ? err.message
          : 'Gagal memuat berkas CSV interval oli bawaan.'
      );
    }
  };

  const handleLoadAttachedOliHistoryCsv = async () => {
    setParseError(null);
    setResultMsg(null);
    try {
      const parsed = await fetchAttachedOliHistoryDataset();
      setAccuRows([]);
      setHistoryRows(parsed);
      setFileName('05_riwayat_oli_mesin_TERAKHIR_3a7e8c1c.csv (Data Terlampir)');
    } catch (err) {
      setHistoryRows([]);
      setParseError(
        err instanceof Error
          ? err.message
          : 'Gagal memuat berkas CSV riwayat oli bawaan.'
      );
    }
  };

  const handleLoadAttachedFilterUdaraHistoryCsv = async () => {
    setParseError(null);
    setResultMsg(null);
    try {
      const parsed = await fetchAttachedFilterUdaraHistoryDataset();
      setAccuRows([]);
      setHistoryRows(parsed);
      setFileName(
        '08_riwayat_filter_udara_TERAKHIR_da4cc22f.csv (Data Terlampir)'
      );
    } catch (err) {
      setHistoryRows([]);
      setParseError(
        err instanceof Error
          ? err.message
          : 'Gagal memuat berkas CSV riwayat Filter Udara bawaan.'
      );
    }
  };

  const handleLoadAttachedAccuCsv = async () => {
    setParseError(null);
    setResultMsg(null);
    try {
      const parsed = await fetchAttachedAccuDataset();
      setHistoryRows([]);
      setAccuRows(parsed);
      setFileName('accu_dbc3ac1e.csv (Data Terlampir)');
    } catch (err) {
      setAccuRows([]);
      setParseError(
        err instanceof Error
          ? err.message
          : 'Gagal memuat berkas CSV riwayat Accu bawaan.'
      );
    }
  };

  const isAccuPreview = mode === 'history' && accuRows.length > 0;

  const validCount =
    mode === 'units'
      ? unitRows.filter((r) => !r.error).length
      : mode === 'settings'
        ? settingsRows.filter((r) => !r.error).length
        : mode === 'history'
          ? isAccuPreview
            ? accuRows.filter((r) => !r.error && existingPolSet.has(r.noPol))
                .length
            : historyRows.filter((r) => !r.error).length
          : mode === 'coolant_master'
            ? masterRows.filter((r) => !r.error).length
            : oliRows.filter((r) => !r.error && existingPolSet.has(r.noPol))
                .length;

  const totalCount =
    mode === 'units'
      ? unitRows.length
      : mode === 'settings'
        ? settingsRows.length
        : mode === 'history'
          ? isAccuPreview
            ? accuRows.length
            : historyRows.length
          : mode === 'coolant_master'
            ? masterRows.length
            : oliRows.length;

  const oliStats =
    mode === 'oli_interval'
      ? {
          matched: oliRows.filter(
            (r) => !r.error && existingPolSet.has(r.noPol)
          ).length,
          unmatched: oliRows.filter(
            (r) => !r.error && !existingPolSet.has(r.noPol)
          ).length,
          invalid: oliRows.filter((r) => Boolean(r.error)).length,
        }
      : null;

  const accuStats = isAccuPreview
    ? {
        matched: accuRows.filter((r) => !r.error && existingPolSet.has(r.noPol))
          .length,
        unmatched: accuRows.filter(
          (r) => !r.error && !existingPolSet.has(r.noPol)
        ).length,
        invalid: accuRows.filter((r) => Boolean(r.error)).length,
      }
    : null;

  const handleImport = async () => {
    if (validCount === 0) return;
    setImporting(true);
    setParseError(null);
    try {
      if (mode === 'units') {
        const res = await importUnits(unitRows, overwriteExisting);
        setResultMsg(
          `Impor unit selesai: ${res.created} unit baru ditambahkan, ${res.updated} unit diperbarui, ${res.skipped} unit dilewati.`
        );
        setUnitRows([]);
      } else if (mode === 'settings') {
        const res = await importUnitSettings(settingsRows);
        setResultMsg(
          `Impor pengaturan selesai: ${res.updated} unit diperbarui, ${res.created} unit baru dibuat.`
        );
        setSettingsRows([]);
      } else if (mode === 'history') {
        if (isAccuPreview) {
          const res = await importAccuHistoryLogs(accuRows);
          const unmatchedPart =
            res.unmatchedPlates.length > 0
              ? ` ${res.unmatchedPlates.length} No Pol belum terdaftar di Master Unit dilewati (${res.unmatchedPlates.join(', ')}).`
              : '';
          const invalidPart =
            res.skippedInvalidCount > 0
              ? ` ${res.skippedInvalidCount} baris tidak valid dilewati.`
              : '';
          const unitCfgPart =
            res.updatedUnitsCount > 0
              ? ` ${res.updatedUnitsCount} unit disetel ke tipe 1 Accu.`
              : '';
          setResultMsg(
            `Impor Accu selesai: ${res.insertedCount} catatan terakhir disimpan, ${res.skippedDuplicateCount} duplikat/riwayat lama dilewati.${unitCfgPart}${unmatchedPart}${invalidPart}`
          );
          setAccuRows([]);
        } else {
          const res = await importServiceLogs(historyRows);
          setResultMsg(
            `Impor riwayat selesai: ${res.inserted} riwayat dicatat, ${res.skipped} duplikat dilewati.`
          );
          setHistoryRows([]);
        }
      } else if (mode === 'coolant_master') {
        const res = await importMasterCoolant(masterRows);
        setResultMsg(
          `Impor jadwal coolant selesai: ${res.unitsCount} unit disinkronkan, ${res.logsCount} catatan servis & ${res.odoCount} pembacaan odometer ditambahkan.`
        );
        setMasterRows([]);
      } else {
        const res = await importOliIntervals(oliRows);
        const unmatchedPart =
          res.unmatchedPlates.length > 0
            ? ` ${res.unmatchedPlates.length} No Pol belum terdaftar di Master Unit (${res.unmatchedPlates.join(', ')}).`
            : '';
        const invalidPart =
          res.skippedInvalidCount > 0
            ? ` ${res.skippedInvalidCount} baris tidak valid dilewati.`
            : '';
        setResultMsg(
          `Interval Oli Mesin selesai diterapkan: ${res.updatedCount} unit diperbarui, ${res.unchangedCount} sudah sama.${unmatchedPart}${invalidPart}`
        );
        setOliRows([]);
      }
    } catch (err) {
      setParseError(
        getFriendlyFirestoreErrorMessage(err, 'Gagal menyimpan hasil impor.')
      );
    } finally {
      setImporting(false);
    }
  };

  const handleSyncBuiltIn = async () => {
    setImporting(true);
    setParseError(null);
    setResultMsg(null);
    try {
      const res = await importAttachedRunningData();
      setResultMsg(
        `Data jadwal & riwayat berjalan berhasil disinkronkan: ${res.unitsCount} unit, ${res.logsCount} catatan servis, ${res.odoCount} odometer.`
      );
    } catch (err) {
      setParseError(
        getFriendlyFirestoreErrorMessage(
          err,
          'Gagal menyinkronkan data berjalan.'
        )
      );
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4">
      <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-blue-700" />
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Impor Data Armada (Excel / CSV)
              </h2>
              <p className="text-xs text-slate-500">
                Impor daftar unit, pengaturan cairan/interval, riwayat servis,
                atau sheet jadwal coolant lengkap
              </p>
            </div>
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

        <div className="overflow-y-auto p-5 space-y-4">
          {/* Tab Jenis Impor */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setMode('units');
                resetPreview();
              }}
              className={`min-h-[40px] px-2 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                mode === 'units'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              1. Master Unit
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('settings');
                resetPreview();
              }}
              className={`min-h-[40px] px-2 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                mode === 'settings'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              2. Pengaturan Unit
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('history');
                resetPreview();
              }}
              className={`min-h-[40px] px-2 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                mode === 'history'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              3. Riwayat Servis
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('coolant_master');
                resetPreview();
              }}
              className={`min-h-[40px] px-2 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                mode === 'coolant_master'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              4. Jadwal Coolant
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('oli_interval');
                resetPreview();
              }}
              className={`min-h-[40px] px-2 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                mode === 'oli_interval'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              5. Interval Oli
            </button>
          </div>

          <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
            {mode === 'units' && (
              <span>
                Kolom: <strong>NO, NO POL, SOPIR, TYPE, MERK/TYPE, TAHUN PEMBUATAN</strong>
              </span>
            )}
            {mode === 'settings' && (
              <span>
                Kolom: <strong>NO POL, JENIS CAIRAN, INTERVAL KM, INTERVAL BULAN, RATA2 KM PER HARI</strong>
              </span>
            )}
            {mode === 'history' && (
              <span>
                Kolom riwayat umum:{' '}
                <strong>NO POL, JENIS SERVIS, TANGGAL, KM SAAT SERVIS, KEGIATAN, JUMLAH LITER, CATATAN</strong>
                {' · '}atau format Accu:{' '}
                <strong>tanggal, nopol, merk accu, kondisi, qty, satuan</strong>{' '}
                (otomatis ambil tanggal terakhir per posisi Accu 1 / Accu 2)
              </span>
            )}
            {mode === 'coolant_master' && (
              <span>
                Format sheet <strong>DATA UNIT & JADWAL GANTI AIR RADIATOR / COOLANT</strong> (kolom NO POL, SOPIR, TIPE, MERK/TYPE, TAHUN, Jenis Cairan, Interval KM/Bulan, KM & Tgl Ganti Terakhir, KM Saat Ini).
              </span>
            )}
            {mode === 'oli_interval' && (
              <span>
                Kolom: <strong>NOPOL (atau NO POL), interval pergantian / bulan, Interval pergantian / km</strong>. Hanya memperbarui interval Oli Mesin pada unit yang sudah terdaftar tanpa mengubah pengaturan Coolant.
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="space-y-1">
              <label className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 bg-slate-900 text-white text-sm font-semibold rounded-lg hover:bg-slate-800 cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>Pilih File Excel / CSV</span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFile}
                  className="hidden"
                />
              </label>
              {fileName && (
                <p className="text-xs text-slate-600">
                  File dipilih: <strong>{fileName}</strong>
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {mode === 'units' && (
                <button
                  type="button"
                  onClick={downloadUnitsImportTemplate}
                  className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                >
                  <Download className="w-4 h-4" />
                  Template Unit
                </button>
              )}
              {mode === 'history' && (
                <>
                  <button
                    type="button"
                    disabled={importing}
                    onClick={handleLoadAttachedOliHistoryCsv}
                    className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Muat CSV Riwayat Oli Terlampir
                  </button>
                  <button
                    type="button"
                    disabled={importing}
                    onClick={handleLoadAttachedFilterUdaraHistoryCsv}
                    className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Muat CSV Filter Udara Terlampir
                  </button>
                  <button
                    type="button"
                    disabled={importing}
                    onClick={handleLoadAttachedAccuCsv}
                    className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 disabled:opacity-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Muat CSV Riwayat Accu Terlampir
                  </button>
                </>
              )}
              {mode === 'oli_interval' && (
                <>
                  <button
                    type="button"
                    onClick={downloadOliIntervalTemplate}
                    className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                  >
                    <Download className="w-4 h-4" />
                    Template Oli
                  </button>
                  <button
                    type="button"
                    disabled={importing}
                    onClick={handleLoadAttachedOliCsv}
                    className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Muat CSV Interval Oli Terlampir
                  </button>
                </>
              )}
              {mode !== 'oli_interval' && mode !== 'history' && (
                <button
                  type="button"
                  disabled={importing}
                  onClick={handleSyncBuiltIn}
                  className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Sinkronkan Data Coolant Berjalan
                </button>
              )}
            </div>
          </div>

          {parseError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {parseError}
            </div>
          )}

          {resultMsg && (
            <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm font-medium text-emerald-800">
              {resultMsg}
            </div>
          )}

          {totalCount > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-700">
                  Ditemukan <strong>{totalCount}</strong> baris ·{' '}
                  <span className="text-emerald-700 font-medium">
                    {validCount} valid
                  </span>
                  {(oliStats || accuStats) &&
                    ((oliStats?.unmatched ?? 0) > 0 ||
                      (accuStats?.unmatched ?? 0) > 0) && (
                      <>
                        {' '}
                        ·{' '}
                        <span className="text-amber-700 font-medium">
                          {oliStats?.unmatched ?? accuStats?.unmatched} belum
                          terdaftar di Master Unit (dilewati)
                        </span>
                      </>
                    )}
                  {(oliStats || accuStats) &&
                    ((oliStats?.invalid ?? 0) > 0 ||
                      (accuStats?.invalid ?? 0) > 0) && (
                      <>
                        {' '}
                        ·{' '}
                        <span className="text-red-700 font-medium">
                          {oliStats?.invalid ?? accuStats?.invalid} gagal
                          validasi
                        </span>
                      </>
                    )}
                </p>
                {mode === 'units' && (
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={overwriteExisting}
                      onChange={(e) => setOverwriteExisting(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300"
                    />
                    Perbarui data unit jika No Pol sudah ada
                  </label>
                )}
              </div>

              <div className="border border-slate-200 rounded-lg overflow-x-auto max-h-72">
                {mode === 'units' && (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                      <tr>
                        <th className="py-2 px-3 font-semibold">Baris</th>
                        <th className="py-2 px-3 font-semibold">No Pol</th>
                        <th className="py-2 px-3 font-semibold">Sopir</th>
                        <th className="py-2 px-3 font-semibold">Type</th>
                        <th className="py-2 px-3 font-semibold">Merk/Type</th>
                        <th className="py-2 px-3 font-semibold">Tahun</th>
                        <th className="py-2 px-3 font-semibold">Keterangan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {unitRows.map((r) => {
                        const exists = existingPolSet.has(r.noPol);
                        return (
                          <tr
                            key={r.rowNumber}
                            className={r.error ? 'bg-red-50/50' : ''}
                          >
                            <td className="py-2 px-3 font-mono-tabular text-slate-500">
                              {r.rowNumber}
                            </td>
                            <td className="py-2 px-3 font-mono-tabular font-semibold text-slate-900">
                              {r.noPol || '-'}
                            </td>
                            <td className="py-2 px-3 text-slate-700">
                              {r.sopir || '-'}
                            </td>
                            <td className="py-2 px-3 font-medium text-slate-800">
                              {r.tipe}
                            </td>
                            <td className="py-2 px-3 text-slate-600">
                              {r.merkType || '-'}
                            </td>
                            <td className="py-2 px-3 font-mono-tabular text-slate-700">
                              {r.tahun ?? '-'}
                            </td>
                            <td className="py-2 px-3">
                              {r.error ? (
                                <span className="text-red-700 font-medium">
                                  {r.error}
                                </span>
                              ) : exists ? (
                                <span className="text-amber-700 font-medium">
                                  {overwriteExisting
                                    ? 'Akan diperbarui'
                                    : 'Akan dilewati'}
                                </span>
                              ) : (
                                <span className="text-emerald-700 font-medium">
                                  Unit baru
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}

                {mode === 'settings' && (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                      <tr>
                        <th className="py-2 px-3 font-semibold">No Pol</th>
                        <th className="py-2 px-3 font-semibold">Cairan</th>
                        <th className="py-2 px-3 font-semibold">Interval KM</th>
                        <th className="py-2 px-3 font-semibold">Interval Bln</th>
                        <th className="py-2 px-3 font-semibold">KM/Hari</th>
                        <th className="py-2 px-3 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {settingsRows.map((r) => (
                        <tr key={r.rowNumber}>
                          <td className="py-2 px-3 font-mono-tabular font-semibold">
                            {r.noPol}
                          </td>
                          <td className="py-2 px-3">{r.jenisCairan}</td>
                          <td className="py-2 px-3 font-mono-tabular">
                            {r.intervalKm ?? '-'}
                          </td>
                          <td className="py-2 px-3 font-mono-tabular">
                            {r.intervalBulan ?? '-'}
                          </td>
                          <td className="py-2 px-3 font-mono-tabular">
                            {r.rata2KmPerHari ?? '-'}
                          </td>
                          <td className="py-2 px-3">
                            {r.error ? (
                              <span className="text-red-700">{r.error}</span>
                            ) : (
                              <span className="text-emerald-700">Siap impor</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {mode === 'history' && isAccuPreview && (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                      <tr>
                        <th className="py-2 px-3 font-semibold">Baris</th>
                        <th className="py-2 px-3 font-semibold">Tanggal</th>
                        <th className="py-2 px-3 font-semibold">No Pol</th>
                        <th className="py-2 px-3 font-semibold">Merk Accu</th>
                        <th className="py-2 px-3 font-semibold">Kondisi</th>
                        <th className="py-2 px-3 font-semibold">Qty</th>
                        <th className="py-2 px-3 font-semibold">Tipe Unit</th>
                        <th className="py-2 px-3 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {accuRows.map((r) => {
                        const matched = existingPolSet.has(r.noPol);
                        return (
                          <tr
                            key={r.rowNumber}
                            className={
                              r.error
                                ? 'bg-red-50/50'
                                : !matched
                                  ? 'bg-amber-50/60'
                                  : ''
                            }
                          >
                            <td className="py-2 px-3 font-mono-tabular text-slate-500">
                              {r.rowNumber}
                            </td>
                            <td className="py-2 px-3 font-mono-tabular">
                              {formatTanggalId(r.tanggal)}
                            </td>
                            <td className="py-2 px-3 font-mono-tabular font-semibold text-slate-900">
                              {r.noPol}
                            </td>
                            <td className="py-2 px-3 text-slate-700">
                              {r.merkAccu || '-'}
                            </td>
                            <td className="py-2 px-3">
                              <span
                                className={`px-1.5 py-0.5 rounded border text-[11px] font-semibold ${
                                  r.kondisiAccu === 'Baru'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : 'bg-amber-50 text-amber-800 border-amber-200'
                                }`}
                              >
                                {r.kondisiAccu}
                              </span>
                            </td>
                            <td className="py-2 px-3 font-mono-tabular">
                              {r.qtyAccu} {r.satuan}
                            </td>
                            <td className="py-2 px-3 text-slate-600">
                              {r.detectedAccuCount === 1
                                ? '1 Accu'
                                : '2 Accu'}
                            </td>
                            <td className="py-2 px-3">
                              {r.error ? (
                                <span className="text-red-700 font-medium">
                                  {r.error}
                                </span>
                              ) : matched ? (
                                <span className="text-emerald-700 font-medium">
                                  Valid (Unit cocok)
                                </span>
                              ) : (
                                <span className="text-amber-800 font-medium">
                                  Belum terdaftar di Master Unit (dilewati)
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}

                {mode === 'history' && !isAccuPreview && (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                      <tr>
                        <th className="py-2 px-3 font-semibold">No Pol</th>
                        <th className="py-2 px-3 font-semibold">Servis</th>
                        <th className="py-2 px-3 font-semibold">Tanggal</th>
                        <th className="py-2 px-3 font-semibold">KM Servis</th>
                        <th className="py-2 px-3 font-semibold">Kegiatan</th>
                        <th className="py-2 px-3 font-semibold">Liter</th>
                        <th className="py-2 px-3 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {historyRows.map((r) => (
                        <tr key={r.rowNumber}>
                          <td className="py-2 px-3 font-mono-tabular font-semibold">
                            {r.noPol}
                          </td>
                          <td className="py-2 px-3">{r.jenisServis}</td>
                          <td className="py-2 px-3 font-mono-tabular">
                            {r.tanggal}
                          </td>
                          <td className="py-2 px-3 font-mono-tabular">
                            {r.kmSaatServis !== null
                              ? r.kmSaatServis.toLocaleString('id-ID')
                              : '-'}
                          </td>
                          <td className="py-2 px-3">{r.kegiatan}</td>
                          <td className="py-2 px-3 font-mono-tabular">
                            {r.jumlahLiter ?? '-'}
                          </td>
                          <td className="py-2 px-3">
                            {r.error ? (
                              <span className="text-red-700">{r.error}</span>
                            ) : existingPolSet.has(r.noPol) ? (
                              <span className="text-emerald-700">
                                Valid (Unit cocok)
                              </span>
                            ) : (
                              <span className="text-amber-700">
                                Unit baru (belum terdaftar)
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {mode === 'coolant_master' && (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                      <tr>
                        <th className="py-2 px-3 font-semibold">No Pol</th>
                        <th className="py-2 px-3 font-semibold">Sopir</th>
                        <th className="py-2 px-3 font-semibold">Tipe</th>
                        <th className="py-2 px-3 font-semibold">Cairan</th>
                        <th className="py-2 px-3 font-semibold">Interval</th>
                        <th className="py-2 px-3 font-semibold">Tgl Ganti/Bilas</th>
                        <th className="py-2 px-3 font-semibold">KM Kini</th>
                        <th className="py-2 px-3 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {masterRows.map((r) => (
                        <tr key={r.rowNumber}>
                          <td className="py-2 px-3 font-mono-tabular font-semibold">
                            {r.noPol}
                          </td>
                          <td className="py-2 px-3">{r.sopir || '-'}</td>
                          <td className="py-2 px-3">{r.tipe}</td>
                          <td className="py-2 px-3">{r.jenisCairan}</td>
                          <td className="py-2 px-3 font-mono-tabular">
                            {r.intervalKm ? `${r.intervalKm.toLocaleString('id-ID')} km` : '-'}{' '}
                            / {r.intervalBulan ? `${r.intervalBulan} bln` : '-'}
                          </td>
                          <td className="py-2 px-3 font-mono-tabular">
                            {r.tglGantiTerakhir || '-'}
                          </td>
                          <td className="py-2 px-3 font-mono-tabular">
                            {r.kmSaatIni !== null
                              ? r.kmSaatIni.toLocaleString('id-ID')
                              : '-'}
                          </td>
                          <td className="py-2 px-3">
                            {r.error ? (
                              <span className="text-red-700">{r.error}</span>
                            ) : (
                              <span className="text-emerald-700">Valid</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {mode === 'oli_interval' && (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                      <tr>
                        <th className="py-2 px-3 font-semibold">Baris</th>
                        <th className="py-2 px-3 font-semibold">No Pol</th>
                        <th className="py-2 px-3 font-semibold">Interval Bulan</th>
                        <th className="py-2 px-3 font-semibold">Interval KM</th>
                        <th className="py-2 px-3 font-semibold">Keterangan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {oliRows.map((r) => {
                        const matchedUnit = unitByPolMap.get(r.noPol);
                        const currentOv =
                          matchedUnit?.customIntervals?.srv_oli_mesin;
                        const isSame =
                          Boolean(matchedUnit) &&
                          (currentOv?.intervalKm ?? null) ===
                            (r.intervalKm ?? null) &&
                          (currentOv?.intervalBulan ?? null) ===
                            (r.intervalBulan ?? null);

                        return (
                          <tr
                            key={r.rowNumber}
                            className={
                              r.error
                                ? 'bg-red-50/50'
                                : !matchedUnit
                                  ? 'bg-amber-50/60'
                                  : ''
                            }
                          >
                            <td className="py-2 px-3 font-mono-tabular text-slate-500">
                              {r.rowNumber}
                            </td>
                            <td className="py-2 px-3 font-mono-tabular font-semibold text-slate-900">
                              {r.noPol}
                            </td>
                            <td className="py-2 px-3 font-mono-tabular">
                              {r.intervalBulan !== null
                                ? `${r.intervalBulan} bln`
                                : '-'}
                            </td>
                            <td className="py-2 px-3 font-mono-tabular">
                              {r.intervalKm !== null
                                ? `${r.intervalKm.toLocaleString('id-ID')} km`
                                : '-'}
                            </td>
                            <td className="py-2 px-3">
                              {r.error ? (
                                <span className="text-red-700 font-medium">
                                  {r.error}
                                </span>
                              ) : !matchedUnit ? (
                                <span className="text-amber-800 font-medium">
                                  No Pol belum terdaftar di Master Unit (dilewati)
                                </span>
                              ) : isSame ? (
                                <span className="text-slate-600">
                                  Sudah sesuai ({matchedUnit.tipe})
                                </span>
                              ) : (
                                <span className="text-emerald-700 font-medium">
                                  Siap diterapkan ({matchedUnit.tipe})
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-slate-200 bg-slate-50/60">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            Tutup
          </button>
          {validCount > 0 && (
            <button
              type="button"
              disabled={importing}
              onClick={handleImport}
              className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
            >
              {importing
                ? 'Mengimpor...'
                : `Impor ${validCount} Baris Valid`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

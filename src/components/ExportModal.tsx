import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText, X } from 'lucide-react';
import { useFleet } from '../context/FleetContext';
import { getFriendlyFirestoreErrorMessage } from '../firebase';
import {
  CsvDelimiterOption,
  ExportFormat,
  buildServiceHistoryExportRows,
  buildStatusUnitExportRows,
  exportServiceHistoryFile,
  exportStatusUnitFile,
} from '../utils/exportData';

export interface ActiveStatusExportFilter {
  searchPol?: string;
  filterTipe?: string;
  filterStatus?: string;
  focusedServiceId?: string;
  onlyDoubleOverdue?: boolean;
  onlyCurigaBocor?: boolean;
  onlyAccuPremature?: boolean;
  unitAktifMode?: 'aktif' | 'semua' | 'nonaktif';
}

type ExportDatasetType = 'status_unit' | 'riwayat_servis';
type ExportScope = 'filtered' | 'all';

export function ExportModal({
  open,
  onClose,
  activeStatusFilter,
  initialDataset = 'status_unit',
}: {
  open: boolean;
  onClose: () => void;
  activeStatusFilter?: ActiveStatusExportFilter;
  initialDataset?: ExportDatasetType;
}) {
  const {
    units,
    serviceTypes,
    serviceLogs,
    odometerLogs,
    settings,
    logExportAudit,
  } = useFleet();

  const [dataset, setDataset] = useState<ExportDatasetType>(initialDataset);
  const [scope, setScope] = useState<ExportScope>('filtered');
  const [format, setFormat] = useState<ExportFormat>('xlsx');
  const [delimiter, setDelimiter] = useState<CsvDelimiterOption>(';');

  const [historyDateFrom, setHistoryDateFrom] = useState('');
  const [historyDateTo, setHistoryDateTo] = useState('');
  const [historyUnitId, setHistoryUnitId] = useState('SEMUA');

  const [exporting, setExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const sortedUnits = useMemo(
    () =>
      units
        .filter((u) => !u.isDeleted)
        .sort((a, b) => a.noPol.localeCompare(b.noPol)),
    [units]
  );

  const hasActiveDashboardOrUnitFilter = Boolean(
    activeStatusFilter &&
      ((activeStatusFilter.searchPol || '').trim() !== '' ||
        (activeStatusFilter.filterTipe &&
          activeStatusFilter.filterTipe !== 'SEMUA') ||
        (activeStatusFilter.filterStatus &&
          activeStatusFilter.filterStatus !== 'SEMUA') ||
        (activeStatusFilter.focusedServiceId &&
          activeStatusFilter.focusedServiceId !== 'SEMUA') ||
        activeStatusFilter.onlyDoubleOverdue ||
        activeStatusFilter.onlyCurigaBocor ||
        activeStatusFilter.onlyAccuPremature ||
        (activeStatusFilter.unitAktifMode &&
          activeStatusFilter.unitAktifMode !== 'aktif'))
  );

  const statusPreviewRows = useMemo(
    () =>
      buildStatusUnitExportRows({
        units,
        serviceTypes,
        serviceLogs,
        odometerLogs,
        settings,
        filter: scope === 'filtered' ? activeStatusFilter : undefined,
      }),
    [
      units,
      serviceTypes,
      serviceLogs,
      odometerLogs,
      settings,
      scope,
      activeStatusFilter,
    ]
  );

  const historyPreviewRows = useMemo(
    () =>
      buildServiceHistoryExportRows({
        serviceLogs,
        dateFrom: scope === 'filtered' ? historyDateFrom : undefined,
        dateTo: scope === 'filtered' ? historyDateTo : undefined,
        unitId: scope === 'filtered' ? historyUnitId : undefined,
      }),
    [serviceLogs, scope, historyDateFrom, historyDateTo, historyUnitId]
  );

  if (!open) return null;

  const rowCount =
    dataset === 'status_unit'
      ? statusPreviewRows.length
      : historyPreviewRows.length;

  const handleExport = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setExporting(true);
    try {
      let filename = '';
      if (dataset === 'status_unit') {
        filename = await exportStatusUnitFile({
          rows: statusPreviewRows,
          format,
          delimiter,
        });
      } else {
        filename = await exportServiceHistoryFile({
          rows: historyPreviewRows,
          format,
          delimiter,
        });
      }

      await logExportAudit(
        `Ekspor ${
          dataset === 'status_unit' ? 'Daftar Status Unit' : 'Riwayat Servis'
        } (${rowCount} baris, format ${format.toUpperCase()}) -> ${filename}`
      ).catch(() => {
        // Jangan gagalkan file yang sudah terunduh jika pencatatan audit terlambat
      });

      setSuccessMsg(`File "${filename}" (${rowCount} baris) berhasil diunduh.`);
    } catch (err) {
      setErrorMsg(
        getFriendlyFirestoreErrorMessage(err, 'Gagal mengekspor data.')
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4">
      <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <Download className="w-5 h-5 text-blue-700" />
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Ekspor Data Armada
              </h2>
              <p className="text-xs text-slate-500">
                Unduh laporan Excel (.xlsx) atau CSV (.csv)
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
          {/* Pilihan Dataset */}
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">
              Data yang Diekspor
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setDataset('status_unit');
                  setSuccessMsg(null);
                }}
                className={`min-h-[44px] px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg border transition-colors ${
                  dataset === 'status_unit'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                1. Daftar Status Unit
              </button>
              <button
                type="button"
                onClick={() => {
                  setDataset('riwayat_servis');
                  setSuccessMsg(null);
                }}
                className={`min-h-[44px] px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg border transition-colors ${
                  dataset === 'riwayat_servis'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                2. Riwayat Servis
              </button>
            </div>
          </div>

          {/* Cakupan Data */}
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">
              Cakupan Data
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setScope('filtered')}
                className={`min-h-[42px] px-3 py-2 text-xs font-semibold rounded-lg border text-left transition-colors ${
                  scope === 'filtered'
                    ? 'bg-blue-50 text-blue-900 border-blue-300'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                Sesuai filter yang sedang aktif
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`min-h-[42px] px-3 py-2 text-xs font-semibold rounded-lg border text-left transition-colors ${
                  scope === 'all'
                    ? 'bg-blue-50 text-blue-900 border-blue-300'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                Semua data
              </button>
            </div>
            {dataset === 'status_unit' && scope === 'filtered' && (
              <p className="text-[11px] text-slate-500">
                {hasActiveDashboardOrUnitFilter
                  ? 'Mengikuti pencarian/filter yang sedang aktif di layar.'
                  : 'Saat ini tidak ada filter khusus yang aktif — mengekspor seluruh unit aktif.'}
              </p>
            )}
          </div>

          {/* Filter khusus Riwayat Servis */}
          {dataset === 'riwayat_servis' && scope === 'filtered' && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="text-xs font-semibold text-slate-700">
                Filter Riwayat Servis
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600">
                    Dari Tanggal
                  </label>
                  <input
                    type="date"
                    value={historyDateFrom}
                    onChange={(e) => setHistoryDateFrom(e.target.value)}
                    className="w-full min-h-[40px] px-2.5 py-1.5 text-xs font-mono-tabular border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600">
                    Sampai Tanggal
                  </label>
                  <input
                    type="date"
                    value={historyDateTo}
                    onChange={(e) => setHistoryDateTo(e.target.value)}
                    className="w-full min-h-[40px] px-2.5 py-1.5 text-xs font-mono-tabular border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-600">
                  Pilih Unit (Opsional)
                </label>
                <select
                  value={historyUnitId}
                  onChange={(e) => setHistoryUnitId(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="SEMUA">Semua Unit</option>
                  {sortedUnits.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.noPol} — {u.tipe}
                      {u.sopir ? ` (${u.sopir})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Format File */}
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">
              Format File
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFormat('xlsx')}
                className={`min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg border transition-colors ${
                  format === 'xlsx'
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <FileSpreadsheet className="w-4 h-4" />
                Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={() => setFormat('csv')}
                className={`min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg border transition-colors ${
                  format === 'csv'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <FileText className="w-4 h-4" />
                CSV (.csv)
              </button>
            </div>
          </div>

          {/* Pilihan Delimiter CSV */}
          {format === 'csv' && (
            <div className="space-y-1.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <label className="block text-xs font-semibold text-slate-700">
                Pemisah Kolom CSV (UTF-8)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDelimiter(';')}
                  className={`min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg border text-left ${
                    delimiter === ';'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  Titik koma (untuk Excel Indonesia)
                </button>
                <button
                  type="button"
                  onClick={() => setDelimiter(',')}
                  className={`min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg border text-left ${
                    delimiter === ','
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  Koma (standar internasional)
                </button>
              </div>
            </div>
          )}

          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-center justify-between">
            <span>Jumlah baris siap ekspor:</span>
            <strong className="font-mono-tabular text-sm text-slate-900">
              {rowCount} baris
            </strong>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              {errorMsg}
            </div>
          )}
          {successMsg && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
              {successMsg}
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
          <button
            type="button"
            disabled={exporting || rowCount === 0}
            onClick={handleExport}
            className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            {exporting ? 'Menyiapkan File...' : `Unduh ${format.toUpperCase()}`}
          </button>
        </div>
      </div>
    </div>
  );
}

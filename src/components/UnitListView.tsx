import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Plus, Search } from 'lucide-react';
import { useFleet } from '../context/FleetContext';
import { ActiveStatusExportFilter } from './ExportModal';
import {
  evaluateUnitLeak,
  formatKm,
  formatTanggalId,
  getAllAvailableUnitTypes,
  getLatestOdometerForUnit,
  todayIso,
} from '../utils/statusEngine';

export function UnitListView({
  onSelectUnit,
  onOpenAddUnit,
  onOpenImport,
  onOpenExport,
}: {
  onSelectUnit: (unitId: string) => void;
  onOpenAddUnit: () => void;
  onOpenImport: () => void;
  onOpenExport: (filter: ActiveStatusExportFilter) => void;
}) {
  const { units, odometerLogs, serviceLogs, settings, userRole } = useFleet();
  const isAdmin = userRole === 'Admin';
  const [search, setSearch] = useState('');
  const [filterTipe, setFilterTipe] = useState('SEMUA');
  const [filterAktif, setFilterAktif] = useState<'aktif' | 'semua' | 'nonaktif'>(
    'aktif'
  );

  const availableTypes = useMemo(
    () => getAllAvailableUnitTypes(units, settings),
    [units, settings]
  );

  const today = todayIso();

  const filtered = useMemo(() => {
    const q = search.trim().toUpperCase();
    return units
      .filter((u) => {
        if (u.isDeleted) return false;
        if (filterAktif === 'aktif' && !u.aktif) return false;
        if (filterAktif === 'nonaktif' && u.aktif) return false;
        if (filterTipe !== 'SEMUA' && u.tipe !== filterTipe) return false;
        if (
          q &&
          !u.noPol.includes(q) &&
          !u.sopir.toUpperCase().includes(q) &&
          !u.merkType.toUpperCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.noPol.localeCompare(b.noPol));
  }, [units, filterAktif, filterTipe, search]);

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-xl p-4 sm:p-5 shadow-[0_1px_4px_rgba(15,23,42,0.05)] border border-slate-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-lg sm:text-xl font-bold text-[#0f172a]">
            Data Armada MMS
          </h1>
          <p className="text-xs sm:text-sm text-[#64748b] mt-0.5">
            Total {units.filter((u) => !u.isDeleted).length} unit terdaftar ·{' '}
            Klik No Pol untuk melihat detail & riwayat servis
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onOpenExport({
                searchPol: search,
                filterTipe,
                unitAktifMode: filterAktif,
              })
            }
            className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#0f172a] bg-[#f2f4f6] rounded-lg hover:bg-[#e6e8ea] transition-colors"
          >
            <Download className="w-4 h-4 text-[#64748b]" />
            Ekspor Excel / CSV
          </button>
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={onOpenImport}
                className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#0f172a] bg-[#f2f4f6] rounded-lg hover:bg-[#e6e8ea] transition-colors"
              >
                <FileSpreadsheet className="w-4 h-4 text-[#64748b]" />
                Impor Excel / CSV
              </button>
              <button
                type="button"
                onClick={onOpenAddUnit}
                className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0037b0] rounded-lg hover:bg-[#1d4ed8] transition-colors shadow-xs"
              >
                <Plus className="w-4 h-4" />
                Tambah Unit
              </button>
            </>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-xl p-4 shadow-[0_1px_4px_rgba(15,23,42,0.05)] border border-slate-200/70 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#64748b] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari No Pol, sopir, merk..."
            className="w-full min-h-[44px] pl-9 pr-3 py-2 text-sm bg-[#f2f4f6] border border-transparent rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0037b0]"
          />
        </div>
        <select
          value={filterTipe}
          onChange={(e) => setFilterTipe(e.target.value)}
          className="w-full min-h-[44px] px-3 py-2 text-sm bg-[#f2f4f6] border border-transparent rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0037b0]"
        >
          <option value="SEMUA">Semua Tipe</option>
          {availableTypes.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select
          value={filterAktif}
          onChange={(e) =>
            setFilterAktif(e.target.value as 'aktif' | 'semua' | 'nonaktif')
          }
          className="w-full min-h-[44px] px-3 py-2 text-sm bg-[#f2f4f6] border border-transparent rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0037b0]"
        >
          <option value="aktif">Unit Aktif Saja</option>
          <option value="semua">Semua (Aktif & Nonaktif)</option>
          <option value="nonaktif">Unit Nonaktif Saja</option>
        </select>
      </div>

      {/* Daftar Unit */}
      <div className="bg-white rounded-xl shadow-[0_1px_4px_rgba(15,23,42,0.05)] border border-slate-200/70 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#64748b]">
            Tidak ada unit yang sesuai dengan filter.
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="bg-[#f2f4f6] text-[11px] font-semibold uppercase tracking-wider text-[#64748b]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">No Pol</th>
                    <th className="py-2.5 px-3 font-semibold">Tipe / Merk</th>
                    <th className="py-2.5 px-3 font-semibold">Sopir</th>
                    <th className="py-2.5 px-3 font-semibold">Tahun</th>
                    <th className="py-2.5 px-3 font-semibold">Cairan</th>
                    <th className="py-2.5 px-3 font-semibold">Odometer</th>
                    <th className="py-2.5 px-3 font-semibold text-right">
                      KM Saat Ini
                    </th>
                    <th className="py-2.5 px-4 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((u) => {
                    const latestOdo = getLatestOdometerForUnit(u, odometerLogs);
                    const leak = evaluateUnitLeak(
                      u.id,
                      serviceLogs,
                      settings,
                      today
                    );
                    return (
                      <tr
                        key={u.id}
                        className="hover:bg-[#f2f4f6]/60 transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <button
                            type="button"
                            onClick={() => onSelectUnit(u.id)}
                            className="font-mono-tabular font-bold text-[#0f172a] hover:text-[#0037b0] hover:underline"
                          >
                            {u.noPol}
                          </button>
                          {leak.isCurigaBocor && (
                            <div className="text-[11px] font-semibold text-amber-800">
                              Curiga Bocor ({leak.recentTambahCount}x)
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-800">
                            {u.tipe}
                          </div>
                          <div className="text-xs text-slate-500">
                            {u.merkType || '-'}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-700">
                          {u.sopir || '-'}
                        </td>
                        <td className="py-3 px-3 font-mono-tabular text-slate-600">
                          {u.tahun ?? '-'}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`text-xs font-semibold ${
                              u.jenisCairan === 'Air Biasa'
                                ? 'text-sky-700'
                                : 'text-slate-700'
                            }`}
                          >
                            {u.jenisCairan}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-600">
                          {u.odometerBerfungsi ? 'Berfungsi' : 'Tidak berfungsi'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-tabular">
                          <div className="font-semibold text-slate-900">
                            {formatKm(latestOdo.km)}
                          </div>
                          {latestOdo.tanggal && (
                            <div className="text-[11px] text-slate-500">
                              {formatTanggalId(latestOdo.tanggal)}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold">
                          <span
                            className={
                              u.aktif ? 'text-emerald-700' : 'text-slate-500'
                            }
                          >
                            {u.aktif ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-slate-200">
              {filtered.map((u) => {
                const latestOdo = getLatestOdometerForUnit(u, odometerLogs);
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => onSelectUnit(u.id)}
                    className="w-full text-left p-4 hover:bg-slate-50 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-mono-tabular font-bold text-base text-slate-900">
                        {u.noPol}
                      </div>
                      <div className="text-xs text-slate-600 truncate">
                        {u.tipe}
                        {u.merkType ? ` · ${u.merkType}` : ''}
                        {u.sopir ? ` · ${u.sopir}` : ''}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {u.jenisCairan} ·{' '}
                        {u.odometerBerfungsi
                          ? 'Odo berfungsi'
                          : 'Odo nonaktif'}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono-tabular text-sm font-bold text-slate-900">
                        {formatKm(latestOdo.km)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {u.aktif ? 'Aktif' : 'Nonaktif'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

import { useMemo, useState } from 'react';
import { History, Search } from 'lucide-react';
import { useFleet } from '../context/FleetContext';
import { AuditAction } from '../types/fleet';

const ACTION_LABELS: Record<AuditAction, string> = {
  CREATE: 'Tambah Data',
  UPDATE: 'Ubah Data',
  SOFT_DELETE: 'Hapus (Soft Delete)',
  IMPORT: 'Impor Data',
  EXPORT: 'Ekspor Data',
};

const ACTION_STYLE: Record<AuditAction, string> = {
  CREATE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  UPDATE: 'bg-blue-50 text-blue-700 border-blue-200',
  SOFT_DELETE: 'bg-red-50 text-red-700 border-red-200',
  IMPORT: 'bg-amber-50 text-amber-800 border-amber-300',
  EXPORT: 'bg-slate-100 text-slate-700 border-slate-300',
};

export function AuditLogView() {
  const { auditLogs, userRole } = useFleet();

  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [filterActor, setFilterActor] = useState('SEMUA');
  const [filterAction, setFilterAction] = useState<'SEMUA' | AuditAction>('SEMUA');
  const [searchText, setSearchText] = useState('');

  const actorEmails = useMemo(() => {
    const set = new Set<string>();
    auditLogs.forEach((a) => {
      if (a.actorEmail) set.add(a.actorEmail.toLowerCase());
    });
    return Array.from(set).sort();
  }, [auditLogs]);

  const filteredLogs = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return auditLogs.filter((a) => {
      const dateStr = a.timestamp.slice(0, 10);
      if (dateFrom && dateStr < dateFrom) return false;
      if (dateTo && dateStr > dateTo) return false;
      if (
        filterActor !== 'SEMUA' &&
        a.actorEmail.toLowerCase() !== filterActor
      ) {
        return false;
      }
      if (filterAction !== 'SEMUA' && a.action !== filterAction) return false;
      if (
        q &&
        !a.summary.toLowerCase().includes(q) &&
        !a.entityType.toLowerCase().includes(q) &&
        !a.actorEmail.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [auditLogs, dateFrom, dateTo, filterActor, filterAction, searchText]);

  if (userRole !== 'Admin') {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 text-center text-sm text-red-700 font-medium">
        Anda tidak punya hak untuk mengakses Audit Log.
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-6xl">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
          Audit Log Aktivitas
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Catatan seluruh aktivitas tambah, ubah, hapus, impor, ekspor, dan
          perubahan pengguna ({filteredLogs.length} catatan ditampilkan)
        </p>
      </div>

      {/* Filter Rentang Tanggal, Pengguna, Aksi */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">
            Dari Tanggal
          </label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full min-h-[42px] px-3 py-1.5 text-xs font-mono-tabular border border-slate-300 rounded-lg"
          />
        </div>

        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">
            Sampai Tanggal
          </label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full min-h-[42px] px-3 py-1.5 text-xs font-mono-tabular border border-slate-300 rounded-lg"
          />
        </div>

        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">
            Pengguna
          </label>
          <select
            value={filterActor}
            onChange={(e) => setFilterActor(e.target.value)}
            className="w-full min-h-[42px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="SEMUA">Semua Pengguna</option>
            {actorEmails.map((em) => (
              <option key={em} value={em}>
                {em}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">
            Jenis Aksi
          </label>
          <select
            value={filterAction}
            onChange={(e) =>
              setFilterAction(e.target.value as 'SEMUA' | AuditAction)
            }
            className="w-full min-h-[42px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="SEMUA">Semua Aksi</option>
            <option value="CREATE">Tambah Data</option>
            <option value="UPDATE">Ubah Data</option>
            <option value="SOFT_DELETE">Hapus (Soft Delete)</option>
            <option value="IMPORT">Impor Data</option>
            <option value="EXPORT">Ekspor Data</option>
          </select>
        </div>

        <div className="space-y-1">
          <label className="block text-xs font-medium text-slate-600">
            Cari Ringkasan
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="No Pol / deskripsi..."
              className="w-full min-h-[42px] pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
          </div>
        </div>
      </div>

      {/* Tabel / Daftar Audit */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredLogs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            <History className="w-6 h-6 mx-auto mb-2 text-slate-400" />
            Tidak ada catatan audit yang cocok dengan filter.
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Waktu</th>
                    <th className="py-2.5 px-3 font-semibold">Pengguna</th>
                    <th className="py-2.5 px-3 font-semibold">Aksi</th>
                    <th className="py-2.5 px-3 font-semibold">Entitas</th>
                    <th className="py-2.5 px-4 font-semibold">Ringkasan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLogs.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono-tabular text-slate-600 whitespace-nowrap">
                        {new Date(a.timestamp).toLocaleString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tabular text-slate-800">
                        {a.actorEmail}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2 py-0.5 font-semibold rounded border ${
                            ACTION_STYLE[a.action] ||
                            'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {ACTION_LABELS[a.action] || a.action}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-500 font-mono-tabular">
                        {a.entityType}
                      </td>
                      <td className="py-2.5 px-4 text-slate-900 font-medium">
                        {a.summary}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-slate-200">
              {filteredLogs.map((a) => (
                <div key={a.id} className="p-4 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex px-2 py-0.5 font-semibold rounded border ${
                        ACTION_STYLE[a.action] ||
                        'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {ACTION_LABELS[a.action] || a.action}
                    </span>
                    <span className="font-mono-tabular text-slate-500">
                      {new Date(a.timestamp).toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div className="font-semibold text-slate-900 text-sm">
                    {a.summary}
                  </div>
                  <div className="text-slate-500 font-mono-tabular">
                    {a.actorEmail} · {a.entityType}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

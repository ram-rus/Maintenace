import { useMemo, useState } from 'react';
import {
  DoorOpen,
  ExternalLink,
  Gauge,
  MapPin,
  Power,
  RefreshCw,
  Satellite,
  Search,
  Truck,
} from 'lucide-react';
import { useFleet } from '../context/FleetContext';
import { GpsIdVehicleRecord } from '../services/gpsIdService';
import { normalizeNoPol } from '../utils/statusEngine';

function toCompactPol(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '');
}

function formatGpsTimestamp(raw: string): string {
  if (!raw) return '-';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  try {
    return parsed.toLocaleString('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return raw;
  }
}

function buildSafeMapUrl(
  lat: number | null,
  lng: number | null
): string | null {
  if (
    lat === null ||
    lng === null ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  return `https://maps.google.com/?q=${encodeURIComponent(`${lat},${lng}`)}`;
}

export function GpsIdTelemetryPanel({
  onSelectUnit,
}: {
  onSelectUnit?: (unitId: string) => void;
}) {
  const {
    units,
    gpsIdVehicles,
    gpsIdSyncing,
    lastGpsIdSyncInfo,
    syncGpsIdNow,
  } = useFleet();

  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<
    'semua' | 'acc_on' | 'door_open' | 'matched'
  >('semua');
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const unitMatchMap = useMemo(() => {
    const active = units.filter((u) => !u.isDeleted && u.aktif);
    const byExact = new Map(active.map((u) => [normalizeNoPol(u.noPol), u]));
    const byCompact = new Map(active.map((u) => [toCompactPol(u.noPol), u]));
    return { byExact, byCompact };
  }, [units]);

  const findMatchedUnit = (gv: GpsIdVehicleRecord) => {
    const exact = unitMatchMap.byExact.get(normalizeNoPol(gv.noPol || gv.plate));
    if (exact) return exact;
    const compact =
      unitMatchMap.byCompact.get(toCompactPol(gv.plate)) ||
      unitMatchMap.byCompact.get(toCompactPol(gv.noPol)) ||
      unitMatchMap.byCompact.get(toCompactPol(gv.device_name));
    if (compact) return compact;

    for (const src of [gv.plate, gv.noPol, gv.device_name]) {
      if (!src) continue;
      const matches = src
        .toUpperCase()
        .matchAll(/([A-Z]{1,2})\s*[-.]?\s*(\d{1,4})\s*[-.]?\s*([A-Z]{1,3})/g);
      for (const m of matches) {
        const found = unitMatchMap.byCompact.get(`${m[1]}${m[2]}${m[3]}`);
        if (found) return found;
      }
    }
    return undefined;
  };

  const handleRefresh = async () => {
    setFeedback(null);
    try {
      const res = await syncGpsIdNow({ autoSaveHigher: true, silent: false });
      const parts = [
        `${res.totalFetched} perangkat GPS.id`,
        `${res.matched} cocok di armada`,
      ];
      if (res.updated > 0) parts.push(`${res.updated} KM diperbarui otomatis`);
      setFeedback({
        type: 'ok',
        text: `Data live GPS.id diperbarui (${parts.join(', ')}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menarik data kendaraan dari GPS.id.',
      });
    }
  };

  const filteredVehicles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return gpsIdVehicles.filter((v) => {
      if (q) {
        const hay = `${v.plate} ${v.device_name} ${v.imei}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filterMode === 'acc_on' && v.acc !== true) return false;
      if (filterMode === 'door_open' && v.door !== true) return false;
      if (filterMode === 'matched' && !findMatchedUnit(v)) return false;
      return true;
    });
  }, [filterMode, gpsIdVehicles, search, unitMatchMap]);

  const accOnCount = useMemo(
    () => gpsIdVehicles.filter((v) => v.acc === true).length,
    [gpsIdVehicles]
  );
  const doorOpenCount = useMemo(
    () => gpsIdVehicles.filter((v) => v.door === true).length,
    [gpsIdVehicles]
  );

  return (
    <div className="space-y-4">
      {/* Header aksi & ringkasan token GPS.id */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Satellite className="w-4 h-4 text-blue-700" />
            <span>Telemetri Live GPS.id (Sinkron KM Otomatis)</span>
          </div>
          <p className="text-xs text-slate-600">
            Nilai <code>mileage</code> (KM) dari GPS.id{' '}
            <strong>otomatis memperbarui odometer</strong> unit yang cocok saat
            aplikasi dibuka dan setiap 15 menit (sama seperti McEasy), disertai
            data live <code>imei</code>, <code>device_name</code>,{' '}
            <code>plate</code>, <code>acc</code>, <code>longitude</code>,{' '}
            <code>latitude</code>, <code>speed</code>, <code>door</code>, dan{' '}
            <code>last_update</code>.
          </p>
          {lastGpsIdSyncInfo && (
            <div className="text-[11px] font-mono-tabular text-slate-500">
              Sinkron terakhir:{' '}
              {formatGpsTimestamp(lastGpsIdSyncInfo.syncedAt)}
              {lastGpsIdSyncInfo.tokenIssuedAt
                ? ` · Token terbit ${formatGpsTimestamp(lastGpsIdSyncInfo.tokenIssuedAt)}`
                : ''}
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={gpsIdSyncing}
          onClick={handleRefresh}
          className="min-h-[44px] shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
        >
          <RefreshCw
            className={`w-4 h-4 ${gpsIdSyncing ? 'animate-spin' : ''}`}
          />
          {gpsIdSyncing ? 'Memperbarui GPS.id...' : 'Refresh Live GPS.id'}
        </button>
      </div>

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

      {/* Filter & ringkasan */}
      {gpsIdVehicles.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari plate, device_name, atau IMEI..."
              className="w-full min-h-[44px] pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                ['semua', `Semua (${gpsIdVehicles.length})`],
                ['acc_on', `ACC Nyala (${accOnCount})`],
                ['door_open', `Pintu Terbuka (${doorOpenCount})`],
                ['matched', 'Cocok di Armada'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterMode(key)}
                className={`min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                  filterMode === key
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Empty / Loading / Data */}
      {gpsIdSyncing && gpsIdVehicles.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600 space-y-2">
          <RefreshCw className="w-6 h-6 animate-spin text-blue-700 mx-auto" />
          <div>Menghubungi portal.gps.id dan mengambil data kendaraan...</div>
        </div>
      ) : gpsIdVehicles.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 text-center space-y-3">
          <Satellite className="w-7 h-7 text-slate-400 mx-auto" />
          <div className="text-sm font-bold text-slate-900">
            Belum ada data kendaraan GPS.id yang dimuat
          </div>
          <p className="text-xs text-slate-600 max-w-lg mx-auto leading-relaxed">
            Jika variabel <strong>GPSID_USERNAME</strong> dan{' '}
            <strong>GPSID_PASSWORD</strong> sudah aktif di{' '}
            <strong>Settings → Secrets</strong> AI Studio, data akan terisi
            otomatis saat aplikasi dibuka atau klik{' '}
            <strong>Refresh Live GPS.id</strong> di atas.
          </p>
        </div>
      ) : filteredVehicles.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-sm text-slate-500">
          Tidak ada perangkat GPS.id yang cocok dengan filter pencarian.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Desktop Table */}
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Plate &amp; Unit</th>
                  <th className="py-2.5 px-3 font-semibold">
                    Device Name &amp; IMEI
                  </th>
                  <th className="py-2.5 px-3 font-semibold">ACC</th>
                  <th className="py-2.5 px-3 font-semibold">Pintu (Door)</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Speed</th>
                  <th className="py-2.5 px-3 font-semibold text-right">
                    Mileage (KM)
                  </th>
                  <th className="py-2.5 px-3 font-semibold">
                    Koordinat (Lat, Lng)
                  </th>
                  <th className="py-2.5 px-3 font-semibold">Last Update</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredVehicles.map((v, idx) => {
                  const matchedUnit = findMatchedUnit(v);
                  const mapUrl = buildSafeMapUrl(v.latitude, v.longitude);
                  return (
                    <tr
                      key={`${v.imei || v.plate || idx}`}
                      className="hover:bg-slate-50/80"
                    >
                      <td className="py-2.5 px-3">
                        <div className="font-mono-tabular font-bold text-slate-900">
                          {v.plate || '-'}
                        </div>
                        {matchedUnit ? (
                          onSelectUnit ? (
                            <button
                              type="button"
                              onClick={() => onSelectUnit(matchedUnit.id)}
                              className="text-[11px] font-semibold text-blue-700 hover:underline inline-flex items-center gap-1 mt-0.5"
                            >
                              <Truck className="w-3 h-3" />
                              Cocok: {matchedUnit.noPol}
                            </button>
                          ) : (
                            <span className="text-[11px] font-semibold text-emerald-700">
                              Cocok: {matchedUnit.noPol}
                            </span>
                          )
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            Belum ada di unit aktif
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-800">
                          {v.device_name || '-'}
                        </div>
                        <div className="font-mono-tabular text-[11px] text-slate-500">
                          IMEI: {v.imei || '-'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-semibold ${
                            v.acc === true
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : v.acc === false
                                ? 'bg-slate-100 text-slate-700 border-slate-200'
                                : 'bg-white text-slate-400 border-slate-200'
                          }`}
                        >
                          <Power className="w-3 h-3" />
                          {v.acc === true
                            ? 'Nyala'
                            : v.acc === false
                              ? 'Mati'
                              : '-'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-semibold ${
                            v.door === true
                              ? 'bg-amber-50 text-amber-900 border-amber-300'
                              : v.door === false
                                ? 'bg-slate-100 text-slate-700 border-slate-200'
                                : 'bg-white text-slate-400 border-slate-200'
                          }`}
                        >
                          <DoorOpen className="w-3 h-3" />
                          {v.door === true
                            ? 'Terbuka'
                            : v.door === false
                              ? 'Tertutup'
                              : '-'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold text-slate-800">
                        {v.speed !== null ? `${v.speed} km/j` : '-'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular font-bold text-slate-900">
                        {v.mileage !== null
                          ? `${v.mileage.toLocaleString('id-ID')} km`
                          : '-'}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tabular text-[11px] text-slate-700">
                        {v.latitude !== null && v.longitude !== null ? (
                          <div className="flex flex-col gap-0.5">
                            <span>
                              {v.latitude.toFixed(5)}, {v.longitude.toFixed(5)}
                            </span>
                            {mapUrl && (
                              <a
                                href={mapUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-blue-700 font-sans font-semibold hover:underline"
                              >
                                <MapPin className="w-3 h-3" />
                                Buka Peta
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tabular text-slate-600">
                        {formatGpsTimestamp(v.last_update)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="lg:hidden divide-y divide-slate-200">
            {filteredVehicles.map((v, idx) => {
              const matchedUnit = findMatchedUnit(v);
              const mapUrl = buildSafeMapUrl(v.latitude, v.longitude);
              return (
                <div
                  key={`${v.imei || v.plate || idx}`}
                  className="p-4 space-y-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono-tabular text-base font-bold text-slate-900">
                        {v.plate || v.device_name || '-'}
                      </div>
                      <div className="text-slate-600">
                        {v.device_name || '-'} · IMEI:{' '}
                        <span className="font-mono-tabular">{v.imei || '-'}</span>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded border font-semibold shrink-0 ${
                        v.acc === true
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      <Power className="w-3 h-3" />
                      ACC:{' '}
                      {v.acc === true
                        ? 'Nyala'
                        : v.acc === false
                          ? 'Mati'
                          : '-'}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                    <div>
                      <div className="text-slate-500">Mileage</div>
                      <div className="font-mono-tabular font-bold text-slate-900">
                        {v.mileage !== null
                          ? `${v.mileage.toLocaleString('id-ID')} km`
                          : '-'}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Speed</div>
                      <div className="font-mono-tabular font-semibold text-slate-800">
                        {v.speed !== null ? `${v.speed} km/j` : '-'}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Pintu</div>
                      <div className="font-semibold text-slate-800">
                        {v.door === true
                          ? 'Terbuka'
                          : v.door === false
                            ? 'Tertutup'
                            : '-'}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <Gauge className="w-3.5 h-3.5 text-slate-400" />
                      Update: {formatGpsTimestamp(v.last_update)}
                    </span>
                    <div className="flex items-center gap-3">
                      {matchedUnit && onSelectUnit && (
                        <button
                          type="button"
                          onClick={() => onSelectUnit(matchedUnit.id)}
                          className="font-semibold text-blue-700 hover:underline"
                        >
                          Buka Unit ({matchedUnit.noPol})
                        </button>
                      )}
                      {mapUrl && (
                        <a
                          href={mapUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
                        >
                          <MapPin className="w-3.5 h-3.5" />
                          Peta
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

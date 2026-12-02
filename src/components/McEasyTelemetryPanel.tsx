import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Gauge,
  MapPin,
  Power,
  Radio,
  RefreshCw,
  Satellite,
  Search,
  Truck,
  WifiOff,
  X,
} from 'lucide-react';
import { GpsVehicleReading, useFleet } from '../context/FleetContext';
import {
  buildSafeMapUrl,
  buildSafeOsmEmbedUrl,
  buildVehicleLocationShareText,
  evaluateMcEasyConnectivity,
  formatMcEasyTimestamp,
  translateMcEasyStatus,
} from '../utils/mcEasyTelemetry';
import { normalizeNoPol } from '../utils/statusEngine';

function toCompactPol(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '');
}

export function McEasyTelemetryPanel({
  onSelectUnit,
}: {
  onSelectUnit?: (unitId: string) => void;
}) {
  const {
    units,
    mcEasyConfigured,
    mcEasyVehicles,
    gpsSyncing,
    lastGpsSyncInfo,
    lastGpsError,
    syncGpsOdometerNow,
    fetchMcEasyVehicleTelemetry,
  } = useFleet();

  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<
    'semua' | 'acc_on' | 'offline' | 'has_location' | 'matched'
  >('semua');
  const [checkingKey, setCheckingKey] = useState<string | null>(null);
  const [liveMonitorTarget, setLiveMonitorTarget] = useState<{
    rowKey: string;
    plate: string;
    externalId: string;
  } | null>(null);
  const [liveMonitorLastTick, setLiveMonitorLastTick] = useState<string | null>(
    null
  );
  const [copiedRowKey, setCopiedRowKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!liveMonitorTarget) return;
    let cancelled = false;
    const poll = () => {
      if (cancelled) return;
      fetchMcEasyVehicleTelemetry(
        liveMonitorTarget.plate,
        liveMonitorTarget.externalId
      )
        .then(() => {
          if (!cancelled) {
            setLiveMonitorLastTick(
              new Date().toLocaleTimeString('id-ID', {
                timeZone: 'Asia/Jakarta',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })
            );
          }
        })
        .catch(() => null);
    };
    poll();
    const timer = window.setInterval(poll, 15000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [fetchMcEasyVehicleTelemetry, liveMonitorTarget]);

  const monitoredVehicle = useMemo(() => {
    if (!liveMonitorTarget) return null;
    const targetComp = toCompactPol(liveMonitorTarget.plate);
    return (
      mcEasyVehicles.find(
        (v) =>
          (liveMonitorTarget.externalId &&
            v.externalId === liveMonitorTarget.externalId) ||
          (targetComp &&
            (toCompactPol(v.noPol) === targetComp ||
              toCompactPol(v.noPolRaw) === targetComp))
      ) || null
    );
  }, [liveMonitorTarget, mcEasyVehicles]);

  const unitMatchMap = useMemo(() => {
    const active = units.filter((u) => !u.isDeleted && u.aktif);
    const byExact = new Map(active.map((u) => [normalizeNoPol(u.noPol), u]));
    const byCompact = new Map(active.map((u) => [toCompactPol(u.noPol), u]));
    return { byExact, byCompact };
  }, [units]);

  const findMatchedUnit = (gv: GpsVehicleReading) => {
    const exact = unitMatchMap.byExact.get(normalizeNoPol(gv.noPol));
    if (exact) return exact;
    const compact =
      unitMatchMap.byCompact.get(toCompactPol(gv.noPol)) ||
      unitMatchMap.byCompact.get(toCompactPol(gv.noPolRaw));
    if (compact) return compact;

    for (const src of [gv.noPolRaw, gv.noPol, gv.vehicleName]) {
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
      const res = await syncGpsOdometerNow({
        autoSaveHigher: true,
        silent: false,
      });
      const withCoords = res.vehicles.filter(
        (v) => buildSafeMapUrl(v.latitude, v.longitude) !== null
      ).length;
      const parts = [
        `${res.totalFetched} unit McEasy`,
        `${res.matched} cocok di armada`,
        `${withCoords} punya koordinat peta`,
      ];
      if (res.updated > 0) parts.push(`${res.updated} KM diperbarui otomatis`);
      setFeedback({
        type: 'ok',
        text: `Data live McEasy diperbarui (${parts.join(', ')}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menarik data kendaraan dari McEasy.',
      });
    }
  };

  const handleCheckSingleVehicle = async (
    v: GpsVehicleReading,
    rowKey: string
  ) => {
    setFeedback(null);
    setCheckingKey(rowKey);
    try {
      const fresh = await fetchMcEasyVehicleTelemetry(
        v.noPolRaw || v.noPol,
        v.externalId
      );
      if (!fresh) {
        setFeedback({
          type: 'err',
          text: `Endpoint detail/status McEasy untuk ${v.noPol || v.noPolRaw} tidak mengembalikan data tambahan.`,
        });
      } else if (buildSafeMapUrl(fresh.latitude, fresh.longitude) === null) {
        setFeedback({
          type: 'err',
          text: `Unit ${v.noPol || v.noPolRaw} terhubung, tetapi API McEasy belum menyertakan koordinat GPS untuk unit ini.`,
        });
      } else {
        setFeedback({
          type: 'ok',
          text: `Lokasi, status sinyal, dan telemetri terbaru untuk ${v.noPol || v.noPolRaw} berhasil dimuat.`,
        });
      }
    } finally {
      setCheckingKey(null);
    }
  };

  const handleTogglePantauLive = (v: GpsVehicleReading, rowKey: string) => {
    setLiveMonitorLastTick(null);
    setLiveMonitorTarget((prev) =>
      prev?.rowKey === rowKey
        ? null
        : {
            rowKey,
            plate: v.noPolRaw || v.noPol,
            externalId: v.externalId,
          }
    );
  };

  const handleCopyVehicleInfo = async (v: GpsVehicleReading, rowKey: string) => {
    try {
      await navigator.clipboard.writeText(buildVehicleLocationShareText(v));
      setCopiedRowKey(rowKey);
      setTimeout(() => setCopiedRowKey(null), 2500);
    } catch {
      setFeedback({
        type: 'err',
        text: 'Gagal menyalin info lokasi kendaraan.',
      });
    }
  };

  const filteredVehicles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mcEasyVehicles.filter((v) => {
      if (q) {
        const hay =
          `${v.noPol} ${v.noPolRaw} ${v.vehicleName} ${v.driverName} ${v.imei} ${v.address || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filterMode === 'acc_on' && v.acc !== true) return false;
      if (filterMode === 'offline') {
        const conn = evaluateMcEasyConnectivity(v);
        if (conn.state !== 'offline' && conn.state !== 'stale') return false;
      }
      if (
        filterMode === 'has_location' &&
        buildSafeMapUrl(v.latitude, v.longitude) === null
      ) {
        return false;
      }
      if (filterMode === 'matched' && !findMatchedUnit(v)) return false;
      return true;
    });
  }, [filterMode, mcEasyVehicles, search, unitMatchMap]);

  const accOnCount = useMemo(
    () => mcEasyVehicles.filter((v) => v.acc === true).length,
    [mcEasyVehicles]
  );
  const offlineOrStaleCount = useMemo(
    () =>
      mcEasyVehicles.filter((v) => {
        const c = evaluateMcEasyConnectivity(v);
        return c.state === 'offline' || c.state === 'stale';
      }).length,
    [mcEasyVehicles]
  );
  const locationCount = useMemo(
    () =>
      mcEasyVehicles.filter(
        (v) => buildSafeMapUrl(v.latitude, v.longitude) !== null
      ).length,
    [mcEasyVehicles]
  );

  const monitoredOsmUrl = monitoredVehicle
    ? buildSafeOsmEmbedUrl(monitoredVehicle.latitude, monitoredVehicle.longitude)
    : null;
  const monitoredMapUrl = monitoredVehicle
    ? buildSafeMapUrl(monitoredVehicle.latitude, monitoredVehicle.longitude)
    : null;
  const monitoredStatus = monitoredVehicle
    ? translateMcEasyStatus(
        monitoredVehicle.status,
        monitoredVehicle.acc,
        monitoredVehicle.isOffline
      )
    : null;
  const monitoredConn = monitoredVehicle
    ? evaluateMcEasyConnectivity(monitoredVehicle)
    : null;

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900">
            <Satellite className="w-4 h-4 text-emerald-700" />
            <span>Telemetri Live McEasy (Sinkron KM Otomatis)</span>
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                mcEasyVehicles.length > 0 && !lastGpsError
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : lastGpsError || mcEasyConfigured === false
                    ? 'bg-red-50 text-red-700 border-red-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              {mcEasyVehicles.length > 0 && !lastGpsError
                ? `Terkoneksi (${mcEasyVehicles.length} unit)`
                : lastGpsError || mcEasyConfigured === false
                  ? 'Belum Terkoneksi'
                  : 'Menunggu Sinkronisasi'}
            </span>
          </div>
          <p className="text-xs text-slate-600">
            Menampilkan odometer, IMEI, kondisi mesin, status bergerak/parkir,
            status offline &amp; sinyal GPS, peta interaktif, dan pantau live
            langsung di aplikasi.
          </p>
          {lastGpsSyncInfo && (
            <div className="text-[11px] font-mono-tabular text-slate-500">
              Sinkron terakhir:{' '}
              {formatMcEasyTimestamp(lastGpsSyncInfo.syncedAt)} ·{' '}
              {lastGpsSyncInfo.matched}/{lastGpsSyncInfo.totalFetched} cocok ·{' '}
              {locationCount} punya lokasi peta
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={gpsSyncing}
          onClick={handleRefresh}
          className="min-h-[44px] shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50"
        >
          <RefreshCw
            className={`w-4 h-4 ${gpsSyncing ? 'animate-spin' : ''}`}
          />
          {gpsSyncing ? 'Memperbarui McEasy...' : 'Refresh Live McEasy'}
        </button>
      </div>

      {lastGpsError && (
        <div className="p-3.5 rounded-xl border bg-red-50 border-red-200 text-xs sm:text-sm text-red-700 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">Koneksi McEasy Bermasalah</div>
            <div>{lastGpsError}</div>
          </div>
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

      {monitoredVehicle && monitoredStatus && monitoredConn && (
        <div className="bg-white border-2 border-emerald-400 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-900">
                <Radio className="w-4 h-4 text-emerald-700 animate-pulse" />
                Pantau Live Aktif —{' '}
                {monitoredVehicle.noPol || monitoredVehicle.noPolRaw}
              </div>
              <div className="text-xs text-slate-600 mt-0.5">
                Auto-refresh tiap 15 detik ·{' '}
                {liveMonitorLastTick
                  ? `Cek terakhir: ${liveMonitorLastTick}`
                  : 'Menyegarkan data...'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLiveMonitorTarget(null)}
              className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
            >
              <X className="w-3.5 h-3.5" />
              Tutup Pantau
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs bg-slate-50 p-2.5 rounded-lg border border-slate-200">
            <div>
              <div className="text-slate-500 text-[11px]">Mesin &amp; Status</div>
              <div className="font-semibold text-slate-900">
                {monitoredVehicle.acc === true
                  ? 'Nyala'
                  : monitoredVehicle.acc === false
                    ? 'Mati'
                    : '-'}{' '}
                · {monitoredStatus.fullLabel}
              </div>
            </div>
            <div>
              <div className="text-slate-500 text-[11px]">Offline / Sinyal</div>
              <div className="font-semibold text-slate-900">
                {monitoredConn.badgeLabel} ({monitoredConn.signalLabel})
              </div>
            </div>
            <div>
              <div className="text-slate-500 text-[11px]">Kecepatan</div>
              <div className="font-mono-tabular font-semibold text-slate-900">
                {monitoredVehicle.speed !== null
                  ? `${monitoredVehicle.speed} km/j`
                  : '-'}
              </div>
            </div>
            <div>
              <div className="text-slate-500 text-[11px]">Odometer</div>
              <div className="font-mono-tabular font-bold text-slate-900">
                {monitoredVehicle.km !== null
                  ? `${monitoredVehicle.km.toLocaleString('id-ID')} km`
                  : '-'}
              </div>
            </div>
          </div>

          {monitoredOsmUrl ? (
            <div className="rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
              <iframe
                title={`Peta live ${monitoredVehicle.noPol}`}
                src={monitoredOsmUrl}
                className="w-full h-64 border-0"
                loading="lazy"
              />
            </div>
          ) : (
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 text-center">
              Koordinat peta belum tersedia dari McEasy untuk unit ini.
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {monitoredMapUrl && (
              <a
                href={monitoredMapUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
              >
                <MapPin className="w-4 h-4" />
                Buka di Google Maps
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={() =>
                handleCopyVehicleInfo(
                  monitoredVehicle,
                  liveMonitorTarget?.rowKey || 'monitored'
                )
              }
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50"
            >
              {copiedRowKey === (liveMonitorTarget?.rowKey || 'monitored') ? (
                <>
                  <Check className="w-4 h-4 text-emerald-700" />
                  Info Tersalin
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  Salin Info &amp; Peta
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {mcEasyVehicles.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari no pol, nama kendaraan, sopir, alamat, atau IMEI..."
              className="w-full min-h-[44px] pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                ['semua', `Semua (${mcEasyVehicles.length})`],
                ['acc_on', `Mesin Nyala (${accOnCount})`],
                ['offline', `Offline / Tertunda (${offlineOrStaleCount})`],
                ['has_location', `Ada Lokasi (${locationCount})`],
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

      {gpsSyncing && mcEasyVehicles.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600 space-y-2">
          <RefreshCw className="w-6 h-6 animate-spin text-emerald-700 mx-auto" />
          <div>Menghubungi API McEasy dan mengambil data kendaraan...</div>
        </div>
      ) : mcEasyVehicles.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 text-center space-y-3">
          <Satellite className="w-7 h-7 text-slate-400 mx-auto" />
          <div className="text-sm font-bold text-slate-900">
            Belum ada data kendaraan McEasy yang dimuat
          </div>
          <p className="text-xs text-slate-600 max-w-lg mx-auto leading-relaxed">
            Pastikan <strong>MCEASY_API_TOKEN</strong> sudah terpasang di{' '}
            <strong>Settings → Secrets</strong> AI Studio dan masih aktif, lalu
            klik <strong>Refresh Live McEasy</strong> di atas.
          </p>
        </div>
      ) : filteredVehicles.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-sm text-slate-500">
          Tidak ada kendaraan McEasy yang cocok dengan filter pencarian.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">No Pol &amp; Unit</th>
                  <th className="py-2.5 px-3 font-semibold">
                    Kendaraan, Sopir &amp; IMEI
                  </th>
                  <th className="py-2.5 px-3 font-semibold">
                    Mesin &amp; Status
                  </th>
                  <th className="py-2.5 px-3 font-semibold">
                    Offline &amp; Sinyal GPS
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-right">Speed</th>
                  <th className="py-2.5 px-3 font-semibold text-right">
                    Odometer (KM)
                  </th>
                  <th className="py-2.5 px-3 font-semibold">
                    Peta &amp; Pantau Live
                  </th>
                  <th className="py-2.5 px-3 font-semibold">Last Update</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredVehicles.map((v, idx) => {
                  const rowKey = `${v.externalId || v.imei || v.noPol || idx}`;
                  const matchedUnit = findMatchedUnit(v);
                  const mapUrl = buildSafeMapUrl(v.latitude, v.longitude);
                  const statusInfo = translateMcEasyStatus(
                    v.status,
                    v.acc,
                    v.isOffline
                  );
                  const connInfo = evaluateMcEasyConnectivity(v);
                  const isChecking = checkingKey === rowKey;
                  const isMonitored = liveMonitorTarget?.rowKey === rowKey;
                  return (
                    <tr key={rowKey} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-3">
                        <div className="font-mono-tabular font-bold text-slate-900">
                          {v.noPol || v.noPolRaw || '-'}
                        </div>
                        {matchedUnit ? (
                          onSelectUnit ? (
                            <button
                              type="button"
                              onClick={() => onSelectUnit(matchedUnit.id)}
                              className="text-[11px] font-semibold text-emerald-700 hover:underline inline-flex items-center gap-1 mt-0.5"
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
                          {v.vehicleName || '-'}
                        </div>
                        {v.driverName && (
                          <div className="text-[11px] text-slate-600">
                            Sopir: {v.driverName}
                          </div>
                        )}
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
                                : 'bg-white text-slate-500 border-slate-200'
                          }`}
                        >
                          <Power className="w-3 h-3" />
                          {v.acc === true
                            ? 'Nyala'
                            : v.acc === false
                              ? 'Mati'
                              : statusInfo.label}
                        </span>
                        <div className="text-[11px] text-slate-600 mt-0.5">
                          {statusInfo.fullLabel}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-semibold ${connInfo.badgeClass}`}
                        >
                          {connInfo.state === 'offline' ? (
                            <WifiOff className="w-3 h-3" />
                          ) : (
                            <Radio className="w-3 h-3" />
                          )}
                          {connInfo.badgeLabel}
                        </span>
                        <div className="text-[11px] text-slate-600 mt-0.5">
                          {connInfo.signalLabel}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {connInfo.detailLabel}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold text-slate-800">
                        {v.speed !== null ? `${v.speed} km/j` : '-'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular font-bold text-slate-900">
                        {v.km !== null
                          ? `${v.km.toLocaleString('id-ID')} km`
                          : '-'}
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-700">
                        <div className="flex flex-col gap-1.5 items-start">
                          {v.latitude !== null &&
                          v.longitude !== null &&
                          mapUrl ? (
                            <>
                              <span className="font-mono-tabular">
                                {v.latitude.toFixed(5)}, {v.longitude.toFixed(5)}
                              </span>
                              {v.address && (
                                <span
                                  className="text-slate-500 truncate max-w-[200px]"
                                  title={v.address}
                                >
                                  {v.address}
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="text-slate-400">
                              Koordinat belum tersedia
                            </span>
                          )}

                          <div className="flex flex-wrap gap-1.5">
                            {mapUrl ? (
                              <a
                                href={mapUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold hover:bg-emerald-100"
                              >
                                <MapPin className="w-3 h-3" />
                                Buka Peta
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              <button
                                type="button"
                                disabled={isChecking}
                                onClick={() =>
                                  handleCheckSingleVehicle(v, rowKey)
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 bg-white text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-50"
                              >
                                <RefreshCw
                                  className={`w-3 h-3 ${
                                    isChecking ? 'animate-spin' : ''
                                  }`}
                                />
                                {isChecking ? 'Mengecek...' : 'Cek Lokasi'}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleTogglePantauLive(v, rowKey)}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded border font-semibold transition-colors ${
                                isMonitored
                                  ? 'bg-emerald-100 text-emerald-900 border-emerald-400'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                              }`}
                            >
                              <Radio
                                className={`w-3 h-3 ${
                                  isMonitored
                                    ? 'text-emerald-700 animate-pulse'
                                    : ''
                                }`}
                              />
                              {isMonitored ? 'Pantau Aktif' : 'Pantau Live'}
                            </button>

                            <button
                              type="button"
                              onClick={() => handleCopyVehicleInfo(v, rowKey)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 bg-white text-slate-700 font-semibold hover:bg-slate-50"
                            >
                              {copiedRowKey === rowKey ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-700" />
                                  Tersalin
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  Salin Info
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono-tabular text-slate-600">
                        {formatMcEasyTimestamp(v.lastUpdate || v.tanggal)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="lg:hidden divide-y divide-slate-200">
            {filteredVehicles.map((v, idx) => {
              const rowKey = `${v.externalId || v.imei || v.noPol || idx}`;
              const matchedUnit = findMatchedUnit(v);
              const mapUrl = buildSafeMapUrl(v.latitude, v.longitude);
              const statusInfo = translateMcEasyStatus(
                v.status,
                v.acc,
                v.isOffline
              );
              const connInfo = evaluateMcEasyConnectivity(v);
              const isChecking = checkingKey === rowKey;
              const isMonitored = liveMonitorTarget?.rowKey === rowKey;
              return (
                <div key={rowKey} className="p-4 space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono-tabular text-base font-bold text-slate-900">
                        {v.noPol || v.vehicleName || '-'}
                      </div>
                      <div className="text-slate-600">
                        {v.vehicleName || '-'}
                        {v.driverName ? ` · Sopir: ${v.driverName}` : ''} ·
                        IMEI:{' '}
                        <span className="font-mono-tabular">
                          {v.imei || '-'}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded border font-semibold shrink-0 ${connInfo.badgeClass}`}
                    >
                      {connInfo.state === 'offline' ? (
                        <WifiOff className="w-3 h-3" />
                      ) : (
                        <Radio className="w-3 h-3" />
                      )}
                      {connInfo.badgeLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                    <div>
                      <div className="text-slate-500">Odometer</div>
                      <div className="font-mono-tabular font-bold text-slate-900">
                        {v.km !== null
                          ? `${v.km.toLocaleString('id-ID')} km`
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
                      <div className="text-slate-500">Mesin / Status</div>
                      <div className="font-semibold text-slate-800 truncate">
                        {v.acc === true
                          ? 'Nyala'
                          : v.acc === false
                            ? 'Mati'
                            : '-'}{' '}
                        · {statusInfo.fullLabel}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Sinyal GPS</div>
                      <div className="font-semibold text-slate-800 truncate">
                        {connInfo.signalLabel}
                      </div>
                    </div>
                  </div>

                  {v.address && (
                    <div className="text-[11px] text-slate-600">
                      Alamat: {v.address}
                    </div>
                  )}

                  <div className="flex flex-col gap-2 text-[11px] text-slate-600">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1">
                        <Gauge className="w-3.5 h-3.5 text-slate-400" />
                        Update:{' '}
                        {formatMcEasyTimestamp(v.lastUpdate || v.tanggal)} (
                        {connInfo.detailLabel})
                      </span>
                      {matchedUnit && onSelectUnit && (
                        <button
                          type="button"
                          onClick={() => onSelectUnit(matchedUnit.id)}
                          className="font-semibold text-emerald-700 hover:underline"
                        >
                          Buka Unit ({matchedUnit.noPol})
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {mapUrl ? (
                        <a
                          href={mapUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 text-white font-semibold hover:bg-emerald-800"
                        >
                          <MapPin className="w-3.5 h-3.5" />
                          Buka Lokasi di Peta
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          disabled={isChecking}
                          onClick={() => handleCheckSingleVehicle(v, rowKey)}
                          className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${
                              isChecking ? 'animate-spin' : ''
                            }`}
                          />
                          {isChecking ? 'Mengecek...' : 'Cek Lokasi & Sinyal'}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleTogglePantauLive(v, rowKey)}
                        className={`min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border font-semibold transition-colors ${
                          isMonitored
                            ? 'bg-emerald-100 text-emerald-900 border-emerald-400'
                            : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <Radio
                          className={`w-3.5 h-3.5 ${
                            isMonitored
                              ? 'text-emerald-700 animate-pulse'
                              : 'text-slate-500'
                          }`}
                        />
                        {isMonitored
                          ? 'Pantau Live Aktif (15 dtk)'
                          : 'Pantau Live di Sini'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyVehicleInfo(v, rowKey)}
                        className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 font-semibold hover:bg-slate-50"
                      >
                        {copiedRowKey === rowKey ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                            Info Tersalin
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Salin Info &amp; Peta
                          </>
                        )}
                      </button>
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

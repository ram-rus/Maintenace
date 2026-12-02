import type { GpsVehicleReading } from '../context/FleetContext';
import { formatTanggalId } from './statusEngine';

export interface TranslatedMcEasyStatus {
  code: string;
  label: string;
  fullLabel: string;
}

export function translateMcEasyStatus(
  rawStatus: string,
  acc: boolean | null,
  isOffline?: boolean | null
): TranslatedMcEasyStatus {
  const s = String(rawStatus || '').trim();
  const up = s.toUpperCase();

  if (up === 'M' || up === 'MOVING' || up === 'DRIVING') {
    return { code: 'M', label: 'Bergerak', fullLabel: 'Bergerak (M)' };
  }
  if (up === 'P' || up === 'PARKING' || up === 'PARKED' || up === 'STOP') {
    return { code: 'P', label: 'Parkir', fullLabel: 'Parkir (P)' };
  }
  if (up === 'I' || up === 'IDLE' || up === 'IDLING') {
    return { code: 'I', label: 'Idle', fullLabel: 'Idle (I)' };
  }
  if (up === 'O' || up === 'OFFLINE' || up === 'DISCONNECTED') {
    return { code: 'O', label: 'Offline', fullLabel: 'Offline (O)' };
  }

  if (!s) {
    if (isOffline === true) {
      return { code: 'O', label: 'Offline', fullLabel: 'Offline (O)' };
    }
    if (acc === true) {
      return { code: '', label: 'Aktif / Nyala', fullLabel: 'Aktif / Nyala' };
    }
    if (acc === false) {
      return { code: '', label: 'Berhenti / Mati', fullLabel: 'Berhenti / Mati' };
    }
    return { code: '', label: '-', fullLabel: '-' };
  }

  return { code: '', label: s, fullLabel: s };
}

export function formatMcEasyTimestamp(raw: string): string {
  if (!raw) return '-';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return formatTanggalId(raw);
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

export function formatDurationId(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '-';
  const mins = Math.floor(seconds / 60);
  if (mins < 1) return '< 1 menit';
  if (mins < 60) return `${mins} menit`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) {
    return remMins > 0 ? `${hours} jam ${remMins} mnt` : `${hours} jam`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days} hari ${remHours} jam` : `${days} hari`;
}

export function formatRelativeAgeId(raw: string): string | null {
  if (!raw) return null;
  const ts = Date.parse(raw);
  if (Number.isNaN(ts)) return null;
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  return `${formatDurationId(diffSec)} lalu`;
}

export function buildSafeMapUrl(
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

export function buildSafeOsmEmbedUrl(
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
  const dLng = 0.008;
  const dLat = 0.005;
  const minLng = Math.max(-180, lng - dLng).toFixed(6);
  const minLat = Math.max(-85, lat - dLat).toFixed(6);
  const maxLng = Math.min(180, lng + dLng).toFixed(6);
  const maxLat = Math.min(85, lat + dLat).toFixed(6);
  const marker = `${lat.toFixed(6)},${lng.toFixed(6)}`;
  return `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(
    `${minLng},${minLat},${maxLng},${maxLat}`
  )}&layer=mapnik&marker=${encodeURIComponent(marker)}`;
}

export function buildVehicleLocationShareText(v: GpsVehicleReading): string {
  const plate = v.noPol || v.noPolRaw || v.vehicleName || '-';
  const st = translateMcEasyStatus(v.status, v.acc, v.isOffline);
  const conn = evaluateMcEasyConnectivity(v);
  const mapUrl = buildSafeMapUrl(v.latitude, v.longitude);
  const lines = [
    `Posisi Live Unit *${plate}*`,
    `Status: ${st.fullLabel} (${conn.badgeLabel})`,
    `Mesin: ${v.acc === true ? 'Nyala' : v.acc === false ? 'Mati' : '-'} · Kecepatan: ${
      v.speed !== null ? `${v.speed} km/j` : '-'
    }`,
    v.driverName ? `Sopir: ${v.driverName}` : '',
    v.address ? `Lokasi: ${v.address}` : '',
    `Update: ${formatMcEasyTimestamp(v.lastUpdate || v.tanggal)}`,
    mapUrl ? `Peta: ${mapUrl}` : '',
  ].filter(Boolean);
  return lines.join('\n');
}

export function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export interface McEasyConnectivityInfo {
  state: 'online' | 'stale' | 'offline' | 'unknown';
  badgeLabel: string;
  signalLabel: string;
  detailLabel: string;
  badgeClass: string;
}

const STALE_THRESHOLD_MS = 60 * 60 * 1000; // 1 jam tanpa pembaruan
const OFFLINE_AGE_THRESHOLD_MS = 6 * 60 * 60 * 1000; // 6 jam tanpa paket GPS

export function evaluateMcEasyConnectivity(
  v: GpsVehicleReading
): McEasyConnectivityInfo {
  const signalParts: string[] = [];
  if (v.gpsSignal) signalParts.push(`GPS: ${v.gpsSignal}`);
  if (v.satellites !== null && v.satellites !== undefined) {
    signalParts.push(`${v.satellites} satelit`);
  }
  if (v.gsmSignal) signalParts.push(`GSM: ${v.gsmSignal}`);

  const rawTs = v.lastUpdate ? Date.parse(v.lastUpdate) : NaN;
  const ageMs = !Number.isNaN(rawTs) ? Math.max(0, Date.now() - rawTs) : null;
  const ageLabel = v.lastUpdate ? formatRelativeAgeId(v.lastUpdate) : null;

  const isStatusO = String(v.status || '').trim().toUpperCase() === 'O';
  const explicitOffline = v.isOffline === true || isStatusO;
  const explicitOnline = v.isOffline === false && !isStatusO;

  if (explicitOffline || (ageMs !== null && ageMs >= OFFLINE_AGE_THRESHOLD_MS && !explicitOnline)) {
    const durText =
      v.offlineDurationSec && v.offlineDurationSec > 0
        ? `Durasi ${formatDurationId(v.offlineDurationSec)}`
        : ageLabel
          ? `Update ${ageLabel}`
          : 'Tidak ada data masuk';
    return {
      state: 'offline',
      badgeLabel: 'Offline',
      signalLabel:
        signalParts.length > 0 ? signalParts.join(' · ') : 'Sinyal GPS terputus',
      detailLabel: durText,
      badgeClass: 'bg-red-50 text-red-700 border-red-200',
    };
  }

  if (ageMs !== null && ageMs >= STALE_THRESHOLD_MS) {
    return {
      state: 'stale',
      badgeLabel: 'Sinyal Tertunda',
      signalLabel:
        signalParts.length > 0
          ? signalParts.join(' · ')
          : 'Belum ada update baru',
      detailLabel: ageLabel ? `Update ${ageLabel}` : 'Update tertunda',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }

  const hasCoords = buildSafeMapUrl(v.latitude, v.longitude) !== null;
  if (explicitOnline || (ageMs !== null && ageMs < STALE_THRESHOLD_MS) || hasCoords) {
    return {
      state: 'online',
      badgeLabel: 'Online',
      signalLabel:
        signalParts.length > 0
          ? signalParts.join(' · ')
          : hasCoords
            ? 'Sinyal GPS aktif'
            : 'Perangkat aktif',
      detailLabel: ageLabel ? `Update ${ageLabel}` : 'Terhubung',
      badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    };
  }

  return {
    state: 'unknown',
    badgeLabel: 'Belum Diketahui',
    signalLabel:
      signalParts.length > 0 ? signalParts.join(' · ') : 'Sinyal belum terbaca',
    detailLabel: v.lastUpdate ? formatMcEasyTimestamp(v.lastUpdate) : 'Menunggu data',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  };
}

import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import {
  getGpsIdConfigDiagnostics,
  getGpsIdStatus,
  getGpsIdVehicles,
} from './server/gpsIdService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = __dirname;
const PORT = Number(process.env.PORT || 3000);
const DEFAULT_MCEASY_BASE_URL = 'https://vsms-v2-public.mceasy.com/v1';

interface FirebaseConfigFile {
  projectId?: string;
}

interface AuthenticatedRequest extends Request {
  authUser?: DecodedIdToken;
}

interface NormalizedGpsOdometerItem {
  externalId: string;
  imei: string;
  noPolRaw: string;
  noPol: string;
  km: number | null;
  rawOdometer: number | null;
  isMeterUnit: boolean;
  tanggal: string;
  vehicleName: string;
  driverName: string;
  status: string;
  acc: boolean | null;
  latitude: number | null;
  longitude: number | null;
  speed: number | null;
  lastUpdate: string;
  address: string;
  isOffline: boolean | null;
  gpsSignal: string;
  gsmSignal: string;
  satellites: number | null;
  offlineSince: string;
  offlineCount7d: number | null;
  offlineDurationSec: number | null;
}

function loadFirebaseProjectId(): string | null {
  try {
    const raw = fs.readFileSync(
      path.resolve(ROOT_DIR, 'firebase-applet-config.json'),
      'utf8'
    );
    const parsed = JSON.parse(raw) as FirebaseConfigFile;
    const pid = parsed.projectId?.trim();
    if (!pid || pid === 'remixed-project-id') return null;
    return pid;
  } catch {
    return null;
  }
}

const firebaseProjectId = loadFirebaseProjectId();
const adminApp = firebaseProjectId
  ? getApps().length > 0
    ? getApp()
    : initializeApp({ projectId: firebaseProjectId })
  : null;

function todayJakartaIso(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function toJakartaDateOnly(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return fallback;
  const d =
    typeof raw === 'number'
      ? new Date(raw > 1e12 ? raw : raw * 1000)
      : new Date(raw);
  if (Number.isNaN(d.getTime())) return fallback;
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
    return formatted > fallback ? fallback : formatted;
  } catch {
    return fallback;
  }
}

function normalizeNoPol(raw: unknown): string {
  return String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function compactNoPol(raw: unknown): string {
  return String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '');
}

function pickNonEmptyString(...candidates: unknown[]): string {
  for (const val of candidates) {
    if (typeof val === 'string') {
      const t = val.trim();
      if (t) return t;
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      return String(val);
    }
  }
  return '';
}

function getSafeMcEasyBaseUrl(): string {
  const configured = process.env.MCEASY_API_BASE_URL?.trim();
  const candidate = configured || DEFAULT_MCEASY_BASE_URL;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Konfigurasi MCEASY_API_BASE_URL tidak valid.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('MCEASY_API_BASE_URL wajib menggunakan HTTPS.');
  }
  const host = parsed.hostname.toLowerCase();
  const allowedHost =
    host === 'mceasy.com' ||
    host.endsWith('.mceasy.com') ||
    host === 'mceasy.co.id' ||
    host.endsWith('.mceasy.co.id');
  if (!allowedHost) {
    throw new Error('Host MCEASY_API_BASE_URL tidak berada dalam daftar domain McEasy yang diizinkan.');
  }
  return parsed.toString().replace(/\/+$/, '');
}

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val === 'string') {
    const cleaned = val.trim().replace(/,/g, '');
    if (!cleaned) return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function toFiniteNonNegNumber(val: unknown): number | null {
  const n = toFiniteNumber(val);
  return n !== null && n >= 0 ? n : null;
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function collectNestedBoxes(rec: Record<string, unknown> | null): Record<string, unknown>[] {
  if (!rec) return [];
  const rawBoxes: Array<Record<string, unknown> | null> = [
    rec,
    asRecord(rec.data),
    asRecord(rec.telemetry),
    asRecord(rec.last_telemetry),
    asRecord(rec.lastTelemetry),
    asRecord(rec.latest_telemetry),
    asRecord(rec.latestTelemetry),
    asRecord(rec.status),
    asRecord(rec.last_status),
    asRecord(rec.lastStatus),
    asRecord(rec.gps),
    asRecord(rec.gps_data),
    asRecord(rec.gpsData),
    asRecord(rec.location),
    asRecord(rec.current_location),
    asRecord(rec.currentLocation),
    asRecord(rec.last_location),
    asRecord(rec.lastLocation),
    asRecord(rec.end_location),
    asRecord(rec.endLocation),
    asRecord(rec.start_location),
    asRecord(rec.startLocation),
    asRecord(rec.position),
    asRecord(rec.last_position),
    asRecord(rec.lastPosition),
    asRecord(rec.end_point),
    asRecord(rec.endPoint),
    asRecord(rec.last_point),
    asRecord(rec.lastPoint),
    asRecord(rec.coordinate),
    asRecord(rec.coordinates),
    asRecord(rec.device),
    asRecord(rec.gps_device),
    asRecord(rec.gpsDevice),
    asRecord(rec.tracker),
    asRecord(rec.trip),
    asRecord(rec.last_trip),
    asRecord(rec.lastTrip),
    asRecord(rec.last_packet),
    asRecord(rec.lastPacket),
    asRecord(rec.vehicle),
    asRecord(rec.vehicle_info),
    asRecord(rec.detail),
  ];
  return rawBoxes.filter((b): b is Record<string, unknown> => b !== null);
}

function normalizeMcEasyAcc(val: unknown): boolean | null {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') {
    if (val === 1) return true;
    if (val === 0) return false;
    return null;
  }
  if (typeof val === 'string') {
    const s = val.trim().toLowerCase().replace(/[_-]+/g, ' ');
    if (
      [
        '1',
        'true',
        'on',
        'acc on',
        'engine on',
        'ignition on',
        'nyala',
        'hidup',
        'running',
        'moving',
        'm',
        'driving',
        'idle',
        'i',
        'idling',
        'active',
        'started',
      ].includes(s)
    ) {
      return true;
    }
    if (
      [
        '0',
        'false',
        'off',
        'acc off',
        'engine off',
        'ignition off',
        'mati',
        'stop',
        'stopped',
        'park',
        'parked',
        'parking',
        'p',
        'inactive',
      ].includes(s)
    ) {
      return false;
    }
  }
  return null;
}

function extractCoordinatesFromRecords(
  records: Array<Record<string, unknown> | null>
): { latitude: number | null; longitude: number | null } {
  for (const rec of records) {
    for (const box of collectNestedBoxes(rec)) {
      let lat = toFiniteNumber(
        box.latitude ??
          box.lat ??
          box.last_latitude ??
          box.lastLatitude ??
          box.end_latitude ??
          box.endLatitude ??
          box.gps_lat ??
          box.gpsLat
      );
      let lng = toFiniteNumber(
        box.longitude ??
          box.lng ??
          box.lon ??
          box.long ??
          box.last_longitude ??
          box.lastLongitude ??
          box.end_longitude ??
          box.endLongitude ??
          box.gps_lng ??
          box.gpsLng
      );

      if ((lat === null || lng === null) && Array.isArray(box.coordinates) && box.coordinates.length >= 2) {
        const c0 = toFiniteNumber(box.coordinates[0]);
        const c1 = toFiniteNumber(box.coordinates[1]);
        if (c0 !== null && c1 !== null) {
          // GeoJSON menggunakan urutan [longitude, latitude]
          lng = c0;
          lat = c1;
        }
      }

      if (
        lat !== null &&
        lng !== null &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180 &&
        !(lat === 0 && lng === 0)
      ) {
        return { latitude: lat, longitude: lng };
      }
    }
  }
  return { latitude: null, longitude: null };
}

function extractImeiFromRecords(
  records: Array<Record<string, unknown> | null>
): string {
  for (const rec of records) {
    for (const box of collectNestedBoxes(rec)) {
      const imei = pickNonEmptyString(
        box.imei,
        box.device_imei,
        box.deviceImei,
        box.imei_number,
        box.imeiNumber,
        box.imei_no,
        box.imeiNo,
        box.gps_imei,
        box.gpsImei,
        box.tracker_imei,
        box.trackerImei,
        box.device_sn,
        box.deviceSn
      );
      if (imei) return imei;
    }
  }
  return '';
}

function extractEngineAndStatusFromRecords(
  records: Array<Record<string, unknown> | null>
): { acc: boolean | null; status: string } {
  let acc: boolean | null = null;
  let status = '';

  for (const rec of records) {
    for (const box of collectNestedBoxes(rec)) {
      if (acc === null) {
        const accCandidate =
          box.acc ??
          box.acc_status ??
          box.accStatus ??
          box.ignition ??
          box.ignition_status ??
          box.ignitionStatus ??
          box.engine ??
          box.engine_status ??
          box.engineStatus ??
          box.is_engine_on ??
          box.isEngineOn ??
          box.engine_on ??
          box.engineOn ??
          box.machine_status ??
          box.machineStatus ??
          box.is_moving ??
          box.isMoving ??
          box.motion_status ??
          box.motionStatus ??
          box.movement_status ??
          box.movementStatus ??
          box.vehicle_status ??
          box.vehicleStatus ??
          (typeof box.status === 'string' ? box.status : undefined);
        acc = normalizeMcEasyAcc(accCandidate);
      }

      if (!status) {
        const statusObj = asRecord(box.status);
        status = pickNonEmptyString(
          box.motion_status,
          box.motionStatus,
          box.engine_status,
          box.engineStatus,
          box.ignition_status,
          box.ignitionStatus,
          box.vehicle_status,
          box.vehicleStatus,
          box.movement_status,
          box.movementStatus,
          typeof box.status === 'string' ? box.status : '',
          statusObj?.name,
          statusObj?.label
        );
      }

      if (acc !== null && status) break;
    }
    if (acc !== null && status) break;
  }

  return { acc, status };
}

function extractSpeedFromRecords(
  records: Array<Record<string, unknown> | null>
): number | null {
  for (const rec of records) {
    for (const box of collectNestedBoxes(rec)) {
      const spd = toFiniteNonNegNumber(
        box.speed ??
          box.spd ??
          box.current_speed ??
          box.currentSpeed ??
          box.last_speed ??
          box.lastSpeed ??
          box.velocity
      );
      if (spd !== null) return Math.round(spd);
    }
  }
  return null;
}

function extractLastUpdateFromRecords(
  records: Array<Record<string, unknown> | null>
): string {
  for (const rec of records) {
    for (const box of collectNestedBoxes(rec)) {
      const raw = pickNonEmptyString(
        box.last_packet,
        box.lastPacket,
        box.last_receive,
        box.lastReceive,
        box.sent_on,
        box.sentOn,
        box.last_update,
        box.lastUpdate,
        box.gps_time,
        box.gpsTime,
        box.last_gps_time,
        box.lastGpsTime,
        box.updated_at,
        box.updatedAt,
        box.timestamp,
        box.recorded_at,
        box.recordedAt,
        box.end_time,
        box.endTime,
        box.device_time,
        box.server_time
      );
      if (raw) return raw;
    }
  }
  return '';
}

function extractAddressFromRecords(
  records: Array<Record<string, unknown> | null>
): string {
  for (const rec of records) {
    for (const box of collectNestedBoxes(rec)) {
      const addr = pickNonEmptyString(
        box.address,
        box.last_address,
        box.lastAddress,
        box.end_address,
        box.endAddress,
        box.location_name,
        box.locationName
      );
      if (addr) return addr;
    }
  }
  return '';
}

function normalizeBooleanFlag(val: unknown): boolean | null {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') {
    if (val === 1) return true;
    if (val === 0) return false;
    return null;
  }
  if (typeof val === 'string') {
    const s = val.trim().toLowerCase();
    if (['true', '1', 'yes', 'ya', 'y'].includes(s)) return true;
    if (['false', '0', 'no', 'tidak', 'n'].includes(s)) return false;
  }
  return null;
}

function normalizeSignalLabel(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number' && Number.isFinite(val)) {
    return `${Math.round(val)}`;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return '';
    const low = trimmed.toLowerCase();
    if (['good', 'strong', 'high', 'bagus', 'kuat'].includes(low)) return 'Kuat';
    if (['fair', 'medium', 'normal', 'sedang', 'cukup'].includes(low)) {
      return 'Sedang';
    }
    if (['weak', 'low', 'poor', 'bad', 'lemah', 'buruk'].includes(low)) {
      return 'Lemah';
    }
    if (['no_signal', 'no signal', 'none', 'lost', 'offline'].includes(low)) {
      return 'Tidak Ada';
    }
    return trimmed;
  }
  return '';
}

function parseDurationSeconds(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
    return val > 10_000_000 ? Math.round(val / 1000) : Math.round(val);
  }
  if (typeof val === 'string') {
    const t = val.trim();
    if (!t) return null;
    if (/^\d+(\.\d+)?$/.test(t)) {
      return Math.round(Number(t));
    }
    // Format HH:MM:SS
    const hms = t.match(/^(\d+):(\d{1,2}):(\d{1,2})$/);
    if (hms) {
      return Number(hms[1]) * 3600 + Number(hms[2]) * 60 + Number(hms[3]);
    }
  }
  return null;
}

function summarizeOfflineHistoryRecords(offlineRecords: Record<string, unknown>[]): {
  offlineCount7d: number | null;
  latestOfflineSince: string;
  latestOfflineDurationSec: number | null;
  ongoingOffline: boolean | null;
} {
  if (offlineRecords.length === 0) {
    return {
      offlineCount7d: 0,
      latestOfflineSince: '',
      latestOfflineDurationSec: null,
      ongoingOffline: null,
    };
  }

  let bestRec: Record<string, unknown> = offlineRecords[0];
  let bestTs = -Infinity;
  for (const rec of offlineRecords) {
    const startRaw = pickNonEmptyString(
      rec.start_time,
      rec.startTime,
      rec.start_date,
      rec.startDate,
      rec.offline_at,
      rec.offlineAt,
      rec.offline_since,
      rec.offlineSince,
      rec.created_at,
      rec.createdAt
    );
    const ts = startRaw ? Date.parse(startRaw) : NaN;
    if (!Number.isNaN(ts) && ts > bestTs) {
      bestTs = ts;
      bestRec = rec;
    }
  }

  const startRaw = pickNonEmptyString(
    bestRec.start_time,
    bestRec.startTime,
    bestRec.start_date,
    bestRec.startDate,
    bestRec.offline_at,
    bestRec.offlineAt,
    bestRec.offline_since,
    bestRec.offlineSince,
    bestRec.created_at,
    bestRec.createdAt
  );
  const endRaw = pickNonEmptyString(
    bestRec.end_time,
    bestRec.endTime,
    bestRec.end_date,
    bestRec.endDate,
    bestRec.online_at,
    bestRec.onlineAt,
    bestRec.recovered_at,
    bestRec.recoveredAt
  );
  let durSec = parseDurationSeconds(
    bestRec.duration_seconds ??
      bestRec.durationSeconds ??
      bestRec.offline_duration ??
      bestRec.offlineDuration ??
      bestRec.duration
  );
  if (durSec === null && startRaw) {
    const sTs = Date.parse(startRaw);
    const eTs = endRaw ? Date.parse(endRaw) : Date.now();
    if (!Number.isNaN(sTs) && !Number.isNaN(eTs) && eTs >= sTs) {
      durSec = Math.round((eTs - sTs) / 1000);
    }
  }

  const isOngoing = Boolean(startRaw && !endRaw);
  return {
    offlineCount7d: offlineRecords.length,
    latestOfflineSince: startRaw,
    latestOfflineDurationSec: durSec,
    ongoingOffline: isOngoing ? true : null,
  };
}

function extractConnectivityAndSignalFromRecords(
  records: Array<Record<string, unknown> | null>,
  statusStr: string,
  offlineRecords: Record<string, unknown>[] | null = null
): {
  isOffline: boolean | null;
  gpsSignal: string;
  gsmSignal: string;
  satellites: number | null;
  offlineSince: string;
  offlineCount7d: number | null;
  offlineDurationSec: number | null;
} {
  let isOffline: boolean | null = null;
  let gpsSignal = '';
  let gsmSignal = '';
  let satellites: number | null = null;
  let offlineSince = '';
  let offlineDurationSec: number | null = null;

  for (const rec of records) {
    for (const box of collectNestedBoxes(rec)) {
      if (isOffline === null) {
        const offFlag = normalizeBooleanFlag(
          box.is_offline ?? box.isOffline ?? box.offline
        );
        if (offFlag !== null) {
          isOffline = offFlag;
        } else {
          const onFlag = normalizeBooleanFlag(
            box.is_online ?? box.isOnline ?? box.online
          );
          if (onFlag !== null) {
            isOffline = !onFlag;
          } else {
            const connRaw = pickNonEmptyString(
              box.connection_status,
              box.connectionStatus,
              box.network_status,
              box.networkStatus,
              box.device_status,
              box.deviceStatus,
              box.gps_status,
              box.gpsStatus
            ).toLowerCase();
            if (connRaw) {
              if (
                ['offline', 'disconnected', 'lost', 'o', 'inactive'].includes(
                  connRaw
                )
              ) {
                isOffline = true;
              } else if (
                ['online', 'connected', 'active', 'ok'].includes(connRaw)
              ) {
                isOffline = false;
              }
            }
          }
        }
      }

      if (!gpsSignal) {
        gpsSignal = normalizeSignalLabel(
          box.gps_signal ??
            box.gpsSignal ??
            box.gps_signal_status ??
            box.gpsSignalStatus ??
            box.signal_gps ??
            box.signalGps ??
            box.signal_status ??
            box.signalStatus ??
            box.signal_strength ??
            box.signalStrength ??
            box.gps_fix ??
            box.gpsFix ??
            box.fix_status ??
            box.fixStatus ??
            box.signal
        );
      }

      if (!gsmSignal) {
        gsmSignal = normalizeSignalLabel(
          box.gsm_signal ??
            box.gsmSignal ??
            box.gsm_signal_strength ??
            box.gsmSignalStrength ??
            box.cellular_signal ??
            box.cellularSignal ??
            box.signal_gsm ??
            box.signalGsm ??
            box.rssi ??
            box.csq
        );
      }

      if (satellites === null) {
        const sat = toFiniteNonNegNumber(
          box.satellites ??
            box.satellite ??
            box.satellite_count ??
            box.satelliteCount ??
            box.sat_count ??
            box.satCount ??
            box.gps_satellites ??
            box.gpsSatellites ??
            box.total_satellite ??
            box.totalSatellite
        );
        if (sat !== null) satellites = Math.round(sat);
      }

      if (!offlineSince) {
        offlineSince = pickNonEmptyString(
          box.offline_since,
          box.offlineSince,
          box.offline_at,
          box.offlineAt,
          box.offline_start,
          box.offlineStart,
          box.last_offline,
          box.lastOffline
        );
      }

      if (offlineDurationSec === null) {
        offlineDurationSec = parseDurationSeconds(
          box.offline_duration ??
            box.offlineDuration ??
            box.offline_seconds ??
            box.offlineSeconds
        );
      }
    }
  }

  if (isOffline === null && statusStr) {
    const up = statusStr.trim().toUpperCase();
    if (up === 'O' || up === 'OFFLINE' || up === 'DISCONNECTED') {
      isOffline = true;
    } else if (
      ['M', 'P', 'I', 'MOVING', 'PARKING', 'PARKED', 'IDLE', 'ONLINE'].includes(
        up
      )
    ) {
      isOffline = false;
    }
  }

  let offlineCount7d: number | null = null;
  if (offlineRecords !== null) {
    const summary = summarizeOfflineHistoryRecords(offlineRecords);
    offlineCount7d = summary.offlineCount7d;
    if (!offlineSince && summary.latestOfflineSince) {
      offlineSince = summary.latestOfflineSince;
    }
    if (
      offlineDurationSec === null &&
      summary.latestOfflineDurationSec !== null
    ) {
      offlineDurationSec = summary.latestOfflineDurationSec;
    }
    if (isOffline === null && summary.ongoingOffline === true) {
      isOffline = true;
    }
  }

  return {
    isOffline,
    gpsSignal,
    gsmSignal,
    satellites,
    offlineSince,
    offlineCount7d,
    offlineDurationSec,
  };
}

function extractArrayFromPayload(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  const obj = asRecord(payload);
  if (!obj) return [];

  const directKeys = [
    'data',
    'paginated_result',
    'paginatedResult',
    'vehicles',
    'items',
    'results',
    'records',
    'content',
    'rows',
    'list',
  ];
  for (const key of directKeys) {
    if (Array.isArray(obj[key])) return obj[key] as unknown[];
  }

  const nestedData = asRecord(obj.data);
  if (nestedData) {
    for (const key of directKeys) {
      if (Array.isArray(nestedData[key])) return nestedData[key] as unknown[];
    }
    for (const val of Object.values(nestedData)) {
      if (Array.isArray(val) && (val.length === 0 || asRecord(val[0]))) {
        return val;
      }
    }
    if (
      nestedData.id ||
      nestedData.vehicleId ||
      nestedData.vehicle_id ||
      nestedData.licensePlate ||
      nestedData.license_plate ||
      nestedData.imei ||
      nestedData.latitude !== undefined
    ) {
      return [nestedData];
    }
  }

  for (const val of Object.values(obj)) {
    if (Array.isArray(val) && val.length > 0 && asRecord(val[0])) {
      return val;
    }
  }
  if (
    obj.id ||
    obj.vehicleId ||
    obj.vehicle_id ||
    obj.licensePlate ||
    obj.license_plate ||
    obj.imei ||
    obj.latitude !== undefined
  ) {
    return [obj];
  }
  return [];
}

function extractTotalPages(payload: unknown): number | null {
  const obj = asRecord(payload);
  if (!obj) return null;
  const nestedData = asRecord(obj.data);
  const pag =
    asRecord(obj.metadata) ||
    asRecord(obj.pagination) ||
    asRecord(obj.meta) ||
    asRecord(nestedData?.metadata) ||
    asRecord(nestedData?.pagination) ||
    asRecord(nestedData?.meta);
  if (!pag) return null;
  const totalPages = toFiniteNonNegNumber(
    pag.total_page ??
      pag.total_pages ??
      pag.totalPages ??
      pag.totalPage ??
      pag.last_page ??
      pag.lastPage
  );
  if (totalPages && totalPages >= 1) {
    return Math.floor(totalPages);
  }
  const totalCount = toFiniteNonNegNumber(
    pag.total_count ?? pag.totalCount ?? pag.total
  );
  const perPage = toFiniteNonNegNumber(
    pag.per_page ?? pag.perPage ?? pag.limit ?? pag.count
  );
  if (totalCount !== null && perPage && perPage > 0) {
    return Math.max(1, Math.ceil(totalCount / perPage));
  }
  return null;
}

function extractOdometer(
  rec: Record<string, unknown>
): { km: number | null; rawOdometer: number | null; isMeterUnit: boolean } {
  const containers: Array<Record<string, unknown> | null> = [
    rec,
    asRecord(rec.telemetry),
    asRecord(rec.last_telemetry),
    asRecord(rec.lastTelemetry),
    asRecord(rec.latest_telemetry),
    asRecord(rec.latestTelemetry),
    asRecord(rec.status),
    asRecord(rec.last_status),
    asRecord(rec.lastStatus),
    asRecord(rec.gps),
    asRecord(rec.gps_data),
    asRecord(rec.gpsData),
    asRecord(rec.location),
    asRecord(rec.last_location),
    asRecord(rec.lastLocation),
    asRecord(rec.device),
    asRecord(rec.trip),
    asRecord(rec.last_trip),
    asRecord(rec.lastTrip),
    asRecord(rec.vehicle),
  ];

  const kmKeys = [
    'odometer_km',
    'odometerKm',
    'odometer',
    'current_odometer',
    'currentOdometer',
    'last_odometer',
    'lastOdometer',
    'total_odometer',
    'totalOdometer',
    'vehicle_odometer',
    'vehicleOdometer',
    'gps_odometer',
    'gpsOdometer',
    'total_distance',
    'totalDistance',
    'mileage',
    'odo',
    'km',
  ];

  const METER_AUTO_THRESHOLD = 5_000_000;
  const isBoxMeterUnit = (box: Record<string, unknown>): boolean => {
    const unitRaw = pickNonEmptyString(
      box.odometer_unit,
      box.odometerUnit,
      box.distance_unit,
      box.distanceUnit,
      box.mileage_unit,
      box.mileageUnit,
      box.unit
    ).toLowerCase();
    return unitRaw === 'm' || unitRaw === 'meter' || unitRaw === 'meters';
  };

  for (const box of containers) {
    if (!box) continue;
    const explicitMeter = isBoxMeterUnit(box);
    for (const key of kmKeys) {
      const n = toFiniteNonNegNumber(box[key]);
      if (n !== null) {
        const asMeter = explicitMeter || n >= METER_AUTO_THRESHOLD;
        return {
          km: asMeter ? Math.round(n / 1000) : Math.round(n),
          rawOdometer: n,
          isMeterUnit: asMeter,
        };
      }
    }
  }

  const meterKeys = [
    'odometer_meters',
    'odometerMeters',
    'odometer_m',
    'mileage_meters',
    'total_distance_meters',
  ];
  for (const box of containers) {
    if (!box) continue;
    for (const key of meterKeys) {
      const n = toFiniteNonNegNumber(box[key]);
      if (n !== null) {
        return {
          km: Math.round(n / 1000),
          rawOdometer: n,
          isMeterUnit: true,
        };
      }
    }
  }

  return { km: null, rawOdometer: null, isMeterUnit: false };
}

async function fetchMcEasyJson(
  url: string,
  token: string,
  useApiKeyHeader = false
): Promise<{ status: number; payload: unknown }> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (useApiKeyHeader) {
    headers['x-api-key'] = token;
  } else {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(url, {
    method: 'GET',
    headers,
    signal: AbortSignal.timeout(15000),
  });

  const text = await res.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = { message: text.slice(0, 200) };
  }
  return { status: res.status, payload };
}

async function postMcEasyJson(
  url: string,
  token: string,
  body: Record<string, unknown>,
  useApiKeyHeader = false
): Promise<{ status: number; payload: unknown }> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (useApiKeyHeader) {
    headers['x-api-key'] = token;
  } else {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });

  const text = await res.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = { message: text.slice(0, 200) };
  }
  return { status: res.status, payload };
}

function extractLiveViewUrlAndExpiry(payload: unknown): {
  url: string;
  expiresAt: string;
} {
  const visited = new Set<unknown>();
  const urlKeys = [
    'url',
    'link',
    'live_view_url',
    'liveViewUrl',
    'temp_live_view_url',
    'tempLiveViewUrl',
    'share_url',
    'shareUrl',
    'tracking_url',
    'trackingUrl',
    'redirect_url',
    'redirectUrl',
    'view_url',
    'viewUrl',
  ];
  const expiryKeys = [
    'expires_at',
    'expiresAt',
    'expired_at',
    'expiredAt',
    'valid_until',
    'validUntil',
    'expiry',
  ];

  let foundUrl = '';
  let foundExpiry = '';

  const walk = (node: unknown, depth = 0) => {
    if (!node || depth > 5 || visited.has(node)) return;
    if (typeof node === 'string') {
      const s = node.trim();
      if (!foundUrl && /^https?:\/\/[^\s]+$/i.test(s)) {
        foundUrl = s;
      }
      return;
    }
    if (Array.isArray(node)) {
      visited.add(node);
      for (const item of node) walk(item, depth + 1);
      return;
    }
    const obj = asRecord(node);
    if (!obj) return;
    visited.add(obj);

    if (!foundUrl) {
      for (const k of urlKeys) {
        const val = obj[k];
        if (typeof val === 'string' && /^https?:\/\/[^\s]+$/i.test(val.trim())) {
          foundUrl = val.trim();
          break;
        }
      }
    }
    if (!foundExpiry) {
      for (const k of expiryKeys) {
        const val = obj[k];
        if (typeof val === 'string' && val.trim()) {
          foundExpiry = val.trim();
          break;
        }
      }
    }
    for (const val of Object.values(obj)) {
      if (val && typeof val === 'object') {
        walk(val, depth + 1);
      } else if (!foundUrl && typeof val === 'string') {
        walk(val, depth + 1);
      }
    }
  };

  walk(payload);

  if (foundUrl) {
    try {
      const parsed = new URL(foundUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        foundUrl = '';
      }
    } catch {
      foundUrl = '';
    }
  }

  return { url: foundUrl, expiresAt: foundExpiry };
}

async function fetchAllMcEasyPaginated(
  baseUrl: string,
  endpointPath: string,
  token: string,
  useApiKeyHeader: boolean
): Promise<{ items: Record<string, unknown>[]; usedApiKeyFallback: boolean }> {
  const collected: Record<string, unknown>[] = [];
  const seenSignatures = new Set<string>();
  let activeApiKeyMode = useApiKeyHeader;
  const MAX_PAGES = 25;
  const LIMIT = 100;
  let plainNonPaginated = false;

  for (let page = 1; page <= MAX_PAGES; page++) {
    const url = plainNonPaginated
      ? `${baseUrl}${endpointPath}`
      : `${baseUrl}${endpointPath}?page=${page}&limit=${LIMIT}`;
    let result = await fetchMcEasyJson(url, token, activeApiKeyMode);

    if (
      page === 1 &&
      result.status === 401 &&
      !activeApiKeyMode &&
      !token.startsWith('eyJ')
    ) {
      const retry = await fetchMcEasyJson(url, token, true);
      if (retry.status >= 200 && retry.status < 300) {
        activeApiKeyMode = true;
        result = retry;
      }
    }

    // Beberapa endpoint McEasy (seperti /vehicles/statuses atau /trips/last) menolak query ?page=1&limit=100
    if (
      page === 1 &&
      !plainNonPaginated &&
      (result.status === 400 || result.status === 404 || result.status === 422)
    ) {
      const plainUrl = `${baseUrl}${endpointPath}`;
      const plainRetry = await fetchMcEasyJson(
        plainUrl,
        token,
        activeApiKeyMode
      );
      if (plainRetry.status >= 200 && plainRetry.status < 300) {
        plainNonPaginated = true;
        result = plainRetry;
      }
    }

    if (result.status === 401 || result.status === 403) {
      throw new Error(
        'Token API McEasy ditolak oleh server McEasy (401/403). Periksa kembali MCEASY_API_TOKEN di Secrets.'
      );
    }
    if (result.status < 200 || result.status >= 300) {
      const errObj = asRecord(result.payload);
      const detail =
        typeof errObj?.message === 'string'
          ? errObj.message
          : `HTTP ${result.status}`;
      throw new Error(`Gagal mengambil data dari McEasy: ${detail}`);
    }

    const rawItems = extractArrayFromPayload(result.payload);
    if (rawItems.length === 0) break;

    let addedThisPage = 0;
    for (const item of rawItems) {
      const rec = asRecord(item);
      if (!rec) continue;
      const vehObj = asRecord(rec.vehicle);
      const sig = String(
        rec.id ??
          rec.vehicle_id ??
          rec.vehicleId ??
          rec.license_plate ??
          rec.licensePlate ??
          rec.imei ??
          vehObj?.id ??
          vehObj?.license_plate ??
          ''
      ).trim();
      if (sig && seenSignatures.has(sig)) continue;
      if (sig) seenSignatures.add(sig);
      collected.push(rec);
      addedThisPage++;
    }
    if (addedThisPage === 0 || plainNonPaginated) break;

    const totalPages = extractTotalPages(result.payload);
    if (totalPages !== null) {
      if (page >= totalPages) break;
    } else if (rawItems.length < 10) {
      break;
    }
  }

  return { items: collected, usedApiKeyFallback: activeApiKeyMode };
}

function extractLatestRecordFromPayload(
  payload: unknown
): Record<string, unknown> | null {
  const arr = extractArrayFromPayload(payload);
  if (arr.length > 0) {
    let bestRec: Record<string, unknown> | null = null;
    let bestTs = -Infinity;
    for (const item of arr) {
      const rec = asRecord(item);
      if (!rec) continue;
      if (!bestRec) bestRec = rec;
      const upd = extractLastUpdateFromRecords([rec]);
      if (upd) {
        const ts = Date.parse(upd);
        if (!Number.isNaN(ts) && ts >= bestTs) {
          bestTs = ts;
          bestRec = rec;
        }
      }
    }
    return bestRec;
  }
  const obj = asRecord(payload);
  if (!obj) return null;
  return asRecord(obj.data) || obj;
}

async function fetchMcEasySingleVehicleDetail(
  baseUrl: string,
  token: string,
  useApiKeyHeader: boolean,
  lookupIds: string[]
): Promise<{
  detailRec: Record<string, unknown> | null;
  statusRec: Record<string, unknown> | null;
  engineRec: Record<string, unknown> | null;
  tripRec: Record<string, unknown> | null;
  offlineRecs: Record<string, unknown>[] | null;
  endpointsTried: Record<string, number>;
}> {
  const cleanIds = Array.from(
    new Set(lookupIds.map((id) => id.trim()).filter(Boolean))
  );
  const endpointsTried: Record<string, number> = {};
  let detailRec: Record<string, unknown> | null = null;
  let statusRec: Record<string, unknown> | null = null;
  let engineRec: Record<string, unknown> | null = null;
  let tripRec: Record<string, unknown> | null = null;
  let offlineRecs: Record<string, unknown>[] | null = null;

  const endDateIso = new Date().toISOString();
  const startDateIso = new Date(
    Date.now() - 7 * 24 * 60 * 60 * 1000
  ).toISOString();

  const tryFetchRecord = async (
    label: string,
    path: string
  ): Promise<Record<string, unknown> | null> => {
    try {
      const r = await fetchMcEasyJson(
        `${baseUrl}${path}`,
        token,
        useApiKeyHeader
      );
      endpointsTried[label] = r.status;
      if (r.status >= 200 && r.status < 300) {
        return extractLatestRecordFromPayload(r.payload);
      }
    } catch {
      endpointsTried[label] = 0;
    }
    return null;
  };

  const tryFetchArray = async (
    label: string,
    path: string
  ): Promise<Record<string, unknown>[] | null> => {
    try {
      const r = await fetchMcEasyJson(
        `${baseUrl}${path}`,
        token,
        useApiKeyHeader
      );
      endpointsTried[label] = r.status;
      if (r.status >= 200 && r.status < 300) {
        return extractArrayFromPayload(r.payload)
          .map((item) => asRecord(item))
          .filter((item): item is Record<string, unknown> => item !== null);
      }
    } catch {
      endpointsTried[label] = 0;
    }
    return null;
  };

  for (const id of cleanIds) {
    const enc = encodeURIComponent(id);
    const [d, s, e, tLast, tDetail]: Array<Record<string, unknown> | null> =
      await Promise.all([
        detailRec
          ? Promise.resolve(detailRec)
          : tryFetchRecord(`/vehicles/${id}`, `/vehicles/${enc}`),
        statusRec
          ? Promise.resolve(statusRec)
          : tryFetchRecord(`/vehicles/${id}/status`, `/vehicles/${enc}/status`),
        engineRec
          ? Promise.resolve(engineRec)
          : tryFetchRecord(
              `/vehicles/${id}/engine-status`,
              `/vehicles/${enc}/engine-status`
            ),
        tripRec
          ? Promise.resolve(tripRec)
          : tryFetchRecord(
              `/trips/last?vehicleId=${id}`,
              `/trips/last?vehicleId=${enc}`
            ),
        tripRec
          ? Promise.resolve(null)
          : tryFetchRecord(
              `/trips/${id}/detail`,
              `/trips/${enc}/detail?startDate=${encodeURIComponent(
                startDateIso
              )}&endDate=${encodeURIComponent(endDateIso)}`
            ),
      ]);

    const offArr: Array<Record<string, unknown>> | null =
      offlineRecs === null
        ? await tryFetchArray(
            `/reports/offline-history?vehicleId=${id}`,
            `/reports/offline-history?vehicleId=${enc}&startDate=${encodeURIComponent(
              startDateIso
            )}&endDate=${encodeURIComponent(endDateIso)}`
          )
        : null;

    detailRec = detailRec || d;
    statusRec = statusRec || s;
    engineRec = engineRec || e;
    tripRec = tripRec || tDetail || tLast;
    if (offlineRecs === null && offArr !== null) {
      offlineRecs = offArr;
    }

    if (
      extractCoordinatesFromRecords([statusRec, tripRec, detailRec]).latitude !==
        null &&
      extractImeiFromRecords([detailRec, statusRec, tripRec])
    ) {
      break;
    }
  }

  return {
    detailRec,
    statusRec,
    engineRec,
    tripRec,
    offlineRecs,
    endpointsTried,
  };
}

async function requireVerifiedUser(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!adminApp) {
    res.status(503).json({
      error: 'Konfigurasi Firebase Auth server belum tersedia.',
    });
    return;
  }

  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Autentikasi diperlukan untuk mengakses data GPS.',
    });
    return;
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({
      error: 'Token sesi pengguna tidak valid.',
    });
    return;
  }

  try {
    const decoded = await getAuth(adminApp).verifyIdToken(idToken);
    if (!decoded.email || decoded.email_verified !== true) {
      res.status(403).json({
        error: 'Email pengguna belum terverifikasi.',
      });
      return;
    }
    req.authUser = decoded;
    next();
  } catch {
    res.status(401).json({
      error: 'Sesi login tidak valid atau sudah kedaluwarsa. Muat ulang halaman lalu login ulang.',
    });
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get(
    '/api/gps/mceasy/status',
    requireVerifiedUser,
    (_req: AuthenticatedRequest, res: Response) => {
      const token = (process.env.MCEASY_API_TOKEN || '')
        .replace(/^Bearer\s+/i, '')
        .trim();
      let baseUrlValid = true;
      try {
        getSafeMcEasyBaseUrl();
      } catch {
        baseUrlValid = false;
      }
      res.json({
        provider: 'McEasy',
        configured: token.length > 0 && baseUrlValid,
      });
    }
  );

  app.get(
    '/api/gps/mceasy/odometer',
    requireVerifiedUser,
    async (_req: AuthenticatedRequest, res: Response) => {
      const token = (process.env.MCEASY_API_TOKEN || '')
        .replace(/^Bearer\s+/i, '')
        .trim();
      if (!token) {
        res.status(412).json({
          error:
            'Token API McEasy belum dipasang di server. Buka Settings -> Secrets di AI Studio lalu tambahkan MCEASY_API_TOKEN dengan token McEasy Anda.',
        });
        return;
      }

      let baseUrl: string;
      try {
        baseUrl = getSafeMcEasyBaseUrl();
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Konfigurasi endpoint McEasy tidak valid.',
        });
        return;
      }

      try {
        const today = todayJakartaIso();
        let primarySource: 'vehicles' | 'statuses' = 'vehicles';
        let vehiclesRes = await fetchAllMcEasyPaginated(
          baseUrl,
          '/vehicles',
          token,
          false
        );

        if (vehiclesRes.items.length === 0) {
          try {
            const statusFallback = await fetchAllMcEasyPaginated(
              baseUrl,
              '/vehicles/statuses',
              token,
              vehiclesRes.usedApiKeyFallback
            );
            if (statusFallback.items.length > 0) {
              vehiclesRes = statusFallback;
              primarySource = 'statuses';
            }
          } catch {
            // Abaikan jika endpoint statuses tidak aktif
          }
        }

        const indexRecords = (items: Record<string, unknown>[]) => {
          const byId = new Map<string, Record<string, unknown>>();
          const byPlate = new Map<string, Record<string, unknown>>();
          const byImei = new Map<string, Record<string, unknown>>();
          for (const st of items) {
            const stVehicle = asRecord(st.vehicle);
            const stInfo = asRecord(st.vehicle_info) || asRecord(st.detail);
            const idKey = pickNonEmptyString(
              st.vehicle_id,
              st.vehicleId,
              stVehicle?.id,
              st.id
            );
            const plateKey = compactNoPol(
              pickNonEmptyString(
                st.license_plate,
                st.licensePlate,
                st.plate_number,
                st.plateNumber,
                st.number_plate,
                st.numberPlate,
                st.plate_no,
                st.plateNo,
                st.police_number,
                st.policeNumber,
                st.plate,
                st.no_pol,
                st.noPol,
                st.nopol,
                stVehicle?.license_plate,
                stVehicle?.licensePlate,
                stVehicle?.plate_number,
                stVehicle?.plate,
                stInfo?.license_plate,
                stVehicle?.name
              )
            );
            const imeiKey = extractImeiFromRecords([st]);
            const stHasOdo = extractOdometer(st).km !== null;
            const stHasCoords =
              extractCoordinatesFromRecords([st]).latitude !== null;
            const better = stHasCoords || stHasOdo;
            if (idKey && (!byId.has(idKey) || better)) {
              byId.set(idKey, st);
            }
            if (plateKey && (!byPlate.has(plateKey) || better)) {
              byPlate.set(plateKey, st);
            }
            if (imeiKey && (!byImei.has(imeiKey) || better)) {
              byImei.set(imeiKey, st);
            }
          }
          return { byId, byPlate, byImei };
        };

        const resolveMatch = (
          maps: {
            byId: Map<string, Record<string, unknown>>;
            byPlate: Map<string, Record<string, unknown>>;
            byImei: Map<string, Record<string, unknown>>;
          },
          extId: string,
          noPol: string,
          imei = ''
        ): Record<string, unknown> | null => {
          return (
            (extId ? maps.byId.get(extId) : undefined) ||
            maps.byPlate.get(compactNoPol(noPol)) ||
            (imei ? maps.byImei.get(imei) : undefined) ||
            null
          );
        };

        const emptyMaps = () => ({
          byId: new Map<string, Record<string, unknown>>(),
          byPlate: new Map<string, Record<string, unknown>>(),
          byImei: new Map<string, Record<string, unknown>>(),
        });

        let statusMaps = emptyMaps();
        let tripMaps = emptyMaps();
        let odoMaps = emptyMaps();

        const getPlateAndId = (item: Record<string, unknown>) => {
          const itemVehicle = asRecord(item.vehicle);
          const itemInfo = asRecord(item.vehicle_info) || asRecord(item.detail);
          const extId = pickNonEmptyString(
            item.id,
            item.vehicle_id,
            item.vehicleId,
            itemVehicle?.id
          );
          const rawPlate = pickNonEmptyString(
            item.license_plate,
            item.licensePlate,
            item.plate_number,
            item.plateNumber,
            item.number_plate,
            item.numberPlate,
            item.plate_no,
            item.plateNo,
            item.police_number,
            item.policeNumber,
            item.plate,
            item.vehicle_number,
            item.vehicleNumber,
            item.no_pol,
            item.noPol,
            item.nopol,
            item.registration_number,
            item.registrationNumber,
            itemVehicle?.license_plate,
            itemVehicle?.licensePlate,
            itemVehicle?.plate_number,
            itemVehicle?.plate,
            itemInfo?.license_plate,
            itemInfo?.plate_number,
            item.name,
            itemVehicle?.name,
            item.hull_no,
            item.hullNo
          );
          const imei = extractImeiFromRecords([item]);
          return { extId, rawPlate, noPol: normalizeNoPol(rawPlate), imei };
        };

        if (vehiclesRes.items.length > 0 && primarySource !== 'statuses') {
          const needsStatusFetch = vehiclesRes.items.some((item) => {
            const coords = extractCoordinatesFromRecords([item]);
            const eng = extractEngineAndStatusFromRecords([item]);
            const odo = extractOdometer(item);
            return (
              odo.km === null ||
              coords.latitude === null ||
              coords.longitude === null ||
              eng.acc === null
            );
          });
          if (needsStatusFetch) {
            try {
              const statusRes = await fetchAllMcEasyPaginated(
                baseUrl,
                '/vehicles/statuses',
                token,
                vehiclesRes.usedApiKeyFallback
              );
              statusMaps = indexRecords(statusRes.items);
            } catch {
              // Abaikan jika endpoint statuses tidak aktif di akun McEasy
            }
          }
        }

        if (vehiclesRes.items.length > 0) {
          const needsTripFetch = vehiclesRes.items.some((item) => {
            const { extId, noPol, imei } = getPlateAndId(item);
            const st = resolveMatch(statusMaps, extId, noPol, imei);
            const coords = extractCoordinatesFromRecords([st, item]);
            const odo =
              extractOdometer(item).km !== null
                ? extractOdometer(item)
                : st
                  ? extractOdometer(st)
                  : { km: null };
            const lastUpd = extractLastUpdateFromRecords([st, item]);
            return (
              odo.km === null ||
              coords.latitude === null ||
              coords.longitude === null ||
              !lastUpd
            );
          });
          if (needsTripFetch) {
            try {
              const tripRes = await fetchAllMcEasyPaginated(
                baseUrl,
                '/trips/last',
                token,
                vehiclesRes.usedApiKeyFallback
              );
              tripMaps = indexRecords(tripRes.items);
            } catch {
              // Abaikan jika endpoint trips/last tidak aktif di akun McEasy
            }
          }
        }

        if (vehiclesRes.items.length > 0) {
          const stillMissingOdo = vehiclesRes.items.some((item) => {
            const { extId, noPol, imei } = getPlateAndId(item);
            const st = resolveMatch(statusMaps, extId, noPol, imei);
            const tr = resolveMatch(tripMaps, extId, noPol, imei);
            return (
              extractOdometer(item).km === null &&
              (!st || extractOdometer(st).km === null) &&
              (!tr || extractOdometer(tr).km === null)
            );
          });
          if (stillMissingOdo) {
            try {
              const odoRes = await fetchAllMcEasyPaginated(
                baseUrl,
                '/odometers',
                token,
                vehiclesRes.usedApiKeyFallback
              );
              odoMaps = indexRecords(odoRes.items);
            } catch {
              // Abaikan jika endpoint odometers tidak aktif di akun McEasy
            }
          }
        }

        // Jika endpoint massal belum memberikan koordinat / IMEI / status mesin, perkaya langsung per-kendaraan (/vehicles/{id}/status, /trips/{id}/detail, /vehicles/{id})
        const perVehicleDetailMap = new Map<
          string,
          Array<Record<string, unknown> | null>
        >();
        const vehiclesNeedingPerUnitEnrich = vehiclesRes.items.filter((item) => {
          const { extId, noPol, imei } = getPlateAndId(item);
          if (!noPol) return false;
          const st = resolveMatch(statusMaps, extId, noPol, imei);
          const tr = resolveMatch(tripMaps, extId, noPol, imei);
          const coords = extractCoordinatesFromRecords([st, tr, item]);
          const foundImei = imei || extractImeiFromRecords([st, tr, item]);
          const eng = extractEngineAndStatusFromRecords([st, tr, item]);
          return (
            coords.latitude === null ||
            coords.longitude === null ||
            !foundImei ||
            eng.acc === null
          );
        });

        if (vehiclesNeedingPerUnitEnrich.length > 0) {
          const ENRICH_CAP = 25;
          const BATCH_SIZE = 5;
          const enrichStartedAt = Date.now();
          const targets = vehiclesNeedingPerUnitEnrich.slice(0, ENRICH_CAP);
          for (let i = 0; i < targets.length; i += BATCH_SIZE) {
            if (Date.now() - enrichStartedAt > 7500) break;
            const batch = targets.slice(i, i + BATCH_SIZE);
            await Promise.all(
              batch.map(async (item) => {
                const { extId, rawPlate, noPol, imei } = getPlateAndId(item);
                const key = extId || compactNoPol(noPol);
                const lookupIds = [extId, rawPlate, noPol, compactNoPol(noPol), imei];
                const enriched = await fetchMcEasySingleVehicleDetail(
                  baseUrl,
                  token,
                  vehiclesRes.usedApiKeyFallback,
                  lookupIds
                );
                perVehicleDetailMap.set(key, [
                  enriched.statusRec,
                  enriched.tripRec,
                  enriched.engineRec,
                  enriched.detailRec,
                ]);
              })
            );
          }
        }

        const vehicles: NormalizedGpsOdometerItem[] = [];
        for (const item of vehiclesRes.items) {
          const itemVehicle = asRecord(item.vehicle);
          const { extId, rawPlate, noPol, imei: baseImei } = getPlateAndId(item);
          if (!noPol) continue;

          const statusRec = resolveMatch(statusMaps, extId, noPol, baseImei);
          const tripRec = resolveMatch(tripMaps, extId, noPol, baseImei);
          const odoRec = resolveMatch(odoMaps, extId, noPol, baseImei);
          const perUnitExtra =
            perVehicleDetailMap.get(extId || compactNoPol(noPol)) || [];

          // Urutan prioritas untuk telemetri live: status -> trip -> per-unit detail -> item -> odo
          const liveRecords = [
            statusRec,
            tripRec,
            ...perUnitExtra,
            item,
            odoRec,
          ];
          // Urutan prioritas untuk metadata perangkat/kendaraan: per-unit detail -> item -> status -> trip -> odo
          const metaRecords = [
            ...perUnitExtra,
            item,
            statusRec,
            tripRec,
            odoRec,
          ];

          let odo = {
            km: null as number | null,
            rawOdometer: null as number | null,
            isMeterUnit: false,
          };
          for (const rec of [item, statusRec, tripRec, ...perUnitExtra, odoRec]) {
            if (!rec) continue;
            const candidate = extractOdometer(rec);
            if (candidate.km !== null) {
              if (odo.km === null || (odo.km === 0 && candidate.km > 0)) {
                odo = candidate;
              }
              if (odo.km !== null && odo.km > 0) break;
            }
          }

          let driverName = '';
          let vehicleName = '';
          for (const rec of metaRecords) {
            if (!rec) continue;
            if (!driverName) {
              const driverObj = asRecord(rec.driver);
              driverName = pickNonEmptyString(
                rec.driver_name,
                rec.driverName,
                driverObj?.fullName,
                driverObj?.full_name,
                driverObj?.name
              );
            }
            if (!vehicleName) {
              const recVeh = asRecord(rec.vehicle);
              vehicleName = pickNonEmptyString(
                rec.vehicle_name,
                rec.vehicleName,
                rec.name,
                recVeh?.name,
                itemVehicle?.name,
                rec.model,
                rec.brand
              );
            }
          }

          const imei = extractImeiFromRecords(metaRecords);
          const { acc, status: statusStr } =
            extractEngineAndStatusFromRecords(liveRecords);
          const { latitude, longitude } =
            extractCoordinatesFromRecords(liveRecords);
          const speed = extractSpeedFromRecords(liveRecords);
          const lastUpdate = extractLastUpdateFromRecords(liveRecords);
          const address = extractAddressFromRecords(liveRecords);
          const conn = extractConnectivityAndSignalFromRecords(
            liveRecords,
            statusStr
          );

          vehicles.push({
            externalId: extId,
            imei,
            noPolRaw: rawPlate,
            noPol,
            km: odo.km,
            rawOdometer: odo.rawOdometer,
            isMeterUnit: odo.isMeterUnit,
            tanggal: toJakartaDateOnly(lastUpdate, today),
            vehicleName,
            driverName,
            status: statusStr,
            acc,
            latitude,
            longitude,
            speed,
            lastUpdate,
            address,
            isOffline: conn.isOffline,
            gpsSignal: conn.gpsSignal,
            gsmSignal: conn.gsmSignal,
            satellites: conn.satellites,
            offlineSince: conn.offlineSince,
            offlineCount7d: conn.offlineCount7d,
            offlineDurationSec: conn.offlineDurationSec,
          });
        }

        res.json({
          provider: 'McEasy',
          syncedAt: new Date().toISOString(),
          totalFetched: vehicles.length,
          withCoordinates: vehicles.filter(
            (v) => v.latitude !== null && v.longitude !== null
          ).length,
          withImei: vehicles.filter((v) => Boolean(v.imei)).length,
          vehicles,
        });
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Gagal menghubungi API McEasy.';
        res.status(502).json({ error: message });
      }
    }
  );

  app.get(
    '/api/gps/mceasy/vehicle-telemetry',
    requireVerifiedUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const token = (process.env.MCEASY_API_TOKEN || '')
        .replace(/^Bearer\s+/i, '')
        .trim();
      if (!token) {
        res.status(412).json({
          error:
            'Token API McEasy belum dipasang di server (MCEASY_API_TOKEN).',
        });
        return;
      }

      let baseUrl: string;
      try {
        baseUrl = getSafeMcEasyBaseUrl();
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Konfigurasi endpoint McEasy tidak valid.',
        });
        return;
      }

      const externalId =
        typeof req.query.externalId === 'string'
          ? req.query.externalId.trim()
          : '';
      const plate =
        typeof req.query.plate === 'string' ? req.query.plate.trim() : '';

      if (!externalId && !plate) {
        res.status(400).json({
          error: 'Parameter plate atau externalId wajib diisi.',
        });
        return;
      }

      try {
        const today = todayJakartaIso();
        const useApiKey = !token.startsWith('eyJ');
        const lookupIds = [externalId, plate, compactNoPol(plate)];

        let detailPack = await fetchMcEasySingleVehicleDetail(
          baseUrl,
          token,
          false,
          lookupIds
        );
        const any2xx = Object.values(detailPack.endpointsTried).some(
          (st) => st >= 200 && st < 300
        );
        if (!any2xx && useApiKey) {
          detailPack = await fetchMcEasySingleVehicleDetail(
            baseUrl,
            token,
            true,
            lookupIds
          );
        }

        const records = [
          detailPack.statusRec,
          detailPack.tripRec,
          detailPack.engineRec,
          detailPack.detailRec,
        ].filter((r): r is Record<string, unknown> => r !== null);

        if (records.length === 0) {
          res.status(404).json({
            error:
              'Data detail kendaraan tidak ditemukan dari endpoint status/trip McEasy untuk unit ini.',
            endpointsTried: detailPack.endpointsTried,
          });
          return;
        }

        const extId =
          externalId ||
          pickNonEmptyString(
            detailPack.detailRec?.id,
            detailPack.statusRec?.vehicleId,
            detailPack.statusRec?.vehicle_id,
            detailPack.tripRec?.vehicleId
          );
        const rawPlate =
          pickNonEmptyString(
            detailPack.detailRec?.licensePlate,
            detailPack.detailRec?.license_plate,
            detailPack.statusRec?.licensePlate,
            detailPack.statusRec?.license_plate,
            detailPack.tripRec?.licensePlate,
            plate
          ) || plate;
        const noPol = normalizeNoPol(rawPlate);

        let odo = {
          km: null as number | null,
          rawOdometer: null as number | null,
          isMeterUnit: false,
        };
        for (const rec of records) {
          const candidate = extractOdometer(rec);
          if (candidate.km !== null) {
            if (odo.km === null || (odo.km === 0 && candidate.km > 0)) {
              odo = candidate;
            }
            if (odo.km !== null && odo.km > 0) break;
          }
        }

        let driverName = '';
        let vehicleName = '';
        for (const rec of records) {
          if (!driverName) {
            const driverObj = asRecord(rec.driver);
            driverName = pickNonEmptyString(
              rec.driver_name,
              rec.driverName,
              driverObj?.fullName,
              driverObj?.full_name,
              driverObj?.name
            );
          }
          if (!vehicleName) {
            const recVeh = asRecord(rec.vehicle);
            vehicleName = pickNonEmptyString(
              rec.vehicle_name,
              rec.vehicleName,
              rec.name,
              recVeh?.name,
              rec.model,
              rec.brand
            );
          }
        }

        const imei = extractImeiFromRecords(records);
        const { acc, status: statusStr } =
          extractEngineAndStatusFromRecords(records);
        const { latitude, longitude } =
          extractCoordinatesFromRecords(records);
        const speed = extractSpeedFromRecords(records);
        const lastUpdate = extractLastUpdateFromRecords(records);
        const address = extractAddressFromRecords(records);
        const conn = extractConnectivityAndSignalFromRecords(
          records,
          statusStr,
          detailPack.offlineRecs
        );

        const vehicle: NormalizedGpsOdometerItem = {
          externalId: extId,
          imei,
          noPolRaw: rawPlate,
          noPol,
          km: odo.km,
          rawOdometer: odo.rawOdometer,
          isMeterUnit: odo.isMeterUnit,
          tanggal: toJakartaDateOnly(lastUpdate, today),
          vehicleName,
          driverName,
          status: statusStr,
          acc,
          latitude,
          longitude,
          speed,
          lastUpdate,
          address,
          isOffline: conn.isOffline,
          gpsSignal: conn.gpsSignal,
          gsmSignal: conn.gsmSignal,
          satellites: conn.satellites,
          offlineSince: conn.offlineSince,
          offlineCount7d: conn.offlineCount7d,
          offlineDurationSec: conn.offlineDurationSec,
        };

        res.json({
          provider: 'McEasy',
          syncedAt: new Date().toISOString(),
          vehicle,
          endpointsTried: detailPack.endpointsTried,
        });
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Gagal menarik detail telemetri McEasy.';
        res.status(502).json({ error: message });
      }
    }
  );

  app.post(
    '/api/gps/mceasy/live-view',
    requireVerifiedUser,
    async (req: AuthenticatedRequest, res: Response) => {
      const token = (process.env.MCEASY_API_TOKEN || '')
        .replace(/^Bearer\s+/i, '')
        .trim();
      if (!token) {
        res.status(412).json({
          error:
            'Token API McEasy belum dipasang di server (MCEASY_API_TOKEN).',
        });
        return;
      }

      let baseUrl: string;
      try {
        baseUrl = getSafeMcEasyBaseUrl();
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Konfigurasi endpoint McEasy tidak valid.',
        });
        return;
      }

      const bodyObj = asRecord(req.body);
      const rawPlate = pickNonEmptyString(
        bodyObj?.plate,
        bodyObj?.licensePlate,
        Array.isArray(bodyObj?.licensePlates) ? bodyObj.licensePlates[0] : ''
      );
      if (!rawPlate) {
        res.status(400).json({
          error: 'Nomor polisi kendaraan wajib diisi untuk membuat link live tracking.',
        });
        return;
      }

      const plateCandidates = Array.from(
        new Set(
          [
            rawPlate.trim(),
            normalizeNoPol(rawPlate),
            compactNoPol(rawPlate),
          ].filter(Boolean)
        )
      );

      let useApiKey = false;
      let lastStatus = 500;
      let lastErrorText = '';
      let lastErrorCode = '';
      let lastDetailHint = '';

      const extractDetailedMcEasyError = (payload: unknown): {
        code: string;
        message: string;
        hint: string;
      } => {
        const errObj = asRecord(payload);
        const nestedErr = asRecord(errObj?.error);
        const errorsArr = Array.isArray(errObj?.errors) ? errObj.errors : [];
        const firstArrErr = asRecord(errorsArr[0]);
        const code = pickNonEmptyString(
          errObj?.code,
          errObj?.errorCode,
          errObj?.error_code,
          nestedErr?.code,
          firstArrErr?.code
        );
        const message = pickNonEmptyString(
          errObj?.message,
          nestedErr?.message,
          firstArrErr?.message,
          errObj?.detail
        );
        const hintParts: string[] = [];
        for (const item of errorsArr) {
          const r = asRecord(item);
          const m = pickNonEmptyString(r?.message, r?.detail, r?.field);
          if (m && m !== message) hintParts.push(m);
        }
        if (typeof errObj?.data === 'string' && errObj.data.trim()) {
          hintParts.push(errObj.data.trim());
        } else if (asRecord(errObj?.data)) {
          const dRec = asRecord(errObj?.data)!;
          const dm = pickNonEmptyString(dRec.message, dRec.error, dRec.detail);
          if (dm && dm !== message) hintParts.push(dm);
        }
        return {
          code,
          message,
          hint: hintParts.slice(0, 2).join('; '),
        };
      };

      try {
        const expiresAtIso = new Date(
          Date.now() + 24 * 60 * 60 * 1000
        ).toISOString();

        for (let pIdx = 0; pIdx < plateCandidates.length; pIdx++) {
          const plateCand = plateCandidates[pIdx];
          const payloadVariants: Record<string, unknown>[] =
            pIdx === 0
              ? [
                  {
                    licensePlates: [plateCand],
                    pickedColumns: [
                      'licensePlate',
                      'status',
                      'speed',
                      'address',
                      'lastUpdate',
                    ],
                  },
                  {
                    licensePlates: [plateCand],
                    pickedColumns: [
                      'license_plate',
                      'status',
                      'speed',
                      'address',
                      'last_update',
                    ],
                  },
                  {
                    licensePlates: [plateCand],
                    pickedColumns: ['licensePlate', 'status', 'speed'],
                    expiredAt: expiresAtIso,
                  },
                  { licensePlates: [plateCand], pickedColumns: [] },
                  { licensePlates: [plateCand] },
                ]
              : [
                  {
                    licensePlates: [plateCand],
                    pickedColumns: [
                      'licensePlate',
                      'status',
                      'speed',
                      'address',
                      'lastUpdate',
                    ],
                  },
                  { licensePlates: [plateCand] },
                ];

          for (let vIdx = 0; vIdx < payloadVariants.length; vIdx++) {
            const payloadBody = payloadVariants[vIdx];
            let resp = await postMcEasyJson(
              `${baseUrl}/live-data/create_temp_live_view`,
              token,
              payloadBody,
              useApiKey
            );

            if (
              resp.status === 401 &&
              !useApiKey &&
              !token.startsWith('eyJ')
            ) {
              useApiKey = true;
              resp = await postMcEasyJson(
                `${baseUrl}/live-data/create_temp_live_view`,
                token,
                payloadBody,
                true
              );
            }

            lastStatus = resp.status;
            const parsedErr = extractDetailedMcEasyError(resp.payload);
            if (parsedErr.code) lastErrorCode = parsedErr.code;
            if (parsedErr.message) lastErrorText = parsedErr.message;
            if (parsedErr.hint) lastDetailHint = parsedErr.hint;

            if (resp.status >= 200 && resp.status < 300) {
              let { url, expiresAt } = extractLiveViewUrlAndExpiry(resp.payload);

              if (!url) {
                const lookupRes = await fetchMcEasyJson(
                  `${baseUrl}/live-data/temp_live_view`,
                  token,
                  useApiKey
                );
                if (lookupRes.status >= 200 && lookupRes.status < 300) {
                  const foundFromGet = extractLiveViewUrlAndExpiry(
                    lookupRes.payload
                  );
                  url = foundFromGet.url;
                  if (!expiresAt) expiresAt = foundFromGet.expiresAt;
                }
              }

              if (!url) {
                res.status(502).json({
                  error:
                    'McEasy menyetujui permintaan live view, tetapi tautan (URL) tidak ditemukan pada respons API.',
                });
                return;
              }

              res.json({
                provider: 'McEasy',
                url,
                expiresAt: expiresAt || null,
                licensePlate: plateCand,
              });
              return;
            }

            if (lastStatus === 401 || lastStatus === 403) {
              break;
            }
          }

          if (lastStatus === 401 || lastStatus === 403) {
            break;
          }
        }

        // Cek apakah sudah ada link temp_live_view aktif pada akun McEasy untuk kendaraan ini
        if (lastStatus !== 401 && lastStatus !== 403) {
          const existingRes = await fetchMcEasyJson(
            `${baseUrl}/live-data/temp_live_view`,
            token,
            useApiKey
          );
          if (existingRes.status >= 200 && existingRes.status < 300) {
            const rawJson = JSON.stringify(existingRes.payload || '');
            const compactRaw = compactNoPol(rawPlate);
            const existingItems = extractArrayFromPayload(existingRes.payload);
            for (const item of existingItems) {
              const itemText = JSON.stringify(item || '');
              if (
                compactRaw &&
                compactNoPol(itemText).includes(compactRaw)
              ) {
                const found = extractLiveViewUrlAndExpiry(item);
                if (found.url) {
                  res.json({
                    provider: 'McEasy',
                    url: found.url,
                    expiresAt: found.expiresAt || null,
                    licensePlate: rawPlate,
                  });
                  return;
                }
              }
            }
            if (
              compactRaw &&
              compactNoPol(rawJson).includes(compactRaw)
            ) {
              const foundTop = extractLiveViewUrlAndExpiry(existingRes.payload);
              if (foundTop.url) {
                res.json({
                  provider: 'McEasy',
                  url: foundTop.url,
                  expiresAt: foundTop.expiresAt || null,
                  licensePlate: rawPlate,
                });
                return;
              }
            }
          }
        }

        if (lastStatus === 401 || lastStatus === 403) {
          res.status(lastStatus).json({
            error:
              'Token API McEasy tidak memiliki izin untuk membuat Link Live Tracking (401/403). Periksa hak akses endpoint Live Data di akun McEasy Anda.',
          });
          return;
        }

        if (lastErrorCode === 'E-LD1/CTLV1-11' || lastStatus === 404) {
          res.status(404).json({
            error: `Nomor polisi ${rawPlate} tidak ditemukan pada layanan Live View McEasy (${lastErrorCode || '404'}).`,
          });
          return;
        }

        const detailSuffix = [lastErrorCode, lastErrorText, lastDetailHint]
          .filter(Boolean)
          .join(' - ');
        res.status(lastStatus >= 400 && lastStatus < 500 ? lastStatus : 502).json({
          error: detailSuffix
            ? `Server McEasy menolak pembuatan link eksternal (${detailSuffix}). Anda tetap dapat memantau posisi & status kendaraan secara live langsung di aplikasi atau Google Maps.`
            : `Server McEasy gagal membuat Link Live Tracking (HTTP ${lastStatus}).`,
        });
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Gagal menghubungi endpoint Live View McEasy.';
        res.status(502).json({ error: message });
      }
    }
  );

  app.get(
    '/api/gps/gpsid/status',
    requireVerifiedUser,
    (_req: AuthenticatedRequest, res: Response) => {
      res.json(getGpsIdStatus());
    }
  );

  app.get(
    '/api/gps/gpsid/vehicles',
    requireVerifiedUser,
    async (_req: AuthenticatedRequest, res: Response) => {
      const diag = getGpsIdConfigDiagnostics();
      if (!diag.configured) {
        res.status(412).json({
          error:
            diag.configError ||
            'Akun GPS.id belum dipasang di server. Buka Settings -> Secrets di AI Studio lalu tambahkan GPSID_USERNAME dan GPSID_PASSWORD.',
        });
        return;
      }

      try {
        const result = await getGpsIdVehicles();
        res.json(result);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Gagal menghubungi API GPS.id.';
        res.status(502).json({ error: message });
      }
    }
  );

  // Explicit 404 untuk rute /api/* yang tidak dikenal
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('/{*path}', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server Jadwal Servis Armada MMS berjalan pada port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Gagal memulai server:', err);
  process.exit(1);
});

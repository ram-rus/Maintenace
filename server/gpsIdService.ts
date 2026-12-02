import type { URL as NodeUrl } from 'node:url';

export interface GpsIdVehicle {
  imei: string;
  device_name: string;
  plate: string;
  noPol: string;
  acc: boolean | null;
  longitude: number | null;
  latitude: number | null;
  speed: number | null;
  mileage: number | null;
  door: boolean | null;
  last_update: string;
  tanggal: string;
}

export interface GpsIdStatusSnapshot {
  provider: 'GPS.id';
  configured: boolean;
  hasCachedToken: boolean;
  tokenIssuedAt: string | null;
  tokenExpiresAt: string | null;
  needsRefreshSoon: boolean;
}

export interface GpsIdFetchResult {
  provider: 'GPS.id';
  syncedAt: string;
  tokenIssuedAt: string;
  tokenExpiresAt: string;
  totalFetched: number;
  vehicles: GpsIdVehicle[];
}

interface GpsIdTokenState {
  token: string;
  scheme: 'Bearer' | 'Raw';
  issuedAtMs: number;
  expiresAtMs: number;
}

const DEFAULT_GPSID_BASE_URL = 'https://portal.gps.id/backend/seen';
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const TOKEN_REFRESH_BUFFER_MS = 60 * 60 * 1000; // Refresh otomatis 1 jam sebelum 24 jam
const REQUEST_TIMEOUT_MS = 15000;

const DEFAULT_VEHICLE_PATH_CANDIDATES = [
  '/public/vehicle',
  '/public/vehicles',
  '/public/get_vehicle',
  '/public/get-vehicle',
  '/public/vehicle/list',
  '/public/vehicles/list',
  '/public/data',
  '/public/device',
  '/public/devices',
  '/vehicle',
  '/vehicles',
];

let cachedTokenState: GpsIdTokenState | null = null;
let inFlightLoginPromise: Promise<GpsIdTokenState> | null = null;
let resolvedVehiclePath: string | null = null;

function getCredentials(): { username: string; password: string } | null {
  const username = (
    process.env.GPSID_USERNAME ||
    process.env.GPS_ID_USERNAME ||
    ''
  ).trim();
  const password = (
    process.env.GPSID_PASSWORD ||
    process.env.GPS_ID_PASSWORD ||
    ''
  ).trim();
  if (!username || !password) return null;
  return { username, password };
}

function getSafeGpsIdBaseUrl(): string {
  const configured = (
    process.env.GPSID_API_BASE_URL ||
    process.env.GPS_ID_API_BASE_URL ||
    ''
  ).trim();
  let candidate = configured || DEFAULT_GPSID_BASE_URL;
  if (candidate && !/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate.replace(/^\/+/, '')}`;
  }
  let parsed: NodeUrl;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Konfigurasi GPSID_API_BASE_URL tidak valid.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('GPSID_API_BASE_URL wajib menggunakan HTTPS.');
  }
  const host = parsed.hostname.toLowerCase();
  const allowed = host === 'gps.id' || host.endsWith('.gps.id');
  if (!allowed) {
    throw new Error(
      'Host GPSID_API_BASE_URL tidak berada dalam daftar domain resmi gps.id.'
    );
  }
  return parsed
    .toString()
    .replace(/\/+$/, '')
    .replace(/\/public\/login$/i, '');
}

function getExplicitVehiclesUrlOrPath(baseUrl: string): string | null {
  const raw = (
    process.env.GPSID_VEHICLES_PATH ||
    process.env.GPS_ID_VEHICLES_PATH ||
    ''
  ).trim();
  if (!raw) return null;

  if (/^https?:\/\//i.test(raw)) {
    let parsed: NodeUrl;
    try {
      parsed = new URL(raw);
    } catch {
      throw new Error('Konfigurasi GPSID_VEHICLES_PATH tidak valid.');
    }
    if (parsed.protocol !== 'https:') {
      throw new Error('GPSID_VEHICLES_PATH wajib menggunakan HTTPS.');
    }
    const host = parsed.hostname.toLowerCase();
    if (host !== 'gps.id' && !host.endsWith('.gps.id')) {
      throw new Error(
        'Host GPSID_VEHICLES_PATH tidak berada dalam daftar domain resmi gps.id.'
      );
    }
    return parsed.toString().replace(/\/+$/, '');
  }

  if (raw.includes('..') || raw.includes('://')) {
    throw new Error(
      'Konfigurasi GPSID_VEHICLES_PATH harus berupa path relatif berawalan / atau URL https://portal.gps.id/...'
    );
  }
  const normalizedPath = raw.startsWith('/') ? raw : `/${raw}`;
  return `${baseUrl}${normalizedPath}`;
}

export interface GpsIdConfigDiagnostics {
  configured: boolean;
  hasUsername: boolean;
  hasPassword: boolean;
  configError: string | null;
}

export function getGpsIdConfigDiagnostics(): GpsIdConfigDiagnostics {
  const hasUsername = Boolean(
    (process.env.GPSID_USERNAME || process.env.GPS_ID_USERNAME || '').trim()
  );
  const hasPassword = Boolean(
    (process.env.GPSID_PASSWORD || process.env.GPS_ID_PASSWORD || '').trim()
  );

  let configError: string | null = null;
  if (!hasUsername && !hasPassword) {
    configError =
      'Variabel GPSID_USERNAME dan GPSID_PASSWORD belum terbaca di server. Pastikan sudah disimpan di Settings -> Secrets AI Studio, lalu muat ulang Preview (atau klik Publish ulang jika membuka link live).';
  } else if (!hasUsername) {
    configError =
      'Variabel GPSID_USERNAME belum terbaca di server. Periksa Settings -> Secrets di AI Studio.';
  } else if (!hasPassword) {
    configError =
      'Variabel GPSID_PASSWORD belum terbaca di server. Periksa Settings -> Secrets di AI Studio.';
  } else {
    try {
      const baseUrl = getSafeGpsIdBaseUrl();
      getExplicitVehiclesUrlOrPath(baseUrl);
    } catch (err) {
      configError =
        err instanceof Error
          ? err.message
          : 'Konfigurasi endpoint GPS.id tidak valid.';
    }
  }

  return {
    configured: hasUsername && hasPassword && !configError,
    hasUsername,
    hasPassword,
    configError,
  };
}

export function isGpsIdConfigured(): boolean {
  return getGpsIdConfigDiagnostics().configured;
}

export function getGpsIdStatus(): GpsIdStatusSnapshot {
  const diag = getGpsIdConfigDiagnostics();
  const now = Date.now();
  const validCache =
    cachedTokenState && cachedTokenState.expiresAtMs > now
      ? cachedTokenState
      : null;

  return {
    provider: 'GPS.id',
    configured: diag.configured,
    hasCachedToken: Boolean(validCache),
    tokenIssuedAt: validCache
      ? new Date(validCache.issuedAtMs).toISOString()
      : null,
    tokenExpiresAt: validCache
      ? new Date(validCache.expiresAtMs).toISOString()
      : null,
    needsRefreshSoon: Boolean(
      validCache && now >= validCache.expiresAtMs - TOKEN_REFRESH_BUFFER_MS
    ),
  };
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function pickNonEmptyString(...candidates: unknown[]): string {
  for (const val of candidates) {
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed) return trimmed;
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      return String(val);
    }
  }
  return '';
}

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val === 'string') {
    const cleaned = val.trim().replace(/,/g, '');
    if (!cleaned) return null;
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : null;
  }
  return null;
}

function normalizeAcc(val: unknown): boolean | null {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') {
    if (val === 1) return true;
    if (val === 0) return false;
    return null;
  }
  if (typeof val === 'string') {
    const s = val.trim().toLowerCase();
    if (['1', 'true', 'on', 'acc on', 'nyala', 'active'].includes(s)) {
      return true;
    }
    if (['0', 'false', 'off', 'acc off', 'mati', 'inactive'].includes(s)) {
      return false;
    }
  }
  return null;
}

function normalizeDoor(val: unknown): boolean | null {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') {
    if (val === 1) return true;
    if (val === 0) return false;
    return null;
  }
  if (typeof val === 'string') {
    const s = val.trim().toLowerCase();
    if (['1', 'true', 'open', 'opened', 'terbuka', 'buka'].includes(s)) {
      return true;
    }
    if (
      ['0', 'false', 'close', 'closed', 'tertutup', 'tutup'].includes(s)
    ) {
      return false;
    }
  }
  return null;
}

function normalizeNoPol(raw: unknown): string {
  return String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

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

function parseJwtExpiryMs(token: string): number | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = Buffer.from(base64, 'base64').toString('utf8');
    const parsed = JSON.parse(json) as { exp?: unknown };
    if (typeof parsed.exp === 'number' && Number.isFinite(parsed.exp)) {
      return parsed.exp * 1000;
    }
    return null;
  } catch {
    return null;
  }
}

function extractTokenFromLoginPayload(payload: unknown): {
  token: string;
  expiresInSec: number | null;
} | null {
  const root = asRecord(payload);
  if (!root) return null;
  const data = asRecord(root.data);
  const messageObj = asRecord(root.message);
  const messageData = asRecord(messageObj?.data);
  const result = asRecord(root.result);
  const resultData = asRecord(result?.data);
  const user =
    asRecord(root.user) ||
    asRecord(data?.user) ||
    asRecord(messageData?.user);

  const token = pickNonEmptyString(
    root.token,
    root.access_token,
    root.accessToken,
    root.jwt,
    data?.token,
    data?.access_token,
    data?.accessToken,
    data?.jwt,
    messageObj?.token,
    messageObj?.access_token,
    messageData?.token,
    messageData?.access_token,
    messageData?.accessToken,
    messageData?.jwt,
    result?.token,
    result?.access_token,
    resultData?.token,
    resultData?.access_token,
    user?.token
  );
  if (!token) return null;

  const expiresInSec = toFiniteNumber(
    root.expires_in ??
      root.expiresIn ??
      data?.expires_in ??
      data?.expiresIn ??
      messageObj?.expires_in ??
      messageData?.expires_in ??
      messageData?.expiresIn ??
      result?.expires_in
  );

  return { token, expiresInSec };
}

async function loginToGpsId(): Promise<GpsIdTokenState> {
  const creds = getCredentials();
  if (!creds) {
    throw new Error(
      'Kredensial GPS.id belum diatur di server. Tambahkan GPSID_USERNAME dan GPSID_PASSWORD di Settings -> Secrets AI Studio.'
    );
  }

  const baseUrl = getSafeGpsIdBaseUrl();
  const loginUrl = `${baseUrl}/public/login`;

  const res = await fetch(loginUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      username: creds.username,
      password: creds.password,
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  const text = await res.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = { message: text.slice(0, 200) };
  }

  if (!res.ok) {
    const errRec = asRecord(payload);
    const errMsg = pickNonEmptyString(
      errRec?.message,
      errRec?.error,
      `HTTP ${res.status}`
    );
    throw new Error(`Login ke API GPS.id gagal: ${errMsg}`);
  }

  const extracted = extractTokenFromLoginPayload(payload);
  if (!extracted) {
    throw new Error(
      'Login ke GPS.id berhasil namun token tidak ditemukan pada respons server.'
    );
  }

  const issuedAtMs = Date.now();
  let expiresAtMs = issuedAtMs + TOKEN_TTL_MS;
  if (extracted.expiresInSec && extracted.expiresInSec > 60) {
    expiresAtMs = Math.min(expiresAtMs, issuedAtMs + extracted.expiresInSec * 1000);
  }
  const jwtExp = parseJwtExpiryMs(extracted.token);
  if (jwtExp && jwtExp > issuedAtMs) {
    expiresAtMs = Math.min(expiresAtMs, jwtExp);
  }

  const nextState: GpsIdTokenState = {
    token: extracted.token,
    scheme: 'Bearer',
    issuedAtMs,
    expiresAtMs,
  };
  cachedTokenState = nextState;
  return nextState;
}

async function getValidToken(forceRefresh = false): Promise<GpsIdTokenState> {
  const now = Date.now();
  if (
    !forceRefresh &&
    cachedTokenState &&
    now < cachedTokenState.expiresAtMs - TOKEN_REFRESH_BUFFER_MS
  ) {
    return cachedTokenState;
  }

  if (inFlightLoginPromise) {
    return inFlightLoginPromise;
  }

  inFlightLoginPromise = loginToGpsId().finally(() => {
    inFlightLoginPromise = null;
  });

  return inFlightLoginPromise;
}

function isTokenExpiredResponse(status: number, payload: unknown): boolean {
  if (status === 401 || status === 403) return true;
  const obj = asRecord(payload);
  if (!obj) return false;
  const msg = pickNonEmptyString(
    obj.message,
    obj.error,
    obj.status_message,
    asRecord(obj.meta)?.message
  ).toLowerCase();
  if (!msg) return false;
  return (
    msg.includes('expired') ||
    msg.includes('token') ||
    msg.includes('unauthorized') ||
    msg.includes('unauthenticated') ||
    msg.includes('kadaluarsa')
  );
}

function extractVehicleArray(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  const obj = asRecord(payload);
  if (!obj) return [];

  const keys = [
    'data',
    'vehicles',
    'vehicle',
    'devices',
    'device',
    'items',
    'results',
    'rows',
    'list',
  ];

  const containers: Array<Record<string, unknown> | null> = [
    obj,
    asRecord(obj.data),
    asRecord(obj.message),
    asRecord(asRecord(obj.message)?.data),
    asRecord(obj.result),
    asRecord(asRecord(obj.result)?.data),
  ];

  for (const box of containers) {
    if (!box) continue;
    for (const key of keys) {
      if (Array.isArray(box[key])) return box[key] as unknown[];
    }
    for (const val of Object.values(box)) {
      if (Array.isArray(val) && val.length > 0 && asRecord(val[0])) {
        return val;
      }
    }
  }
  return [];
}

function mapRawGpsIdVehicle(
  raw: Record<string, unknown>,
  today: string
): GpsIdVehicle {
  const pos =
    asRecord(raw.position) ||
    asRecord(raw.location) ||
    asRecord(raw.gps) ||
    asRecord(raw.telemetry);
  const device = asRecord(raw.device);

  const imei = pickNonEmptyString(
    raw.imei,
    raw.device_imei,
    raw.imei_no,
    device?.imei
  );
  const device_name = pickNonEmptyString(
    raw.device_name,
    raw.deviceName,
    raw.name,
    raw.vehicle_name,
    device?.name
  );
  const plate = pickNonEmptyString(
    raw.plate,
    raw.license_plate,
    raw.plate_number,
    raw.number_plate,
    raw.nopol,
    raw.no_pol,
    raw.vehicle_no,
    device_name
  );
  const noPol = normalizeNoPol(plate);

  const accRaw = raw.acc ?? raw.acc_status ?? raw.ignition ?? pos?.acc;
  const doorRaw = raw.door ?? raw.door_status ?? pos?.door;

  const longitude = toFiniteNumber(
    raw.longitude ?? raw.lng ?? raw.lon ?? pos?.longitude ?? pos?.lng
  );
  const latitude = toFiniteNumber(
    raw.latitude ?? raw.lat ?? pos?.latitude ?? pos?.lat
  );
  const speed = toFiniteNumber(raw.speed ?? raw.spd ?? pos?.speed);

  const mileageUnitRaw = pickNonEmptyString(
    raw.mileage_unit,
    raw.mileageUnit,
    raw.odometer_unit,
    raw.odometerUnit,
    pos?.mileage_unit,
    pos?.odometer_unit
  ).toLowerCase();
  const explicitMeterUnit =
    mileageUnitRaw === 'm' ||
    mileageUnitRaw === 'meter' ||
    mileageUnitRaw === 'meters';

  let mileage = toFiniteNumber(
    raw.mileage ??
      raw.odometer ??
      raw.odometer_km ??
      raw.total_distance ??
      pos?.mileage ??
      pos?.odometer
  );
  if (mileage !== null) {
    mileage =
      explicitMeterUnit || mileage >= 5_000_000
        ? Math.round(mileage / 1000)
        : Math.round(mileage);
  } else {
    const mileageMeters = toFiniteNumber(
      raw.mileage_meters ?? raw.odometer_meters ?? pos?.odometer_meters
    );
    if (mileageMeters !== null) {
      mileage = Math.round(mileageMeters / 1000);
    }
  }

  const lastUpdateRaw =
    raw.last_update ??
    raw.lastUpdate ??
    raw.gps_time ??
    raw.updated_at ??
    raw.device_time ??
    raw.server_time ??
    pos?.last_update ??
    pos?.timestamp;

  const last_update = pickNonEmptyString(lastUpdateRaw);

  return {
    imei,
    device_name,
    plate,
    noPol,
    acc: normalizeAcc(accRaw),
    longitude,
    latitude,
    speed: speed !== null ? Math.round(speed) : null,
    mileage,
    door: normalizeDoor(doorRaw),
    last_update,
    tanggal: toJakartaDateOnly(lastUpdateRaw, today),
  };
}

async function fetchVehicleEndpoint(
  url: string,
  tokenState: GpsIdTokenState
): Promise<{ status: number; payload: unknown }> {
  const authValue =
    tokenState.scheme === 'Bearer'
      ? `Bearer ${tokenState.token}`
      : tokenState.token;

  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: authValue,
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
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

export async function getGpsIdVehicles(): Promise<GpsIdFetchResult> {
  const baseUrl = getSafeGpsIdBaseUrl();
  const explicitTarget = getExplicitVehiclesUrlOrPath(baseUrl);
  const candidates = explicitTarget
    ? [explicitTarget]
    : resolvedVehiclePath
      ? [
          `${baseUrl}${resolvedVehiclePath}`,
          ...DEFAULT_VEHICLE_PATH_CANDIDATES.filter(
            (p) => p !== resolvedVehiclePath
          ).map((p) => `${baseUrl}${p}`),
        ]
      : DEFAULT_VEHICLE_PATH_CANDIDATES.map((p) => `${baseUrl}${p}`);

  let tokenState = await getValidToken(false);
  let lastErrorMsg = 'Endpoint Get Vehicle GPS.id tidak ditemukan.';

  for (const url of candidates) {
    let result = await fetchVehicleEndpoint(url, tokenState);

    // Jika token ditolak sebagai Bearer pada percobaan pertama, coba Raw Authorization
    if (
      (result.status === 401 || result.status === 403) &&
      tokenState.scheme === 'Bearer'
    ) {
      const rawAttempt = await fetchVehicleEndpoint(url, {
        ...tokenState,
        scheme: 'Raw',
      });
      if (rawAttempt.status >= 200 && rawAttempt.status < 300) {
        tokenState.scheme = 'Raw';
        if (cachedTokenState) cachedTokenState.scheme = 'Raw';
        result = rawAttempt;
      }
    }

    // Jika kena error token expired -> refresh otomatis dan ulangi permintaan sekali
    if (isTokenExpiredResponse(result.status, result.payload)) {
      tokenState = await getValidToken(true);
      result = await fetchVehicleEndpoint(url, tokenState);
    }

    if ((result.status === 404 || result.status === 405) && !explicitTarget) {
      lastErrorMsg = `Endpoint ${url.replace(baseUrl, '')} mengembalikan HTTP ${result.status}.`;
      continue;
    }

    if (result.status === 401 || result.status === 403) {
      throw new Error(
        'Token GPS.id ditolak atau kedaluwarsa setelah refresh otomatis. Periksa GPSID_USERNAME dan GPSID_PASSWORD di Secrets.'
      );
    }

    if (result.status < 200 || result.status >= 300) {
      const errObj = asRecord(result.payload);
      const detail = pickNonEmptyString(
        errObj?.message,
        errObj?.error,
        `HTTP ${result.status}`
      );
      throw new Error(`Gagal mengambil data kendaraan GPS.id: ${detail}`);
    }

    if (!explicitTarget && url.startsWith(baseUrl)) {
      resolvedVehiclePath = url.slice(baseUrl.length);
    }
    const rawItems = extractVehicleArray(result.payload);
    const today = todayJakartaIso();
    const vehicles: GpsIdVehicle[] = [];
    for (const item of rawItems) {
      const rec = asRecord(item);
      if (!rec) continue;
      vehicles.push(mapRawGpsIdVehicle(rec, today));
    }

    return {
      provider: 'GPS.id',
      syncedAt: new Date().toISOString(),
      tokenIssuedAt: new Date(tokenState.issuedAtMs).toISOString(),
      tokenExpiresAt: new Date(tokenState.expiresAtMs).toISOString(),
      totalFetched: vehicles.length,
      vehicles,
    };
  }

  throw new Error(
    `${lastErrorMsg} Atur GPSID_VEHICLES_PATH di Secrets jika portal GPS.id memakai path khusus.`
  );
}

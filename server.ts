import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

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
  noPolRaw: string;
  noPol: string;
  km: number | null;
  rawOdometer: number | null;
  isMeterUnit: boolean;
  tanggal: string;
  vehicleName: string;
  driverName: string;
  status: string;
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

function toFiniteNonNegNumber(val: unknown): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) && val >= 0 ? val : null;
  }
  if (typeof val === 'string') {
    const cleaned = val.trim().replace(/,/g, '');
    if (!cleaned) return null;
    const n = Number(cleaned);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  return null;
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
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
  }

  for (const val of Object.values(obj)) {
    if (Array.isArray(val) && val.length > 0 && asRecord(val[0])) {
      return val;
    }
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

  for (const box of containers) {
    if (!box) continue;
    for (const key of kmKeys) {
      const n = toFiniteNonNegNumber(box[key]);
      if (n !== null) {
        return {
          km: Math.round(n),
          rawOdometer: n,
          isMeterUnit: false,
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

  for (let page = 1; page <= MAX_PAGES; page++) {
    const url = `${baseUrl}${endpointPath}?page=${page}&limit=${LIMIT}`;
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
          rec.license_plate ??
          vehObj?.id ??
          vehObj?.license_plate ??
          ''
      ).trim();
      if (sig && seenSignatures.has(sig)) continue;
      if (sig) seenSignatures.add(sig);
      collected.push(rec);
      addedThisPage++;
    }
    if (addedThisPage === 0) break;

    const totalPages = extractTotalPages(result.payload);
    if (totalPages !== null) {
      if (page >= totalPages) break;
    } else if (rawItems.length < 10) {
      break;
    }
  }

  return { items: collected, usedApiKeyFallback: activeApiKeyMode };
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
            }
          } catch {
            // Abaikan jika endpoint statuses tidak aktif
          }
        }

        // Jika masih ada kendaraan yang belum memiliki nilai odometer, cek /vehicles/statuses, /trips/last, dan /odometers
        const statusById = new Map<string, Record<string, unknown>>();
        const statusByPlate = new Map<string, Record<string, unknown>>();
        const allHaveOdo =
          vehiclesRes.items.length > 0 &&
          vehiclesRes.items.every((item) => extractOdometer(item).km !== null);

        if (!allHaveOdo && vehiclesRes.items.length > 0) {
          for (const extraPath of [
            '/vehicles/statuses',
            '/trips/last',
            '/odometers',
          ]) {
            try {
              const extraRes = await fetchAllMcEasyPaginated(
                baseUrl,
                extraPath,
                token,
                vehiclesRes.usedApiKeyFallback
              );
              let foundOdoInExtra = false;
              for (const st of extraRes.items) {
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
                const stHasOdo = extractOdometer(st).km !== null;
                if (stHasOdo) foundOdoInExtra = true;
                if (idKey && (!statusById.has(idKey) || stHasOdo)) {
                  statusById.set(idKey, st);
                }
                if (plateKey && (!statusByPlate.has(plateKey) || stHasOdo)) {
                  statusByPlate.set(plateKey, st);
                }
              }
              if (foundOdoInExtra) break;
            } catch {
              // Abaikan jika endpoint tambahan tidak aktif di akun McEasy
            }
          }
        }

        const vehicles: NormalizedGpsOdometerItem[] = [];
        for (const item of vehiclesRes.items) {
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
          const noPol = normalizeNoPol(rawPlate);
          if (!noPol) continue;

          const extraStatus =
            (extId ? statusById.get(extId) : undefined) ||
            statusByPlate.get(compactNoPol(noPol));
          const mergedRec: Record<string, unknown> = extraStatus
            ? extractOdometer(item).km !== null
              ? { ...extraStatus, ...item }
              : { ...item, ...extraStatus }
            : item;

          const odo = extractOdometer(mergedRec);
          const driverObj = asRecord(mergedRec.driver);
          const driverName = pickNonEmptyString(
            mergedRec.driver_name,
            mergedRec.driverName,
            driverObj?.name
          );
          const vehicleName = pickNonEmptyString(
            mergedRec.vehicle_name,
            mergedRec.vehicleName,
            mergedRec.name,
            itemVehicle?.name,
            mergedRec.model,
            mergedRec.brand
          );
          const statusObj = asRecord(mergedRec.status);
          const statusStr = pickNonEmptyString(
            typeof mergedRec.status === 'string' ? mergedRec.status : '',
            mergedRec.engine_status,
            statusObj?.name
          );

          const updatedRaw =
            mergedRec.last_update ??
            mergedRec.lastUpdate ??
            mergedRec.updated_at ??
            mergedRec.updatedAt ??
            mergedRec.gps_time ??
            asRecord(mergedRec.telemetry)?.timestamp ??
            asRecord(mergedRec.last_status)?.updated_at;

          vehicles.push({
            externalId: extId,
            noPolRaw: rawPlate,
            noPol,
            km: odo.km,
            rawOdometer: odo.rawOdometer,
            isMeterUnit: odo.isMeterUnit,
            tanggal: toJakartaDateOnly(updatedRaw, today),
            vehicleName,
            driverName,
            status: statusStr,
          });
        }

        res.json({
          provider: 'McEasy',
          syncedAt: new Date().toISOString(),
          totalFetched: vehicles.length,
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

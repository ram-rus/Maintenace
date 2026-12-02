export interface GpsIdVehicleRecord {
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

export interface GpsIdStatusResponse {
  provider: 'GPS.id';
  configured: boolean;
  hasCachedToken: boolean;
  tokenIssuedAt: string | null;
  tokenExpiresAt: string | null;
  needsRefreshSoon: boolean;
}

export interface GpsIdVehiclesResponse {
  provider: 'GPS.id';
  syncedAt: string;
  tokenIssuedAt: string | null;
  tokenExpiresAt: string | null;
  totalFetched: number;
  vehicles: GpsIdVehicleRecord[];
}

export async function fetchGpsIdStatus(
  idToken: string
): Promise<GpsIdStatusResponse> {
  const res = await fetch('/api/gps/gpsid/status', {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
  });

  const data = (await res.json().catch(() => null)) as
    | (GpsIdStatusResponse & { error?: string })
    | null;

  if (!res.ok || !data) {
    throw new Error(data?.error || 'Gagal memeriksa status koneksi GPS.id.');
  }
  return data;
}

export async function fetchGpsIdVehicles(
  idToken: string
): Promise<GpsIdVehiclesResponse> {
  const res = await fetch('/api/gps/gpsid/vehicles', {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
  });

  const data = (await res.json().catch(() => null)) as
    | (GpsIdVehiclesResponse & { error?: string })
    | null;

  if (!res.ok || !data) {
    const err = new Error(
      data?.error || 'Gagal mengambil data kendaraan dari API GPS.id.'
    ) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data;
}

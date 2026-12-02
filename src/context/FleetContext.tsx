import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  FIRST_ADMIN_EMAIL,
  OperationType,
  auth,
  db,
  getFriendlyFirestoreErrorMessage,
  handleFirestoreError,
  signInWithGooglePopup,
  signOutFirebase,
  testConnection,
} from '../firebase';
import {
  AuditAction,
  AuditLog,
  AuthorizedUser,
  FILTER_SOLAR_OPTIONS,
  FilterSolarItem,
  FleetSettings,
  FleetUnit,
  ItemDitambahkan,
  JenisKegiatan,
  KondisiTemuan,
  OdometerLog,
  OdometerSumber,
  ServiceLog,
  ServiceType,
  UserRole,
} from '../types/fleet';
import {
  DEFAULT_CORE_SERVICE_TYPES,
  DEFAULT_FLEET_SETTINGS,
  getLatestOdometerForUnit,
  makeSafeId,
  makeUnitIdFromNoPol,
  normalizeNoPol,
  todayIso,
} from '../utils/statusEngine';
import { buildSampleDataset } from '../utils/sampleData';
import {
  ParsedImportMasterCoolantRow,
  ParsedImportServiceLogRow,
  ParsedImportSettingsRow,
  ParsedImportUnitRow,
  fetchAttachedRunningDataset,
} from '../utils/excelImport';
import {
  GpsIdVehicleRecord,
  fetchGpsIdStatus,
  fetchGpsIdVehicles,
} from '../services/gpsIdService';

const STORAGE_KEYS = {
  units: 'mms_fleet_v1_units',
  serviceTypes: 'mms_fleet_v1_service_types',
  serviceLogs: 'mms_fleet_v1_service_logs',
  odometerLogs: 'mms_fleet_v1_odometer_logs',
  settings: 'mms_fleet_v1_settings',
  auditLogs: 'mms_fleet_v1_audit_logs',
  runningSeeded: 'mms_fleet_v1_running_csv_seeded',
  masterCoolenSeeded: 'mms_fleet_v2_master_coolen_seeded',
};

function stripUndefined<T extends object>(obj: T): T {
  const clean: Record<string, unknown> = {};
  Object.entries(obj).forEach(([k, v]) => {
    if (v !== undefined) {
      clean[k] = v;
    }
  });
  return clean as T;
}

function sanitizeFilterSolarList(
  raw: FilterSolarItem[] | null | undefined
): FilterSolarItem[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const unique = FILTER_SOLAR_OPTIONS.filter((opt) => raw.includes(opt));
  return unique.length > 0 ? unique : null;
}

function sanitizeFilterOliInterval(
  raw: number | null | undefined
): 1 | 2 | null {
  if (raw === 1) return 1;
  if (raw === 2) return 2;
  return null;
}

function sanitizeKondisiTemuan(
  raw: KondisiTemuan | null | undefined
): KondisiTemuan | null {
  if (raw === 'Baik' || raw === 'Mulai Kotor' || raw === 'Harus Ganti') {
    return raw;
  }
  return null;
}

function createInitialServiceTypes(): ServiceType[] {
  const now = new Date().toISOString();
  return DEFAULT_CORE_SERVICE_TYPES.map((st) => ({
    ...st,
    createdAt: now,
    updatedAt: now,
  }));
}

function writeLocalJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Abaikan jika kuota localStorage penuh
  }
}

const SAMPLE_NO_POLS = new Set([
  'B 9101 MMS',
  'B 9204 MMS',
  'B 9318 MMS',
  'B 9440 MMS',
  'B 9512 MMS',
  'B 9625 MMS',
  'B 9733 MMS',
  'B 9844 MMS',
]);

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function makeDeterministicImportLogId(
  unitId: string,
  serviceTypeId: string,
  tanggal: string,
  kegiatan: string,
  idx: number
): string {
  const raw = `${unitId}_${serviceTypeId}_${tanggal}_${kegiatan}_${idx}`;
  return `imp_${raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 110)}`;
}

function makeDeterministicOdoId(
  unitId: string,
  tanggal: string,
  km: number
): string {
  const raw = `odo_${unitId}_${tanggal}_${Math.round(km)}`;
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

function sameCustomIntervalMap(
  a: FleetUnit['customIntervals'],
  b: FleetUnit['customIntervals']
): boolean {
  const keysA = Object.keys(a || {});
  const keysB = Object.keys(b || {});
  if (keysA.length !== keysB.length) return false;
  return keysA.every(
    (k) =>
      (a?.[k]?.intervalKm ?? null) === (b?.[k]?.intervalKm ?? null) &&
      (a?.[k]?.intervalBulan ?? null) === (b?.[k]?.intervalBulan ?? null)
  );
}

function unitNeedsFirestoreWrite(
  prev: FleetUnit | undefined,
  next: FleetUnit
): boolean {
  if (!prev || prev.isDeleted) return true;
  return (
    prev.noPol !== next.noPol ||
    (prev.sopir || '') !== (next.sopir || '') ||
    prev.tipe !== next.tipe ||
    (prev.merkType || '') !== (next.merkType || '') ||
    (prev.tahun ?? null) !== (next.tahun ?? null) ||
    prev.jenisCairan !== next.jenisCairan ||
    (prev.bilasRadiatorIntervalBulan ?? null) !==
      (next.bilasRadiatorIntervalBulan ?? null) ||
    (prev.bilasRadiatorTerakhir ?? null) !==
      (next.bilasRadiatorTerakhir ?? null) ||
    !sameCustomIntervalMap(prev.customIntervals, next.customIntervals) ||
    (prev.rata2KmPerHari ?? null) !== (next.rata2KmPerHari ?? null) ||
    (prev.currentKm ?? null) !== (next.currentKm ?? null) ||
    (prev.currentKmDate ?? null) !== (next.currentKmDate ?? null)
  );
}

export interface BuildRunningDatasetOptions {
  allExistingUnitsById?: Map<string, FleetUnit>;
  allExistingLogsById?: Map<string, ServiceLog>;
  allExistingOdoById?: Map<string, OdometerLog>;
  reconcileOnly?: boolean;
}

export interface Stage1LocalRecoveryStats {
  units: number;
  logs: number;
  odometerLogs: number;
  hasRecoverableData: boolean;
}

function buildEntitiesFromRunningDataset(
  masterRows: ParsedImportMasterCoolantRow[],
  settingsRows: ParsedImportSettingsRow[],
  historyRows: ParsedImportServiceLogRow[],
  existingUnits: FleetUnit[],
  existingServiceTypes: ServiceType[],
  existingLogs: ServiceLog[],
  existingOdometerLogs: OdometerLog[],
  existingCustomUnitTypes: Record<string, boolean> | undefined,
  actorEmail: string,
  options?: BuildRunningDatasetOptions
): {
  nextUnits: FleetUnit[];
  nextLogs: ServiceLog[];
  nextOdometerLogs: OdometerLog[];
  nextCustomUnitTypes: Record<string, boolean>;
  upsertedUnits: FleetUnit[];
  upsertedServiceLogs: ServiceLog[];
  insertedOdometerLogs: OdometerLog[];
} {
  const now = new Date().toISOString();
  const reconcileOnly = options?.reconcileOnly === true;
  const allUnitsById = options?.allExistingUnitsById;
  const allLogsById = options?.allExistingLogsById;
  const allOdoById = options?.allExistingOdoById;

  const initialUnitByNoPol = new Map<string, FleetUnit>(
    existingUnits.map((u) => [u.noPol, u])
  );
  const unitMap = new Map<string, FleetUnit>(
    existingUnits.map((u) => [u.noPol, u])
  );

  // Cari serviceType Coolant
  const coolantType =
    existingServiceTypes.find(
      (s) => s.slug === 'coolant' || s.nama.toLowerCase() === 'coolant'
    ) || existingServiceTypes[0];

  const upsertedUnitIds = new Set<string>();
  const nextCustomUnitTypes: Record<string, boolean> = {
    ...(existingCustomUnitTypes || {}),
  };

  // Kumpulan log yang sengaja pernah dihapus (soft-delete) agar auto-reconcile tidak memunculkannya kembali
  const deletedLogSigSet = new Set<string>();
  if (allLogsById) {
    allLogsById.forEach((l) => {
      if (l.isDeleted) {
        deletedLogSigSet.add(
          `${l.unitId}|${l.serviceTypeId}|${l.tanggal}|${l.jenisKegiatan}`
        );
      }
    });
  }

  // 1. Terapkan pengaturan per unit (CSV 02 - hanya saat bukan mode auto-reconcile jika masterRows sudah lengkap)
  if (!reconcileOnly || masterRows.length === 0) {
    for (const row of settingsRows) {
      if (row.error) continue;
      const noPol = normalizeNoPol(row.noPol);
      const existing = unitMap.get(noPol);
      const unitId = existing?.id || makeUnitIdFromNoPol(noPol);
      const metaUnit = allUnitsById?.get(unitId);

      const customIntervals = { ...(existing?.customIntervals || {}) };
      if (row.jenisCairan === 'Coolant' && coolantType) {
        if (row.intervalKm !== null || row.intervalBulan !== null) {
          customIntervals[coolantType.id] = {
            intervalKm: row.intervalKm,
            intervalBulan: row.intervalBulan,
          };
        }
      }

      const updated: FleetUnit = {
        id: unitId,
        noPol,
        sopir: existing?.sopir ?? metaUnit?.sopir ?? '',
        tipe: existing?.tipe ?? metaUnit?.tipe ?? 'BELUM DIISI',
        merkType: existing?.merkType ?? metaUnit?.merkType ?? '',
        tahun: existing?.tahun ?? metaUnit?.tahun ?? null,
        aktif: existing?.aktif ?? metaUnit?.aktif ?? true,
        odometerBerfungsi:
          existing?.odometerBerfungsi ?? metaUnit?.odometerBerfungsi ?? true,
        jenisCairan: row.jenisCairan,
        bilasRadiatorIntervalBulan:
          row.jenisCairan === 'Air Biasa'
            ? row.intervalBulan ?? existing?.bilasRadiatorIntervalBulan ?? 6
            : existing?.bilasRadiatorIntervalBulan ?? null,
        bilasRadiatorTerakhir: existing?.bilasRadiatorTerakhir ?? null,
        customIntervals,
        rata2KmPerHari: row.rata2KmPerHari ?? existing?.rata2KmPerHari ?? null,
        currentKm: existing?.currentKm ?? null,
        currentKmDate: existing?.currentKmDate ?? null,
        isDeleted: false,
        deletedAt: null,
        deletedBy: null,
        createdAt: existing?.createdAt || metaUnit?.createdAt || now,
        createdBy: existing?.createdBy || metaUnit?.createdBy || actorEmail,
        updatedAt: now,
        updatedBy: actorEmail,
      };

      unitMap.set(noPol, updated);
      if (unitNeedsFirestoreWrite(initialUnitByNoPol.get(noPol), updated)) {
        upsertedUnitIds.add(updated.id);
      }
    }
  }

  // 2. Terapkan data lengkap master & jadwal coolant berjalan (data_coolen_*.csv)
  for (const row of masterRows) {
    if (row.error) continue;
    const noPol = normalizeNoPol(row.noPol);
    const existing = unitMap.get(noPol);
    const unitId = existing?.id || makeUnitIdFromNoPol(noPol);
    const metaUnit = allUnitsById?.get(unitId);

    // Saat auto-reconcile, hormati unit yang sengaja di-soft-delete kecuali database memang kosong
    if (reconcileOnly && !existing && metaUnit?.isDeleted) {
      continue;
    }

    const tipeNorm =
      row.tipe && row.tipe !== 'BELUM DIISI'
        ? row.tipe.toUpperCase().replace(/\s+/g, ' ').trim().slice(0, 40)
        : existing?.tipe ?? 'BELUM DIISI';

    if (tipeNorm !== 'BELUM DIISI') {
      nextCustomUnitTypes[tipeNorm] = true;
    }

    const customIntervals = { ...(existing?.customIntervals || {}) };
    if (row.jenisCairan === 'Coolant' && coolantType) {
      const prevOv = customIntervals[coolantType.id];
      const shouldSetInterval =
        !reconcileOnly ||
        !existing ||
        existing.tipe === 'BELUM DIISI' ||
        !prevOv ||
        (prevOv.intervalKm === null && prevOv.intervalBulan === null) ||
        // Perbaiki nilai interval lama dari CSV 02 yang belum tersinkron dengan data_coolen
        (noPol === 'B 9727 FEV' && prevOv.intervalBulan === 22) ||
        (noPol === 'B 9735 FEV' && prevOv.intervalBulan === 18) ||
        (noPol === 'B 9736 FEV' && prevOv.intervalBulan === 22);

      if (shouldSetInterval) {
        if (row.intervalKm !== null || row.intervalBulan !== null) {
          customIntervals[coolantType.id] = {
            intervalKm: row.intervalKm,
            intervalBulan: row.intervalBulan,
          };
        } else if (!reconcileOnly) {
          delete customIntervals[coolantType.id];
        }
      }
    } else if (row.jenisCairan === 'Air Biasa' && coolantType && !reconcileOnly) {
      delete customIntervals[coolantType.id];
    }

    let nextCurrentKm = existing?.currentKm ?? null;
    let nextCurrentKmDate = existing?.currentKmDate ?? null;
    if (row.kmSaatIni !== null) {
      const odoDate = row.tglUpdateKm || row.tglGantiTerakhir || todayIso();
      if (
        nextCurrentKm === null ||
        !nextCurrentKmDate ||
        odoDate >= nextCurrentKmDate
      ) {
        nextCurrentKm = row.kmSaatIni;
        nextCurrentKmDate = odoDate;
      }
    }

    let nextBilasTerakhir = existing?.bilasRadiatorTerakhir ?? null;
    if (row.jenisCairan === 'Air Biasa') {
      if (!reconcileOnly && row.tglGantiTerakhir) {
        nextBilasTerakhir = row.tglGantiTerakhir;
      } else if (
        row.tglGantiTerakhir &&
        (!nextBilasTerakhir || row.tglGantiTerakhir > nextBilasTerakhir)
      ) {
        nextBilasTerakhir = row.tglGantiTerakhir;
      }
    } else if (!reconcileOnly) {
      nextBilasTerakhir = null;
    }

    let nextBilasInterval: number | null = null;
    if (row.jenisCairan === 'Air Biasa') {
      if (!reconcileOnly || !existing || existing.tipe === 'BELUM DIISI') {
        nextBilasInterval =
          row.intervalBulan ?? existing?.bilasRadiatorIntervalBulan ?? 6;
      } else {
        // Perbaiki interval 12 bulan lama dari CSV 02 agar cocok dengan data_coolen (6 bulan)
        nextBilasInterval =
          existing.bilasRadiatorIntervalBulan === null ||
          existing.bilasRadiatorIntervalBulan === undefined ||
          existing.bilasRadiatorIntervalBulan === 12
            ? row.intervalBulan ?? 6
            : existing.bilasRadiatorIntervalBulan;
      }
    }

    const updated: FleetUnit = {
      id: unitId,
      noPol,
      sopir: (reconcileOnly && existing?.sopir
        ? existing.sopir
        : row.sopir || existing?.sopir || ''
      ).slice(0, 120),
      tipe:
        reconcileOnly && existing && existing.tipe !== 'BELUM DIISI'
          ? existing.tipe
          : tipeNorm,
      merkType: (reconcileOnly && existing?.merkType
        ? existing.merkType
        : row.merkType || existing?.merkType || ''
      ).slice(0, 120),
      tahun:
        reconcileOnly && existing?.tahun !== null && existing?.tahun !== undefined
          ? existing.tahun
          : row.tahun ?? existing?.tahun ?? null,
      aktif: existing?.aktif ?? true,
      odometerBerfungsi: existing?.odometerBerfungsi ?? true,
      jenisCairan:
        reconcileOnly && existing && existing.tipe !== 'BELUM DIISI'
          ? existing.jenisCairan
          : row.jenisCairan,
      bilasRadiatorIntervalBulan:
        (reconcileOnly && existing && existing.tipe !== 'BELUM DIISI'
          ? existing.jenisCairan
          : row.jenisCairan) === 'Air Biasa'
          ? nextBilasInterval
          : null,
      bilasRadiatorTerakhir: nextBilasTerakhir,
      customIntervals,
      rata2KmPerHari: reconcileOnly
        ? existing?.rata2KmPerHari ?? row.rata2KmPerHari ?? null
        : row.rata2KmPerHari ?? existing?.rata2KmPerHari ?? null,
      currentKm: nextCurrentKm,
      currentKmDate: nextCurrentKmDate,
      isDeleted: false,
      deletedAt: null,
      deletedBy: null,
      createdAt: existing?.createdAt || metaUnit?.createdAt || now,
      createdBy: existing?.createdBy || metaUnit?.createdBy || actorEmail,
      updatedAt: now,
      updatedBy: actorEmail,
    };

    unitMap.set(noPol, updated);
    if (unitNeedsFirestoreWrite(initialUnitByNoPol.get(noPol), updated)) {
      upsertedUnitIds.add(updated.id);
    }
  }

  // 3. Terapkan riwayat servis (CSV 03 + tanggal terbaru dari master data_coolen)
  const workingLogsMap = new Map<string, ServiceLog>(
    existingLogs.map((l) => [l.id, l])
  );
  const existingSigSet = new Set(
    existingLogs.map(
      (l) =>
        `${l.unitId}|${l.serviceTypeId}|${l.tanggal}|${l.jenisKegiatan}|${l.jumlahLiter ?? ''}`
    )
  );
  const existingDateActivitySet = new Set(
    existingLogs.map(
      (l) => `${l.unitId}|${l.serviceTypeId}|${l.tanggal}|${l.jenisKegiatan}`
    )
  );
  const upsertedServiceLogIds = new Set<string>();
  const latestBilasByNoPol = new Map<string, string>();

  const ensureUnitByNoPol = (
    noPol: string,
    kegiatan: JenisKegiatan
  ): FleetUnit | null => {
    let unit = unitMap.get(noPol);
    if (!unit) {
      const unitId = makeUnitIdFromNoPol(noPol);
      const metaUnit = allUnitsById?.get(unitId);
      if (reconcileOnly && metaUnit?.isDeleted) {
        return null;
      }
      unit = {
        id: unitId,
        noPol,
        sopir: '',
        tipe: 'BELUM DIISI',
        merkType: '',
        tahun: null,
        aktif: true,
        odometerBerfungsi: true,
        jenisCairan: kegiatan === 'Bilas' ? 'Air Biasa' : 'Coolant',
        bilasRadiatorIntervalBulan: kegiatan === 'Bilas' ? 6 : null,
        bilasRadiatorTerakhir: null,
        customIntervals: {},
        rata2KmPerHari: null,
        currentKm: null,
        currentKmDate: null,
        isDeleted: false,
        deletedAt: null,
        deletedBy: null,
        createdAt: metaUnit?.createdAt || now,
        createdBy: metaUnit?.createdBy || actorEmail,
        updatedAt: now,
        updatedBy: actorEmail,
      };
      unitMap.set(noPol, unit);
      upsertedUnitIds.add(unit.id);
    }
    return unit;
  };

  historyRows.forEach((row, idx) => {
    if (row.error) return;
    const noPol = normalizeNoPol(row.noPol);
    const unit = ensureUnitByNoPol(noPol, row.kegiatan);
    if (!unit) return;

    const matchedType =
      existingServiceTypes.find(
        (st) => st.nama.toLowerCase() === row.jenisServis.toLowerCase()
      ) || coolantType;

    if (!matchedType) return;

    const dateActKey = `${unit.id}|${matchedType.id}|${row.tanggal}|${row.kegiatan}`;
    if (reconcileOnly && deletedLogSigSet.has(dateActKey)) {
      return;
    }

    const sig = `${dateActKey}|${row.jumlahLiter ?? ''}`;
    if (!existingSigSet.has(sig) && (!reconcileOnly || !existingDateActivitySet.has(dateActKey))) {
      existingSigSet.add(sig);
      existingDateActivitySet.add(dateActKey);
      let logId = makeDeterministicImportLogId(
        unit.id,
        matchedType.id,
        row.tanggal,
        row.kegiatan,
        idx
      );
      let metaLog = allLogsById?.get(logId);
      if (metaLog && metaLog.unitId !== unit.id) {
        logId = `${logId.slice(0, 96)}_${Date.now().toString(36)}_${idx}`;
        metaLog = allLogsById?.get(logId);
      }
      const created: ServiceLog = {
        id: logId,
        unitId: unit.id,
        noPol: unit.noPol,
        serviceTypeId: matchedType.id,
        serviceTypeName: matchedType.nama,
        tanggal: row.tanggal,
        kmSaatServis: row.kmSaatServis,
        jenisKegiatan: row.kegiatan,
        itemDitambahkan: null,
        jumlahLiter: row.jumlahLiter,
        catatan: row.catatan.slice(0, 500),
        dicatatOleh: actorEmail,
        isDeleted: false,
        deletedAt: null,
        deletedBy: null,
        createdAt: metaLog?.createdAt || now,
        updatedAt: now,
      };
      workingLogsMap.set(logId, created);
      upsertedServiceLogIds.add(logId);
    }

    if (row.kegiatan === 'Bilas') {
      const prevBilas = latestBilasByNoPol.get(noPol);
      if (!prevBilas || row.tanggal > prevBilas) {
        latestBilasByNoPol.set(noPol, row.tanggal);
      }
    }
  });

  // 4. Sinkronkan tglGantiTerakhir, kmGantiTerakhir, & catatan dari data_coolen_*.csv
  if (coolantType) {
    masterRows.forEach((row, idx) => {
      if (row.error) return;
      const noPol = normalizeNoPol(row.noPol);
      const unit = unitMap.get(noPol);
      if (!unit) return;

      if (row.tglGantiTerakhir) {
        const kegiatan: JenisKegiatan =
          row.jenisCairan === 'Air Biasa' ? 'Bilas' : 'Ganti';
        const dateActKey = `${unit.id}|${coolantType.id}|${row.tglGantiTerakhir}|${kegiatan}`;

        if (reconcileOnly && deletedLogSigSet.has(dateActKey)) {
          return;
        }

        // Cek apakah sudah ada log pada unit, tanggal, dan kegiatan ini
        const matchingLog = Array.from(workingLogsMap.values()).find(
          (l) =>
            !l.isDeleted &&
            l.unitId === unit.id &&
            l.serviceTypeId === coolantType.id &&
            l.tanggal === row.tglGantiTerakhir &&
            l.jenisKegiatan === kegiatan
        );

        if (matchingLog) {
          let changed = false;
          const patched: ServiceLog = { ...matchingLog };

          if (
            row.kmGantiTerakhir !== null &&
            ((!reconcileOnly && patched.kmSaatServis !== row.kmGantiTerakhir) ||
              patched.kmSaatServis === null ||
              patched.kmSaatServis === undefined)
          ) {
            patched.kmSaatServis = row.kmGantiTerakhir;
            changed = true;
          }
          if (
            !reconcileOnly &&
            row.catatan &&
            !patched.catatan.toLowerCase().includes(row.catatan.toLowerCase())
          ) {
            patched.catatan = (
              patched.catatan
                ? `${patched.catatan} · ${row.catatan}`
                : row.catatan
            ).slice(0, 500);
            changed = true;
          }

          if (changed) {
            patched.updatedAt = now;
            workingLogsMap.set(patched.id, patched);
            upsertedServiceLogIds.add(patched.id);
          }
        } else {
          let logId = makeDeterministicImportLogId(
            unit.id,
            coolantType.id,
            row.tglGantiTerakhir,
            `${kegiatan}_m`,
            idx
          );
          let metaLog = allLogsById?.get(logId);
          if (metaLog && metaLog.unitId !== unit.id) {
            logId = `${logId.slice(0, 96)}_${Date.now().toString(36)}_m${idx}`;
            metaLog = allLogsById?.get(logId);
          }
          if (!workingLogsMap.has(logId)) {
            const defaultNote =
              kegiatan === 'Bilas'
                ? 'Tanggal bilas terakhir dari data jadwal coolant'
                : 'Tanggal ganti terakhir dari data jadwal coolant';
            const catatan = (row.catatan || defaultNote).slice(0, 500);
            const created: ServiceLog = {
              id: logId,
              unitId: unit.id,
              noPol: unit.noPol,
              serviceTypeId: coolantType.id,
              serviceTypeName: coolantType.nama,
              tanggal: row.tglGantiTerakhir,
              kmSaatServis: row.kmGantiTerakhir,
              jenisKegiatan: kegiatan,
              itemDitambahkan: null,
              jumlahLiter: null,
              catatan,
              dicatatOleh: actorEmail,
              isDeleted: false,
              deletedAt: null,
              deletedBy: null,
              createdAt: metaLog?.createdAt || now,
              updatedAt: now,
            };
            workingLogsMap.set(logId, created);
            upsertedServiceLogIds.add(logId);
          }
        }

        if (kegiatan === 'Bilas') {
          const prevBilas = latestBilasByNoPol.get(noPol);
          if (!prevBilas || row.tglGantiTerakhir > prevBilas) {
            latestBilasByNoPol.set(noPol, row.tglGantiTerakhir);
          }
        }
      }
    });
  }

  // Sinkronkan tanggal bilas radiator terakhir ke unit terkait
  latestBilasByNoPol.forEach((bilasDate, noPol) => {
    const u = unitMap.get(noPol);
    if (u && (!u.bilasRadiatorTerakhir || bilasDate > u.bilasRadiatorTerakhir)) {
      unitMap.set(noPol, {
        ...u,
        bilasRadiatorTerakhir: bilasDate,
        updatedAt: now,
        updatedBy: actorEmail,
      });
      upsertedUnitIds.add(u.id);
    }
  });

  // 5. Sinkronkan pembacaan odometer dari data_coolen_*.csv
  const existingOdoIdSet = new Set<string>([
    ...existingOdometerLogs.map((o) => o.id),
    ...(allOdoById ? Array.from(allOdoById.keys()) : []),
  ]);
  const existingOdoSigSet = new Set(
    existingOdometerLogs
      .filter((o) => !o.isDeleted)
      .map((o) => `${o.unitId}|${o.tanggal}|${o.km}`)
  );
  const insertedOdometerLogs: OdometerLog[] = [];

  for (const row of masterRows) {
    if (row.error || row.kmSaatIni === null) continue;
    const noPol = normalizeNoPol(row.noPol);
    const unit = unitMap.get(noPol);
    if (!unit) continue;
    const odoDate = row.tglUpdateKm || row.tglGantiTerakhir || todayIso();
    const sig = `${unit.id}|${odoDate}|${row.kmSaatIni}`;
    if (existingOdoSigSet.has(sig)) continue;

    let odoId = makeDeterministicOdoId(unit.id, odoDate, row.kmSaatIni);
    if (existingOdoIdSet.has(odoId)) {
      const deletedMatch = allOdoById?.get(odoId);
      if (reconcileOnly && deletedMatch?.isDeleted) {
        continue;
      }
      odoId = `${odoId.slice(0, 100)}_${Date.now().toString(36)}_${insertedOdometerLogs.length}`;
    }

    existingOdoSigSet.add(sig);
    existingOdoIdSet.add(odoId);
    insertedOdometerLogs.push({
      id: odoId,
      unitId: unit.id,
      noPol: unit.noPol,
      km: row.kmSaatIni,
      tanggal: odoDate,
      sumber: 'impor',
      dicatatOleh: actorEmail,
      isDeleted: false,
      createdAt: now,
    });
  }

  const nextUnits = Array.from(unitMap.values());
  const upsertedUnits = nextUnits.filter((u) => upsertedUnitIds.has(u.id));
  const nextLogs = Array.from(workingLogsMap.values());
  const upsertedServiceLogs = nextLogs.filter((l) =>
    upsertedServiceLogIds.has(l.id)
  );
  const nextOdometerLogs = [...insertedOdometerLogs, ...existingOdometerLogs];

  return {
    nextUnits,
    nextLogs,
    nextOdometerLogs,
    nextCustomUnitTypes,
    upsertedUnits,
    upsertedServiceLogs,
    insertedOdometerLogs,
  };
}

export interface AddUnitInput {
  noPol: string;
  sopir: string;
  tipe: string;
  merkType: string;
  tahun: number | null;
  aktif: boolean;
  odometerBerfungsi: boolean;
  jenisCairan: 'Coolant' | 'Air Biasa';
  bilasRadiatorIntervalBulan?: number | null;
  bilasRadiatorTerakhir?: string | null;
  rata2KmPerHari?: number | null;
  initialKm?: number | null;
  initialKmDate?: string | null;
  filterSolarList?: FilterSolarItem[] | null;
  filterOliIntervalOli?: 1 | 2 | null;
}

export interface AddServiceLogInput {
  unitId: string;
  serviceTypeId: string;
  tanggal: string;
  kmSaatServis: number | null;
  jenisKegiatan: JenisKegiatan;
  itemDitambahkan?: ItemDitambahkan | null;
  jumlahLiter?: number | null;
  filterOliDiganti?: boolean | null;
  filterSolarDiganti?: FilterSolarItem[] | null;
  kondisiTemuan?: KondisiTemuan | null;
  catatan: string;
  dicatatOleh?: string;
}

export interface UpdateServiceLogInput {
  tanggal: string;
  kmSaatServis: number | null;
  jenisKegiatan: JenisKegiatan;
  itemDitambahkan?: ItemDitambahkan | null;
  jumlahLiter?: number | null;
  filterOliDiganti?: boolean | null;
  filterSolarDiganti?: FilterSolarItem[] | null;
  kondisiTemuan?: KondisiTemuan | null;
  catatan: string;
  dicatatOleh?: string;
}

export interface AddAuthorizedUserInput {
  email: string;
  displayName: string;
  role: UserRole;
}

export interface UpdateAuthorizedUserInput {
  displayName?: string;
  role?: UserRole;
  active?: boolean;
}

export type AuthStatus =
  | 'loading'
  | 'unauthenticated'
  | 'unauthorized'
  | 'authenticated';

export interface BulkOdometerEntry {
  unitId: string;
  km: number;
  tanggal: string;
}

export interface GpsVehicleReading {
  externalId: string;
  imei: string;
  noPolRaw: string;
  noPol: string;
  km: number | null;
  tanggal: string;
  vehicleName: string;
  driverName: string;
  status: string;
  acc: boolean | null;
  latitude: number | null;
  longitude: number | null;
  speed: number | null;
  lastUpdate: string;
  address?: string;
  isOffline?: boolean | null;
  gpsSignal?: string;
  gsmSignal?: string;
  satellites?: number | null;
  offlineSince?: string;
  offlineCount7d?: number | null;
  offlineDurationSec?: number | null;
}

export interface McEasyLiveViewResult {
  url: string;
  expiresAt?: string | null;
  licensePlate?: string;
}

export interface GpsSyncResult {
  configured: boolean;
  totalFetched: number;
  matched: number;
  updated: number;
  unchanged: number;
  skippedDrops: number;
  skippedNoOdo: number;
  skippedOdoNonaktif: number;
  unmatchedCount: number;
  sampleUnmatched: string[];
  vehicles: GpsVehicleReading[];
  dropCandidates: Array<{
    unitId: string;
    noPol: string;
    gpsKm: number;
    prevKm: number;
    tanggal: string;
    status: string;
  }>;
  syncedAt: string;
}

export interface GpsSyncStatusInfo {
  syncedAt: string;
  totalFetched: number;
  matched: number;
  updated: number;
  unchanged: number;
  skippedDrops: number;
}

export interface GpsIdSyncStatusInfo extends GpsSyncStatusInfo {
  tokenIssuedAt: string | null;
  tokenExpiresAt: string | null;
}

export interface GpsIdSyncResult {
  configured: boolean;
  totalFetched: number;
  matched: number;
  updated: number;
  unchanged: number;
  skippedDrops: number;
  skippedNoOdo: number;
  skippedOdoNonaktif: number;
  unmatchedCount: number;
  sampleUnmatched: string[];
  vehicles: GpsIdVehicleRecord[];
  dropCandidates: Array<{
    unitId: string;
    noPol: string;
    gpsKm: number;
    prevKm: number;
    tanggal: string;
    status: string;
  }>;
  syncedAt: string;
  tokenIssuedAt: string | null;
  tokenExpiresAt: string | null;
}

interface FleetContextValue {
  loading: boolean;
  syncing: boolean;
  gpsSyncing: boolean;
  mcEasyConfigured: boolean | null;
  mcEasyVehicles: GpsVehicleReading[];
  lastGpsSyncInfo: GpsSyncStatusInfo | null;
  lastGpsError: string | null;
  gpsIdSyncing: boolean;
  gpsIdVehicles: GpsIdVehicleRecord[];
  lastGpsIdSyncInfo: GpsIdSyncStatusInfo | null;
  firebaseOnline: boolean;
  authStatus: AuthStatus;
  user: User | null;
  currentUserProfile: AuthorizedUser | null;
  userRole: UserRole;
  storageMode: 'firestore' | 'lokal';
  authError: string | null;
  syncError: string | null;
  clearSyncError: () => void;
  lastAutoSyncNotice: string | null;
  clearAutoSyncNotice: () => void;
  localRecoveryStats: Stage1LocalRecoveryStats;
  recoverStage1LocalData: () => Promise<{
    units: number;
    logs: number;
    odometerLogs: number;
  }>;
  dismissLocalRecovery: () => void;
  units: FleetUnit[];
  serviceTypes: ServiceType[];
  serviceLogs: ServiceLog[];
  odometerLogs: OdometerLog[];
  settings: FleetSettings;
  auditLogs: AuditLog[];
  authorizedUsers: AuthorizedUser[];
  signInGoogle: () => Promise<void>;
  signOutGoogle: () => Promise<void>;
  refreshFromFirestore: () => Promise<void>;
  addUnit: (input: AddUnitInput) => Promise<FleetUnit>;
  updateUnit: (unitId: string, patch: Partial<FleetUnit>) => Promise<void>;
  softDeleteUnit: (unitId: string) => Promise<void>;
  importUnits: (
    rows: ParsedImportUnitRow[],
    overwriteExisting: boolean
  ) => Promise<{ created: number; updated: number; skipped: number }>;
  importUnitSettings: (
    rows: ParsedImportSettingsRow[]
  ) => Promise<{ updated: number; created: number }>;
  importServiceLogs: (
    rows: ParsedImportServiceLogRow[]
  ) => Promise<{ inserted: number; skipped: number }>;
  importMasterCoolant: (
    rows: ParsedImportMasterCoolantRow[]
  ) => Promise<{
    unitsCount: number;
    logsCount: number;
    odoCount: number;
  }>;
  importAttachedRunningData: () => Promise<{
    unitsCount: number;
    logsCount: number;
    odoCount: number;
  }>;
  addServiceType: (input: {
    nama: string;
    intervalKm: number | null;
    intervalBulan: number | null;
    batasWaspada: number;
    batasSegera: number;
  }) => Promise<ServiceType>;
  updateServiceType: (
    serviceTypeId: string,
    patch: Partial<ServiceType>
  ) => Promise<void>;
  softDeleteServiceType: (serviceTypeId: string) => Promise<void>;
  addServiceLog: (input: AddServiceLogInput) => Promise<ServiceLog>;
  updateServiceLog: (
    logId: string,
    input: UpdateServiceLogInput
  ) => Promise<ServiceLog>;
  softDeleteServiceLog: (logId: string) => Promise<void>;
  addOdometerBatch: (
    entries: BulkOdometerEntry[],
    sumber?: OdometerSumber
  ) => Promise<number>;
  syncGpsOdometerNow: (options?: {
    autoSaveHigher?: boolean;
    silent?: boolean;
  }) => Promise<GpsSyncResult>;
  fetchMcEasyVehicleTelemetry: (
    plate: string,
    externalId?: string
  ) => Promise<GpsVehicleReading | null>;
  createMcEasyLiveViewLink: (
    plate: string,
    externalId?: string
  ) => Promise<McEasyLiveViewResult>;
  syncGpsIdNow: (options?: {
    autoSaveHigher?: boolean;
    silent?: boolean;
  }) => Promise<GpsIdSyncResult>;
  updateSettings: (patch: Partial<FleetSettings>) => Promise<void>;
  addAuthorizedUser: (input: AddAuthorizedUserInput) => Promise<AuthorizedUser>;
  updateAuthorizedUser: (
    emailKey: string,
    patch: UpdateAuthorizedUserInput
  ) => Promise<void>;
  logExportAudit: (summary: string) => Promise<void>;
  loadSampleData: () => Promise<void>;
  clearLocalOrSampleData: () => Promise<void>;
}

const FleetContext = createContext<FleetContextValue | null>(null);

export function FleetProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [gpsSyncing, setGpsSyncing] = useState(false);
  const [mcEasyConfigured, setMcEasyConfigured] = useState<boolean | null>(
    null
  );
  const [mcEasyVehicles, setMcEasyVehicles] = useState<GpsVehicleReading[]>([]);
  const [lastGpsSyncInfo, setLastGpsSyncInfo] =
    useState<GpsSyncStatusInfo | null>(null);
  const [lastGpsError, setLastGpsError] = useState<string | null>(null);
  const [gpsIdSyncing, setGpsIdSyncing] = useState(false);
  const [gpsIdVehicles, setGpsIdVehicles] = useState<GpsIdVehicleRecord[]>([]);
  const [lastGpsIdSyncInfo, setLastGpsIdSyncInfo] =
    useState<GpsIdSyncStatusInfo | null>(null);
  const [firebaseOnline, setFirebaseOnline] = useState(true);
  const [authStatus, setAuthStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [currentUserProfile, setCurrentUserProfile] =
    useState<AuthorizedUser | null>(null);
  const [userRole, setUserRole] = useState<UserRole>('Lihat');
  const [storageMode, setStorageMode] = useState<'firestore' | 'lokal'>(
    'firestore'
  );
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastAutoSyncNotice, setLastAutoSyncNotice] = useState<string | null>(
    null
  );
  const [localRecoveryStats, setLocalRecoveryStats] =
    useState<Stage1LocalRecoveryStats>({
      units: 0,
      logs: 0,
      odometerLogs: 0,
      hasRecoverableData: false,
    });
  const unauthorizedLatchRef = useRef(false);
  const gpsSyncInFlightRef = useRef<Promise<GpsSyncResult> | null>(null);
  const gpsIdSyncInFlightRef = useRef<Promise<GpsIdSyncResult> | null>(null);

  const [units, setUnits] = useState<FleetUnit[]>([]);
  const [serviceTypes, setServiceTypes] = useState<ServiceType[]>([]);
  const [serviceLogs, setServiceLogs] = useState<ServiceLog[]>([]);
  const [odometerLogs, setOdometerLogs] = useState<OdometerLog[]>([]);
  const [settings, setSettings] = useState<FleetSettings>(DEFAULT_FLEET_SETTINGS);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [authorizedUsers, setAuthorizedUsers] = useState<AuthorizedUser[]>([]);

  // Menyimpan seluruh dokumen Firestore (termasuk soft-deleted) untuk menjaga createdAt & aturan immutable odometer
  const allUnitsByIdRef = useRef<Map<string, FleetUnit>>(new Map());
  const allTypesByIdRef = useRef<Map<string, ServiceType>>(new Map());
  const allLogsByIdRef = useRef<Map<string, ServiceLog>>(new Map());
  const allOdoByIdRef = useRef<Map<string, OdometerLog>>(new Map());

  const actorEmail = (user?.email || '').trim().toLowerCase();
  const actorUid = user?.uid || '';

  const clearSyncError = useCallback(() => setSyncError(null), []);
  const clearAutoSyncNotice = useCallback(
    () => setLastAutoSyncNotice(null),
    []
  );

  const computeStage1LocalDiff = useCallback(
    (
      activeUnits: FleetUnit[],
      activeLogs: ServiceLog[],
      activeOdo: OdometerLog[]
    ) => {
      try {
        if (
          localStorage.getItem('mms_fleet_stage1_recovery_dismissed') === 'true'
        ) {
          return {
            unitsToRecover: [] as FleetUnit[],
            logsToRecover: [] as ServiceLog[],
            odosToRecover: [] as OdometerLog[],
            stats: {
              units: 0,
              logs: 0,
              odometerLogs: 0,
              hasRecoverableData: false,
            } as Stage1LocalRecoveryStats,
          };
        }

        const localUnits = readLocalJson<FleetUnit[]>(STORAGE_KEYS.units, []).filter(
          (u) => !u.isDeleted && u.noPol && !SAMPLE_NO_POLS.has(normalizeNoPol(u.noPol))
        );
        const localLogs = readLocalJson<ServiceLog[]>(
          STORAGE_KEYS.serviceLogs,
          []
        ).filter(
          (l) =>
            !l.isDeleted &&
            !l.id.startsWith('log_sample_') &&
            !SAMPLE_NO_POLS.has(normalizeNoPol(l.noPol))
        );
        const localOdos = readLocalJson<OdometerLog[]>(
          STORAGE_KEYS.odometerLogs,
          []
        ).filter(
          (o) =>
            !o.isDeleted &&
            !o.id.startsWith('odo_sample_') &&
            !SAMPLE_NO_POLS.has(normalizeNoPol(o.noPol))
        );

        const activeUnitByNoPol = new Map(
          activeUnits.map((u) => [normalizeNoPol(u.noPol), u])
        );
        const unitsToRecover = localUnits.filter((lu) => {
          const noPol = normalizeNoPol(lu.noPol);
          const fsUnit = activeUnitByNoPol.get(noPol);
          if (!fsUnit) {
            const meta = allUnitsByIdRef.current.get(makeUnitIdFromNoPol(noPol));
            return !meta?.isDeleted;
          }
          return Boolean(
            lu.updatedAt && fsUnit.updatedAt && lu.updatedAt > fsUnit.updatedAt
          );
        });

        const activeLogIdSet = new Set(activeLogs.map((l) => l.id));
        const activeLogSigSet = new Set(
          activeLogs.map(
            (l) =>
              `${normalizeNoPol(l.noPol)}|${l.serviceTypeId}|${l.tanggal}|${l.jenisKegiatan}|${l.jumlahLiter ?? ''}`
          )
        );
        const logsToRecover = localLogs.filter((ll) => {
          if (activeLogIdSet.has(ll.id)) return false;
          const meta = allLogsByIdRef.current.get(ll.id);
          if (meta?.isDeleted) return false;
          const sig = `${normalizeNoPol(ll.noPol)}|${ll.serviceTypeId}|${ll.tanggal}|${ll.jenisKegiatan}|${ll.jumlahLiter ?? ''}`;
          return !activeLogSigSet.has(sig);
        });

        const activeOdoSigSet = new Set(
          activeOdo.map(
            (o) => `${normalizeNoPol(o.noPol)}|${o.tanggal}|${Math.round(o.km)}`
          )
        );
        const odosToRecover = localOdos.filter((lo) => {
          const sig = `${normalizeNoPol(lo.noPol)}|${lo.tanggal}|${Math.round(lo.km)}`;
          return !activeOdoSigSet.has(sig);
        });

        return {
          unitsToRecover,
          logsToRecover,
          odosToRecover,
          stats: {
            units: unitsToRecover.length,
            logs: logsToRecover.length,
            odometerLogs: odosToRecover.length,
            hasRecoverableData:
              unitsToRecover.length > 0 ||
              logsToRecover.length > 0 ||
              odosToRecover.length > 0,
          },
        };
      } catch {
        return {
          unitsToRecover: [] as FleetUnit[],
          logsToRecover: [] as ServiceLog[],
          odosToRecover: [] as OdometerLog[],
          stats: {
            units: 0,
            logs: 0,
            odometerLogs: 0,
            hasRecoverableData: false,
          } as Stage1LocalRecoveryStats,
        };
      }
    },
    []
  );

  const clearWorkspaceState = useCallback(() => {
    setUnits([]);
    setServiceTypes([]);
    setServiceLogs([]);
    setOdometerLogs([]);
    setSettings(DEFAULT_FLEET_SETTINGS);
    setAuditLogs([]);
    setAuthorizedUsers([]);
    setCurrentUserProfile(null);
    setUserRole('Lihat');
    setSyncError(null);
    setLocalRecoveryStats({
      units: 0,
      logs: 0,
      odometerLogs: 0,
      hasRecoverableData: false,
    });
    allUnitsByIdRef.current = new Map();
    allTypesByIdRef.current = new Map();
    allLogsByIdRef.current = new Map();
    allOdoByIdRef.current = new Map();
  }, []);

  const writeBatchUnitsAndLogsToFirestore = useCallback(
    async (
      upsertedUnits: FleetUnit[],
      upsertedServiceLogs: ServiceLog[],
      insertedOdometerLogs: OdometerLog[] = []
    ) => {
      // 1. Units (tanpa existsAfter lintas dokumen -> aman 400 per batch)
      for (let i = 0; i < upsertedUnits.length; i += 400) {
        const chunk = upsertedUnits.slice(i, i + 400);
        const batch = writeBatch(db);
        chunk.forEach((u) => {
          const { id, ...payload } = u;
          batch.set(doc(db, 'units', id), stripUndefined(payload));
        });
        await batch
          .commit()
          .catch((e) => handleFirestoreError(e, OperationType.WRITE, 'units'));
      }

      // 2. Service logs: rules memakai existsAfter(units) + existsAfter(service_types),
      // batas Firestore Security Rules max 20 document access calls per batch -> chunk 6 per batch.
      const SERVICE_LOG_BATCH_SIZE = 6;
      const serviceLogChunks: ServiceLog[][] = [];
      for (let i = 0; i < upsertedServiceLogs.length; i += SERVICE_LOG_BATCH_SIZE) {
        serviceLogChunks.push(
          upsertedServiceLogs.slice(i, i + SERVICE_LOG_BATCH_SIZE)
        );
      }
      for (let w = 0; w < serviceLogChunks.length; w += 5) {
        const wave = serviceLogChunks.slice(w, w + 5);
        await Promise.all(
          wave.map((chunk) => {
            const batch = writeBatch(db);
            chunk.forEach((l) => {
              const { id, ...payload } = l;
              batch.set(doc(db, 'service_logs', id), stripUndefined(payload));
            });
            return batch
              .commit()
              .catch((e) =>
                handleFirestoreError(e, OperationType.WRITE, 'service_logs')
              );
          })
        );
      }

      // 3. Odometer logs: rules memakai existsAfter(units) -> chunk 12 per batch.
      const ODO_BATCH_SIZE = 12;
      const odoChunks: OdometerLog[][] = [];
      for (let i = 0; i < insertedOdometerLogs.length; i += ODO_BATCH_SIZE) {
        odoChunks.push(insertedOdometerLogs.slice(i, i + ODO_BATCH_SIZE));
      }
      for (let w = 0; w < odoChunks.length; w += 5) {
        const wave = odoChunks.slice(w, w + 5);
        await Promise.all(
          wave.map((chunk) => {
            const batch = writeBatch(db);
            chunk.forEach((o) => {
              const { id, ...payload } = o;
              batch.set(doc(db, 'odometer_logs', id), stripUndefined(payload));
            });
            return batch
              .commit()
              .catch((e) =>
                handleFirestoreError(e, OperationType.WRITE, 'odometer_logs')
              );
          })
        );
      }
    },
    []
  );

  const loadFirestoreOnce = useCallback(
    async (firebaseUser: User) => {
      setSyncing(true);
      try {
        const emailLower = (firebaseUser.email || '').trim().toLowerCase();
        if (!emailLower || !firebaseUser.emailVerified) {
          unauthorizedLatchRef.current = true;
          setAuthError('Akun belum terverifikasi atau belum terdaftar, hubungi Admin.');
          setAuthStatus('unauthorized');
          clearWorkspaceState();
          await signOutFirebase();
          return;
        }

        const now = new Date().toISOString();
        const userDocRef = doc(db, 'authorized_users', emailLower);
        let userSnap;
        try {
          userSnap = await getDoc(userDocRef);
        } catch (err) {
          handleFirestoreError(
            err,
            OperationType.GET,
            `authorized_users/${emailLower}`
          );
        }

        let profile: AuthorizedUser;
        if (!userSnap.exists()) {
          if (emailLower === FIRST_ADMIN_EMAIL) {
            profile = {
              email: FIRST_ADMIN_EMAIL,
              displayName: (firebaseUser.displayName || 'Admin MMS').slice(0, 120),
              role: 'Admin',
              active: true,
              lastLoginAt: now,
              createdAt: now,
              createdBy: FIRST_ADMIN_EMAIL,
            };
            await setDoc(userDocRef, stripUndefined(profile)).catch((e) =>
              handleFirestoreError(
                e,
                OperationType.CREATE,
                `authorized_users/${emailLower}`
              )
            );
          } else {
            unauthorizedLatchRef.current = true;
            setAuthError('Akun belum terdaftar, hubungi Admin');
            setAuthStatus('unauthorized');
            clearWorkspaceState();
            await signOutFirebase();
            return;
          }
        } else {
          const rawProfile = userSnap.data() as Partial<AuthorizedUser>;
          if (emailLower === FIRST_ADMIN_EMAIL) {
            const needsAdminRepair =
              rawProfile.role !== 'Admin' ||
              rawProfile.active !== true ||
              !rawProfile.createdAt ||
              !rawProfile.createdBy ||
              !rawProfile.email;

            profile = {
              email: FIRST_ADMIN_EMAIL,
              displayName: (
                rawProfile.displayName ||
                firebaseUser.displayName ||
                'Admin MMS'
              ).slice(0, 120),
              role: 'Admin',
              active: true,
              lastLoginAt: now,
              createdAt: rawProfile.createdAt || now,
              createdBy: rawProfile.createdBy || FIRST_ADMIN_EMAIL,
              updatedAt: now,
              updatedBy: FIRST_ADMIN_EMAIL,
            };

            if (needsAdminRepair) {
              await setDoc(userDocRef, stripUndefined(profile)).catch((e) =>
                handleFirestoreError(
                  e,
                  OperationType.UPDATE,
                  `authorized_users/${emailLower}`
                )
              );
            } else {
              await updateDoc(userDocRef, {
                lastLoginAt: now,
                ...(rawProfile.displayName
                  ? {}
                  : { displayName: profile.displayName }),
              }).catch((err) => {
                console.warn('Pembaruan lastLoginAt dilewati:', err);
              });
            }
          } else {
            if (rawProfile.active !== true) {
              unauthorizedLatchRef.current = true;
              setAuthError(
                'Akun belum terdaftar atau tidak aktif, hubungi Admin'
              );
              setAuthStatus('unauthorized');
              clearWorkspaceState();
              await signOutFirebase();
              return;
            }

            const selfPatch: { lastLoginAt: string; displayName?: string } = {
              lastLoginAt: now,
            };
            if (!rawProfile.displayName && firebaseUser.displayName) {
              selfPatch.displayName = firebaseUser.displayName.slice(0, 120);
            }
            profile = {
              ...(rawProfile as AuthorizedUser),
              email: rawProfile.email || emailLower,
              displayName:
                selfPatch.displayName ??
                rawProfile.displayName ??
                firebaseUser.displayName ??
                emailLower,
              lastLoginAt: now,
            };

            await updateDoc(userDocRef, selfPatch).catch((err) => {
              console.warn('Pembaruan lastLoginAt dilewati:', err);
            });
          }
        }

        const resolvedRole: UserRole =
          emailLower === FIRST_ADMIN_EMAIL ? 'Admin' : profile.role || 'Lihat';
        setCurrentUserProfile(profile);
        setUserRole(resolvedRole);

        const [
          unitsSnap,
          typesSnap,
          logsSnap,
          odoSnap,
          settingsSnap,
          auditResult,
          usersResult,
        ] = await Promise.all([
          getDocs(collection(db, 'units')).catch((e) =>
            handleFirestoreError(e, OperationType.LIST, 'units')
          ),
          getDocs(collection(db, 'service_types')).catch((e) =>
            handleFirestoreError(e, OperationType.LIST, 'service_types')
          ),
          getDocs(collection(db, 'service_logs')).catch((e) =>
            handleFirestoreError(e, OperationType.LIST, 'service_logs')
          ),
          getDocs(collection(db, 'odometer_logs')).catch((e) =>
            handleFirestoreError(e, OperationType.LIST, 'odometer_logs')
          ),
          getDoc(doc(db, 'settings', 'fleet_config')).catch((e) =>
            handleFirestoreError(
              e,
              OperationType.GET,
              'settings/fleet_config'
            )
          ),
          resolvedRole === 'Admin'
            ? getDocs(collection(db, 'audit_logs')).catch(() => null)
            : Promise.resolve(null),
          resolvedRole === 'Admin'
            ? getDocs(collection(db, 'authorized_users')).catch(() => null)
            : Promise.resolve(null),
        ]);

        let loadedAudit: AuditLog[] = [];
        let loadedUsers: AuthorizedUser[] = [];
        const auditFetchSucceeded = auditResult !== null;
        if (auditResult) {
          loadedAudit = auditResult.docs
            .map((d) => ({ id: d.id, ...d.data() }) as AuditLog)
            .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
            .slice(0, 1000);
        }
        if (usersResult) {
          loadedUsers = usersResult.docs
            .map((d) => ({ ...(d.data() as AuthorizedUser) }))
            .sort((a, b) => a.email.localeCompare(b.email));
        }

        const allUnitsList = unitsSnap.docs.map(
          (d) => ({ id: d.id, ...d.data() }) as FleetUnit
        );
        const allTypesList = typesSnap.docs.map(
          (d) => ({ id: d.id, ...d.data() }) as ServiceType
        );
        const allLogsList = logsSnap.docs.map(
          (d) => ({ id: d.id, ...d.data() }) as ServiceLog
        );
        const allOdoList = odoSnap.docs.map(
          (d) => ({ id: d.id, ...d.data() }) as OdometerLog
        );

        allUnitsByIdRef.current = new Map(allUnitsList.map((u) => [u.id, u]));
        allTypesByIdRef.current = new Map(allTypesList.map((t) => [t.id, t]));
        allLogsByIdRef.current = new Map(allLogsList.map((l) => [l.id, l]));
        allOdoByIdRef.current = new Map(allOdoList.map((o) => [o.id, o]));

        let loadedUnits = allUnitsList.filter((u) => !u.isDeleted);
        let loadedTypes = allTypesList.filter((t) => !t.isDeleted);

        const coreSeed = createInitialServiceTypes();
        const missingCoreTypes = coreSeed.filter(
          (st) => !allTypesByIdRef.current.has(st.id)
        );
        if (missingCoreTypes.length > 0) {
          if (resolvedRole === 'Admin') {
            const batch = writeBatch(db);
            missingCoreTypes.forEach((st) => {
              const { id, ...payload } = st;
              batch.set(doc(db, 'service_types', id), stripUndefined(payload));
            });
            await batch
              .commit()
              .catch((e) =>
                handleFirestoreError(e, OperationType.WRITE, 'service_types')
              );
          }
          missingCoreTypes.forEach((st) => {
            allTypesByIdRef.current.set(st.id, st);
            loadedTypes.push(st);
          });
        }

        let loadedLogs = allLogsList.filter((l) => !l.isDeleted);
        let loadedOdo = allOdoList.filter((o) => !o.isDeleted);

        let loadedSettings = DEFAULT_FLEET_SETTINGS;
        if (settingsSnap.exists()) {
          loadedSettings = {
            ...DEFAULT_FLEET_SETTINGS,
            ...(settingsSnap.data() as FleetSettings),
          };
        } else if (resolvedRole === 'Admin') {
          await setDoc(
            doc(db, 'settings', 'fleet_config'),
            stripUndefined({
              ...DEFAULT_FLEET_SETTINGS,
              updatedAt: new Date().toISOString(),
              updatedBy: emailLower,
            })
          ).catch((e) =>
            handleFirestoreError(
              e,
              OperationType.WRITE,
              'settings/fleet_config'
            )
          );
        }

        // Sinkronisasi / rekonsiliasi otomatis dataset CSV berjalan untuk Admin
        const MASTER_COOLEN_SYNC_MARKER = 'master_coolen_sync_20261130_v2';
        let nextSyncError: string | null = null;
        let nextAutoSyncNotice: string | null = null;
        if (resolvedRole === 'Admin') {
          try {
            const latestMasterSyncTs = loadedAudit.find(
              (a) => a.entityId === MASTER_COOLEN_SYNC_MARKER
            )?.timestamp;
            const latestBulkClearTs = loadedAudit.find(
              (a) => a.entityId === 'bulk_clear'
            )?.timestamp;
            const hasMasterV2Sync = Boolean(latestMasterSyncTs);
            const wasClearedAfterMasterSync = Boolean(
              latestMasterSyncTs &&
                latestBulkClearTs &&
                latestBulkClearTs > latestMasterSyncTs
            );

            // Jalankan sinkronisasi penuh satu kali dari data_coolen terbaru agar data unit & jadwal ganti/bilas coolant sesuai
            const forceAuthoritativeMasterSync =
              auditFetchSucceeded && !hasMasterV2Sync;

            const { masterRows, settingsRows, historyRows } =
              await fetchAttachedRunningDataset();
            const masterPolSet = new Set(
              masterRows
                .filter((r) => !r.error && r.noPol)
                .map((r) => normalizeNoPol(r.noPol))
            );
            const isInitialEmptyOrIncomplete =
              loadedUnits.length === 0 ||
              loadedUnits.some((u) => u.tipe === 'BELUM DIISI');
            const hasRunningMasterUnits = loadedUnits.some((u) =>
              masterPolSet.has(normalizeNoPol(u.noPol))
            );

            const shouldRunSync =
              forceAuthoritativeMasterSync ||
              (!wasClearedAfterMasterSync &&
                (isInitialEmptyOrIncomplete || hasRunningMasterUnits));

            if (shouldRunSync) {
              const useReconcileOnly =
                !forceAuthoritativeMasterSync && !isInitialEmptyOrIncomplete;

              const built = buildEntitiesFromRunningDataset(
                masterRows,
                settingsRows,
                historyRows,
                loadedUnits,
                loadedTypes,
                loadedLogs,
                loadedOdo,
                loadedSettings.customUnitTypes,
                emailLower,
                {
                  allExistingUnitsById: allUnitsByIdRef.current,
                  allExistingLogsById: allLogsByIdRef.current,
                  allExistingOdoById: allOdoByIdRef.current,
                  reconcileOnly: useReconcileOnly,
                }
              );

              const hasChanges =
                built.upsertedUnits.length > 0 ||
                built.upsertedServiceLogs.length > 0 ||
                built.insertedOdometerLogs.length > 0;

              if (hasChanges) {
                await writeBatchUnitsAndLogsToFirestore(
                  built.upsertedUnits,
                  built.upsertedServiceLogs,
                  built.insertedOdometerLogs
                );
                loadedUnits = built.nextUnits;
                loadedLogs = built.nextLogs;
                loadedOdo = built.nextOdometerLogs;
                built.upsertedUnits.forEach((u) =>
                  allUnitsByIdRef.current.set(u.id, u)
                );
                built.upsertedServiceLogs.forEach((l) =>
                  allLogsByIdRef.current.set(l.id, l)
                );
                built.insertedOdometerLogs.forEach((o) =>
                  allOdoByIdRef.current.set(o.id, o)
                );

                const hasNewCustomTypes = Object.keys(
                  built.nextCustomUnitTypes || {}
                ).some((k) => !loadedSettings.customUnitTypes?.[k]);
                if (hasNewCustomTypes) {
                  loadedSettings = {
                    ...loadedSettings,
                    customUnitTypes: built.nextCustomUnitTypes,
                  };
                  await setDoc(
                    doc(db, 'settings', 'fleet_config'),
                    stripUndefined({
                      ...loadedSettings,
                      updatedAt: new Date().toISOString(),
                      updatedBy: emailLower,
                    })
                  ).catch((e) =>
                    handleFirestoreError(
                      e,
                      OperationType.UPDATE,
                      'settings/fleet_config'
                    )
                  );
                }

                if (forceAuthoritativeMasterSync) {
                  nextAutoSyncNotice = `Data jadwal coolant terbaru berhasil dimasukkan ulang (${built.upsertedUnits.length} unit, ${built.upsertedServiceLogs.length} riwayat servis, ${built.insertedOdometerLogs.length} odometer diperbarui).`;
                }
              }

              if (forceAuthoritativeMasterSync) {
                const syncAuditId = makeSafeId('audit');
                const syncAuditEntry: AuditLog = {
                  id: syncAuditId,
                  actorEmail: emailLower,
                  actorUid: firebaseUser.uid,
                  action: 'IMPORT',
                  entityType: 'units',
                  entityId: MASTER_COOLEN_SYNC_MARKER,
                  summary:
                    `Sinkronisasi ulang otomatis jadwal coolant (180 unit): ${built.upsertedUnits.length} unit, ${built.upsertedServiceLogs.length} servis, ${built.insertedOdometerLogs.length} odometer`.slice(
                      0,
                      390
                    ),
                  timestamp: new Date().toISOString(),
                };
                const { id: _auditDocId, ...auditPayload } = syncAuditEntry;
                await setDoc(
                  doc(db, 'audit_logs', syncAuditId),
                  stripUndefined(auditPayload)
                ).catch((err) => {
                  console.warn('Gagal mencatat audit sinkronisasi coolant:', err);
                });
                loadedAudit = [syncAuditEntry, ...loadedAudit].slice(0, 1000);
              }
            }
          } catch (err) {
            console.warn('Sinkronisasi otomatis dataset coolant gagal:', err);
            nextSyncError = getFriendlyFirestoreErrorMessage(
              err,
              'Sebagian data coolant berjalan gagal disinkronkan ke Firestore.'
            );
          }
        }
        setSyncError(nextSyncError);
        if (nextAutoSyncNotice) {
          setLastAutoSyncNotice(nextAutoSyncNotice);
        }

        if (resolvedRole === 'Admin') {
          const recovery = computeStage1LocalDiff(
            loadedUnits,
            loadedLogs,
            loadedOdo
          );
          setLocalRecoveryStats(recovery.stats);
        }

        setUnits(loadedUnits);
        setServiceTypes(loadedTypes.sort((a, b) => a.urutan - b.urutan));
        setServiceLogs(loadedLogs);
        setOdometerLogs(loadedOdo);
        setSettings(loadedSettings);
        setAuditLogs(loadedAudit);
        setAuthorizedUsers(loadedUsers);
        setStorageMode('firestore');
        setAuthError(null);
        setAuthStatus('authenticated');
      } finally {
        setSyncing(false);
      }
    },
    [
      clearWorkspaceState,
      computeStage1LocalDiff,
      writeBatchUnitsAndLogsToFirestore,
    ]
  );

  useEffect(() => {
    let mounted = true;
    testConnection().then((ok) => {
      if (mounted) setFirebaseOnline(ok);
    });

    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!mounted) return;
      setUser(firebaseUser);
      if (firebaseUser) {
        unauthorizedLatchRef.current = false;
        setAuthStatus('loading');
        try {
          await loadFirestoreOnce(firebaseUser);
        } catch (err) {
          console.error(err);
          const msg = getFriendlyFirestoreErrorMessage(
            err,
            'Gagal memverifikasi akses akun ke server.'
          );
          unauthorizedLatchRef.current = true;
          if (mounted) {
            setAuthError(msg);
            setAuthStatus('unauthorized');
            clearWorkspaceState();
          }
          await signOutFirebase().catch(() => {});
        }
      } else {
        clearWorkspaceState();
        if (unauthorizedLatchRef.current) {
          setAuthStatus('unauthorized');
        } else {
          setAuthStatus('unauthenticated');
        }
      }
      if (mounted) setLoading(false);
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, [clearWorkspaceState, loadFirestoreOnce]);

  const recordAudit = useCallback(
    async (
      action: AuditAction,
      entityType: string,
      entityId: string,
      summary: string
    ) => {
      if (!user || !actorEmail) return;
      const entry: AuditLog = {
        id: makeSafeId('audit'),
        actorEmail,
        actorUid,
        action,
        entityType,
        entityId,
        summary: summary.slice(0, 390),
        timestamp: new Date().toISOString(),
      };

      const { id, ...payload } = entry;
      await setDoc(doc(db, 'audit_logs', id), stripUndefined(payload)).catch(
        (e) => handleFirestoreError(e, OperationType.CREATE, `audit_logs/${id}`)
      );

      if (userRole === 'Admin') {
        setAuditLogs((prev) => [entry, ...prev].slice(0, 1000));
      }
    },
    [actorEmail, actorUid, user, userRole]
  );

  const assertAdmin = useCallback(() => {
    if (userRole !== 'Admin') {
      throw new Error('Anda tidak punya hak untuk aksi ini');
    }
  }, [userRole]);

  const assertInputOrAdmin = useCallback(() => {
    if (userRole !== 'Input' && userRole !== 'Admin') {
      throw new Error('Anda tidak punya hak untuk aksi ini');
    }
  }, [userRole]);

  const signInGoogle = useCallback(async () => {
    unauthorizedLatchRef.current = false;
    setAuthError(null);
    await signInWithGooglePopup();
  }, []);

  const signOutGoogle = useCallback(async () => {
    unauthorizedLatchRef.current = false;
    setAuthError(null);
    clearWorkspaceState();
    await signOutFirebase();
    setAuthStatus('unauthenticated');
  }, [clearWorkspaceState]);

  const refreshFromFirestore = useCallback(async () => {
    if (user) {
      await loadFirestoreOnce(user);
    }
  }, [loadFirestoreOnce, user]);

  const addUnit = useCallback(
    async (input: AddUnitInput): Promise<FleetUnit> => {
      assertAdmin();
      const noPol = normalizeNoPol(input.noPol);
      const id = makeUnitIdFromNoPol(noPol);
      if (units.some((u) => !u.isDeleted && u.noPol === noPol)) {
        throw new Error(`Unit dengan No Pol ${noPol} sudah terdaftar.`);
      }
      const metaUnit = allUnitsByIdRef.current.get(id);
      const now = new Date().toISOString();
      const tipeNorm = input.tipe.toUpperCase().replace(/\s+/g, ' ').trim();
      const newUnit: FleetUnit = {
        id,
        noPol,
        sopir: input.sopir.trim(),
        tipe: tipeNorm,
        merkType: input.merkType.trim(),
        tahun: input.tahun,
        aktif: input.aktif,
        odometerBerfungsi: input.odometerBerfungsi,
        jenisCairan: input.jenisCairan,
        bilasRadiatorIntervalBulan: input.bilasRadiatorIntervalBulan ?? null,
        bilasRadiatorTerakhir: input.bilasRadiatorTerakhir ?? null,
        customIntervals: {},
        rata2KmPerHari: input.rata2KmPerHari ?? null,
        currentKm: input.initialKm ?? null,
        currentKmDate:
          input.initialKm !== null && input.initialKm !== undefined
            ? input.initialKmDate || todayIso()
            : null,
        filterSolarList: sanitizeFilterSolarList(input.filterSolarList),
        filterOliIntervalOli: sanitizeFilterOliInterval(
          input.filterOliIntervalOli
        ),
        isDeleted: false,
        deletedAt: null,
        deletedBy: null,
        createdAt: metaUnit?.createdAt || now,
        createdBy: metaUnit?.createdBy || actorEmail,
        updatedAt: now,
        updatedBy: actorEmail,
      };

      let newOdo: OdometerLog | null = null;
      if (input.initialKm !== null && input.initialKm !== undefined) {
        newOdo = {
          id: makeSafeId('odo'),
          unitId: id,
          noPol,
          km: input.initialKm,
          tanggal: input.initialKmDate || todayIso(),
          sumber: 'manual',
          dicatatOleh: actorEmail,
          isDeleted: false,
          createdAt: now,
        };
      }

      if (storageMode === 'firestore') {
        const { id: unitDocId, ...unitPayload } = newUnit;
        await setDoc(
          doc(db, 'units', unitDocId),
          stripUndefined(unitPayload)
        ).catch((e) =>
          handleFirestoreError(
            e,
            metaUnit ? OperationType.UPDATE : OperationType.CREATE,
            `units/${unitDocId}`
          )
        );
        if (newOdo) {
          const { id: odoId, ...odoPayload } = newOdo;
          await setDoc(
            doc(db, 'odometer_logs', odoId),
            stripUndefined(odoPayload)
          ).catch((e) =>
            handleFirestoreError(
              e,
              OperationType.CREATE,
              `odometer_logs/${odoId}`
            )
          );
        }
      }

      allUnitsByIdRef.current.set(newUnit.id, newUnit);
      if (newOdo) allOdoByIdRef.current.set(newOdo.id, newOdo);

      setUnits((prev) => {
        const next = [...prev.filter((u) => u.id !== newUnit.id), newUnit];
        if (storageMode === 'lokal') writeLocalJson(STORAGE_KEYS.units, next);
        return next;
      });

      if (newOdo) {
        setOdometerLogs((prev) => {
          const next = [newOdo!, ...prev];
          if (storageMode === 'lokal')
            writeLocalJson(STORAGE_KEYS.odometerLogs, next);
          return next;
        });
      }

      await recordAudit(
        'CREATE',
        'units',
        id,
        `Menambah unit ${noPol} (${tipeNorm})`
      );
      return newUnit;
    },
    [actorEmail, assertAdmin, recordAudit, storageMode, units]
  );

  const updateUnit = useCallback(
    async (unitId: string, patch: Partial<FleetUnit>) => {
      assertAdmin();
      const existing = units.find((u) => u.id === unitId);
      if (!existing) throw new Error('Unit tidak ditemukan.');
      const now = new Date().toISOString();
      const nextNoPol = patch.noPol
        ? normalizeNoPol(patch.noPol)
        : existing.noPol;

      const updated: FleetUnit = {
        ...existing,
        ...patch,
        noPol: nextNoPol,
        tipe: patch.tipe
          ? patch.tipe.toUpperCase().replace(/\s+/g, ' ').trim()
          : existing.tipe,
        ...(patch.filterSolarList !== undefined
          ? { filterSolarList: sanitizeFilterSolarList(patch.filterSolarList) }
          : {}),
        ...(patch.filterOliIntervalOli !== undefined
          ? {
              filterOliIntervalOli: sanitizeFilterOliInterval(
                patch.filterOliIntervalOli
              ),
            }
          : {}),
        updatedAt: now,
        updatedBy: actorEmail,
      };

      if (storageMode === 'firestore') {
        const { id: _id, ...payload } = updated;
        await setDoc(doc(db, 'units', unitId), stripUndefined(payload)).catch(
          (e) => handleFirestoreError(e, OperationType.UPDATE, `units/${unitId}`)
        );
      }

      allUnitsByIdRef.current.set(unitId, updated);
      setUnits((prev) => {
        const next = prev.map((u) => (u.id === unitId ? updated : u));
        if (storageMode === 'lokal') writeLocalJson(STORAGE_KEYS.units, next);
        return next;
      });

      await recordAudit(
        'UPDATE',
        'units',
        unitId,
        `Memperbarui data unit ${updated.noPol}`
      );
    },
    [actorEmail, assertAdmin, recordAudit, storageMode, units]
  );

  const softDeleteUnit = useCallback(
    async (unitId: string) => {
      assertAdmin();
      const existing = units.find((u) => u.id === unitId);
      if (!existing) return;
      const now = new Date().toISOString();
      const deletedPayload: FleetUnit = {
        ...existing,
        isDeleted: true,
        deletedAt: now,
        deletedBy: actorEmail,
        updatedAt: now,
        updatedBy: actorEmail,
      };

      if (storageMode === 'firestore') {
        const { id: _id, ...payload } = deletedPayload;
        await setDoc(doc(db, 'units', unitId), stripUndefined(payload)).catch(
          (e) => handleFirestoreError(e, OperationType.UPDATE, `units/${unitId}`)
        );
      }

      allUnitsByIdRef.current.set(unitId, deletedPayload);
      setUnits((prev) => {
        const next = prev.filter((u) => u.id !== unitId);
        if (storageMode === 'lokal') writeLocalJson(STORAGE_KEYS.units, next);
        return next;
      });

      await recordAudit(
        'SOFT_DELETE',
        'units',
        unitId,
        `Menghapus (soft delete) unit ${existing.noPol}`
      );
    },
    [actorEmail, assertAdmin, recordAudit, storageMode, units]
  );

  const importUnits = useCallback(
    async (rows: ParsedImportUnitRow[], overwriteExisting: boolean) => {
      assertAdmin();
      const validRows = rows.filter((r) => !r.error && r.noPol);
      const now = new Date().toISOString();
      const existingByNoPol = new Map(units.map((u) => [u.noPol, u]));

      let created = 0;
      let updated = 0;
      let skipped = 0;

      const toUpsert: FleetUnit[] = [];
      const newCustomTypes: Record<string, boolean> = {
        ...(settings.customUnitTypes || {}),
      };

      for (const row of validRows) {
        const noPol = normalizeNoPol(row.noPol);
        const tipe = row.tipe.toUpperCase().replace(/\s+/g, ' ').trim();
        if (tipe !== 'BELUM DIISI') {
          newCustomTypes[tipe] = true;
        }
        const found = existingByNoPol.get(noPol);

        if (found) {
          if (!overwriteExisting) {
            skipped++;
            continue;
          }
          toUpsert.push({
            ...found,
            sopir: row.sopir || found.sopir,
            tipe: tipe !== 'BELUM DIISI' ? tipe : found.tipe,
            merkType: row.merkType || found.merkType,
            tahun: row.tahun ?? found.tahun,
            updatedAt: now,
            updatedBy: actorEmail,
          });
          updated++;
        } else {
          const id = makeUnitIdFromNoPol(noPol);
          const metaUnit = allUnitsByIdRef.current.get(id);
          toUpsert.push({
            id,
            noPol,
            sopir: row.sopir,
            tipe,
            merkType: row.merkType,
            tahun: row.tahun,
            aktif: true,
            odometerBerfungsi: true,
            jenisCairan: 'Coolant',
            bilasRadiatorIntervalBulan: null,
            bilasRadiatorTerakhir: null,
            customIntervals: {},
            rata2KmPerHari: null,
            currentKm: null,
            currentKmDate: null,
            isDeleted: false,
            deletedAt: null,
            deletedBy: null,
            createdAt: metaUnit?.createdAt || now,
            createdBy: metaUnit?.createdBy || actorEmail,
            updatedAt: now,
            updatedBy: actorEmail,
          });
          created++;
        }
      }

      if (storageMode === 'firestore' && toUpsert.length > 0) {
        for (let i = 0; i < toUpsert.length; i += 400) {
          const chunk = toUpsert.slice(i, i + 400);
          const batch = writeBatch(db);
          chunk.forEach((u) => {
            const { id, ...payload } = u;
            batch.set(doc(db, 'units', id), stripUndefined(payload));
          });
          await batch
            .commit()
            .catch((e) => handleFirestoreError(e, OperationType.WRITE, 'units'));
        }
        await setDoc(
          doc(db, 'settings', 'fleet_config'),
          stripUndefined({
            ...settings,
            customUnitTypes: newCustomTypes,
            updatedAt: now,
            updatedBy: actorEmail,
          })
        ).catch((e) =>
          handleFirestoreError(e, OperationType.UPDATE, 'settings/fleet_config')
        );
      }

      toUpsert.forEach((u) => allUnitsByIdRef.current.set(u.id, u));
      setUnits((prev) => {
        const map = new Map(prev.map((u) => [u.id, u]));
        toUpsert.forEach((u) => map.set(u.id, u));
        const next = Array.from(map.values());
        if (storageMode === 'lokal') writeLocalJson(STORAGE_KEYS.units, next);
        return next;
      });

      setSettings((prev) => {
        const next = { ...prev, customUnitTypes: newCustomTypes };
        if (storageMode === 'lokal') writeLocalJson(STORAGE_KEYS.settings, next);
        return next;
      });

      await recordAudit(
        'IMPORT',
        'units',
        'bulk_import',
        `Impor unit: ${created} baru, ${updated} diperbarui, ${skipped} dilewati`
      );

      return { created, updated, skipped };
    },
    [actorEmail, assertAdmin, recordAudit, settings, storageMode, units]
  );

  const importUnitSettings = useCallback(
    async (rows: ParsedImportSettingsRow[]) => {
      assertAdmin();
      const prevIds = new Set(units.map((u) => u.id));
      const built = buildEntitiesFromRunningDataset(
        [],
        rows,
        [],
        units,
        serviceTypes,
        serviceLogs,
        odometerLogs,
        settings.customUnitTypes,
        actorEmail,
        {
          allExistingUnitsById: allUnitsByIdRef.current,
          allExistingLogsById: allLogsByIdRef.current,
          allExistingOdoById: allOdoByIdRef.current,
          reconcileOnly: false,
        }
      );

      if (storageMode === 'firestore' && built.upsertedUnits.length > 0) {
        await writeBatchUnitsAndLogsToFirestore(built.upsertedUnits, [], []);
      }

      built.upsertedUnits.forEach((u) => allUnitsByIdRef.current.set(u.id, u));
      setUnits(built.nextUnits);
      if (storageMode === 'lokal') {
        writeLocalJson(STORAGE_KEYS.units, built.nextUnits);
      }

      const createdCount = built.upsertedUnits.filter(
        (u) => !prevIds.has(u.id)
      ).length;
      const updatedCount = built.upsertedUnits.length - createdCount;

      await recordAudit(
        'IMPORT',
        'units',
        'import_settings',
        `Impor pengaturan cairan/interval: ${updatedCount} diperbarui, ${createdCount} unit baru`
      );

      return { updated: updatedCount, created: createdCount };
    },
    [
      actorEmail,
      assertAdmin,
      odometerLogs,
      recordAudit,
      serviceLogs,
      serviceTypes,
      settings.customUnitTypes,
      storageMode,
      units,
      writeBatchUnitsAndLogsToFirestore,
    ]
  );

  const importServiceLogs = useCallback(
    async (rows: ParsedImportServiceLogRow[]) => {
      assertAdmin();
      const validRows = rows.filter((r) => !r.error);
      const built = buildEntitiesFromRunningDataset(
        [],
        [],
        validRows,
        units,
        serviceTypes,
        serviceLogs,
        odometerLogs,
        settings.customUnitTypes,
        actorEmail,
        {
          allExistingUnitsById: allUnitsByIdRef.current,
          allExistingLogsById: allLogsByIdRef.current,
          allExistingOdoById: allOdoByIdRef.current,
          reconcileOnly: false,
        }
      );

      if (storageMode === 'firestore') {
        await writeBatchUnitsAndLogsToFirestore(
          built.upsertedUnits,
          built.upsertedServiceLogs,
          []
        );
      }

      built.upsertedUnits.forEach((u) => allUnitsByIdRef.current.set(u.id, u));
      built.upsertedServiceLogs.forEach((l) =>
        allLogsByIdRef.current.set(l.id, l)
      );
      setUnits(built.nextUnits);
      setServiceLogs(built.nextLogs);

      if (storageMode === 'lokal') {
        writeLocalJson(STORAGE_KEYS.units, built.nextUnits);
        writeLocalJson(STORAGE_KEYS.serviceLogs, built.nextLogs);
      }

      const inserted = built.upsertedServiceLogs.length;
      const skipped = Math.max(0, validRows.length - inserted);

      await recordAudit(
        'IMPORT',
        'service_logs',
        'import_history',
        `Impor riwayat servis: ${inserted} dicatat, ${skipped} duplikat dilewati`
      );

      return { inserted, skipped };
    },
    [
      actorEmail,
      assertAdmin,
      odometerLogs,
      recordAudit,
      serviceLogs,
      serviceTypes,
      settings.customUnitTypes,
      storageMode,
      units,
      writeBatchUnitsAndLogsToFirestore,
    ]
  );

  const importMasterCoolant = useCallback(
    async (rows: ParsedImportMasterCoolantRow[]) => {
      assertAdmin();
      const validRows = rows.filter((r) => !r.error);
      const built = buildEntitiesFromRunningDataset(
        validRows,
        [],
        [],
        units,
        serviceTypes,
        serviceLogs,
        odometerLogs,
        settings.customUnitTypes,
        actorEmail,
        {
          allExistingUnitsById: allUnitsByIdRef.current,
          allExistingLogsById: allLogsByIdRef.current,
          allExistingOdoById: allOdoByIdRef.current,
          reconcileOnly: false,
        }
      );

      const now = new Date().toISOString();
      const nextSettings: FleetSettings = {
        ...settings,
        customUnitTypes: built.nextCustomUnitTypes,
      };

      if (storageMode === 'firestore') {
        await writeBatchUnitsAndLogsToFirestore(
          built.upsertedUnits,
          built.upsertedServiceLogs,
          built.insertedOdometerLogs
        );
        await setDoc(
          doc(db, 'settings', 'fleet_config'),
          stripUndefined({
            ...nextSettings,
            updatedAt: now,
            updatedBy: actorEmail,
          })
        ).catch((e) =>
          handleFirestoreError(e, OperationType.UPDATE, 'settings/fleet_config')
        );
      }

      built.upsertedUnits.forEach((u) => allUnitsByIdRef.current.set(u.id, u));
      built.upsertedServiceLogs.forEach((l) =>
        allLogsByIdRef.current.set(l.id, l)
      );
      built.insertedOdometerLogs.forEach((o) =>
        allOdoByIdRef.current.set(o.id, o)
      );
      setUnits(built.nextUnits);
      setServiceLogs(built.nextLogs);
      setOdometerLogs(built.nextOdometerLogs);
      setSettings(nextSettings);
      setSyncError(null);

      if (storageMode === 'lokal') {
        writeLocalJson(STORAGE_KEYS.units, built.nextUnits);
        writeLocalJson(STORAGE_KEYS.serviceLogs, built.nextLogs);
        writeLocalJson(STORAGE_KEYS.odometerLogs, built.nextOdometerLogs);
        writeLocalJson(STORAGE_KEYS.settings, nextSettings);
        localStorage.setItem(STORAGE_KEYS.runningSeeded, 'true');
        localStorage.setItem(STORAGE_KEYS.masterCoolenSeeded, 'true');
      }

      await recordAudit(
        'IMPORT',
        'units',
        'import_master_coolant',
        `Impor jadwal coolant lengkap: ${built.upsertedUnits.length} unit, ${built.upsertedServiceLogs.length} servis, ${built.insertedOdometerLogs.length} odometer`
      );

      return {
        unitsCount: built.upsertedUnits.length,
        logsCount: built.upsertedServiceLogs.length,
        odoCount: built.insertedOdometerLogs.length,
      };
    },
    [
      actorEmail,
      assertAdmin,
      odometerLogs,
      recordAudit,
      serviceLogs,
      serviceTypes,
      settings,
      storageMode,
      units,
      writeBatchUnitsAndLogsToFirestore,
    ]
  );

  const importAttachedRunningData = useCallback(async () => {
    assertAdmin();
    const { masterRows, settingsRows, historyRows } =
      await fetchAttachedRunningDataset();
    const built = buildEntitiesFromRunningDataset(
      masterRows,
      settingsRows,
      historyRows,
      units,
      serviceTypes,
      serviceLogs,
      odometerLogs,
      settings.customUnitTypes,
      actorEmail,
      {
        allExistingUnitsById: allUnitsByIdRef.current,
        allExistingLogsById: allLogsByIdRef.current,
        allExistingOdoById: allOdoByIdRef.current,
        reconcileOnly: false,
      }
    );

    const now = new Date().toISOString();
    const nextSettings: FleetSettings = {
      ...settings,
      customUnitTypes: built.nextCustomUnitTypes,
    };

    if (storageMode === 'firestore') {
      await writeBatchUnitsAndLogsToFirestore(
        built.upsertedUnits,
        built.upsertedServiceLogs,
        built.insertedOdometerLogs
      );
      await setDoc(
        doc(db, 'settings', 'fleet_config'),
        stripUndefined({
          ...nextSettings,
          updatedAt: now,
          updatedBy: actorEmail,
        })
      ).catch((e) =>
        handleFirestoreError(e, OperationType.UPDATE, 'settings/fleet_config')
      );
    }

    built.upsertedUnits.forEach((u) => allUnitsByIdRef.current.set(u.id, u));
    built.upsertedServiceLogs.forEach((l) =>
      allLogsByIdRef.current.set(l.id, l)
    );
    built.insertedOdometerLogs.forEach((o) =>
      allOdoByIdRef.current.set(o.id, o)
    );
    setUnits(built.nextUnits);
    setServiceLogs(built.nextLogs);
    setOdometerLogs(built.nextOdometerLogs);
    setSettings(nextSettings);
    setSyncError(null);

    if (storageMode === 'lokal') {
      writeLocalJson(STORAGE_KEYS.units, built.nextUnits);
      writeLocalJson(STORAGE_KEYS.serviceLogs, built.nextLogs);
      writeLocalJson(STORAGE_KEYS.odometerLogs, built.nextOdometerLogs);
      writeLocalJson(STORAGE_KEYS.settings, nextSettings);
      localStorage.setItem(STORAGE_KEYS.runningSeeded, 'true');
      localStorage.setItem(STORAGE_KEYS.masterCoolenSeeded, 'true');
    }

    await recordAudit(
      'IMPORT',
      'units',
      'running_csv_sync',
      `Sinkronisasi jadwal & riwayat coolant: ${built.upsertedUnits.length} unit, ${built.upsertedServiceLogs.length} servis, ${built.insertedOdometerLogs.length} odometer`
    );

    return {
      unitsCount: built.upsertedUnits.length,
      logsCount: built.upsertedServiceLogs.length,
      odoCount: built.insertedOdometerLogs.length,
    };
  }, [
    actorEmail,
    assertAdmin,
    odometerLogs,
    recordAudit,
    serviceLogs,
    serviceTypes,
    settings,
    storageMode,
    units,
    writeBatchUnitsAndLogsToFirestore,
  ]);

  const addServiceType = useCallback(
    async (input: {
      nama: string;
      intervalKm: number | null;
      intervalBulan: number | null;
      batasWaspada: number;
      batasSegera: number;
    }): Promise<ServiceType> => {
      assertAdmin();
      const now = new Date().toISOString();
      const slug = input.nama
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const id = makeSafeId('srv');
      const newType: ServiceType = {
        id,
        nama: input.nama.trim(),
        slug,
        intervalKm: input.intervalKm,
        intervalBulan: input.intervalBulan,
        batasWaspada: input.batasWaspada,
        batasSegera: input.batasSegera,
        isCore: false,
        urutan: serviceTypes.length + 1,
        isDeleted: false,
        createdAt: now,
        updatedAt: now,
      };

      if (storageMode === 'firestore') {
        const { id: _id, ...payload } = newType;
        await setDoc(
          doc(db, 'service_types', id),
          stripUndefined(payload)
        ).catch((e) =>
          handleFirestoreError(e, OperationType.CREATE, `service_types/${id}`)
        );
      }

      allTypesByIdRef.current.set(newType.id, newType);
      setServiceTypes((prev) => {
        const next = [...prev, newType].sort((a, b) => a.urutan - b.urutan);
        if (storageMode === 'lokal')
          writeLocalJson(STORAGE_KEYS.serviceTypes, next);
        return next;
      });

      await recordAudit(
        'CREATE',
        'service_types',
        id,
        `Menambah jenis servis "${newType.nama}"`
      );
      return newType;
    },
    [assertAdmin, recordAudit, serviceTypes.length, storageMode]
  );

  const updateServiceType = useCallback(
    async (serviceTypeId: string, patch: Partial<ServiceType>) => {
      assertAdmin();
      const existing = serviceTypes.find((s) => s.id === serviceTypeId);
      if (!existing) throw new Error('Jenis servis tidak ditemukan.');
      const now = new Date().toISOString();
      const updated: ServiceType = {
        ...existing,
        ...patch,
        updatedAt: now,
      };

      if (storageMode === 'firestore') {
        const { id: _id, ...payload } = updated;
        await setDoc(
          doc(db, 'service_types', serviceTypeId),
          stripUndefined(payload)
        ).catch((e) =>
          handleFirestoreError(
            e,
            OperationType.UPDATE,
            `service_types/${serviceTypeId}`
          )
        );
      }

      allTypesByIdRef.current.set(serviceTypeId, updated);
      setServiceTypes((prev) => {
        const next = prev.map((s) => (s.id === serviceTypeId ? updated : s));
        if (storageMode === 'lokal')
          writeLocalJson(STORAGE_KEYS.serviceTypes, next);
        return next;
      });

      await recordAudit(
        'UPDATE',
        'service_types',
        serviceTypeId,
        `Memperbarui jenis servis "${updated.nama}"`
      );
    },
    [assertAdmin, recordAudit, serviceTypes, storageMode]
  );

  const softDeleteServiceType = useCallback(
    async (serviceTypeId: string) => {
      assertAdmin();
      const existing = serviceTypes.find((s) => s.id === serviceTypeId);
      if (!existing) return;
      if (existing.isCore) {
        throw new Error(
          'Jenis servis bawaan (Coolant, Oli Mesin & Filter Udara) tidak dapat dihapus.'
        );
      }
      const now = new Date().toISOString();
      const deletedObj: ServiceType = {
        ...existing,
        isDeleted: true,
        deletedAt: now,
        deletedBy: actorEmail,
        updatedAt: now,
      };

      if (storageMode === 'firestore') {
        const { id: _id, ...payload } = deletedObj;
        await setDoc(
          doc(db, 'service_types', serviceTypeId),
          stripUndefined(payload)
        ).catch((e) =>
          handleFirestoreError(
            e,
            OperationType.UPDATE,
            `service_types/${serviceTypeId}`
          )
        );
      }

      allTypesByIdRef.current.set(serviceTypeId, deletedObj);
      setServiceTypes((prev) => {
        const next = prev.filter((s) => s.id !== serviceTypeId);
        if (storageMode === 'lokal')
          writeLocalJson(STORAGE_KEYS.serviceTypes, next);
        return next;
      });

      await recordAudit(
        'SOFT_DELETE',
        'service_types',
        serviceTypeId,
        `Menghapus jenis servis "${existing.nama}"`
      );
    },
    [actorEmail, assertAdmin, recordAudit, serviceTypes, storageMode]
  );

  const addServiceLog = useCallback(
    async (input: AddServiceLogInput): Promise<ServiceLog> => {
      assertInputOrAdmin();
      const unit = units.find((u) => u.id === input.unitId);
      const serviceType = serviceTypes.find(
        (s) => s.id === input.serviceTypeId
      );
      if (!unit) throw new Error('Unit tidak ditemukan.');
      if (!serviceType) throw new Error('Jenis servis tidak ditemukan.');

      const now = new Date().toISOString();
      const logId = makeSafeId('slog');
      const recorder =
        ((input.dicatatOleh || '').trim() || actorEmail || 'pengguna').slice(
          0,
          200
        );
      const cleanKm =
        input.kmSaatServis !== null &&
        input.kmSaatServis !== undefined &&
        Number.isFinite(Number(input.kmSaatServis))
          ? Math.max(0, Number(input.kmSaatServis))
          : null;
      const cleanLiter =
        input.jumlahLiter !== null &&
        input.jumlahLiter !== undefined &&
        Number.isFinite(Number(input.jumlahLiter))
          ? Math.max(0, Number(input.jumlahLiter))
          : null;

      const cleanFilterSolar =
        input.jenisKegiatan === 'Ganti'
          ? sanitizeFilterSolarList(input.filterSolarDiganti)
          : null;
      const cleanFilterOli =
        input.jenisKegiatan === 'Ganti' && input.filterOliDiganti === true
          ? true
          : null;
      const cleanKondisi =
        input.jenisKegiatan === 'Cek/Bersihkan'
          ? sanitizeKondisiTemuan(input.kondisiTemuan)
          : null;

      const newLog: ServiceLog = {
        id: logId,
        unitId: unit.id,
        noPol: unit.noPol.slice(0, 24),
        serviceTypeId: serviceType.id,
        serviceTypeName: serviceType.nama.slice(0, 80),
        tanggal: input.tanggal,
        kmSaatServis: cleanKm,
        jenisKegiatan: input.jenisKegiatan,
        itemDitambahkan:
          input.jenisKegiatan === 'Tambah'
            ? input.itemDitambahkan || 'Coolant'
            : null,
        jumlahLiter: cleanLiter,
        filterOliDiganti: cleanFilterOli,
        filterSolarDiganti: cleanFilterSolar,
        kondisiTemuan: cleanKondisi,
        catatan: input.catatan.trim().slice(0, 500),
        dicatatOleh: recorder,
        isDeleted: false,
        createdAt: now,
        updatedAt: now,
      };

      let createdOdo: OdometerLog | null = null;
      let updatedUnit: FleetUnit | null = null;
      const unitUpdatePatch: Partial<FleetUnit> = {};

      if (cleanKm !== null && unit.odometerBerfungsi) {
        createdOdo = {
          id: makeSafeId('odo'),
          unitId: unit.id,
          noPol: unit.noPol.slice(0, 24),
          km: cleanKm,
          tanggal: input.tanggal,
          sumber: 'servis',
          dicatatOleh: recorder,
          isDeleted: false,
          createdAt: now,
        };

        const shouldUpdateCurrent =
          unit.currentKmDate === null ||
          unit.currentKmDate === undefined ||
          input.tanggal >= unit.currentKmDate;

        if (shouldUpdateCurrent) {
          unitUpdatePatch.currentKm = cleanKm;
          unitUpdatePatch.currentKmDate = input.tanggal;
          unitUpdatePatch.updatedAt = now;
          unitUpdatePatch.updatedBy = recorder;
          updatedUnit = {
            ...unit,
            ...unitUpdatePatch,
          };
        }
      }

      if (input.jenisKegiatan === 'Bilas') {
        const baseUnit = updatedUnit || unit;
        if (
          !baseUnit.bilasRadiatorTerakhir ||
          input.tanggal >= baseUnit.bilasRadiatorTerakhir
        ) {
          unitUpdatePatch.bilasRadiatorTerakhir = input.tanggal;
          unitUpdatePatch.updatedAt = now;
          unitUpdatePatch.updatedBy = recorder;
          updatedUnit = {
            ...baseUnit,
            ...unitUpdatePatch,
          };
        }
      }

      if (storageMode === 'firestore') {
        const batch = writeBatch(db);
        const { id: _logId, ...logPayload } = newLog;
        batch.set(doc(db, 'service_logs', logId), stripUndefined(logPayload));
        if (createdOdo) {
          const { id: odoId, ...odoPayload } = createdOdo;
          batch.set(
            doc(db, 'odometer_logs', odoId),
            stripUndefined(odoPayload)
          );
        }
        if (updatedUnit && Object.keys(unitUpdatePatch).length > 0) {
          batch.update(
            doc(db, 'units', updatedUnit.id),
            stripUndefined(unitUpdatePatch)
          );
        }
        await batch
          .commit()
          .catch((e) =>
            handleFirestoreError(e, OperationType.WRITE, 'service_logs')
          );
      }

      allLogsByIdRef.current.set(newLog.id, newLog);
      if (createdOdo) allOdoByIdRef.current.set(createdOdo.id, createdOdo);
      if (updatedUnit) allUnitsByIdRef.current.set(updatedUnit.id, updatedUnit);

      setServiceLogs((prev) => {
        const next = [newLog, ...prev];
        if (storageMode === 'lokal')
          writeLocalJson(STORAGE_KEYS.serviceLogs, next);
        return next;
      });

      if (createdOdo) {
        setOdometerLogs((prev) => {
          const next = [createdOdo!, ...prev];
          if (storageMode === 'lokal')
            writeLocalJson(STORAGE_KEYS.odometerLogs, next);
          return next;
        });
      }

      if (updatedUnit) {
        setUnits((prev) => {
          const next = prev.map((u) =>
            u.id === updatedUnit!.id ? updatedUnit! : u
          );
          if (storageMode === 'lokal') writeLocalJson(STORAGE_KEYS.units, next);
          return next;
        });
      }

      await recordAudit(
        'CREATE',
        'service_logs',
        logId,
        `${input.jenisKegiatan} ${serviceType.nama} pada ${unit.noPol} (${input.tanggal})`
      ).catch((err) => {
        console.warn('Catatan servis tersimpan, namun audit log gagal:', err);
      });

      return newLog;
    },
    [actorEmail, assertInputOrAdmin, recordAudit, serviceTypes, storageMode, units]
  );

  const updateServiceLog = useCallback(
    async (
      logId: string,
      input: UpdateServiceLogInput
    ): Promise<ServiceLog> => {
      assertAdmin();
      const existing = serviceLogs.find((l) => l.id === logId);
      if (!existing) throw new Error('Catatan servis tidak ditemukan.');
      const unit = units.find((u) => u.id === existing.unitId);

      const now = new Date().toISOString();
      const cleanFilterSolar =
        input.jenisKegiatan === 'Ganti'
          ? sanitizeFilterSolarList(input.filterSolarDiganti)
          : null;
      const cleanFilterOli =
        input.jenisKegiatan === 'Ganti' && input.filterOliDiganti === true
          ? true
          : null;
      const cleanKondisi =
        input.jenisKegiatan === 'Cek/Bersihkan'
          ? sanitizeKondisiTemuan(input.kondisiTemuan)
          : null;

      const updatedLog: ServiceLog = {
        ...existing,
        tanggal: input.tanggal,
        kmSaatServis: input.kmSaatServis,
        jenisKegiatan: input.jenisKegiatan,
        itemDitambahkan:
          input.jenisKegiatan === 'Tambah'
            ? input.itemDitambahkan || 'Coolant'
            : null,
        jumlahLiter: input.jumlahLiter ?? null,
        filterOliDiganti: cleanFilterOli,
        filterSolarDiganti: cleanFilterSolar,
        kondisiTemuan: cleanKondisi,
        catatan: input.catatan.trim(),
        dicatatOleh: (input.dicatatOleh || '').trim() || existing.dicatatOleh,
        updatedAt: now,
      };

      const nextLogs = serviceLogs.map((l) => (l.id === logId ? updatedLog : l));
      let updatedUnit: FleetUnit | null = null;
      if (unit && (existing.jenisKegiatan === 'Bilas' || input.jenisKegiatan === 'Bilas')) {
        const latestBilasFromLogs = nextLogs
          .filter(
            (l) => !l.isDeleted && l.unitId === unit.id && l.jenisKegiatan === 'Bilas'
          )
          .reduce<string | null>(
            (max, l) => (!max || l.tanggal > max ? l.tanggal : max),
            null
          );

        let nextBilasDate = unit.bilasRadiatorTerakhir ?? null;
        if (input.jenisKegiatan === 'Bilas') {
          if (
            existing.jenisKegiatan === 'Bilas' &&
            unit.bilasRadiatorTerakhir === existing.tanggal
          ) {
            nextBilasDate = latestBilasFromLogs;
          } else if (!nextBilasDate || input.tanggal > nextBilasDate) {
            nextBilasDate = input.tanggal;
          }
        } else if (
          existing.jenisKegiatan === 'Bilas' &&
          unit.bilasRadiatorTerakhir === existing.tanggal
        ) {
          nextBilasDate = latestBilasFromLogs;
        }

        if (nextBilasDate !== (unit.bilasRadiatorTerakhir ?? null)) {
          updatedUnit = {
            ...unit,
            bilasRadiatorTerakhir: nextBilasDate,
            updatedAt: now,
            updatedBy: actorEmail,
          };
        }
      }

      if (storageMode === 'firestore') {
        const batch = writeBatch(db);
        const { id: _id, ...logPayload } = updatedLog;
        batch.set(doc(db, 'service_logs', logId), stripUndefined(logPayload));
        if (updatedUnit) {
          const { id: uId, ...uPayload } = updatedUnit;
          batch.set(doc(db, 'units', uId), stripUndefined(uPayload));
        }
        await batch
          .commit()
          .catch((e) =>
            handleFirestoreError(
              e,
              OperationType.UPDATE,
              `service_logs/${logId}`
            )
          );
      }

      allLogsByIdRef.current.set(logId, updatedLog);
      if (updatedUnit) allUnitsByIdRef.current.set(updatedUnit.id, updatedUnit);

      setServiceLogs(nextLogs);

      if (updatedUnit) {
        setUnits((prev) =>
          prev.map((u) => (u.id === updatedUnit!.id ? updatedUnit! : u))
        );
      }

      await recordAudit(
        'UPDATE',
        'service_logs',
        logId,
        `Mengubah riwayat ${updatedLog.jenisKegiatan} ${updatedLog.serviceTypeName} pada ${updatedLog.noPol} (${updatedLog.tanggal})`
      );

      return updatedLog;
    },
    [actorEmail, assertAdmin, recordAudit, serviceLogs, storageMode, units]
  );

  const softDeleteServiceLog = useCallback(
    async (logId: string) => {
      assertAdmin();
      const existing = serviceLogs.find((l) => l.id === logId);
      if (!existing) return;
      const now = new Date().toISOString();
      const deletedObj: ServiceLog = {
        ...existing,
        isDeleted: true,
        deletedAt: now,
        deletedBy: actorEmail,
        updatedAt: now,
      };

      const remainingLogs = serviceLogs.filter((l) => l.id !== logId);
      let updatedUnit: FleetUnit | null = null;
      if (existing.jenisKegiatan === 'Bilas') {
        const unit = units.find((u) => u.id === existing.unitId);
        if (unit && unit.bilasRadiatorTerakhir === existing.tanggal) {
          const latestBilas = remainingLogs
            .filter(
              (l) => !l.isDeleted && l.unitId === unit.id && l.jenisKegiatan === 'Bilas'
            )
            .reduce<string | null>(
              (max, l) => (!max || l.tanggal > max ? l.tanggal : max),
              null
            );
          updatedUnit = {
            ...unit,
            bilasRadiatorTerakhir: latestBilas,
            updatedAt: now,
            updatedBy: actorEmail,
          };
        }
      }

      if (storageMode === 'firestore') {
        const batch = writeBatch(db);
        const { id: _id, ...payload } = deletedObj;
        batch.set(doc(db, 'service_logs', logId), stripUndefined(payload));
        if (updatedUnit) {
          const { id: uId, ...uPayload } = updatedUnit;
          batch.set(doc(db, 'units', uId), stripUndefined(uPayload));
        }
        await batch
          .commit()
          .catch((e) =>
            handleFirestoreError(
              e,
              OperationType.UPDATE,
              `service_logs/${logId}`
            )
          );
      }

      allLogsByIdRef.current.set(logId, deletedObj);
      if (updatedUnit) allUnitsByIdRef.current.set(updatedUnit.id, updatedUnit);

      setServiceLogs(() => {
        if (storageMode === 'lokal')
          writeLocalJson(STORAGE_KEYS.serviceLogs, remainingLogs);
        return remainingLogs;
      });
      if (updatedUnit) {
        setUnits((prev) =>
          prev.map((u) => (u.id === updatedUnit!.id ? updatedUnit! : u))
        );
      }

      await recordAudit(
        'SOFT_DELETE',
        'service_logs',
        logId,
        `Menghapus riwayat ${existing.jenisKegiatan} ${existing.serviceTypeName} pada ${existing.noPol}`
      );
    },
    [actorEmail, assertAdmin, recordAudit, serviceLogs, storageMode, units]
  );

  const addOdometerBatch = useCallback(
    async (
      entries: BulkOdometerEntry[],
      sumber: OdometerSumber = 'manual'
    ): Promise<number> => {
      assertInputOrAdmin();
      if (entries.length === 0) return 0;
      const now = new Date().toISOString();
      const unitMap = new Map(units.map((u) => [u.id, u]));
      const newLogs: OdometerLog[] = [];
      const updatedUnitsMap = new Map<string, FleetUnit>();

      for (const entry of entries) {
        const u = unitMap.get(entry.unitId);
        if (!u) continue;
        const odo: OdometerLog = {
          id: makeSafeId('odo'),
          unitId: u.id,
          noPol: u.noPol,
          km: entry.km,
          tanggal: entry.tanggal,
          sumber,
          dicatatOleh: actorEmail,
          isDeleted: false,
          createdAt: now,
        };
        newLogs.push(odo);

        const prevUnit = updatedUnitsMap.get(u.id) || u;
        if (
          !prevUnit.currentKmDate ||
          entry.tanggal >= prevUnit.currentKmDate
        ) {
          updatedUnitsMap.set(u.id, {
            ...prevUnit,
            currentKm: entry.km,
            currentKmDate: entry.tanggal,
            updatedAt: now,
            updatedBy: actorEmail,
          });
        }
      }

      if (storageMode === 'firestore') {
        await writeBatchUnitsAndLogsToFirestore(
          Array.from(updatedUnitsMap.values()),
          [],
          newLogs
        );
      }

      newLogs.forEach((o) => allOdoByIdRef.current.set(o.id, o));
      updatedUnitsMap.forEach((u, id) => allUnitsByIdRef.current.set(id, u));

      setOdometerLogs((prev) => {
        const next = [...newLogs, ...prev];
        if (storageMode === 'lokal')
          writeLocalJson(STORAGE_KEYS.odometerLogs, next);
        return next;
      });

      setUnits((prev) => {
        const next = prev.map((u) => updatedUnitsMap.get(u.id) || u);
        if (storageMode === 'lokal') writeLocalJson(STORAGE_KEYS.units, next);
        return next;
      });

      await recordAudit(
        'CREATE',
        'odometer_logs',
        'batch',
        `Update odometer ${newLogs.length} unit (${sumber})`
      );

      return newLogs.length;
    },
    [
      actorEmail,
      assertInputOrAdmin,
      recordAudit,
      storageMode,
      units,
      writeBatchUnitsAndLogsToFirestore,
    ]
  );

  const syncGpsOdometerNow = useCallback(
    async (options?: {
      autoSaveHigher?: boolean;
      silent?: boolean;
    }): Promise<GpsSyncResult> => {
      if (gpsSyncInFlightRef.current) {
        return gpsSyncInFlightRef.current;
      }

      const canWriteOdo = userRole === 'Input' || userRole === 'Admin';
      const autoSaveHigher = options?.autoSaveHigher !== false && canWriteOdo;
      const silent = options?.silent === true;

      const task = (async (): Promise<GpsSyncResult> => {
        if (!user) {
          return {
            configured: false,
            totalFetched: 0,
            matched: 0,
            updated: 0,
            unchanged: 0,
            skippedDrops: 0,
            skippedNoOdo: 0,
            skippedOdoNonaktif: 0,
            unmatchedCount: 0,
            sampleUnmatched: [],
            vehicles: [],
            dropCandidates: [],
            syncedAt: new Date().toISOString(),
          };
        }

        setGpsSyncing(true);
        try {
          const idToken = await user.getIdToken();

          if (silent) {
            const statusRes = await fetch('/api/gps/mceasy/status', {
              method: 'GET',
              headers: {
                Accept: 'application/json',
                Authorization: `Bearer ${idToken}`,
              },
            });
            if (!statusRes.ok) {
              setMcEasyConfigured(false);
              setLastGpsError(
                'Status koneksi McEasy tidak dapat diperiksa dari server.'
              );
              return {
                configured: false,
                totalFetched: 0,
                matched: 0,
                updated: 0,
                unchanged: 0,
                skippedDrops: 0,
                skippedNoOdo: 0,
                skippedOdoNonaktif: 0,
                unmatchedCount: 0,
                sampleUnmatched: [],
                vehicles: [],
                dropCandidates: [],
                syncedAt: new Date().toISOString(),
              };
            }
            const statusData = (await statusRes.json().catch(() => null)) as {
              configured?: boolean;
            } | null;
            if (!statusData?.configured) {
              setMcEasyConfigured(false);
              setLastGpsError(
                'Token API McEasy (MCEASY_API_TOKEN) belum dipasang atau tidak valid di Secrets server.'
              );
              return {
                configured: false,
                totalFetched: 0,
                matched: 0,
                updated: 0,
                unchanged: 0,
                skippedDrops: 0,
                skippedNoOdo: 0,
                skippedOdoNonaktif: 0,
                unmatchedCount: 0,
                sampleUnmatched: [],
                vehicles: [],
                dropCandidates: [],
                syncedAt: new Date().toISOString(),
              };
            }
            setMcEasyConfigured(true);
          }

          const res = await fetch('/api/gps/mceasy/odometer', {
            method: 'GET',
            headers: {
              Accept: 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
          });

          const data = (await res.json().catch(() => null)) as {
            error?: string;
            syncedAt?: string;
            totalFetched?: number;
            vehicles?: GpsVehicleReading[];
          } | null;

          if (!res.ok) {
            const errMsg =
              data?.error || 'Gagal menarik data odometer dari API McEasy.';
            if (res.status === 412) {
              setMcEasyConfigured(false);
            }
            setLastGpsError(errMsg);
            if (silent && res.status === 412) {
              return {
                configured: false,
                totalFetched: 0,
                matched: 0,
                updated: 0,
                unchanged: 0,
                skippedDrops: 0,
                skippedNoOdo: 0,
                skippedOdoNonaktif: 0,
                unmatchedCount: 0,
                sampleUnmatched: [],
                vehicles: [],
                dropCandidates: [],
                syncedAt: new Date().toISOString(),
              };
            }
            throw new Error(errMsg);
          }

          setMcEasyConfigured(true);
          setLastGpsError(null);
          const gpsList = data?.vehicles || [];
          setMcEasyVehicles(gpsList);
          const activeUnits = units.filter((u) => !u.isDeleted && u.aktif);
          const toCompactPol = (s: string) =>
            String(s || '')
              .toUpperCase()
              .replace(/[^A-Z0-9]+/g, '');
          const unitByPol = new Map(
            activeUnits.map((u) => [normalizeNoPol(u.noPol), u])
          );
          const unitByCompactPol = new Map(
            activeUnits.map((u) => [toCompactPol(u.noPol), u])
          );
          const matchGpsUnit = (gv: GpsVehicleReading): FleetUnit | undefined => {
            const direct = unitByPol.get(normalizeNoPol(gv.noPol));
            if (direct) return direct;
            const compact =
              unitByCompactPol.get(toCompactPol(gv.noPol)) ||
              unitByCompactPol.get(toCompactPol(gv.noPolRaw));
            if (compact) return compact;

            const sources = [gv.noPolRaw, gv.noPol, gv.vehicleName];
            for (const src of sources) {
              if (!src) continue;
              const upper = src.toUpperCase();
              const matches = upper.matchAll(
                /([A-Z]{1,2})\s*[-.]?\s*(\d{1,4})\s*[-.]?\s*([A-Z]{1,3})/g
              );
              for (const m of matches) {
                const candidate = `${m[1]}${m[2]}${m[3]}`;
                const found = unitByCompactPol.get(candidate);
                if (found) return found;
              }
            }
            return undefined;
          };

          const today = todayIso();

          let matched = 0;
          let unchanged = 0;
          let skippedDrops = 0;
          let skippedNoOdo = 0;
          let skippedOdoNonaktif = 0;
          let unmatchedCount = 0;
          const sampleUnmatched: string[] = [];

          const entriesToSave: BulkOdometerEntry[] = [];
          const seenUnitIds = new Set<string>();
          const dropCandidates: GpsSyncResult['dropCandidates'] = [];

          for (const gv of gpsList) {
            const unit = matchGpsUnit(gv);
            if (!unit) {
              unmatchedCount++;
              if (sampleUnmatched.length < 5) {
                const label = (gv.noPolRaw || gv.noPol || gv.vehicleName || '').trim();
                if (label) sampleUnmatched.push(label);
              }
              continue;
            }
            if (!unit.odometerBerfungsi) {
              skippedOdoNonaktif++;
              continue;
            }
            if (
              gv.km === null ||
              gv.km === undefined ||
              Number.isNaN(gv.km) ||
              gv.km < 0
            ) {
              skippedNoOdo++;
              continue;
            }
            if (seenUnitIds.has(unit.id)) continue;
            seenUnitIds.add(unit.id);

            const roundedKm = Math.round(gv.km);
            const rawDate = gv.tanggal || today;
            const safeDate = rawDate > today ? today : rawDate;
            const prevKm = getLatestOdometerForUnit(unit, odometerLogs).km;
            matched++;

            if (prevKm === null || roundedKm > prevKm) {
              entriesToSave.push({
                unitId: unit.id,
                km: roundedKm,
                tanggal: safeDate,
              });
            } else if (roundedKm === prevKm) {
              unchanged++;
            } else {
              skippedDrops++;
              dropCandidates.push({
                unitId: unit.id,
                noPol: unit.noPol,
                gpsKm: roundedKm,
                prevKm,
                tanggal: safeDate,
                status: gv.status || '',
              });
            }
          }

          let updated = 0;
          if (autoSaveHigher && entriesToSave.length > 0) {
            updated = await addOdometerBatch(entriesToSave, 'impor');
            if (silent && updated > 0) {
              setLastAutoSyncNotice(
                `Sinkronisasi GPS McEasy otomatis: ${updated} unit diperbarui ke KM terbaru.`
              );
            }
          }

          const syncedAt = data?.syncedAt || new Date().toISOString();
          setLastGpsSyncInfo({
            syncedAt,
            totalFetched: gpsList.length,
            matched,
            updated,
            unchanged,
            skippedDrops,
          });

          if (autoSaveHigher) {
            try {
              sessionStorage.setItem('mms_mceasy_auto_sync_ts', String(Date.now()));
            } catch {
              // Abaikan jika sessionStorage tidak tersedia
            }
          }

          return {
            configured: true,
            totalFetched: gpsList.length,
            matched,
            updated,
            unchanged,
            skippedDrops,
            skippedNoOdo,
            skippedOdoNonaktif,
            unmatchedCount,
            sampleUnmatched,
            vehicles: gpsList,
            dropCandidates,
            syncedAt,
          };
        } catch (err) {
          setLastGpsError(
            err instanceof Error
              ? err.message
              : 'Gagal menarik data dari API McEasy.'
          );
          throw err;
        } finally {
          setGpsSyncing(false);
        }
      })();

      gpsSyncInFlightRef.current = task;
      try {
        return await task;
      } finally {
        gpsSyncInFlightRef.current = null;
      }
    },
    [addOdometerBatch, odometerLogs, units, user, userRole]
  );

  const fetchMcEasyVehicleTelemetry = useCallback(
    async (
      plate: string,
      externalId?: string
    ): Promise<GpsVehicleReading | null> => {
      if (!user) return null;
      const idToken = await user.getIdToken();
      const params = new URLSearchParams();
      if (plate.trim()) params.set('plate', plate.trim());
      if (externalId?.trim()) params.set('externalId', externalId.trim());

      const res = await fetch(
        `/api/gps/mceasy/vehicle-telemetry?${params.toString()}`,
        {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
        }
      );

      const data = (await res.json().catch(() => null)) as {
        error?: string;
        vehicle?: GpsVehicleReading;
      } | null;

      if (!res.ok || !data?.vehicle) {
        if (res.status === 412) {
          setMcEasyConfigured(false);
        }
        // Jangan menimpa error global McEasy jika hanya 1 unit tidak terdaftar di McEasy (mis. unit GPS.id)
        if (data?.error && res.status !== 404) {
          setLastGpsError(data.error);
        }
        return null;
      }

      const fresh = data.vehicle;
      setMcEasyConfigured(true);
      setLastGpsError(null);
      setMcEasyVehicles((prev) => {
        const toComp = (s: string) =>
          String(s || '')
            .toUpperCase()
            .replace(/[^A-Z0-9]+/g, '');
        const freshComp = toComp(fresh.noPol || fresh.noPolRaw);
        const idx = prev.findIndex(
          (v) =>
            (fresh.externalId && v.externalId === fresh.externalId) ||
            (freshComp &&
              (toComp(v.noPol) === freshComp ||
                toComp(v.noPolRaw) === freshComp))
        );
        if (idx === -1) {
          return [...prev, fresh];
        }
        const existing = prev[idx];
        const merged: GpsVehicleReading = {
          externalId: fresh.externalId || existing.externalId,
          imei: fresh.imei || existing.imei,
          noPolRaw: fresh.noPolRaw || existing.noPolRaw,
          noPol: fresh.noPol || existing.noPol,
          km: fresh.km !== null ? fresh.km : existing.km,
          tanggal: fresh.tanggal || existing.tanggal,
          vehicleName: fresh.vehicleName || existing.vehicleName,
          driverName: fresh.driverName || existing.driverName,
          status: fresh.status || existing.status,
          acc: fresh.acc !== null ? fresh.acc : existing.acc,
          latitude:
            fresh.latitude !== null ? fresh.latitude : existing.latitude,
          longitude:
            fresh.longitude !== null ? fresh.longitude : existing.longitude,
          speed: fresh.speed !== null ? fresh.speed : existing.speed,
          lastUpdate: fresh.lastUpdate || existing.lastUpdate,
          address: fresh.address || existing.address,
          isOffline:
            fresh.isOffline !== undefined && fresh.isOffline !== null
              ? fresh.isOffline
              : existing.isOffline,
          gpsSignal: fresh.gpsSignal || existing.gpsSignal,
          gsmSignal: fresh.gsmSignal || existing.gsmSignal,
          satellites:
            fresh.satellites !== undefined && fresh.satellites !== null
              ? fresh.satellites
              : existing.satellites,
          offlineSince: fresh.offlineSince || existing.offlineSince,
          offlineCount7d:
            fresh.offlineCount7d !== undefined && fresh.offlineCount7d !== null
              ? fresh.offlineCount7d
              : existing.offlineCount7d,
          offlineDurationSec:
            fresh.offlineDurationSec !== undefined &&
            fresh.offlineDurationSec !== null
              ? fresh.offlineDurationSec
              : existing.offlineDurationSec,
        };
        const next = [...prev];
        next[idx] = merged;
        return next;
      });
      return fresh;
    },
    [user]
  );

  const createMcEasyLiveViewLink = useCallback(
    async (
      plate: string,
      externalId?: string
    ): Promise<McEasyLiveViewResult> => {
      if (!user) {
        throw new Error('Silakan login terlebih dahulu untuk membuat link live tracking.');
      }
      const cleanPlate = plate.trim();
      if (!cleanPlate) {
        throw new Error('Nomor polisi kendaraan belum tersedia.');
      }
      const idToken = await user.getIdToken();
      const res = await fetch('/api/gps/mceasy/live-view', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          plate: cleanPlate,
          externalId: externalId?.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        url?: string;
        expiresAt?: string | null;
        licensePlate?: string;
      } | null;

      if (!res.ok || !data?.url) {
        if (res.status === 412) {
          setMcEasyConfigured(false);
        }
        throw new Error(
          data?.error ||
            'Gagal membuat link live tracking sementara dari McEasy.'
        );
      }

      return {
        url: data.url,
        expiresAt: data.expiresAt || null,
        licensePlate: data.licensePlate || cleanPlate,
      };
    },
    [user]
  );

  const syncGpsRef = useRef(syncGpsOdometerNow);
  syncGpsRef.current = syncGpsOdometerNow;

  useEffect(() => {
    if (
      authStatus !== 'authenticated' ||
      !user ||
      units.length === 0
    ) {
      return;
    }

    const canWriteOdo = userRole === 'Admin' || userRole === 'Input';
    const AUTO_COOLDOWN_MS = 5 * 60 * 1000;
    const INTERVAL_MS = 15 * 60 * 1000;

    let shouldSaveInitial = canWriteOdo;
    try {
      const lastTs = Number(
        sessionStorage.getItem('mms_mceasy_auto_sync_ts') || '0'
      );
      if (lastTs > 0 && Date.now() - lastTs < AUTO_COOLDOWN_MS) {
        shouldSaveInitial = false;
      }
    } catch {
      // Abaikan
    }

    // Jika cooldown masih aktif setelah refresh halaman, tetap tarik telemetri read-only agar data Unit Detail terisi
    syncGpsRef
      .current({ autoSaveHigher: shouldSaveInitial, silent: true })
      .catch((err) => {
        console.warn('Sinkronisasi otomatis GPS McEasy dilewati:', err);
      });

    if (!canWriteOdo) return;

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      syncGpsRef
        .current({ autoSaveHigher: true, silent: true })
        .catch((err) => {
          console.warn('Sinkronisasi berkala GPS McEasy dilewati:', err);
        });
    }, INTERVAL_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, [authStatus, user, userRole, units.length > 0]);

  const syncGpsIdNow = useCallback(
    async (options?: {
      autoSaveHigher?: boolean;
      silent?: boolean;
    }): Promise<GpsIdSyncResult> => {
      if (gpsIdSyncInFlightRef.current) {
        return gpsIdSyncInFlightRef.current;
      }

      const canWriteOdo = userRole === 'Input' || userRole === 'Admin';
      const autoSaveHigher = options?.autoSaveHigher !== false && canWriteOdo;
      const silent = options?.silent === true;

      const task = (async (): Promise<GpsIdSyncResult> => {
        if (!user) {
          return {
            configured: false,
            totalFetched: 0,
            matched: 0,
            updated: 0,
            unchanged: 0,
            skippedDrops: 0,
            skippedNoOdo: 0,
            skippedOdoNonaktif: 0,
            unmatchedCount: 0,
            sampleUnmatched: [],
            vehicles: [],
            dropCandidates: [],
            syncedAt: new Date().toISOString(),
            tokenIssuedAt: null,
            tokenExpiresAt: null,
          };
        }

        setGpsIdSyncing(true);
        try {
          const idToken = await user.getIdToken();

          if (silent) {
            const status = await fetchGpsIdStatus(idToken).catch(() => null);
            if (!status?.configured) {
              return {
                configured: false,
                totalFetched: 0,
                matched: 0,
                updated: 0,
                unchanged: 0,
                skippedDrops: 0,
                skippedNoOdo: 0,
                skippedOdoNonaktif: 0,
                unmatchedCount: 0,
                sampleUnmatched: [],
                vehicles: [],
                dropCandidates: [],
                syncedAt: new Date().toISOString(),
                tokenIssuedAt: null,
                tokenExpiresAt: null,
              };
            }
          }

          let resData;
          try {
            resData = await fetchGpsIdVehicles(idToken);
          } catch (err) {
            const errWithStatus = err as Error & { status?: number };
            const msg = err instanceof Error ? err.message : '';
            if (
              silent &&
              (errWithStatus.status === 412 ||
                msg.includes('belum dipasang') ||
                msg.includes('belum terbaca'))
            ) {
              return {
                configured: false,
                totalFetched: 0,
                matched: 0,
                updated: 0,
                unchanged: 0,
                skippedDrops: 0,
                skippedNoOdo: 0,
                skippedOdoNonaktif: 0,
                unmatchedCount: 0,
                sampleUnmatched: [],
                vehicles: [],
                dropCandidates: [],
                syncedAt: new Date().toISOString(),
                tokenIssuedAt: null,
                tokenExpiresAt: null,
              };
            }
            throw err;
          }

          const gpsList = resData.vehicles || [];
          setGpsIdVehicles(gpsList);

          const activeUnits = units.filter((u) => !u.isDeleted && u.aktif);
          const toCompactPol = (s: string) =>
            String(s || '')
              .toUpperCase()
              .replace(/[^A-Z0-9]+/g, '');
          const unitByPol = new Map(
            activeUnits.map((u) => [normalizeNoPol(u.noPol), u])
          );
          const unitByCompactPol = new Map(
            activeUnits.map((u) => [toCompactPol(u.noPol), u])
          );
          const matchUnit = (gv: GpsIdVehicleRecord): FleetUnit | undefined => {
            const direct = unitByPol.get(normalizeNoPol(gv.noPol || gv.plate));
            if (direct) return direct;
            const compact =
              unitByCompactPol.get(toCompactPol(gv.plate)) ||
              unitByCompactPol.get(toCompactPol(gv.noPol)) ||
              unitByCompactPol.get(toCompactPol(gv.device_name));
            if (compact) return compact;

            for (const src of [gv.plate, gv.noPol, gv.device_name]) {
              if (!src) continue;
              const matches = src
                .toUpperCase()
                .matchAll(
                  /([A-Z]{1,2})\s*[-.]?\s*(\d{1,4})\s*[-.]?\s*([A-Z]{1,3})/g
                );
              for (const m of matches) {
                const candidate = `${m[1]}${m[2]}${m[3]}`;
                const found = unitByCompactPol.get(candidate);
                if (found) return found;
              }
            }
            return undefined;
          };

          const today = todayIso();
          let matched = 0;
          let unchanged = 0;
          let skippedDrops = 0;
          let skippedNoOdo = 0;
          let skippedOdoNonaktif = 0;
          let unmatchedCount = 0;
          const sampleUnmatched: string[] = [];

          const entriesToSave: BulkOdometerEntry[] = [];
          const seenUnitIds = new Set<string>();
          const dropCandidates: GpsIdSyncResult['dropCandidates'] = [];

          for (const gv of gpsList) {
            const unit = matchUnit(gv);
            if (!unit) {
              unmatchedCount++;
              if (sampleUnmatched.length < 5) {
                const label = (gv.plate || gv.device_name || gv.imei || '').trim();
                if (label) sampleUnmatched.push(label);
              }
              continue;
            }
            if (!unit.odometerBerfungsi) {
              skippedOdoNonaktif++;
              continue;
            }
            if (
              gv.mileage === null ||
              gv.mileage === undefined ||
              Number.isNaN(gv.mileage) ||
              gv.mileage < 0
            ) {
              skippedNoOdo++;
              continue;
            }
            if (seenUnitIds.has(unit.id)) continue;
            seenUnitIds.add(unit.id);

            const roundedKm = Math.round(gv.mileage);
            const rawDate = gv.tanggal || today;
            const safeDate = rawDate > today ? today : rawDate;
            const prevKm = getLatestOdometerForUnit(unit, odometerLogs).km;
            matched++;

            if (prevKm === null || roundedKm > prevKm) {
              entriesToSave.push({
                unitId: unit.id,
                km: roundedKm,
                tanggal: safeDate,
              });
            } else if (roundedKm === prevKm) {
              unchanged++;
            } else {
              skippedDrops++;
              dropCandidates.push({
                unitId: unit.id,
                noPol: unit.noPol,
                gpsKm: roundedKm,
                prevKm,
                tanggal: safeDate,
                status: gv.acc === true ? 'ACC Nyala' : gv.acc === false ? 'ACC Mati' : '',
              });
            }
          }

          let updated = 0;
          if (autoSaveHigher && entriesToSave.length > 0) {
            updated = await addOdometerBatch(entriesToSave, 'impor');
            if (silent && updated > 0) {
              setLastAutoSyncNotice(
                `Sinkronisasi GPS.id otomatis: ${updated} unit diperbarui ke KM terbaru.`
              );
            }
          }

          const syncedAt = resData.syncedAt || new Date().toISOString();
          setLastGpsIdSyncInfo({
            syncedAt,
            totalFetched: gpsList.length,
            matched,
            updated,
            unchanged,
            skippedDrops,
            tokenIssuedAt: resData.tokenIssuedAt,
            tokenExpiresAt: resData.tokenExpiresAt,
          });

          if (autoSaveHigher) {
            try {
              sessionStorage.setItem('mms_gpsid_auto_sync_ts', String(Date.now()));
            } catch {
              // Abaikan
            }
          }

          return {
            configured: true,
            totalFetched: gpsList.length,
            matched,
            updated,
            unchanged,
            skippedDrops,
            skippedNoOdo,
            skippedOdoNonaktif,
            unmatchedCount,
            sampleUnmatched,
            vehicles: gpsList,
            dropCandidates,
            syncedAt,
            tokenIssuedAt: resData.tokenIssuedAt,
            tokenExpiresAt: resData.tokenExpiresAt,
          };
        } finally {
          setGpsIdSyncing(false);
        }
      })();

      gpsIdSyncInFlightRef.current = task;
      try {
        return await task;
      } finally {
        gpsIdSyncInFlightRef.current = null;
      }
    },
    [addOdometerBatch, odometerLogs, units, user, userRole]
  );

  const syncGpsIdRef = useRef(syncGpsIdNow);
  syncGpsIdRef.current = syncGpsIdNow;

  useEffect(() => {
    if (authStatus !== 'authenticated' || !user || units.length === 0) {
      return;
    }

    const canWriteOdo = userRole === 'Admin' || userRole === 'Input';
    const AUTO_COOLDOWN_MS = 5 * 60 * 1000;
    const INTERVAL_MS = 15 * 60 * 1000;

    let shouldSaveInitial = canWriteOdo;
    try {
      const lastTs = Number(
        sessionStorage.getItem('mms_gpsid_auto_sync_ts') || '0'
      );
      if (lastTs > 0 && Date.now() - lastTs < AUTO_COOLDOWN_MS) {
        shouldSaveInitial = false;
      }
    } catch {
      // Abaikan
    }

    // Jika cooldown masih aktif setelah refresh halaman, tetap tarik daftar GPS.id read-only agar kartu Telemetri GPS.id tetap muncul
    const initialDelayTimer = window.setTimeout(() => {
      syncGpsIdRef
        .current({ autoSaveHigher: shouldSaveInitial, silent: true })
        .catch((err) => {
          console.warn('Sinkronisasi otomatis GPS.id dilewati:', err);
        });
    }, 2500);

    if (!canWriteOdo) {
      return () => {
        window.clearTimeout(initialDelayTimer);
      };
    }

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      syncGpsIdRef
        .current({ autoSaveHigher: true, silent: true })
        .catch((err) => {
          console.warn('Sinkronisasi berkala GPS.id dilewati:', err);
        });
    }, INTERVAL_MS);

    return () => {
      window.clearTimeout(initialDelayTimer);
      window.clearInterval(timer);
    };
  }, [authStatus, user, userRole, units.length > 0]);

  const updateSettings = useCallback(
    async (patch: Partial<FleetSettings>) => {
      assertAdmin();
      const now = new Date().toISOString();
      const next: FleetSettings = {
        ...settings,
        ...patch,
        updatedAt: now,
        updatedBy: actorEmail,
      };

      if (storageMode === 'firestore') {
        await setDoc(
          doc(db, 'settings', 'fleet_config'),
          stripUndefined(next)
        ).catch((e) =>
          handleFirestoreError(
            e,
            OperationType.UPDATE,
            'settings/fleet_config'
          )
        );
      }

      setSettings(next);
      if (storageMode === 'lokal') writeLocalJson(STORAGE_KEYS.settings, next);

      await recordAudit(
        'UPDATE',
        'settings',
        'fleet_config',
        'Memperbarui pengaturan armada'
      );
    },
    [actorEmail, assertAdmin, recordAudit, settings, storageMode]
  );

  const addAuthorizedUser = useCallback(
    async (input: AddAuthorizedUserInput): Promise<AuthorizedUser> => {
      assertAdmin();
      const emailKey = input.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailKey)) {
        throw new Error('Format alamat email Google tidak valid.');
      }
      if (authorizedUsers.some((u) => u.email.toLowerCase() === emailKey)) {
        throw new Error(`Email ${emailKey} sudah terdaftar.`);
      }
      const displayName = input.displayName.trim();
      if (!displayName) {
        throw new Error('Nama pengguna wajib diisi.');
      }
      const now = new Date().toISOString();
      const newUser: AuthorizedUser = {
        email: emailKey,
        displayName: displayName.slice(0, 120),
        role: input.role,
        active: true,
        lastLoginAt: null,
        createdAt: now,
        createdBy: actorEmail,
        updatedAt: now,
        updatedBy: actorEmail,
      };

      await setDoc(
        doc(db, 'authorized_users', emailKey),
        stripUndefined(newUser)
      ).catch((e) =>
        handleFirestoreError(
          e,
          OperationType.CREATE,
          `authorized_users/${emailKey}`
        )
      );

      setAuthorizedUsers((prev) =>
        [...prev, newUser].sort((a, b) => a.email.localeCompare(b.email))
      );

      await recordAudit(
        'CREATE',
        'authorized_users',
        emailKey,
        `Menambahkan pengguna ${emailKey} dengan peran ${input.role}`
      );

      return newUser;
    },
    [actorEmail, assertAdmin, authorizedUsers, recordAudit]
  );

  const updateAuthorizedUser = useCallback(
    async (emailKeyRaw: string, patch: UpdateAuthorizedUserInput) => {
      assertAdmin();
      const emailKey = emailKeyRaw.trim().toLowerCase();
      const existing = authorizedUsers.find(
        (u) => u.email.toLowerCase() === emailKey
      );
      if (!existing) {
        throw new Error('Pengguna tidak ditemukan.');
      }

      if (
        emailKey === actorEmail &&
        ((patch.role !== undefined && patch.role !== existing.role) ||
          (patch.active !== undefined && patch.active !== existing.active))
      ) {
        throw new Error(
          'Pengguna tidak diperbolehkan mengubah peran atau status aktif dirinya sendiri.'
        );
      }

      const nextRole = patch.role ?? existing.role;
      const nextActive = patch.active ?? existing.active;
      const wasActiveAdmin = existing.active && existing.role === 'Admin';
      const remainsActiveAdmin = nextActive && nextRole === 'Admin';

      if (wasActiveAdmin && !remainsActiveAdmin) {
        const activeAdminsCount = authorizedUsers.filter(
          (u) => u.active && u.role === 'Admin'
        ).length;
        if (activeAdminsCount <= 1) {
          throw new Error(
            'Admin aktif terakhir tidak dapat dinonaktifkan atau diturunkan perannya.'
          );
        }
      }

      const now = new Date().toISOString();
      const updatePayload: Record<string, unknown> = {
        updatedAt: now,
        updatedBy: actorEmail,
      };
      if (patch.displayName !== undefined) {
        updatePayload.displayName = patch.displayName.trim().slice(0, 120);
      }
      if (patch.role !== undefined) {
        updatePayload.role = patch.role;
      }
      if (patch.active !== undefined) {
        updatePayload.active = patch.active;
      }

      await updateDoc(doc(db, 'authorized_users', emailKey), updatePayload).catch(
        (e) =>
          handleFirestoreError(
            e,
            OperationType.UPDATE,
            `authorized_users/${emailKey}`
          )
      );

      const updated: AuthorizedUser = {
        ...existing,
        ...(patch.displayName !== undefined
          ? { displayName: patch.displayName.trim().slice(0, 120) }
          : {}),
        role: nextRole,
        active: nextActive,
        updatedAt: now,
        updatedBy: actorEmail,
      };

      setAuthorizedUsers((prev) =>
        prev.map((u) => (u.email.toLowerCase() === emailKey ? updated : u))
      );

      const details: string[] = [];
      if (patch.role !== undefined && patch.role !== existing.role) {
        details.push(`peran ${existing.role} -> ${patch.role}`);
      }
      if (patch.active !== undefined && patch.active !== existing.active) {
        details.push(patch.active ? 'diaktifkan' : 'dinonaktifkan');
      }
      if (
        patch.displayName !== undefined &&
        patch.displayName.trim() !== (existing.displayName || '')
      ) {
        details.push(`nama -> ${patch.displayName.trim()}`);
      }

      await recordAudit(
        'UPDATE',
        'authorized_users',
        emailKey,
        `Memperbarui pengguna ${emailKey}${details.length > 0 ? `: ${details.join(', ')}` : ''}`
      );
    },
    [actorEmail, assertAdmin, authorizedUsers, recordAudit]
  );

  const logExportAudit = useCallback(
    async (summary: string) => {
      await recordAudit('EXPORT', 'export', makeSafeId('exp'), summary);
    },
    [recordAudit]
  );

  const loadSampleData = useCallback(async () => {
    assertAdmin();
    const sample = buildSampleDataset(actorEmail);

    const existingTypesById = allTypesByIdRef.current;
    const existingUnitsById = allUnitsByIdRef.current;
    const existingLogsById = allLogsByIdRef.current;
    const existingOdoById = allOdoByIdRef.current;

    const mergedSampleTypes = sample.serviceTypes.map((st) => {
      const existing = existingTypesById.get(st.id);
      return existing ? { ...st, createdAt: existing.createdAt } : st;
    });
    const mergedSampleUnits = sample.units.map((u) => {
      const existing = existingUnitsById.get(u.id);
      return existing
        ? {
            ...u,
            isDeleted: false,
            deletedAt: null,
            deletedBy: null,
            createdAt: existing.createdAt,
            createdBy: existing.createdBy || u.createdBy,
          }
        : u;
    });
    const mergedSampleLogs = sample.serviceLogs.map((l) => {
      const existing = existingLogsById.get(l.id);
      return existing
        ? {
            ...l,
            isDeleted: false,
            deletedAt: null,
            deletedBy: null,
            createdAt: existing.createdAt,
          }
        : l;
    });

    const activeOdoSigSet = new Set(
      odometerLogs
        .filter((o) => !o.isDeleted)
        .map((o) => `${o.unitId}|${o.tanggal}|${Math.round(o.km)}`)
    );
    const newSampleOdos: OdometerLog[] = [];
    sample.odometerLogs.forEach((o, idx) => {
      const sig = `${o.unitId}|${o.tanggal}|${Math.round(o.km)}`;
      if (activeOdoSigSet.has(sig)) return;
      const safeId = existingOdoById.has(o.id)
        ? `${o.id}_${Date.now().toString(36)}_${idx}`
        : o.id;
      activeOdoSigSet.add(sig);
      newSampleOdos.push({ ...o, id: safeId });
    });

    if (storageMode === 'firestore') {
      const typesBatch = writeBatch(db);
      let hasNewTypes = false;
      mergedSampleTypes.forEach((st) => {
        if (!existingTypesById.has(st.id)) {
          const { id, ...payload } = st;
          typesBatch.set(doc(db, 'service_types', id), stripUndefined(payload));
          hasNewTypes = true;
        }
      });
      if (hasNewTypes) {
        await typesBatch
          .commit()
          .catch((e) =>
            handleFirestoreError(e, OperationType.WRITE, 'service_types')
          );
      }
      await writeBatchUnitsAndLogsToFirestore(
        mergedSampleUnits,
        mergedSampleLogs,
        newSampleOdos
      );
    }

    mergedSampleTypes.forEach((st) => {
      if (!allTypesByIdRef.current.has(st.id)) {
        allTypesByIdRef.current.set(st.id, st);
      }
    });
    mergedSampleUnits.forEach((u) => allUnitsByIdRef.current.set(u.id, u));
    mergedSampleLogs.forEach((l) => allLogsByIdRef.current.set(l.id, l));
    newSampleOdos.forEach((o) => allOdoByIdRef.current.set(o.id, o));

    setServiceTypes((prev) => {
      const map = new Map(prev.map((st) => [st.id, st]));
      mergedSampleTypes.forEach((st) => {
        if (!map.has(st.id)) map.set(st.id, st);
      });
      return Array.from(map.values()).sort((a, b) => a.urutan - b.urutan);
    });
    setUnits((prev) => {
      const map = new Map(prev.map((u) => [u.id, u]));
      mergedSampleUnits.forEach((u) => map.set(u.id, u));
      return Array.from(map.values());
    });
    setServiceLogs((prev) => {
      const map = new Map(prev.map((l) => [l.id, l]));
      mergedSampleLogs.forEach((l) => map.set(l.id, l));
      return Array.from(map.values());
    });
    setOdometerLogs((prev) => [...newSampleOdos, ...prev]);

    await recordAudit(
      'IMPORT',
      'units',
      'sample_data',
      `Memuat ${mergedSampleUnits.length} unit data contoh untuk uji coba`
    );
  }, [
    actorEmail,
    assertAdmin,
    odometerLogs,
    recordAudit,
    storageMode,
    writeBatchUnitsAndLogsToFirestore,
  ]);

  const recoverStage1LocalData = useCallback(async () => {
    assertAdmin();
    const diff = computeStage1LocalDiff(units, serviceLogs, odometerLogs);
    const now = new Date().toISOString();

    const upsertedUnits: FleetUnit[] = diff.unitsToRecover.map((lu) => {
      const noPol = normalizeNoPol(lu.noPol);
      const id = makeUnitIdFromNoPol(noPol);
      const existingActive = units.find((u) => u.noPol === noPol);
      const metaUnit = allUnitsByIdRef.current.get(id);
      return {
        ...lu,
        id,
        noPol,
        isDeleted: false,
        deletedAt: null,
        deletedBy: null,
        createdAt: existingActive?.createdAt || metaUnit?.createdAt || lu.createdAt || now,
        createdBy: existingActive?.createdBy || metaUnit?.createdBy || lu.createdBy || actorEmail,
        updatedAt: now,
        updatedBy: actorEmail,
      };
    });

    const unitMapAfter = new Map<string, FleetUnit>(
      units.map((u) => [u.noPol, u])
    );
    upsertedUnits.forEach((u) => unitMapAfter.set(u.noPol, u));

    const upsertedLogs: ServiceLog[] = [];
    for (const ll of diff.logsToRecover) {
      const noPol = normalizeNoPol(ll.noPol);
      const targetUnit = unitMapAfter.get(noPol);
      const unitId = targetUnit?.id || makeUnitIdFromNoPol(noPol);
      const safeLogId = ll.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || makeSafeId('slog');
      const metaLog = allLogsByIdRef.current.get(safeLogId);
      upsertedLogs.push({
        ...ll,
        id: safeLogId,
        unitId,
        noPol,
        dicatatOleh: (ll.dicatatOleh || actorEmail).slice(0, 200),
        catatan: (ll.catatan || '').slice(0, 500),
        isDeleted: false,
        deletedAt: null,
        deletedBy: null,
        createdAt: metaLog?.createdAt || ll.createdAt || now,
        updatedAt: now,
      });
    }

    const insertedOdos: OdometerLog[] = [];
    diff.odosToRecover.forEach((lo, idx) => {
      const noPol = normalizeNoPol(lo.noPol);
      const unitId = unitMapAfter.get(noPol)?.id || makeUnitIdFromNoPol(noPol);
      let safeOdoId = lo.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 110) || makeSafeId('odo');
      if (allOdoByIdRef.current.has(safeOdoId)) {
        safeOdoId = `${safeOdoId.slice(0, 95)}_${Date.now().toString(36)}_${idx}`;
      }
      insertedOdos.push({
        ...lo,
        id: safeOdoId,
        unitId,
        noPol,
        dicatatOleh: (lo.dicatatOleh || actorEmail).slice(0, 200),
        isDeleted: false,
        createdAt: now,
      });
    });

    if (
      storageMode === 'firestore' &&
      (upsertedUnits.length > 0 || upsertedLogs.length > 0 || insertedOdos.length > 0)
    ) {
      await writeBatchUnitsAndLogsToFirestore(
        upsertedUnits,
        upsertedLogs,
        insertedOdos
      );
    }

    upsertedUnits.forEach((u) => allUnitsByIdRef.current.set(u.id, u));
    upsertedLogs.forEach((l) => allLogsByIdRef.current.set(l.id, l));
    insertedOdos.forEach((o) => allOdoByIdRef.current.set(o.id, o));

    setUnits((prev) => {
      const map = new Map(prev.map((u) => [u.id, u]));
      upsertedUnits.forEach((u) => map.set(u.id, u));
      return Array.from(map.values());
    });
    setServiceLogs((prev) => {
      const map = new Map(prev.map((l) => [l.id, l]));
      upsertedLogs.forEach((l) => map.set(l.id, l));
      return Array.from(map.values());
    });
    setOdometerLogs((prev) => [...insertedOdos, ...prev]);

    setLocalRecoveryStats({
      units: 0,
      logs: 0,
      odometerLogs: 0,
      hasRecoverableData: false,
    });
    localStorage.setItem('mms_fleet_stage1_recovery_dismissed', 'true');

    if (upsertedUnits.length > 0 || upsertedLogs.length > 0 || insertedOdos.length > 0) {
      await recordAudit(
        'IMPORT',
        'units',
        'stage1_local_recovery',
        `Memulihkan data lokal perangkat ke Firestore: ${upsertedUnits.length} unit, ${upsertedLogs.length} servis, ${insertedOdos.length} odometer`
      );
    }

    return {
      units: upsertedUnits.length,
      logs: upsertedLogs.length,
      odometerLogs: insertedOdos.length,
    };
  }, [
    actorEmail,
    assertAdmin,
    computeStage1LocalDiff,
    odometerLogs,
    recordAudit,
    serviceLogs,
    storageMode,
    units,
    writeBatchUnitsAndLogsToFirestore,
  ]);

  const dismissLocalRecovery = useCallback(() => {
    try {
      localStorage.setItem('mms_fleet_stage1_recovery_dismissed', 'true');
    } catch {
      // Abaikan
    }
    setLocalRecoveryStats({
      units: 0,
      logs: 0,
      odometerLogs: 0,
      hasRecoverableData: false,
    });
  }, []);

  const clearLocalOrSampleData = useCallback(async () => {
    assertAdmin();
    const now = new Date().toISOString();
    if (storageMode === 'firestore') {
      for (let i = 0; i < units.length; i += 400) {
        const batch = writeBatch(db);
        units.slice(i, i + 400).forEach((u) => {
          const { id, ...payload } = u;
          const del = {
            ...payload,
            isDeleted: true,
            deletedAt: now,
            deletedBy: actorEmail,
            updatedAt: now,
            updatedBy: actorEmail,
          };
          batch.set(doc(db, 'units', id), stripUndefined(del));
          allUnitsByIdRef.current.set(id, { id, ...del } as FleetUnit);
        });
        await batch
          .commit()
          .catch((e) =>
            handleFirestoreError(e, OperationType.WRITE, 'clear_units')
          );
      }
      for (let i = 0; i < serviceLogs.length; i += 400) {
        const batch = writeBatch(db);
        serviceLogs.slice(i, i + 400).forEach((l) => {
          const { id, ...payload } = l;
          const del = {
            ...payload,
            isDeleted: true,
            deletedAt: now,
            deletedBy: actorEmail,
          };
          batch.set(doc(db, 'service_logs', id), stripUndefined(del));
          allLogsByIdRef.current.set(id, { id, ...del } as ServiceLog);
        });
        await batch
          .commit()
          .catch((e) =>
            handleFirestoreError(e, OperationType.WRITE, 'clear_logs')
          );
      }
      for (let i = 0; i < odometerLogs.length; i += 400) {
        const batch = writeBatch(db);
        odometerLogs.slice(i, i + 400).forEach((o) => {
          const { id, ...payload } = o;
          const del = {
            ...payload,
            isDeleted: true,
            deletedAt: now,
            deletedBy: actorEmail,
          };
          batch.set(doc(db, 'odometer_logs', id), stripUndefined(del));
          allOdoByIdRef.current.set(id, { id, ...del } as OdometerLog);
        });
        await batch
          .commit()
          .catch((e) =>
            handleFirestoreError(e, OperationType.WRITE, 'clear_odo')
          );
      }
    }

    setUnits([]);
    setServiceLogs([]);
    setOdometerLogs([]);

    if (storageMode === 'lokal') {
      writeLocalJson(STORAGE_KEYS.units, []);
      writeLocalJson(STORAGE_KEYS.serviceLogs, []);
      writeLocalJson(STORAGE_KEYS.odometerLogs, []);
      localStorage.setItem(STORAGE_KEYS.runningSeeded, 'cleared');
      localStorage.setItem(STORAGE_KEYS.masterCoolenSeeded, 'cleared');
    }

    await recordAudit(
      'SOFT_DELETE',
      'units',
      'bulk_clear',
      'Mengosongkan data unit & riwayat servis'
    );
  }, [actorEmail, assertAdmin, odometerLogs, recordAudit, serviceLogs, storageMode, units]);

  const value = useMemo<FleetContextValue>(
    () => ({
      loading,
      syncing,
      gpsSyncing,
      mcEasyConfigured,
      mcEasyVehicles,
      lastGpsSyncInfo,
      lastGpsError,
      gpsIdSyncing,
      gpsIdVehicles,
      lastGpsIdSyncInfo,
      firebaseOnline,
      authStatus,
      user,
      currentUserProfile,
      userRole,
      storageMode,
      authError,
      syncError,
      clearSyncError,
      lastAutoSyncNotice,
      clearAutoSyncNotice,
      localRecoveryStats,
      recoverStage1LocalData,
      dismissLocalRecovery,
      units,
      serviceTypes,
      serviceLogs,
      odometerLogs,
      settings,
      auditLogs,
      authorizedUsers,
      signInGoogle,
      signOutGoogle,
      refreshFromFirestore,
      addUnit,
      updateUnit,
      softDeleteUnit,
      importUnits,
      importUnitSettings,
      importServiceLogs,
      importMasterCoolant,
      importAttachedRunningData,
      addServiceType,
      updateServiceType,
      softDeleteServiceType,
      addServiceLog,
      updateServiceLog,
      softDeleteServiceLog,
      addOdometerBatch,
      syncGpsOdometerNow,
      fetchMcEasyVehicleTelemetry,
      createMcEasyLiveViewLink,
      syncGpsIdNow,
      updateSettings,
      addAuthorizedUser,
      updateAuthorizedUser,
      logExportAudit,
      loadSampleData,
      clearLocalOrSampleData,
    }),
    [
      loading,
      syncing,
      gpsSyncing,
      mcEasyConfigured,
      mcEasyVehicles,
      lastGpsSyncInfo,
      lastGpsError,
      gpsIdSyncing,
      gpsIdVehicles,
      lastGpsIdSyncInfo,
      firebaseOnline,
      authStatus,
      user,
      currentUserProfile,
      userRole,
      storageMode,
      authError,
      syncError,
      clearSyncError,
      lastAutoSyncNotice,
      clearAutoSyncNotice,
      localRecoveryStats,
      recoverStage1LocalData,
      dismissLocalRecovery,
      units,
      serviceTypes,
      serviceLogs,
      odometerLogs,
      settings,
      auditLogs,
      authorizedUsers,
      signInGoogle,
      signOutGoogle,
      refreshFromFirestore,
      addUnit,
      updateUnit,
      softDeleteUnit,
      importUnits,
      importUnitSettings,
      importServiceLogs,
      importMasterCoolant,
      importAttachedRunningData,
      addServiceType,
      updateServiceType,
      softDeleteServiceType,
      addServiceLog,
      updateServiceLog,
      softDeleteServiceLog,
      addOdometerBatch,
      syncGpsOdometerNow,
      fetchMcEasyVehicleTelemetry,
      createMcEasyLiveViewLink,
      syncGpsIdNow,
      updateSettings,
      addAuthorizedUser,
      updateAuthorizedUser,
      logExportAudit,
      loadSampleData,
      clearLocalOrSampleData,
    ]
  );

  return (
    <FleetContext.Provider value={value}>{children}</FleetContext.Provider>
  );
}

export function useFleet(): FleetContextValue {
  const ctx = useContext(FleetContext);
  if (!ctx) {
    throw new Error('useFleet harus digunakan di dalam FleetProvider');
  }
  return ctx;
}

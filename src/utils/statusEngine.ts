import {
  AccuPrematureEvent,
  AccuSlotEvaluation,
  AccuSummaryEvaluation,
  BilasRadiatorStatus,
  FILTER_SOLAR_OPTIONS,
  FilterSolarItem,
  FleetSettings,
  FleetUnit,
  LeakAlertInfo,
  OdometerLog,
  PemicuType,
  ServiceLog,
  ServiceStatusCode,
  ServiceType,
  UnitServiceEvaluation,
} from '../types/fleet';

export const PRESET_UNIT_TYPES = [
  'WB',
  'CDD',
  'CDE',
  'GRANMAX',
  'FUSO',
  'CDD LONG',
] as const;

export const DEFAULT_FLEET_SETTINGS: FleetSettings = {
  leakThresholdCount: 4,
  leakThresholdDays: 30,
  defaultKmPerDay: 120,
  defaultWaspadaPct: 80,
  defaultSegeraPct: 90,
  customUnitTypes: {},
};

export const DEFAULT_CORE_SERVICE_TYPES: Omit<ServiceType, 'createdAt' | 'updatedAt'>[] = [
  {
    id: 'srv_coolant',
    nama: 'Coolant',
    slug: 'coolant',
    intervalKm: 40000,
    intervalBulan: 12,
    batasWaspada: 80,
    batasSegera: 90,
    isCore: true,
    urutan: 1,
    isDeleted: false,
  },
  {
    id: 'srv_oli_mesin',
    nama: 'Oli Mesin',
    slug: 'oli-mesin',
    intervalKm: 10000,
    intervalBulan: 4,
    batasWaspada: 80,
    batasSegera: 90,
    isCore: true,
    urutan: 2,
    isDeleted: false,
  },
  {
    id: 'srv_filter_udara',
    nama: 'Filter Udara',
    slug: 'filter-udara',
    intervalKm: 40000,
    intervalBulan: 12,
    batasWaspada: 80,
    batasSegera: 90,
    isCore: true,
    urutan: 3,
    isDeleted: false,
  },
  {
    id: 'srv_accu',
    nama: 'Accu',
    slug: 'accu',
    intervalKm: null,
    intervalBulan: 12,
    batasWaspada: 80,
    batasSegera: 90,
    isCore: true,
    urutan: 4,
    isDeleted: false,
  },
];

export function normalizeNoPol(raw: string): string {
  return raw.toUpperCase().replace(/\s+/g, ' ').trim();
}

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function makeUnitIdFromNoPol(noPol: string): string {
  const normalized = normalizeNoPol(noPol);
  const slug = normalized.replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return `unit_${slug || Date.now()}`;
}

export function todayIso(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(iso: string, days: number): string {
  const dt = parseIsoDate(iso);
  dt.setDate(dt.getDate() + Math.round(days));
  return formatIsoDate(dt);
}

export function addMonthsIso(iso: string, months: number): string {
  const dt = parseIsoDate(iso);
  const origDay = dt.getDate();
  dt.setMonth(dt.getMonth() + Math.round(months));
  // Clamp month overflow (e.g. Jan 31 + 1 month -> Feb 28)
  if (dt.getDate() < origDay) {
    dt.setDate(0);
  }
  return formatIsoDate(dt);
}

export function daysBetweenIso(startIso: string, endIso: string): number {
  const msPerDay = 86400000;
  const s = parseIsoDate(startIso).getTime();
  const e = parseIsoDate(endIso).getTime();
  return Math.round((e - s) / msPerDay);
}

export function formatTanggalId(iso: string | null | undefined): string {
  if (!iso) return '-';
  const dt = parseIsoDate(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatKm(km: number | null | undefined): string {
  if (km === null || km === undefined || Number.isNaN(km)) return '-';
  return `${Math.round(km).toLocaleString('id-ID')} km`;
}

export function isCoolantService(st: ServiceType): boolean {
  return st.slug === 'coolant' || st.nama.trim().toLowerCase() === 'coolant';
}

export function isOliMesinService(st: ServiceType): boolean {
  return st.slug === 'oli-mesin' || st.nama.trim().toLowerCase() === 'oli mesin';
}

export function isFilterUdaraService(st: ServiceType): boolean {
  return (
    st.slug === 'filter-udara' || st.nama.trim().toLowerCase() === 'filter udara'
  );
}

export function isAccuService(st: ServiceType): boolean {
  return st.slug === 'accu' || st.nama.trim().toLowerCase() === 'accu';
}

export function getUnitAccuCount(unit: FleetUnit): 1 | 2 {
  return unit.accuCount === 1 ? 1 : 2;
}

export function getUnitFilterSolarList(unit: FleetUnit): FilterSolarItem[] {
  const raw = unit.filterSolarList;
  if (!Array.isArray(raw) || raw.length === 0) {
    return [...FILTER_SOLAR_OPTIONS];
  }
  const allowed = new Set<FilterSolarItem>(FILTER_SOLAR_OPTIONS);
  const filtered = FILTER_SOLAR_OPTIONS.filter(
    (opt) => allowed.has(opt) && raw.includes(opt)
  );
  return filtered.length > 0 ? filtered : [...FILTER_SOLAR_OPTIONS];
}

export function getUnitFilterOliInterval(unit: FleetUnit): 1 | 2 {
  return unit.filterOliIntervalOli === 1 ? 1 : 2;
}

function compareLogIdOrder(aId: string, bId: string): number {
  const matchA = aId.match(/_(\d+)$/);
  const matchB = bId.match(/_(\d+)$/);
  if (matchA && matchB) {
    const diff = Number(matchA[1]) - Number(matchB[1]);
    if (diff !== 0) return diff;
  }
  return aId.localeCompare(bId);
}

export function evaluateUnitAccuSlots(
  unit: FleetUnit,
  accuServiceTypeId: string,
  allServiceLogs: ServiceLog[],
  today: string = todayIso(),
  intervalBulanMin: number = 12,
  batasWaspada: number = 80,
  batasSegera: number = 90
): AccuSummaryEvaluation {
  const accuCount = getUnitAccuCount(unit);
  const minMonths = intervalBulanMin > 0 ? intervalBulanMin : 12;

  const gantiLogsAsc = allServiceLogs
    .filter(
      (l) =>
        !l.isDeleted &&
        l.unitId === unit.id &&
        l.jenisKegiatan === 'Ganti' &&
        (l.serviceTypeId === accuServiceTypeId ||
          l.serviceTypeName.trim().toLowerCase() === 'accu')
    )
    .sort((a, b) => {
      if (a.tanggal !== b.tanggal) return a.tanggal.localeCompare(b.tanggal);
      if ((a.createdAt || '') !== (b.createdAt || '')) {
        return (a.createdAt || '').localeCompare(b.createdAt || '');
      }
      return compareLogIdOrder(a.id, b.id);
    });

  const slotStates: Record<
    1 | 2,
    {
      slotNumber: 1 | 2;
      slotLabel: 'Accu 1' | 'Accu 2';
      lastLog: ServiceLog | null;
      prematureOnCurrent: AccuPrematureEvent | null;
      prematureHistoryCount: number;
      latestPrematureEvent: AccuPrematureEvent | null;
    }
  > = {
    1: {
      slotNumber: 1,
      slotLabel: 'Accu 1',
      lastLog: null,
      prematureOnCurrent: null,
      prematureHistoryCount: 0,
      latestPrematureEvent: null,
    },
    2: {
      slotNumber: 2,
      slotLabel: 'Accu 2',
      lastLog: null,
      prematureOnCurrent: null,
      prematureHistoryCount: 0,
      latestPrematureEvent: null,
    },
  };

  for (const log of gantiLogsAsc) {
    let targets: (1 | 2)[];
    if (accuCount === 1) {
      targets = [1];
    } else if (
      log.posisiAccu === 'Keduanya' ||
      (!log.posisiAccu && log.qtyAccu === 2)
    ) {
      targets = [1, 2];
    } else if (log.posisiAccu === 'Accu 2') {
      targets = [2];
    } else if (log.posisiAccu === 'Accu 1') {
      targets = [1];
    } else {
      // Catatan 1 pcs tanpa posisi eksplisit: isi slot kosong dulu, lalu slot dengan tanggal paling lama
      if (!slotStates[1].lastLog) {
        targets = [1];
      } else if (!slotStates[2].lastLog) {
        targets = [2];
      } else if (slotStates[2].lastLog.tanggal < slotStates[1].lastLog.tanggal) {
        targets = [2];
      } else {
        targets = [1];
      }
    }

    for (const slotNum of targets) {
      const slot = slotStates[slotNum];
      if (slot.lastLog && log.tanggal > slot.lastLog.tanggal) {
        const minTarget = addMonthsIso(slot.lastLog.tanggal, minMonths);
        if (log.tanggal < minTarget) {
          const elapsedDays = Math.max(
            0,
            daysBetweenIso(slot.lastLog.tanggal, log.tanggal)
          );
          const elapsedMonths =
            Math.round((elapsedDays / 30.4375) * 10) / 10;
          const evt: AccuPrematureEvent = {
            slotNumber: slotNum,
            slotLabel: slot.slotLabel,
            prevDate: slot.lastLog.tanggal,
            newDate: log.tanggal,
            elapsedDays,
            elapsedMonths,
            newLogId: log.id,
          };
          slot.prematureOnCurrent = evt;
          slot.prematureHistoryCount += 1;
          slot.latestPrematureEvent = evt;
        } else {
          slot.prematureOnCurrent = null;
        }
      } else if (!slot.lastLog) {
        slot.prematureOnCurrent = null;
      }
      slot.lastLog = log;
    }
  }

  const activeSlotNumbers: (1 | 2)[] = accuCount === 1 ? [1] : [1, 2];
  const slots: AccuSlotEvaluation[] = activeSlotNumbers.map((slotNum) => {
    const state = slotStates[slotNum];
    const lastLog = state.lastLog;
    const lastDate = lastLog?.tanggal ?? null;
    const targetMinDate = lastDate ? addMonthsIso(lastDate, minMonths) : null;
    let pctWaktu: number | null = null;
    let elapsedMonths: number | null = null;
    let status: AccuSlotEvaluation['status'] = 'Belum Diisi';
    let activePremature: AccuPrematureEvent | null = null;

    if (lastDate && targetMinDate) {
      const totalDays = Math.max(1, daysBetweenIso(lastDate, targetMinDate));
      const elapsedDays = Math.max(0, daysBetweenIso(lastDate, today));
      pctWaktu = Math.round((elapsedDays / totalDays) * 1000) / 10;
      elapsedMonths = Math.round((elapsedDays / 30.4375) * 10) / 10;
      // Jika accu terpasang saat ini sudah bertahan >= batas minimal (today >= targetMinDate),
      // slot ini sudah terbukti Awet & Aman (tidak lagi menandai kendala aktif dari riwayat lama).
      activePremature =
        today < targetMinDate ? state.prematureOnCurrent : null;
      status = activePremature ? 'Kendala < 12 Bln' : 'Aman';
    }

    return {
      slotNumber: slotNum,
      slotLabel: state.slotLabel,
      lastLog,
      lastDate,
      targetMinDate,
      pctWaktu,
      elapsedMonths,
      merkAccu: lastLog?.merkAccu ?? null,
      kondisiAccu: lastLog?.kondisiAccu ?? null,
      status,
      prematureOnCurrent: activePremature,
      prematureHistoryCount: state.prematureHistoryCount,
    };
  });

  const populatedSlots = slots.filter((s) => s.lastDate !== null);
  const dominantSlot =
    populatedSlots.length > 0
      ? [...populatedSlots].sort((a, b) => {
          const premDiff =
            (b.prematureOnCurrent ? 1 : 0) - (a.prematureOnCurrent ? 1 : 0);
          if (premDiff !== 0) return premDiff;
          return (b.pctWaktu ?? -1) - (a.pctWaktu ?? -1);
        })[0]
      : null;

  const currentPrematures = slots
    .map((s) => s.prematureOnCurrent)
    .filter((e): e is AccuPrematureEvent => Boolean(e))
    .sort((a, b) => b.newDate.localeCompare(a.newDate));

  const allHistoricalPrematures = activeSlotNumbers
    .map((num) => slotStates[num].latestPrematureEvent)
    .filter((e): e is AccuPrematureEvent => Boolean(e))
    .sort((a, b) => b.newDate.localeCompare(a.newDate));

  return {
    accuCount,
    slots,
    dominantSlot,
    hasMissingSlot: populatedSlots.length > 0 && populatedSlots.length < slots.length,
    hasCurrentPremature: currentPrematures.length > 0,
    prematureHistoryCount: activeSlotNumbers.reduce(
      (sum, num) => sum + slotStates[num].prematureHistoryCount,
      0
    ),
    latestPrematureEvent:
      currentPrematures[0] ?? allHistoricalPrematures[0] ?? null,
  };
}

export interface FilterComponentHistory {
  filterOliIntervalOli: 1 | 2;
  lastFilterOliLog: ServiceLog | null;
  oliChangesSinceFilterOli: number;
  isFilterOliDueOnNextChange: boolean;
  filterSolarLastByPos: Record<FilterSolarItem, ServiceLog | null>;
}

export function getFilterComponentHistory(
  unit: FleetUnit,
  allServiceLogs: ServiceLog[]
): FilterComponentHistory {
  const interval = getUnitFilterOliInterval(unit);
  const unitLogsDesc = allServiceLogs
    .filter((l) => !l.isDeleted && l.unitId === unit.id)
    .sort((a, b) => {
      if (a.tanggal !== b.tanggal) return b.tanggal.localeCompare(a.tanggal);
      return b.createdAt.localeCompare(a.createdAt);
    });

  const lastFilterOliLog =
    unitLogsDesc.find((l) => l.filterOliDiganti === true) || null;

  const oliGantiLogs = unitLogsDesc.filter(
    (l) =>
      l.jenisKegiatan === 'Ganti' &&
      (l.serviceTypeId === 'srv_oli_mesin' ||
        l.serviceTypeName.trim().toLowerCase() === 'oli mesin')
  );

  let oliChangesSinceFilterOli = 0;
  for (const log of oliGantiLogs) {
    if (lastFilterOliLog) {
      if (log.id === lastFilterOliLog.id) break;
      if (
        log.tanggal < lastFilterOliLog.tanggal ||
        (log.tanggal === lastFilterOliLog.tanggal &&
          log.createdAt <= lastFilterOliLog.createdAt)
      ) {
        break;
      }
    }
    oliChangesSinceFilterOli++;
  }

  const isFilterOliDueOnNextChange =
    interval === 1 ? true : oliChangesSinceFilterOli >= 1;

  const filterSolarLastByPos: Record<FilterSolarItem, ServiceLog | null> = {
    Atas: null,
    'Bawah 1': null,
    'Bawah 2': null,
  };
  for (const pos of FILTER_SOLAR_OPTIONS) {
    filterSolarLastByPos[pos] =
      unitLogsDesc.find(
        (l) => Array.isArray(l.filterSolarDiganti) && l.filterSolarDiganti.includes(pos)
      ) || null;
  }

  return {
    filterOliIntervalOli: interval,
    lastFilterOliLog,
    oliChangesSinceFilterOli,
    isFilterOliDueOnNextChange,
    filterSolarLastByPos,
  };
}

export function getAllAvailableUnitTypes(
  units: FleetUnit[],
  settings: FleetSettings
): string[] {
  const set = new Set<string>(PRESET_UNIT_TYPES);
  if (settings.customUnitTypes) {
    Object.keys(settings.customUnitTypes).forEach((k) => {
      if (settings.customUnitTypes?.[k]) {
        set.add(k.toUpperCase().trim());
      }
    });
  }
  units.forEach((u) => {
    if (!u.isDeleted && u.tipe) {
      set.add(u.tipe.toUpperCase().trim());
    }
  });
  return Array.from(set);
}

/**
 * Mengambil pembacaan odometer terbaru per unit dari riwayat odometer
 * (fallback ke unit.currentKm jika belum ada log terpisah).
 */
export function getLatestOdometerForUnit(
  unit: FleetUnit,
  unitOdometerLogs: OdometerLog[]
): { km: number | null; tanggal: string | null } {
  const activeLogs = unitOdometerLogs
    .filter((l) => !l.isDeleted && l.unitId === unit.id)
    .sort((a, b) => {
      if (a.tanggal !== b.tanggal) return b.tanggal.localeCompare(a.tanggal);
      return b.createdAt.localeCompare(a.createdAt);
    });

  if (activeLogs.length > 0) {
    return { km: activeLogs[0].km, tanggal: activeLogs[0].tanggal };
  }
  return {
    km: unit.currentKm ?? null,
    tanggal: unit.currentKmDate ?? null,
  };
}

/**
 * Menghitung rata-rata KM/hari dari riwayat odometer unit.
 * Prioritas: 1) Nilai rata2KmPerHari khusus unit, 2) Dihitung dari riwayat odometer, 3) Nilai default pengaturan.
 */
export function computeUnitAvgKmPerDay(
  unit: FleetUnit,
  odometerLogs: OdometerLog[],
  defaultKmPerDay: number
): { avgKmPerDay: number; isDefault: boolean } {
  if (unit.rata2KmPerHari && unit.rata2KmPerHari > 0) {
    return { avgKmPerDay: unit.rata2KmPerHari, isDefault: false };
  }

  const sorted = odometerLogs
    .filter((l) => !l.isDeleted && l.unitId === unit.id)
    .sort((a, b) => {
      if (a.tanggal !== b.tanggal) return a.tanggal.localeCompare(b.tanggal);
      return a.createdAt.localeCompare(b.createdAt);
    });

  if (sorted.length >= 2) {
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const spanDays = daysBetweenIso(first.tanggal, last.tanggal);
    const deltaKm = last.km - first.km;
    if (spanDays >= 7 && deltaKm > 0) {
      const avg = Math.round((deltaKm / spanDays) * 10) / 10;
      if (avg >= 10) {
        return { avgKmPerDay: avg, isDefault: false };
      }
    }
  }

  return { avgKmPerDay: defaultKmPerDay, isDefault: true };
}

export function evaluateBilasRadiator(
  unit: FleetUnit,
  waspadaPct: number,
  segeraPct: number,
  today: string,
  allServiceLogs?: ServiceLog[]
): BilasRadiatorStatus {
  const intervalBulan = unit.bilasRadiatorIntervalBulan ?? null;
  let tanggalTerakhir = unit.bilasRadiatorTerakhir ?? null;

  if (allServiceLogs) {
    const latestBilasLog = allServiceLogs
      .filter(
        (l) =>
          !l.isDeleted &&
          l.unitId === unit.id &&
          l.jenisKegiatan === 'Bilas'
      )
      .sort((a, b) => b.tanggal.localeCompare(a.tanggal))[0];

    if (
      latestBilasLog &&
      (!tanggalTerakhir || latestBilasLog.tanggal > tanggalTerakhir)
    ) {
      tanggalTerakhir = latestBilasLog.tanggal;
    }
  }

  if (!intervalBulan || intervalBulan <= 0 || !tanggalTerakhir) {
    return {
      intervalBulan,
      tanggalTerakhir,
      jatuhTempoTanggal: null,
      pctWaktu: null,
      status: 'Belum Diisi',
    };
  }

  const jatuhTempoTanggal = addMonthsIso(tanggalTerakhir, intervalBulan);
  const totalDays = Math.max(1, daysBetweenIso(tanggalTerakhir, jatuhTempoTanggal));
  const elapsedDays = Math.max(0, daysBetweenIso(tanggalTerakhir, today));
  const pctWaktu = Math.round((elapsedDays / totalDays) * 1000) / 10;

  let status: BilasRadiatorStatus['status'] = 'Aman';
  if (pctWaktu >= 100) status = 'Lewat Jadwal';
  else if (pctWaktu >= segeraPct) status = 'Segera';
  else if (pctWaktu >= waspadaPct) status = 'Waspada';

  return {
    intervalBulan,
    tanggalTerakhir,
    jatuhTempoTanggal,
    pctWaktu,
    status,
  };
}

export function evaluateUnitService(
  unit: FleetUnit,
  serviceType: ServiceType,
  allServiceLogs: ServiceLog[],
  allOdometerLogs: OdometerLog[],
  settings: FleetSettings,
  today: string = todayIso()
): UnitServiceEvaluation {
  const override = unit.customIntervals?.[serviceType.id];
  const intervalKmDipakai =
    override && override.intervalKm !== undefined
      ? override.intervalKm
      : serviceType.intervalKm;
  const intervalBulanDipakai =
    override && override.intervalBulan !== undefined
      ? override.intervalBulan
      : serviceType.intervalBulan;
  const isOverride = Boolean(
    override &&
      (override.intervalKm !== undefined || override.intervalBulan !== undefined)
  );

  const latestOdo = getLatestOdometerForUnit(unit, allOdometerLogs);
  const { avgKmPerDay, isDefault: avgKmIsDefault } = computeUnitAvgKmPerDay(
    unit,
    allOdometerLogs,
    settings.defaultKmPerDay
  );

  // Cari catatan Ganti terbaru untuk (unit, serviceType)
  const lastGantiLog =
    allServiceLogs
      .filter(
        (l) =>
          !l.isDeleted &&
          l.unitId === unit.id &&
          l.serviceTypeId === serviceType.id &&
          l.jenisKegiatan === 'Ganti'
      )
      .sort((a, b) => {
        if (a.tanggal !== b.tanggal) return b.tanggal.localeCompare(a.tanggal);
        return b.createdAt.localeCompare(a.createdAt);
      })[0] ?? null;

  // Cari catatan Cek/Bersihkan terbaru setelah atau setara Ganti terakhir (misal untuk Filter Udara)
  const lastCekFilterLog =
    allServiceLogs
      .filter(
        (l) =>
          !l.isDeleted &&
          l.unitId === unit.id &&
          l.serviceTypeId === serviceType.id &&
          l.jenisKegiatan === 'Cek/Bersihkan' &&
          (!lastGantiLog ||
            l.tanggal > lastGantiLog.tanggal ||
            (l.tanggal === lastGantiLog.tanggal &&
              l.createdAt > lastGantiLog.createdAt))
      )
      .sort((a, b) => {
        if (a.tanggal !== b.tanggal) return b.tanggal.localeCompare(a.tanggal);
        return b.createdAt.localeCompare(a.createdAt);
      })[0] ?? null;
  const kondisiFilterUdara = lastCekFilterLog?.kondisiTemuan ?? null;

  // Kasus khusus: Layanan Accu memakai batas minimal bulan (default 12 bln) dan tracking Accu 1 / Accu 2 terpisah
  if (isAccuService(serviceType)) {
    const minBulan =
      intervalBulanDipakai && intervalBulanDipakai > 0
        ? intervalBulanDipakai
        : 12;
    const batasWaspada = serviceType.batasWaspada || settings.defaultWaspadaPct;
    const batasSegera = serviceType.batasSegera || settings.defaultSegeraPct;
    const accuSummary = evaluateUnitAccuSlots(
      unit,
      serviceType.id,
      allServiceLogs,
      today,
      minBulan,
      batasWaspada,
      batasSegera
    );

    const dominant = accuSummary.dominantSlot;
    const activeLastGanti = dominant?.lastLog ?? lastGantiLog;
    const pctWaktuAccu = dominant?.pctWaktu ?? null;
    const jatuhTempoAccu = dominant?.targetMinDate ?? null;

    if (pctWaktuAccu === null) {
      return {
        unit,
        serviceType,
        status: 'Belum Diisi',
        pctKm: null,
        pctWaktu: null,
        pctTerpakai: null,
        sortPct: -1,
        cekTanggalGanti: false,
        pemicu: null,
        intervalKmDipakai: null,
        intervalBulanDipakai: minBulan,
        isOverride,
        kmSaatIni: latestOdo.km,
        kmSaatIniTanggal: latestOdo.tanggal,
        lastGantiLog: activeLastGanti,
        lastCekFilterLog,
        kondisiFilterUdara,
        jatuhTempoTanggal: null,
        estimasiJatuhTempoKmTanggal: null,
        avgKmPerDay,
        avgKmIsDefault,
        accuSummary,
      };
    }

    const accuStatus: ServiceStatusCode = accuSummary.hasCurrentPremature
      ? 'Kendala < 12 Bln'
      : 'Aman';

    return {
      unit,
      serviceType,
      status: accuStatus,
      pctKm: null,
      pctWaktu: pctWaktuAccu,
      pctTerpakai: pctWaktuAccu,
      sortPct: accuSummary.hasCurrentPremature
        ? 200
        : Math.min(pctWaktuAccu, 200),
      cekTanggalGanti: false,
      pemicu: 'Tanggal',
      intervalKmDipakai: null,
      intervalBulanDipakai: minBulan,
      isOverride,
      kmSaatIni: latestOdo.km,
      kmSaatIniTanggal: latestOdo.tanggal,
      lastGantiLog: activeLastGanti,
      lastCekFilterLog,
      kondisiFilterUdara,
      jatuhTempoTanggal: jatuhTempoAccu,
      estimasiJatuhTempoKmTanggal: null,
      avgKmPerDay,
      avgKmIsDefault,
      accuSummary,
    };
  }

  // Kasus khusus: Unit berjenis cairan "Air Biasa" pada layanan Coolant
  if (unit.jenisCairan === 'Air Biasa' && isCoolantService(serviceType)) {
    const bilasStatus = evaluateBilasRadiator(
      unit,
      serviceType.batasWaspada || settings.defaultWaspadaPct,
      serviceType.batasSegera || settings.defaultSegeraPct,
      today,
      allServiceLogs
    );
    return {
      unit,
      serviceType,
      status: 'Air Biasa',
      pctKm: null,
      pctWaktu: bilasStatus.pctWaktu,
      pctTerpakai: bilasStatus.pctWaktu,
      sortPct: bilasStatus.pctWaktu !== null ? Math.min(bilasStatus.pctWaktu, 200) : -1,
      cekTanggalGanti: false,
      pemicu: bilasStatus.pctWaktu !== null ? 'Tanggal' : null,
      intervalKmDipakai: null,
      intervalBulanDipakai: unit.bilasRadiatorIntervalBulan ?? null,
      isOverride: false,
      kmSaatIni: latestOdo.km,
      kmSaatIniTanggal: latestOdo.tanggal,
      lastGantiLog,
      jatuhTempoTanggal: bilasStatus.jatuhTempoTanggal,
      estimasiJatuhTempoKmTanggal: null,
      avgKmPerDay,
      avgKmIsDefault,
      bilasRadiator: bilasStatus,
    };
  }

  // Cek Data jika odometer berfungsi, interval KM aktif, dan KM saat ini < KM ganti terakhir
  const rawKmSaatIni =
    latestOdo.km !== null && latestOdo.km !== undefined
      ? Number(latestOdo.km)
      : null;
  const kmSaatIni =
    rawKmSaatIni !== null && Number.isFinite(rawKmSaatIni) ? rawKmSaatIni : null;
  const rawLastGantiKm =
    lastGantiLog?.kmSaatServis !== null &&
    lastGantiLog?.kmSaatServis !== undefined
      ? Number(lastGantiLog.kmSaatServis)
      : null;
  const lastGantiKm =
    rawLastGantiKm !== null && Number.isFinite(rawLastGantiKm)
      ? rawLastGantiKm
      : null;
  const intervalKmNum =
    intervalKmDipakai !== null && intervalKmDipakai !== undefined
      ? Number(intervalKmDipakai)
      : null;

  if (
    unit.odometerBerfungsi &&
    intervalKmNum &&
    intervalKmNum > 0 &&
    kmSaatIni !== null &&
    lastGantiKm !== null &&
    kmSaatIni < lastGantiKm
  ) {
    return {
      unit,
      serviceType,
      status: 'Cek Data',
      pctKm: null,
      pctWaktu: null,
      pctTerpakai: null,
      sortPct: -1,
      cekTanggalGanti: false,
      pemicu: null,
      intervalKmDipakai: intervalKmNum,
      intervalBulanDipakai,
      isOverride,
      kmSaatIni,
      kmSaatIniTanggal: latestOdo.tanggal,
      lastGantiLog,
      lastCekFilterLog,
      kondisiFilterUdara,
      jatuhTempoTanggal:
        lastGantiLog?.tanggal && intervalBulanDipakai
          ? addMonthsIso(lastGantiLog.tanggal, intervalBulanDipakai)
          : null,
      estimasiJatuhTempoKmTanggal: null,
      avgKmPerDay,
      avgKmIsDefault,
    };
  }

  // Hitung % KM (hanya jika odometerBerfungsi = true)
  let pctKm: number | null = null;
  let estimasiJatuhTempoKmTanggal: string | null = null;
  if (
    unit.odometerBerfungsi &&
    intervalKmNum &&
    intervalKmNum > 0 &&
    kmSaatIni !== null &&
    lastGantiKm !== null
  ) {
    pctKm = Math.round(((kmSaatIni - lastGantiKm) / intervalKmNum) * 1000) / 10;
    const targetKm = lastGantiKm + intervalKmNum;
    const remainingKm = targetKm - kmSaatIni;
    const baseDate = latestOdo.tanggal || today;
    const estDays = remainingKm / Math.max(1, avgKmPerDay);
    estimasiJatuhTempoKmTanggal = addDaysIso(baseDate, estDays);
  }

  // Hitung % Waktu
  let pctWaktu: number | null = null;
  let jatuhTempoTanggal: string | null = null;
  if (
    intervalBulanDipakai &&
    intervalBulanDipakai > 0 &&
    lastGantiLog?.tanggal
  ) {
    jatuhTempoTanggal = addMonthsIso(lastGantiLog.tanggal, intervalBulanDipakai);
    const totalDays = Math.max(
      1,
      daysBetweenIso(lastGantiLog.tanggal, jatuhTempoTanggal)
    );
    const elapsedDays = Math.max(0, daysBetweenIso(lastGantiLog.tanggal, today));
    pctWaktu = Math.round((elapsedDays / totalDays) * 1000) / 10;
  }

  // Jika keduanya null -> Belum Diisi (namun jika cek kondisi Harus Ganti -> langsung Segera)
  if (pctKm === null && pctWaktu === null) {
    const forcedSegera = kondisiFilterUdara === 'Harus Ganti';
    return {
      unit,
      serviceType,
      status: forcedSegera ? 'Segera' : 'Belum Diisi',
      pctKm: null,
      pctWaktu: null,
      pctTerpakai: null,
      sortPct: forcedSegera ? 95 : -1,
      cekTanggalGanti: false,
      pemicu: null,
      intervalKmDipakai,
      intervalBulanDipakai,
      isOverride,
      kmSaatIni,
      kmSaatIniTanggal: latestOdo.tanggal,
      lastGantiLog,
      lastCekFilterLog,
      kondisiFilterUdara,
      jatuhTempoTanggal,
      estimasiJatuhTempoKmTanggal,
      avgKmPerDay,
      avgKmIsDefault,
    };
  }

  let pctTerpakai: number;
  let pemicu: PemicuType;
  if (pctKm !== null && pctWaktu !== null) {
    if (pctKm >= pctWaktu) {
      pctTerpakai = pctKm;
      pemicu = 'KM';
    } else {
      pctTerpakai = pctWaktu;
      pemicu = 'Tanggal';
    }
  } else if (pctKm !== null) {
    pctTerpakai = pctKm;
    pemicu = 'KM';
  } else {
    pctTerpakai = pctWaktu!;
    pemicu = 'Tanggal';
  }

  const batasWaspada = serviceType.batasWaspada || settings.defaultWaspadaPct;
  const batasSegera = serviceType.batasSegera || settings.defaultSegeraPct;

  let status: ServiceStatusCode = 'Aman';
  if (pctTerpakai >= 100) {
    status = 'Lewat Jadwal';
  } else if (pctTerpakai >= batasSegera || kondisiFilterUdara === 'Harus Ganti') {
    status = 'Segera';
  } else if (pctTerpakai >= batasWaspada) {
    status = 'Waspada';
  }

  const effectiveSortPct =
    kondisiFilterUdara === 'Harus Ganti'
      ? Math.max(Math.min(pctTerpakai, 200), 95)
      : Math.min(pctTerpakai, 200);

  return {
    unit,
    serviceType,
    status,
    pctKm,
    pctWaktu,
    pctTerpakai,
    sortPct: effectiveSortPct,
    cekTanggalGanti: pctTerpakai > 200,
    pemicu,
    intervalKmDipakai,
    intervalBulanDipakai,
    isOverride,
    kmSaatIni,
    kmSaatIniTanggal: latestOdo.tanggal,
    lastGantiLog,
    lastCekFilterLog,
    kondisiFilterUdara,
    jatuhTempoTanggal,
    estimasiJatuhTempoKmTanggal,
    avgKmPerDay,
    avgKmIsDefault,
  };
}

/**
 * Penanda "Curiga Bocor": jika sebuah unit ditambah sebanyak N kali dalam X hari
 * (menghitung semua jenis tambahan: Coolant, Air Biasa, Oli).
 */
export function evaluateUnitLeak(
  unitId: string,
  allServiceLogs: ServiceLog[],
  settings: FleetSettings,
  today: string = todayIso()
): LeakAlertInfo {
  const windowDays = settings.leakThresholdDays || 30;
  const thresholdCount = settings.leakThresholdCount || 4;
  const cutoffIso = addDaysIso(today, -windowDays);

  const recentTambah = allServiceLogs
    .filter(
      (l) =>
        !l.isDeleted &&
        l.unitId === unitId &&
        l.jenisKegiatan === 'Tambah' &&
        l.tanggal >= cutoffIso &&
        l.tanggal <= today
    )
    .sort((a, b) => b.tanggal.localeCompare(a.tanggal));

  const totalLiterRecent = recentTambah.reduce(
    (sum, item) => sum + (item.jumlahLiter || 0),
    0
  );

  return {
    unitId,
    isCurigaBocor: recentTambah.length >= thresholdCount,
    recentTambahCount: recentTambah.length,
    windowDays,
    thresholdCount,
    lastTambahDate: recentTambah[0]?.tanggal ?? null,
    totalLiterRecent: Math.round(totalLiterRecent * 10) / 10,
  };
}

const STATUS_RANK: Record<ServiceStatusCode, number> = {
  'Lewat Jadwal': 0,
  'Kendala < 12 Bln': 0,
  Segera: 1,
  Waspada: 2,
  'Cek Data': 3,
  Aman: 4,
  'Belum Diisi': 5,
  'Air Biasa': 6,
};

export function sortEvaluationsForPriorityList(
  evals: UnitServiceEvaluation[]
): UnitServiceEvaluation[] {
  return [...evals].sort((a, b) => {
    const rankDiff = STATUS_RANK[a.status] - STATUS_RANK[b.status];
    if (rankDiff !== 0) return rankDiff;
    if (b.sortPct !== a.sortPct) return b.sortPct - a.sortPct;
    return a.unit.noPol.localeCompare(b.unit.noPol);
  });
}

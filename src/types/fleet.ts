export type UserRole = 'Admin' | 'Input' | 'Lihat';

export interface AuthorizedUser {
  email: string;
  displayName?: string | null;
  role: UserRole;
  active: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
  createdBy: string;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

export type JenisCairan = 'Coolant' | 'Air Biasa';

export interface CustomIntervalOverride {
  intervalKm?: number | null;
  intervalBulan?: number | null;
}

export type FilterSolarItem = 'Atas' | 'Bawah 1' | 'Bawah 2';
export const FILTER_SOLAR_OPTIONS: FilterSolarItem[] = [
  'Atas',
  'Bawah 1',
  'Bawah 2',
];

export type KondisiTemuan = 'Baik' | 'Mulai Kotor' | 'Harus Ganti';
export type KondisiAccu = 'Baru' | 'Bekas';
export type PosisiAccu = 'Accu 1' | 'Accu 2' | 'Keduanya';

export interface FleetUnit {
  id: string;
  noPol: string;
  sopir: string;
  tipe: string;
  merkType: string;
  tahun: number | null;
  aktif: boolean;
  odometerBerfungsi: boolean;
  jenisCairan: JenisCairan;
  bilasRadiatorIntervalBulan?: number | null;
  bilasRadiatorTerakhir?: string | null; // YYYY-MM-DD
  customIntervals?: Record<string, CustomIntervalOverride>;
  rata2KmPerHari?: number | null;
  currentKm?: number | null;
  currentKmDate?: string | null; // YYYY-MM-DD
  filterSolarList?: FilterSolarItem[] | null;
  filterOliIntervalOli?: 1 | 2 | null;
  accuCount?: 1 | 2 | null;
  isDeleted: boolean;
  deletedAt?: string | null;
  deletedBy?: string | null;
  createdAt: string;
  createdBy?: string | null;
  updatedAt: string;
  updatedBy?: string | null;
}

export interface ServiceType {
  id: string;
  nama: string;
  slug: string; // e.g. 'coolant', 'oli-mesin', 'filter-udara'
  intervalKm: number | null;
  intervalBulan: number | null;
  batasWaspada: number; // default 80
  batasSegera: number; // default 90
  isCore: boolean;
  urutan: number;
  isDeleted: boolean;
  deletedAt?: string | null;
  deletedBy?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type JenisKegiatan = 'Ganti' | 'Tambah' | 'Bilas' | 'Cek/Bersihkan';
export type ItemDitambahkan = 'Coolant' | 'Air Biasa' | 'Oli';

export interface ServiceLog {
  id: string;
  unitId: string;
  noPol: string;
  serviceTypeId: string;
  serviceTypeName: string;
  tanggal: string; // YYYY-MM-DD
  kmSaatServis: number | null;
  jenisKegiatan: JenisKegiatan;
  itemDitambahkan?: ItemDitambahkan | null;
  jumlahLiter?: number | null;
  filterOliDiganti?: boolean | null;
  filterSolarDiganti?: FilterSolarItem[] | null;
  kondisiTemuan?: KondisiTemuan | null;
  merkCairan?: string | null;
  merkAccu?: string | null;
  kondisiAccu?: KondisiAccu | null;
  posisiAccu?: PosisiAccu | null;
  qtyAccu?: 1 | 2 | null;
  catatan: string;
  dicatatOleh: string;
  isDeleted: boolean;
  deletedAt?: string | null;
  deletedBy?: string | null;
  createdAt: string;
  updatedAt?: string | null;
}

export type OdometerSumber = 'manual' | 'impor' | 'servis';

export interface OdometerLog {
  id: string;
  unitId: string;
  noPol: string;
  km: number;
  tanggal: string; // YYYY-MM-DD
  sumber: OdometerSumber;
  dicatatOleh: string;
  isDeleted: boolean;
  deletedAt?: string | null;
  deletedBy?: string | null;
  createdAt: string;
}

export interface FleetSettings {
  leakThresholdCount: number; // default N = 4
  leakThresholdDays: number; // default X = 30
  defaultKmPerDay: number; // placeholder default = 120
  defaultWaspadaPct: number; // default 80
  defaultSegeraPct: number; // default 90
  customUnitTypes?: Record<string, boolean>;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

export type AuditAction = 'CREATE' | 'UPDATE' | 'SOFT_DELETE' | 'IMPORT' | 'EXPORT';

export interface AuditLog {
  id: string;
  actorEmail: string;
  actorUid: string;
  action: AuditAction;
  entityType: string;
  entityId: string;
  summary: string;
  timestamp: string;
}

export type ServiceStatusCode =
  | 'Lewat Jadwal'
  | 'Segera'
  | 'Waspada'
  | 'Aman'
  | 'Belum Diisi'
  | 'Air Biasa'
  | 'Cek Data'
  | 'Kendala < 12 Bln';

export type PemicuType = 'KM' | 'Tanggal' | null;

export interface BilasRadiatorStatus {
  intervalBulan: number | null;
  tanggalTerakhir: string | null;
  jatuhTempoTanggal: string | null;
  pctWaktu: number | null;
  status: 'Lewat Jadwal' | 'Segera' | 'Waspada' | 'Aman' | 'Belum Diisi';
}

export interface AccuPrematureEvent {
  slotNumber: 1 | 2;
  slotLabel: 'Accu 1' | 'Accu 2';
  prevDate: string;
  newDate: string;
  elapsedDays: number;
  elapsedMonths: number;
  newLogId: string;
}

export interface AccuSlotEvaluation {
  slotNumber: 1 | 2;
  slotLabel: 'Accu 1' | 'Accu 2';
  lastLog: ServiceLog | null;
  lastDate: string | null;
  targetMinDate: string | null;
  pctWaktu: number | null;
  elapsedMonths: number | null;
  merkAccu: string | null;
  kondisiAccu: KondisiAccu | null;
  status: 'Aman' | 'Kendala < 12 Bln' | 'Belum Diisi';
  prematureOnCurrent: AccuPrematureEvent | null;
  prematureHistoryCount: number;
}

export interface AccuSummaryEvaluation {
  accuCount: 1 | 2;
  slots: AccuSlotEvaluation[];
  dominantSlot: AccuSlotEvaluation | null;
  hasMissingSlot: boolean;
  hasCurrentPremature: boolean;
  prematureHistoryCount: number;
  latestPrematureEvent: AccuPrematureEvent | null;
}

export interface UnitServiceEvaluation {
  unit: FleetUnit;
  serviceType: ServiceType;
  status: ServiceStatusCode;
  pctKm: number | null;
  pctWaktu: number | null;
  pctTerpakai: number | null;
  sortPct: number; // capped at 200 for priority sorting
  cekTanggalGanti: boolean; // pctTerpakai > 200
  pemicu: PemicuType;
  intervalKmDipakai: number | null;
  intervalBulanDipakai: number | null;
  isOverride: boolean;
  kmSaatIni: number | null;
  kmSaatIniTanggal: string | null;
  lastGantiLog: ServiceLog | null;
  lastCekFilterLog?: ServiceLog | null;
  kondisiFilterUdara?: KondisiTemuan | null;
  jatuhTempoTanggal: string | null;
  estimasiJatuhTempoKmTanggal: string | null;
  avgKmPerDay: number;
  avgKmIsDefault: boolean;
  bilasRadiator?: BilasRadiatorStatus | null;
  accuSummary?: AccuSummaryEvaluation | null;
}

export interface LeakAlertInfo {
  unitId: string;
  isCurigaBocor: boolean;
  recentTambahCount: number;
  windowDays: number;
  thresholdCount: number;
  lastTambahDate: string | null;
  totalLiterRecent: number;
}

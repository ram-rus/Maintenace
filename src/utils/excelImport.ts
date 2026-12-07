import * as XLSX from 'xlsx';
import { JenisCairan, JenisKegiatan, KondisiAccu } from '../types/fleet';
import { normalizeNoPol } from './statusEngine';

export interface ParsedImportUnitRow {
  rowNumber: number;
  no: string;
  noPol: string;
  sopir: string;
  tipe: string;
  merkType: string;
  tahun: number | null;
  error?: string;
}

export interface ParsedImportSettingsRow {
  rowNumber: number;
  noPol: string;
  jenisCairan: JenisCairan;
  intervalKm: number | null;
  intervalBulan: number | null;
  rata2KmPerHari: number | null;
  error?: string;
}

export interface ParsedImportServiceLogRow {
  rowNumber: number;
  noPol: string;
  jenisServis: string;
  tanggal: string;
  kmSaatServis: number | null;
  kegiatan: JenisKegiatan;
  jumlahLiter: number | null;
  catatan: string;
  error?: string;
}

export interface ParsedImportMasterCoolantRow {
  rowNumber: number;
  no: string;
  noPol: string;
  sopir: string;
  tipe: string;
  merkType: string;
  tahun: number | null;
  jenisCairan: JenisCairan;
  intervalKm: number | null;
  intervalBulan: number | null;
  kmGantiTerakhir: number | null;
  tglGantiTerakhir: string;
  kmSaatIni: number | null;
  tglUpdateKm: string;
  rata2KmPerHari: number | null;
  catatan: string;
  error?: string;
}

export interface ParsedImportOliIntervalRow {
  rowNumber: number;
  no: string;
  noPol: string;
  intervalBulan: number | null;
  intervalKm: number | null;
  error?: string;
}

export interface ParsedImportAccuRow {
  rowNumber: number;
  tanggal: string;
  noPol: string;
  merkAccu: string;
  kondisiAccu: KondisiAccu;
  qtyAccu: 1 | 2;
  satuan: string;
  detectedAccuCount: 1 | 2;
  error?: string;
}

function normalizeHeader(h: unknown): string {
  return String(h ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

function readRowsFromWorkbook(buffer: ArrayBuffer): unknown[][] {
  const workbook = XLSX.read(buffer, { type: 'array', raw: true });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('File tidak memiliki sheet data.');
  }
  const sheet = workbook.Sheets[firstSheetName];
  return XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
    raw: false,
  });
}

function parseOptionalNonNegativeNumber(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return !Number.isNaN(raw) && raw >= 0 ? raw : null;
  }
  const s = String(raw ?? '').trim();
  if (!s) return null;

  // Format ribuan koma (contoh: "110,000", "322,100", "15,776.5")
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) {
    const n = Number(s.replace(/,/g, ''));
    return !Number.isNaN(n) && n >= 0 ? n : null;
  }
  // Format ribuan titik (contoh: "110.000", "15.776,5")
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
    const n = Number(s.replace(/\./g, '').replace(',', '.'));
    return !Number.isNaN(n) && n >= 0 ? n : null;
  }

  const cleaned = s.replace(/,/g, '.').replace(/[^0-9.]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return !Number.isNaN(n) && n >= 0 ? n : null;
}

const MONTH_NAME_MAP: Record<string, string> = {
  jan: '01',
  januari: '01',
  feb: '02',
  februari: '02',
  mar: '03',
  maret: '03',
  apr: '04',
  april: '04',
  may: '05',
  mei: '05',
  jun: '06',
  juni: '06',
  jul: '07',
  juli: '07',
  aug: '08',
  agu: '08',
  agt: '08',
  agustus: '08',
  sep: '09',
  sept: '09',
  september: '09',
  oct: '10',
  okt: '10',
  oktober: '10',
  nov: '11',
  nop: '11',
  november: '11',
  dec: '12',
  des: '12',
  desember: '12',
};

function normalizeExcelDate(raw: unknown): string {
  if (typeof raw === 'number' && raw > 20000 && raw < 80000) {
    const d = XLSX.SSF.parse_date_code(raw);
    if (d && d.y && d.m && d.d) {
      return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
    }
  }
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  // Serial number Excel dalam bentuk string (misal "46146")
  if (/^\d{5}$/.test(s)) {
    const serial = Number(s);
    if (serial > 20000 && serial < 80000) {
      const d = XLSX.SSF.parse_date_code(serial);
      if (d && d.y && d.m && d.d) {
        return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
      }
    }
  }

  // DD-MMM-YYYY atau DD MMM YYYY (misal "04-May-2026", "23-Nov-2026")
  const dMonY = s.match(/^(\d{1,2})[\s/-]([A-Za-z]+)[\s/-](\d{2,4})$/);
  if (dMonY) {
    const [, d, monRaw, yRaw] = dMonY;
    const m = MONTH_NAME_MAP[monRaw.toLowerCase()];
    if (m) {
      const y = yRaw.length === 2 ? `20${yRaw}` : yRaw;
      return `${y}-${m}-${d.padStart(2, '0')}`;
    }
  }

  // DD/MM/YYYY atau DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const [, d, m, y] = dmy;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // MM/DD/YY (XLSX raw:false fallback)
  const mdy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (mdy) {
    const [, m, d, yRaw] = mdy;
    const y = yRaw.length === 2 ? `20${yRaw}` : yRaw;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return s;
}

export async function parseUnitsExcelOrCsv(
  file: File
): Promise<ParsedImportUnitRow[]> {
  const buffer = await file.arrayBuffer();
  const rows = readRowsFromWorkbook(buffer);

  if (rows.length < 2) {
    throw new Error(
      'File harus memiliki baris header dan minimal 1 baris data unit.'
    );
  }

  let headerIdx = 0;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const normalized = rows[i].map(normalizeHeader);
    if (normalized.some((h) => h === 'NO POL' || h === 'NOPOL')) {
      headerIdx = i;
      break;
    }
  }

  const headers = rows[headerIdx].map(normalizeHeader);
  const findCol = (aliases: string[]): number =>
    headers.findIndex((h) => aliases.includes(h));

  const idxNo = findCol(['NO', 'NO URUT']);
  const idxNoPol = findCol(['NO POL', 'NOPOL', 'NOMOR POLISI', 'PLAT']);
  const idxSopir = findCol(['SOPIR', 'DRIVER', 'NAMA SOPIR']);
  const idxType = findCol(['TYPE', 'TIPE', 'TIPE UNIT', 'JENIS']);
  const idxMerkType = findCol(['MERK TYPE', 'MERK/TYPE', 'MERK', 'MODEL']);
  const idxTahun = findCol(['TAHUN PEMBUATAN', 'TAHUN', 'THN']);

  if (idxNoPol === -1) {
    throw new Error(
      'Kolom "NO POL" tidak ditemukan. Pastikan kolom mencakup: NO, NO POL, SOPIR, TYPE, MERK/TYPE, TAHUN PEMBUATAN.'
    );
  }

  const result: ParsedImportUnitRow[] = [];

  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.every((cell) => String(cell ?? '').trim() === '')) {
      continue;
    }

    const rawNoPol = String(row[idxNoPol] ?? '');
    const noPol = normalizeNoPol(rawNoPol);
    if (!noPol) continue;

    const no =
      idxNo >= 0 ? String(row[idxNo] ?? '').trim() : String(r - headerIdx);
    const sopir = idxSopir >= 0 ? String(row[idxSopir] ?? '').trim() : '';
    const tipeRaw = idxType >= 0 ? String(row[idxType] ?? '').trim() : '';
    const tipe = tipeRaw
      ? tipeRaw.toUpperCase().replace(/\s+/g, ' ').trim()
      : 'BELUM DIISI';
    const merkType =
      idxMerkType >= 0 ? String(row[idxMerkType] ?? '').trim() : '';
    const tahunRaw = idxTahun >= 0 ? String(row[idxTahun] ?? '').trim() : '';
    const tahunNum = tahunRaw ? Number(tahunRaw.replace(/[^0-9]/g, '')) : NaN;
    const tahun =
      !Number.isNaN(tahunNum) && tahunNum >= 1950 && tahunNum <= 2100
        ? Math.round(tahunNum)
        : null;

    let error: string | undefined;
    if (noPol.length < 2) {
      error = 'No Pol kosong atau tidak valid';
    } else if (!/^[A-Z0-9 ]+$/.test(noPol)) {
      error = 'No Pol hanya boleh huruf, angka, dan spasi';
    }

    result.push({
      rowNumber: r + 1,
      no,
      noPol,
      sopir,
      tipe,
      merkType,
      tahun,
      error,
    });
  }

  return result;
}

export function parseUnitSettingsBuffer(
  buffer: ArrayBuffer
): ParsedImportSettingsRow[] {
  const rows = readRowsFromWorkbook(buffer);
  if (rows.length < 2) {
    throw new Error('File pengaturan tidak memiliki baris data.');
  }

  const headers = rows[0].map(normalizeHeader);
  const findCol = (aliases: string[]): number =>
    headers.findIndex((h) => aliases.includes(h));

  const idxNoPol = findCol(['NO POL', 'NOPOL']);
  const idxCairan = findCol(['JENIS CAIRAN', 'CAIRAN']);
  const idxKm = findCol(['INTERVAL KM', 'KM']);
  const idxBulan = findCol(['INTERVAL BULAN', 'BULAN']);
  const idxRata = findCol(['RATA2 KM PER HARI', 'RATA KM PER HARI', 'KM PER HARI']);

  if (idxNoPol === -1) {
    throw new Error('Kolom "NO POL" tidak ditemukan pada file pengaturan.');
  }

  const result: ParsedImportSettingsRow[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.every((cell) => String(cell ?? '').trim() === '')) continue;

    const noPol = normalizeNoPol(String(row[idxNoPol] ?? ''));
    if (!noPol) continue;

    const cairanRaw =
      idxCairan >= 0 ? String(row[idxCairan] ?? '').trim().toLowerCase() : '';
    const jenisCairan: JenisCairan =
      cairanRaw.includes('air') ? 'Air Biasa' : 'Coolant';

    const intervalKm =
      idxKm >= 0 ? parseOptionalNonNegativeNumber(row[idxKm]) : null;
    const intervalBulan =
      idxBulan >= 0 ? parseOptionalNonNegativeNumber(row[idxBulan]) : null;
    const rata2KmPerHari =
      idxRata >= 0 ? parseOptionalNonNegativeNumber(row[idxRata]) : null;

    let error: string | undefined;
    if (!/^[A-Z0-9 ]+$/.test(noPol)) {
      error = 'No Pol tidak valid';
    }

    result.push({
      rowNumber: r + 1,
      noPol,
      jenisCairan,
      intervalKm: intervalKm && intervalKm > 0 ? intervalKm : null,
      intervalBulan: intervalBulan && intervalBulan > 0 ? intervalBulan : null,
      rata2KmPerHari:
        rata2KmPerHari && rata2KmPerHari > 0 ? rata2KmPerHari : null,
      error,
    });
  }
  return result;
}

export function parseServiceHistoryBuffer(
  buffer: ArrayBuffer
): ParsedImportServiceLogRow[] {
  const rows = readRowsFromWorkbook(buffer);
  if (rows.length < 2) {
    throw new Error('File riwayat servis tidak memiliki baris data.');
  }

  const headers = rows[0].map(normalizeHeader);
  const findCol = (aliases: string[]): number =>
    headers.findIndex((h) => aliases.includes(h));

  const idxNoPol = findCol(['NO POL', 'NOPOL']);
  const idxServis = findCol(['JENIS SERVIS', 'SERVIS']);
  const idxTanggal = findCol(['TANGGAL', 'TGL']);
  const idxKm = findCol(['KM SAAT SERVIS', 'KM']);
  const idxKegiatan = findCol(['KEGIATAN', 'JENIS KEGIATAN']);
  const idxLiter = findCol(['JUMLAH LITER', 'LITER']);
  const idxCatatan = findCol(['CATATAN', 'KETERANGAN']);

  if (idxNoPol === -1 || idxTanggal === -1) {
    throw new Error(
      'Kolom wajib NO POL dan TANGGAL tidak ditemukan pada file riwayat.'
    );
  }

  const result: ParsedImportServiceLogRow[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.every((cell) => String(cell ?? '').trim() === '')) continue;

    const noPol = normalizeNoPol(String(row[idxNoPol] ?? ''));
    if (!noPol) continue;

    const jenisServis =
      idxServis >= 0
        ? String(row[idxServis] ?? '').trim() || 'Coolant'
        : 'Coolant';
    const tanggal = normalizeExcelDate(row[idxTanggal]);
    const kmSaatServis =
      idxKm >= 0 ? parseOptionalNonNegativeNumber(row[idxKm]) : null;
    const kegRaw =
      idxKegiatan >= 0
        ? String(row[idxKegiatan] ?? '').trim().toLowerCase()
        : 'ganti';

    let kegiatan: JenisKegiatan = 'Ganti';
    if (kegRaw === 'tambah') kegiatan = 'Tambah';
    else if (kegRaw === 'bilas') kegiatan = 'Bilas';

    const jumlahLiter =
      idxLiter >= 0 ? parseOptionalNonNegativeNumber(row[idxLiter]) : null;
    const catatan =
      idxCatatan >= 0 ? String(row[idxCatatan] ?? '').trim() : '';

    let error: string | undefined;
    if (!/^[A-Z0-9 ]+$/.test(noPol)) {
      error = 'No Pol tidak valid';
    } else if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
      error = `Format tanggal tidak valid (${tanggal})`;
    }

    result.push({
      rowNumber: r + 1,
      noPol,
      jenisServis,
      tanggal,
      kmSaatServis,
      kegiatan,
      jumlahLiter,
      catatan,
      error,
    });
  }
  return result;
}

export function parseMasterCoolantScheduleBuffer(
  buffer: ArrayBuffer
): ParsedImportMasterCoolantRow[] {
  const rows = readRowsFromWorkbook(buffer);
  if (rows.length < 2) {
    throw new Error('File jadwal coolant tidak memiliki baris data.');
  }

  let headerIdx = -1;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const normalized = rows[i].map(normalizeHeader);
    if (
      normalized.some((h) => h === 'NO POL' || h === 'NOPOL') &&
      normalized.some((h) => h.includes('JENIS CAIRAN') || h.includes('TGL GANTI'))
    ) {
      headerIdx = i;
      break;
    }
  }

  if (headerIdx === -1) {
    throw new Error(
      'Header tabel "DATA UNIT & JADWAL GANTI AIR RADIATOR / COOLANT" tidak ditemukan.'
    );
  }

  const headers = rows[headerIdx].map(normalizeHeader);
  const findCol = (aliases: string[]): number =>
    headers.findIndex((h) => aliases.includes(h));

  const idxNo = findCol(['NO', 'NO URUT']);
  const idxNoPol = findCol(['NO POL', 'NOPOL', 'NOMOR POLISI']);
  const idxSopir = findCol(['SOPIR', 'DRIVER']);
  const idxTipe = findCol(['TIPE', 'TYPE', 'TIPE UNIT']);
  const idxMerk = findCol(['MERK TYPE', 'MERK/TYPE', 'MERK']);
  const idxTahun = findCol(['TAHUN', 'TAHUN PEMBUATAN']);
  const idxCairan = findCol(['JENIS CAIRAN', 'CAIRAN']);
  const idxIntervalKm = findCol([
    'INTERVAL GANTI KM OPSIONAL',
    'INTERVAL GANTI KM',
    'INTERVAL KM',
  ]);
  const idxIntervalBulan = findCol([
    'INTERVAL GANTI BILAS BULAN OPSIONAL',
    'INTERVAL GANTI BULAN',
    'INTERVAL BULAN',
  ]);
  const idxKmGanti = findCol([
    'KM SAAT GANTI TERAKHIR',
    'KM GANTI TERAKHIR',
    'KM SAAT SERVIS',
  ]);
  const idxTglGanti = findCol([
    'TGL GANTI BILAS TERAKHIR',
    'TGL GANTI TERAKHIR',
    'TANGGAL GANTI TERAKHIR',
  ]);
  const idxKmNow = findCol([
    'KM SAAT INI ODOMETER',
    'KM SAAT INI',
    'ODOMETER',
  ]);
  const idxTglKm = findCol(['TGL UPDATE KM', 'TANGGAL UPDATE KM']);
  const idxRata2 = findCol([
    'RATA RATA KM HARI OPSIONAL',
    'RATA RATA KM HARI',
    'RATA2 KM PER HARI',
  ]);
  const idxCatatan = findCol(['CATATAN', 'KETERANGAN']);

  if (idxNoPol === -1) {
    throw new Error('Kolom "NO POL" tidak ditemukan pada file jadwal coolant.');
  }

  const result: ParsedImportMasterCoolantRow[] = [];
  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.every((cell) => String(cell ?? '').trim() === '')) continue;

    const noPol = normalizeNoPol(String(row[idxNoPol] ?? ''));
    if (!noPol) continue;

    const no =
      idxNo >= 0 ? String(row[idxNo] ?? '').trim() : String(result.length + 1);
    const sopir = idxSopir >= 0 ? String(row[idxSopir] ?? '').trim() : '';
    const tipeRaw = idxTipe >= 0 ? String(row[idxTipe] ?? '').trim() : '';
    const tipe = tipeRaw
      ? tipeRaw.toUpperCase().replace(/\s+/g, ' ').trim()
      : 'BELUM DIISI';
    const merkType = idxMerk >= 0 ? String(row[idxMerk] ?? '').trim() : '';
    const tahunRaw = idxTahun >= 0 ? String(row[idxTahun] ?? '').trim() : '';
    const tahunNum = tahunRaw ? Number(tahunRaw.replace(/[^0-9]/g, '')) : NaN;
    const tahun =
      !Number.isNaN(tahunNum) && tahunNum >= 1950 && tahunNum <= 2100
        ? Math.round(tahunNum)
        : null;

    const cairanRaw =
      idxCairan >= 0 ? String(row[idxCairan] ?? '').trim().toLowerCase() : '';
    const jenisCairan: JenisCairan =
      cairanRaw.includes('air') ? 'Air Biasa' : 'Coolant';

    const intervalKmRaw =
      idxIntervalKm >= 0 ? parseOptionalNonNegativeNumber(row[idxIntervalKm]) : null;
    const intervalBulanRaw =
      idxIntervalBulan >= 0
        ? parseOptionalNonNegativeNumber(row[idxIntervalBulan])
        : null;
    const kmGantiTerakhir =
      idxKmGanti >= 0 ? parseOptionalNonNegativeNumber(row[idxKmGanti]) : null;
    const tglGantiTerakhir =
      idxTglGanti >= 0 ? normalizeExcelDate(row[idxTglGanti]) : '';
    const kmSaatIni =
      idxKmNow >= 0 ? parseOptionalNonNegativeNumber(row[idxKmNow]) : null;
    const tglUpdateKm =
      idxTglKm >= 0 ? normalizeExcelDate(row[idxTglKm]) : '';
    const rata2Raw =
      idxRata2 >= 0 ? parseOptionalNonNegativeNumber(row[idxRata2]) : null;

    // Kolom 34 pada sheet Excel/CSV sering tanpa header dan menyimpan keterangan tambahan
    let catatan =
      idxCatatan >= 0 ? String(row[idxCatatan] ?? '').trim() : '';
    if (!catatan && row.length > 34) {
      const trailing = row
        .slice(34)
        .map((c) => String(c ?? '').trim())
        .filter(Boolean);
      if (trailing.length > 0) {
        catatan = trailing.join(' · ');
      }
    }

    let error: string | undefined;
    if (!/^[A-Z0-9 ]+$/.test(noPol)) {
      error = 'No Pol tidak valid';
    } else if (
      tglGantiTerakhir &&
      !/^\d{4}-\d{2}-\d{2}$/.test(tglGantiTerakhir)
    ) {
      error = `Format tanggal ganti tidak valid (${tglGantiTerakhir})`;
    } else if (tglUpdateKm && !/^\d{4}-\d{2}-\d{2}$/.test(tglUpdateKm)) {
      error = `Format tanggal KM tidak valid (${tglUpdateKm})`;
    }

    result.push({
      rowNumber: r + 1,
      no,
      noPol,
      sopir,
      tipe,
      merkType,
      tahun,
      jenisCairan,
      intervalKm: intervalKmRaw && intervalKmRaw > 0 ? intervalKmRaw : null,
      intervalBulan:
        intervalBulanRaw && intervalBulanRaw > 0 ? intervalBulanRaw : null,
      kmGantiTerakhir,
      tglGantiTerakhir,
      kmSaatIni,
      tglUpdateKm,
      rata2KmPerHari: rata2Raw && rata2Raw > 0 ? rata2Raw : null,
      catatan,
      error,
    });
  }

  return result;
}

export async function fetchAttachedRunningDataset(): Promise<{
  masterRows: ParsedImportMasterCoolantRow[];
  settingsRows: ParsedImportSettingsRow[];
  historyRows: ParsedImportServiceLogRow[];
}> {
  const [resMaster, resSettings, resHistory] = await Promise.all([
    fetch('/assets/aistudio/data_coolen_cd2692ee.csv'),
    fetch('/assets/aistudio/02_pengaturan_coolant_per_unit_ea928950.csv'),
    fetch('/assets/aistudio/03_riwayat_servis_coolant_245e981b.csv'),
  ]);

  if (!resMaster.ok && !resSettings.ok) {
    throw new Error('Berkas CSV jadwal coolant bawaan tidak ditemukan.');
  }

  const masterRows = resMaster.ok
    ? parseMasterCoolantScheduleBuffer(await resMaster.arrayBuffer())
    : [];
  const settingsRows = resSettings.ok
    ? parseUnitSettingsBuffer(await resSettings.arrayBuffer())
    : [];
  const historyRows = resHistory.ok
    ? parseServiceHistoryBuffer(await resHistory.arrayBuffer())
    : [];

  return {
    masterRows,
    settingsRows,
    historyRows,
  };
}

export async function fetchAttachedOliIntervalDataset(): Promise<
  ParsedImportOliIntervalRow[]
> {
  const res = await fetch('/assets/aistudio/interval_oli_90e49e31.csv');
  if (!res.ok) {
    throw new Error('Berkas CSV interval pergantian oli bawaan tidak ditemukan.');
  }
  return parseOliIntervalBuffer(await res.arrayBuffer());
}

export async function fetchAttachedOliHistoryDataset(): Promise<
  ParsedImportServiceLogRow[]
> {
  const res = await fetch(
    '/assets/aistudio/05_riwayat_oli_mesin_TERAKHIR_3a7e8c1c.csv'
  );
  if (!res.ok) {
    throw new Error('Berkas CSV riwayat pergantian oli bawaan tidak ditemukan.');
  }
  return parseServiceHistoryBuffer(await res.arrayBuffer());
}

export async function fetchAttachedFilterUdaraHistoryDataset(): Promise<
  ParsedImportServiceLogRow[]
> {
  const res = await fetch(
    '/assets/aistudio/08_riwayat_filter_udara_TERAKHIR_da4cc22f.csv'
  );
  if (!res.ok) {
    throw new Error('Berkas CSV riwayat Filter Udara bawaan tidak ditemukan.');
  }
  return parseServiceHistoryBuffer(await res.arrayBuffer());
}

export function detectAccuCountFromMerk(merkAccu: string): 1 | 2 {
  const upper = merkAccu.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  if (/\bNS?\s*40\b/.test(upper) || /\bNS?\s*100\b/.test(upper)) {
    return 1;
  }
  return 2;
}

export function isAccuHistoryBuffer(buffer: ArrayBuffer): boolean {
  try {
    const rows = readRowsFromWorkbook(buffer);
    for (let i = 0; i < Math.min(rows.length, 10); i++) {
      const normalized = rows[i].map(normalizeHeader);
      const hasAccuMerkCol = normalized.some(
        (h) => h === 'MERK ACCU' || h === 'MERK AKI' || h === 'TIPE ACCU'
      );
      const hasKondisiAndQty =
        normalized.some((h) => h === 'KONDISI' || h === 'KONDISI ACCU') &&
        normalized.some((h) => h === 'QTY' || h === 'JUMLAH');
      if (hasAccuMerkCol || hasKondisiAndQty) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

export function parseAccuHistoryBuffer(
  buffer: ArrayBuffer
): ParsedImportAccuRow[] {
  const rows = readRowsFromWorkbook(buffer);
  if (rows.length < 2) {
    throw new Error('File riwayat Accu tidak memiliki baris data.');
  }

  let headerIdx = -1;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const normalized = rows[i].map(normalizeHeader);
    if (
      normalized.some((h) => h === 'NOPOL' || h === 'NO POL' || h === 'NOMOR POLISI') &&
      normalized.some((h) => h === 'TANGGAL' || h === 'TGL')
    ) {
      headerIdx = i;
      break;
    }
  }

  if (headerIdx === -1) {
    throw new Error(
      'Header wajib "tanggal" dan "nopol" tidak ditemukan pada file riwayat Accu.'
    );
  }

  const headers = rows[headerIdx].map(normalizeHeader);
  const findCol = (aliases: string[]): number =>
    headers.findIndex((h) => aliases.includes(h));

  const idxTanggal = findCol(['TANGGAL', 'TGL']);
  const idxNoPol = findCol(['NOPOL', 'NO POL', 'NOMOR POLISI', 'PLAT']);
  const idxMerk = findCol(['MERK ACCU', 'MERK AKI', 'TIPE ACCU', 'MERK']);
  const idxKondisi = findCol(['KONDISI', 'KONDISI ACCU', 'STATUS']);
  const idxQty = findCol(['QTY', 'JUMLAH', 'JML']);
  const idxSatuan = findCol(['SATUAN', 'UNIT']);

  const result: ParsedImportAccuRow[] = [];
  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.every((cell) => String(cell ?? '').trim() === '')) continue;

    const noPol = normalizeNoPol(String(row[idxNoPol] ?? ''));
    if (!noPol) continue;

    const tanggal = normalizeExcelDate(row[idxTanggal]);
    const merkAccu =
      idxMerk >= 0
        ? String(row[idxMerk] ?? '').replace(/\s+/g, ' ').trim()
        : '';
    const kondisiRaw =
      idxKondisi >= 0 ? String(row[idxKondisi] ?? '').trim().toLowerCase() : 'baru';
    let kondisiAccu: KondisiAccu = 'Baru';
    let kondisiError: string | undefined;
    if (!kondisiRaw || kondisiRaw === 'baru') {
      kondisiAccu = 'Baru';
    } else if (kondisiRaw === 'bekas') {
      kondisiAccu = 'Bekas';
    } else {
      kondisiError = `Kondisi Accu tidak dikenali (${kondisiRaw})`;
    }

    const rawQty =
      idxQty >= 0 ? parseOptionalNonNegativeNumber(row[idxQty]) : 1;
    const qtyRounded = rawQty !== null ? Math.round(rawQty) : 1;
    const qtyAccu: 1 | 2 = qtyRounded === 2 ? 2 : 1;
    const satuan =
      idxSatuan >= 0 ? String(row[idxSatuan] ?? '').trim().toUpperCase() || 'PCS' : 'PCS';

    let error: string | undefined;
    if (!/^[A-Z0-9 ]+$/.test(noPol)) {
      error = 'No Pol tidak valid';
    } else if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
      error = `Format tanggal tidak valid (${tanggal})`;
    } else if (kondisiError) {
      error = kondisiError;
    } else if (qtyRounded !== 1 && qtyRounded !== 2) {
      error = `Qty Accu harus 1 atau 2 pcs (terbaca: ${qtyRounded})`;
    }

    result.push({
      rowNumber: r + 1,
      tanggal,
      noPol,
      merkAccu,
      kondisiAccu,
      qtyAccu,
      satuan,
      detectedAccuCount: detectAccuCountFromMerk(merkAccu),
      error,
    });
  }

  return result;
}

export async function fetchAttachedAccuDataset(): Promise<
  ParsedImportAccuRow[]
> {
  const res = await fetch('/assets/aistudio/accu_dbc3ac1e.csv');
  if (!res.ok) {
    throw new Error('Berkas CSV riwayat pergantian Accu bawaan tidak ditemukan.');
  }
  return parseAccuHistoryBuffer(await res.arrayBuffer());
}

export function parseOliIntervalBuffer(
  buffer: ArrayBuffer
): ParsedImportOliIntervalRow[] {
  const rows = readRowsFromWorkbook(buffer);
  if (rows.length < 2) {
    throw new Error('File interval oli tidak memiliki baris data.');
  }

  let headerIdx = -1;
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const normalized = rows[i].map(normalizeHeader);
    if (
      normalized.some(
        (h) => h === 'NO POL' || h === 'NOPOL' || h === 'NOMOR POLISI'
      )
    ) {
      headerIdx = i;
      break;
    }
  }

  if (headerIdx === -1) {
    throw new Error(
      'Header kolom "NOPOL" / "NO POL" tidak ditemukan pada file interval oli.'
    );
  }

  const headers = rows[headerIdx].map(normalizeHeader);
  const findCol = (aliases: string[], containsAll?: string[]): number => {
    const exact = headers.findIndex((h) => aliases.includes(h));
    if (exact !== -1) return exact;
    if (containsAll && containsAll.length > 0) {
      return headers.findIndex((h) => containsAll.every((k) => h.includes(k)));
    }
    return -1;
  };

  const idxNo = findCol(['NO', 'NO URUT']);
  const idxNoPol = findCol(['NOPOL', 'NO POL', 'NOMOR POLISI', 'PLAT']);
  const idxBulan = findCol(
    ['INTERVAL PERGANTIAN BULAN', 'INTERVAL BULAN', 'BULAN', 'BLN'],
    ['INTERVAL', 'BULAN']
  );
  const idxKm = findCol(
    ['INTERVAL PERGANTIAN KM', 'INTERVAL KM', 'KM'],
    ['INTERVAL', 'KM']
  );

  if (idxNoPol === -1 || (idxBulan === -1 && idxKm === -1)) {
    throw new Error(
      'Kolom wajib NOPOL dan minimal salah satu kolom Interval Bulan / Interval KM tidak ditemukan.'
    );
  }

  const result: ParsedImportOliIntervalRow[] = [];
  const seenPlates = new Set<string>();

  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.every((cell) => String(cell ?? '').trim() === '')) {
      continue;
    }

    const rawNoPol = String(row[idxNoPol] ?? '').trim();
    if (!rawNoPol) continue;

    const noPol = normalizeNoPol(rawNoPol);
    const no =
      idxNo >= 0 && String(row[idxNo] ?? '').trim()
        ? String(row[idxNo] ?? '').trim()
        : String(result.length + 1);

    const rawBulan = idxBulan >= 0 ? String(row[idxBulan] ?? '').trim() : '';
    const rawKm = idxKm >= 0 ? String(row[idxKm] ?? '').trim() : '';

    const parsedBulan =
      idxBulan >= 0 && rawBulan !== ''
        ? parseOptionalNonNegativeNumber(row[idxBulan])
        : null;
    const parsedKm =
      idxKm >= 0 && rawKm !== ''
        ? parseOptionalNonNegativeNumber(row[idxKm])
        : null;

    const intervalBulan =
      parsedBulan !== null && parsedBulan > 0 ? Math.round(parsedBulan) : null;
    const intervalKm =
      parsedKm !== null && parsedKm > 0 ? Math.round(parsedKm) : null;

    let error: string | undefined;
    if (noPol.length < 2 || !/^[A-Z0-9 ]+$/.test(noPol)) {
      error = 'No Pol tidak valid';
    } else if (seenPlates.has(noPol)) {
      error = 'No Pol duplikat di dalam file';
    } else if (rawBulan !== '' && (parsedBulan === null || parsedBulan <= 0)) {
      error = `Interval bulan tidak valid (${rawBulan})`;
    } else if (rawKm !== '' && (parsedKm === null || parsedKm <= 0)) {
      error = `Interval KM tidak valid (${rawKm})`;
    } else if (intervalBulan === null && intervalKm === null) {
      error = 'Interval Bulan dan Interval KM keduanya kosong';
    }

    if (!error) {
      seenPlates.add(noPol);
    }

    result.push({
      rowNumber: r + 1,
      no,
      noPol,
      intervalBulan,
      intervalKm,
      error,
    });
  }

  return result;
}

export function downloadUnitsImportTemplate(): void {
  const sampleRows = [
    ['NO', 'NO POL', 'SOPIR', 'TYPE', 'MERK/TYPE', 'TAHUN PEMBUATAN'],
    [1, 'B 9102 KXS', 'Hendra Wijaya', 'WB', 'Hino Ranger FL 235 JW', 2021],
    [
      2,
      'B 9441 UYT',
      'Dedi Supriyadi',
      'CDD',
      'Mitsubishi Colt Diesel FE 74',
      2020,
    ],
  ];
  const ws = XLSX.utils.aoa_to_sheet(sampleRows);
  ws['!cols'] = [
    { wch: 6 },
    { wch: 16 },
    { wch: 22 },
    { wch: 12 },
    { wch: 30 },
    { wch: 18 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Template_Unit_MMS');
  XLSX.writeFile(wb, 'Template_Impor_Unit_MMS.xlsx');
}

export function downloadOliIntervalTemplate(): void {
  const sampleRows = [
    ['NO', 'NOPOL', 'interval pergantian / bulan', 'Interval pergantian / km'],
    [1, 'B 9526 FXT', 3, 11000],
    [2, 'B 9727 FEV', 2, 11000],
  ];
  const ws = XLSX.utils.aoa_to_sheet(sampleRows);
  ws['!cols'] = [{ wch: 6 }, { wch: 16 }, { wch: 28 }, { wch: 26 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Template_Interval_Oli');
  XLSX.writeFile(wb, 'Template_Interval_Oli_MMS.xlsx');
}

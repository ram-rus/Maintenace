import * as XLSX from 'xlsx';
import { JenisCairan, JenisKegiatan } from '../types/fleet';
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

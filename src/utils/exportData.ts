import ExcelJS from 'exceljs';
import {
  FleetSettings,
  FleetUnit,
  LeakAlertInfo,
  OdometerLog,
  ServiceLog,
  ServiceType,
  UnitServiceEvaluation,
} from '../types/fleet';
import {
  daysBetweenIso,
  evaluateUnitLeak,
  evaluateUnitService,
  formatTanggalId,
  sortEvaluationsForPriorityList,
  todayIso,
} from './statusEngine';

export type ExportFormat = 'xlsx' | 'csv';
export type CsvDelimiterOption = ';' | ',';

export interface StatusExportRow {
  noPol: string;
  sopir: string;
  tipe: string;
  jenisServis: string;
  status: string;
  pctTerpakai: number | null;
  pemicu: string;
  sisaKm: number | null;
  sisaHari: number | null;
  tanggalGantiTerakhir: string | null;
  kmGantiTerakhir: number | null;
  intervalKm: number | null;
  intervalBulan: number | null;
  jatuhTempoTerdekat: string | null;
  penanda: string;
}

export interface HistoryExportRow {
  noPol: string;
  jenisServis: string;
  tanggal: string;
  km: number | null;
  kegiatan: string;
  yangDitambahkan: string;
  liter: number | null;
  merkCoolant: string;
  merkAccu: string;
  kondisiAccu: string;
  posisiAccu: string;
  qtyAccu: number | null;
  filterOli: string;
  filterSolar: string;
  kondisiTemuan: string;
  catatan: string;
  dicatatOleh: string;
  waktuCatat: string;
}

/**
 * Mencegah CSV Formula Injection: setiap sel yang diawali =, +, -, atau @
 * diawali tanda petik tunggal (').
 */
export function sanitizeCsvCellValue(raw: string): string {
  if (!raw) return '';
  if (/^[=+\-@]/.test(raw)) {
    return `'${raw}`;
  }
  return raw;
}

function escapeCsvField(raw: string, delimiter: CsvDelimiterOption): string {
  const safe = sanitizeCsvCellValue(raw);
  const needsQuotes =
    safe.includes(delimiter) ||
    safe.includes('"') ||
    safe.includes('\n') ||
    safe.includes('\r');
  if (!needsQuotes) return safe;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildCsvContent(
  headers: string[],
  rows: string[][],
  delimiter: CsvDelimiterOption
): string {
  const lines = [
    headers.map((h) => escapeCsvField(h, delimiter)).join(delimiter),
    ...rows.map((r) => r.map((cell) => escapeCsvField(cell, delimiter)).join(delimiter)),
  ];
  // UTF-8 BOM agar Excel Indonesia membaca karakter UTF-8 dengan benar
  return `\uFEFF${lines.join('\r\n')}`;
}

function parseIsoToExcelUtcDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const trimmed = iso.trim();
  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (ymd) {
    const y = Number(ymd[1]);
    const m = Number(ymd[2]);
    const d = Number(ymd[3]);
    return new Date(Date.UTC(y, m - 1, d));
  }
  const dt = new Date(trimmed);
  if (Number.isNaN(dt.getTime())) return null;
  return dt;
}

function earliestIsoDate(
  a: string | null | undefined,
  b: string | null | undefined
): string | null {
  if (a && b) return a <= b ? a : b;
  return a || b || null;
}

export function buildStatusUnitExportRows(params: {
  units: FleetUnit[];
  serviceTypes: ServiceType[];
  serviceLogs: ServiceLog[];
  odometerLogs: OdometerLog[];
  settings: FleetSettings;
  today?: string;
  filter?: {
    searchPol?: string;
    filterTipe?: string;
    filterStatus?: string;
    focusedServiceId?: string;
    onlyDoubleOverdue?: boolean;
    onlyCurigaBocor?: boolean;
    onlyAccuPremature?: boolean;
    unitAktifMode?: 'aktif' | 'semua' | 'nonaktif';
  };
}): StatusExportRow[] {
  const today = params.today || todayIso();
  const f = params.filter;

  const targetUnits = params.units.filter((u) => {
    if (u.isDeleted) return false;
    const mode = f?.unitAktifMode || 'aktif';
    if (mode === 'aktif' && !u.aktif) return false;
    if (mode === 'nonaktif' && u.aktif) return false;
    return true;
  });

  const leakMap = new Map<string, LeakAlertInfo>();
  targetUnits.forEach((u) => {
    leakMap.set(u.id, evaluateUnitLeak(u.id, params.serviceLogs, params.settings, today));
  });

  const targetServices =
    f?.focusedServiceId && f.focusedServiceId !== 'SEMUA'
      ? params.serviceTypes.filter((s) => !s.isDeleted && s.id === f.focusedServiceId)
      : params.serviceTypes.filter((s) => !s.isDeleted);

  const evalsByService = new Map<string, UnitServiceEvaluation[]>();
  params.serviceTypes
    .filter((s) => !s.isDeleted)
    .forEach((st) => {
      const list = targetUnits.map((u) =>
        evaluateUnitService(u, st, params.serviceLogs, params.odometerLogs, params.settings, today)
      );
      evalsByService.set(st.id, sortEvaluationsForPriorityList(list));
    });

  let doubleOverdueIds = new Set<string>();
  if (f?.onlyDoubleOverdue) {
    const coolantSvc = params.serviceTypes.find(
      (s) => s.slug === 'coolant' || s.nama.trim().toLowerCase() === 'coolant'
    );
    const oliSvc = params.serviceTypes.find(
      (s) => s.slug === 'oli-mesin' || s.nama.trim().toLowerCase() === 'oli mesin'
    );
    if (coolantSvc && oliSvc) {
      const cOverdue = new Set(
        (evalsByService.get(coolantSvc.id) || [])
          .filter((e) => e.status === 'Lewat Jadwal')
          .map((e) => e.unit.id)
      );
      doubleOverdueIds = new Set(
        (evalsByService.get(oliSvc.id) || [])
          .filter((e) => e.status === 'Lewat Jadwal' && cOverdue.has(e.unit.id))
          .map((e) => e.unit.id)
      );
    }
  }

  let accuPrematureIds = new Set<string>();
  if (f?.onlyAccuPremature) {
    const accuSvc = params.serviceTypes.find(
      (s) =>
        !s.isDeleted &&
        (s.slug === 'accu' || s.nama.trim().toLowerCase() === 'accu')
    );
    if (accuSvc) {
      accuPrematureIds = new Set(
        (evalsByService.get(accuSvc.id) || [])
          .filter((e) => e.accuSummary?.hasCurrentPremature)
          .map((e) => e.unit.id)
      );
    }
  }

  const q = (f?.searchPol || '').trim().toUpperCase();
  const rows: StatusExportRow[] = [];

  targetServices.forEach((st) => {
    const evals = evalsByService.get(st.id) || [];
    evals.forEach((ev) => {
      if (q) {
        const hit =
          ev.unit.noPol.includes(q) ||
          ev.unit.sopir.toUpperCase().includes(q) ||
          ev.unit.merkType.toUpperCase().includes(q);
        if (!hit) return;
      }
      if (f?.filterTipe && f.filterTipe !== 'SEMUA' && ev.unit.tipe !== f.filterTipe) {
        return;
      }
      if (f?.filterStatus && f.filterStatus !== 'SEMUA' && ev.status !== f.filterStatus) {
        return;
      }
      if (f?.onlyDoubleOverdue && !doubleOverdueIds.has(ev.unit.id)) {
        return;
      }
      if (f?.onlyAccuPremature && !accuPrematureIds.has(ev.unit.id)) {
        return;
      }
      const leak = leakMap.get(ev.unit.id);
      if (f?.onlyCurigaBocor && !leak?.isCurigaBocor) {
        return;
      }

      const lastGantiTanggal =
        ev.status === 'Air Biasa'
          ? ev.bilasRadiator?.tanggalTerakhir ?? null
          : ev.lastGantiLog?.tanggal ?? null;
      const lastGantiKm =
        ev.status === 'Air Biasa' ? null : ev.lastGantiLog?.kmSaatServis ?? null;

      let sisaKm: number | null = null;
      if (
        ev.unit.odometerBerfungsi &&
        ev.intervalKmDipakai &&
        ev.intervalKmDipakai > 0 &&
        ev.kmSaatIni !== null &&
        lastGantiKm !== null
      ) {
        sisaKm = Math.round(lastGantiKm + ev.intervalKmDipakai - ev.kmSaatIni);
      }

      const nearestDue = ev.accuSummary
        ? null
        : earliestIsoDate(
            ev.jatuhTempoTanggal,
            ev.estimasiJatuhTempoKmTanggal
          );

      let sisaHari: number | null = null;
      if (nearestDue) {
        sisaHari = daysBetweenIso(today, nearestDue);
      }

      const flags: string[] = [];
      if (ev.cekTanggalGanti) flags.push('Cek tanggal ganti');
      if (ev.kondisiFilterUdara) {
        flags.push(`Cek Filter: ${ev.kondisiFilterUdara}`);
      }
      if (ev.accuSummary) {
        const minBulan = ev.intervalBulanDipakai ?? 12;
        const slotSummary = ev.accuSummary.slots
          .map((s) => {
            if (!s.lastDate) return `${s.slotLabel}: Belum`;
            const ageNote =
              s.elapsedMonths !== null
                ? ` (${s.elapsedMonths} bln${
                    s.elapsedMonths >= minBulan && !s.prematureOnCurrent
                      ? ' · Awet'
                      : ''
                  })`
                : '';
            return `${s.slotLabel}: ${formatTanggalId(s.lastDate)}${ageNote}`;
          })
          .join(' · ');
        if (slotSummary) flags.push(slotSummary);
        if (ev.accuSummary.hasCurrentPremature && ev.accuSummary.latestPrematureEvent) {
          flags.push(
            `Kendala: Ganti < 12 Bln (${ev.accuSummary.latestPrematureEvent.slotLabel}, ${ev.accuSummary.latestPrematureEvent.elapsedMonths} bln)`
          );
        }
      }
      if (leak?.isCurigaBocor) {
        flags.push(`Curiga Bocor (${leak.recentTambahCount}x)`);
      }

      const pemicuText = ev.accuSummary
        ? ev.accuSummary.hasCurrentPremature
          ? 'Kendala Kelistrikan'
          : ev.accuSummary.dominantSlot?.elapsedMonths !== null &&
              ev.accuSummary.dominantSlot?.elapsedMonths !== undefined
            ? ev.accuSummary.dominantSlot.elapsedMonths >=
              (ev.intervalBulanDipakai ?? 12)
              ? `Awet (${ev.accuSummary.dominantSlot.elapsedMonths} bln)`
              : `Pantau (${ev.accuSummary.dominantSlot.elapsedMonths} bln)`
            : ''
        : ev.pemicu || '';

      rows.push({
        noPol: ev.unit.noPol,
        sopir: ev.unit.sopir || '',
        tipe: ev.unit.tipe,
        jenisServis: ev.serviceType.nama,
        status: ev.status,
        pctTerpakai: ev.pctTerpakai,
        pemicu: pemicuText,
        sisaKm,
        sisaHari,
        tanggalGantiTerakhir: lastGantiTanggal,
        kmGantiTerakhir: lastGantiKm,
        intervalKm: ev.intervalKmDipakai,
        intervalBulan: ev.intervalBulanDipakai,
        jatuhTempoTerdekat: nearestDue,
        penanda: flags.join('; '),
      });
    });
  });

  return rows;
}

export function buildServiceHistoryExportRows(params: {
  serviceLogs: ServiceLog[];
  dateFrom?: string;
  dateTo?: string;
  unitId?: string;
}): HistoryExportRow[] {
  return params.serviceLogs
    .filter((l) => {
      if (l.isDeleted) return false;
      if (params.unitId && params.unitId !== 'SEMUA' && l.unitId !== params.unitId) {
        return false;
      }
      if (params.dateFrom && l.tanggal < params.dateFrom) return false;
      if (params.dateTo && l.tanggal > params.dateTo) return false;
      return true;
    })
    .sort((a, b) => {
      if (a.tanggal !== b.tanggal) return b.tanggal.localeCompare(a.tanggal);
      return b.createdAt.localeCompare(a.createdAt);
    })
    .map((l) => ({
      noPol: l.noPol,
      jenisServis: l.serviceTypeName,
      tanggal: l.tanggal,
      km: l.kmSaatServis ?? null,
      kegiatan: l.jenisKegiatan,
      yangDitambahkan: l.itemDitambahkan || '',
      liter: l.jumlahLiter ?? null,
      merkCoolant: l.merkCairan || '',
      merkAccu: l.merkAccu || '',
      kondisiAccu: l.kondisiAccu || '',
      posisiAccu: l.posisiAccu || '',
      qtyAccu: l.qtyAccu ?? null,
      filterOli: l.filterOliDiganti ? 'Diganti' : '',
      filterSolar:
        l.filterSolarDiganti && l.filterSolarDiganti.length > 0
          ? l.filterSolarDiganti.join(', ')
          : '',
      kondisiTemuan: l.kondisiTemuan || '',
      catatan: l.catatan || '',
      dicatatOleh: l.dicatatOleh || '',
      waktuCatat: l.createdAt,
    }));
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function autoFitWorksheetColumns(
  worksheet: ExcelJS.Worksheet,
  headers: string[],
  minWidths: number[] = []
) {
  headers.forEach((h, idx) => {
    const col = worksheet.getColumn(idx + 1);
    let maxLen = Math.max(h.length + 3, minWidths[idx] || 10);
    col.eachCell({ includeEmpty: false }, (cell, rowNum) => {
      if (rowNum === 1) return;
      const val = cell.value;
      let strLen = 0;
      if (val instanceof Date) {
        strLen = 12;
      } else if (typeof val === 'number') {
        strLen = String(val).length + 3;
      } else if (val !== null && val !== undefined) {
        strLen = String(val).length + 2;
      }
      if (strLen > maxLen) maxLen = strLen;
    });
    col.width = Math.min(Math.max(maxLen, 10), 44);
  });
}

function styleHeaderAndViews(worksheet: ExcelJS.Worksheet, colCount: number) {
  worksheet.views = [{ state: 'frozen', ySplit: 1 }];
  worksheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: colCount },
  };
  const headerRow = worksheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FF0F172A' }, size: 11 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFE2E8F0' },
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'left' };
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FF94A3B8' } },
    };
  });
}

export async function generateStatusUnitExcelBuffer(
  rows: StatusExportRow[]
): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Jadwal Servis Armada MMS';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Status Unit');
  const headers = [
    'No Pol',
    'Sopir',
    'Tipe',
    'Jenis Servis',
    'Status',
    '% Terpakai',
    'Pemicu',
    'Sisa KM',
    'Sisa Hari',
    'Tanggal Ganti Terakhir',
    'KM Ganti Terakhir',
    'Interval KM',
    'Interval Bulan',
    'Jatuh Tempo Terdekat',
    'Penanda',
  ];

  sheet.addRow(headers);

  rows.forEach((r) => {
    const excelRow = sheet.addRow([
      r.noPol,
      r.sopir,
      r.tipe,
      r.jenisServis,
      r.status,
      r.pctTerpakai !== null ? r.pctTerpakai / 100 : null,
      r.pemicu,
      r.sisaKm,
      r.sisaHari,
      parseIsoToExcelUtcDate(r.tanggalGantiTerakhir),
      r.kmGantiTerakhir,
      r.intervalKm,
      r.intervalBulan,
      parseIsoToExcelUtcDate(r.jatuhTempoTerdekat),
      r.penanda,
    ]);

    const pctCell = excelRow.getCell(6);
    if (typeof pctCell.value === 'number') {
      pctCell.numFmt = '0.0%';
    }
    const sisaKmCell = excelRow.getCell(8);
    if (typeof sisaKmCell.value === 'number') {
      sisaKmCell.numFmt = '#,##0';
    }
    const sisaHariCell = excelRow.getCell(9);
    if (typeof sisaHariCell.value === 'number') {
      sisaHariCell.numFmt = '#,##0';
    }
    const tglGantiCell = excelRow.getCell(10);
    if (tglGantiCell.value instanceof Date) {
      tglGantiCell.numFmt = 'yyyy-mm-dd';
    }
    const kmGantiCell = excelRow.getCell(11);
    if (typeof kmGantiCell.value === 'number') {
      kmGantiCell.numFmt = '#,##0';
    }
    const intKmCell = excelRow.getCell(12);
    if (typeof intKmCell.value === 'number') {
      intKmCell.numFmt = '#,##0';
    }
    const dueCell = excelRow.getCell(14);
    if (dueCell.value instanceof Date) {
      dueCell.numFmt = 'yyyy-mm-dd';
    }
  });

  styleHeaderAndViews(sheet, headers.length);
  autoFitWorksheetColumns(sheet, headers, [
    14, 18, 12, 16, 15, 13, 11, 12, 11, 20, 17, 13, 14, 20, 26,
  ]);

  return workbook.xlsx.writeBuffer();
}

export async function generateServiceHistoryExcelBuffer(
  rows: HistoryExportRow[]
): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Jadwal Servis Armada MMS';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Riwayat Servis');
  const headers = [
    'No Pol',
    'Jenis Servis',
    'Tanggal',
    'KM',
    'Kegiatan',
    'Yang Ditambahkan',
    'Liter',
    'Merk Coolant',
    'Merk Accu',
    'Kondisi Accu',
    'Posisi Accu',
    'Qty Accu (Pcs)',
    'Filter Oli',
    'Filter Solar',
    'Kondisi Temuan',
    'Catatan',
    'Dicatat Oleh',
    'Waktu Catat',
  ];

  sheet.addRow(headers);

  rows.forEach((r) => {
    const excelRow = sheet.addRow([
      r.noPol,
      r.jenisServis,
      parseIsoToExcelUtcDate(r.tanggal),
      r.km,
      r.kegiatan,
      r.yangDitambahkan,
      r.liter,
      r.merkCoolant,
      r.merkAccu,
      r.kondisiAccu,
      r.posisiAccu,
      r.qtyAccu,
      r.filterOli,
      r.filterSolar,
      r.kondisiTemuan,
      r.catatan,
      r.dicatatOleh,
      parseIsoToExcelUtcDate(r.waktuCatat),
    ]);

    const tglCell = excelRow.getCell(3);
    if (tglCell.value instanceof Date) {
      tglCell.numFmt = 'yyyy-mm-dd';
    }
    const kmCell = excelRow.getCell(4);
    if (typeof kmCell.value === 'number') {
      kmCell.numFmt = '#,##0';
    }
    const literCell = excelRow.getCell(7);
    if (typeof literCell.value === 'number') {
      literCell.numFmt = '0.0';
    }
    const qtyCell = excelRow.getCell(12);
    if (typeof qtyCell.value === 'number') {
      qtyCell.numFmt = '#,##0';
    }
    const createdCell = excelRow.getCell(18);
    if (createdCell.value instanceof Date) {
      createdCell.numFmt = 'yyyy-mm-dd hh:mm';
    }
  });

  styleHeaderAndViews(sheet, headers.length);
  autoFitWorksheetColumns(sheet, headers, [
    14, 16, 14, 12, 14, 18, 10, 18, 22, 14, 14, 14, 12, 22, 16, 30, 24, 19,
  ]);

  return workbook.xlsx.writeBuffer();
}

export async function exportStatusUnitFile(params: {
  rows: StatusExportRow[];
  format: ExportFormat;
  delimiter: CsvDelimiterOption;
  dateSuffix?: string;
}): Promise<string> {
  const dateTag = params.dateSuffix || todayIso();
  const filename = `status_unit_${dateTag}.${params.format}`;

  if (params.format === 'xlsx') {
    const buffer = await generateStatusUnitExcelBuffer(params.rows);
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    triggerBrowserDownload(blob, filename);
    return filename;
  }

  const headers = [
    'No Pol',
    'Sopir',
    'Tipe',
    'Jenis Servis',
    'Status',
    '% Terpakai',
    'Pemicu',
    'Sisa KM',
    'Sisa Hari',
    'Tanggal Ganti Terakhir',
    'KM Ganti Terakhir',
    'Interval KM',
    'Interval Bulan',
    'Jatuh Tempo Terdekat',
    'Penanda',
  ];

  const csvRows = params.rows.map((r) => [
    r.noPol,
    r.sopir,
    r.tipe,
    r.jenisServis,
    r.status,
    r.pctTerpakai !== null ? `${r.pctTerpakai.toFixed(1)}%` : '',
    r.pemicu,
    r.sisaKm !== null ? String(r.sisaKm) : '',
    r.sisaHari !== null ? String(r.sisaHari) : '',
    r.tanggalGantiTerakhir || '',
    r.kmGantiTerakhir !== null ? String(r.kmGantiTerakhir) : '',
    r.intervalKm !== null ? String(r.intervalKm) : '',
    r.intervalBulan !== null ? String(r.intervalBulan) : '',
    r.jatuhTempoTerdekat || '',
    r.penanda,
  ]);

  const csv = buildCsvContent(headers, csvRows, params.delimiter);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  triggerBrowserDownload(blob, filename);
  return filename;
}

export async function exportServiceHistoryFile(params: {
  rows: HistoryExportRow[];
  format: ExportFormat;
  delimiter: CsvDelimiterOption;
  dateSuffix?: string;
}): Promise<string> {
  const dateTag = params.dateSuffix || todayIso();
  const filename = `riwayat_servis_${dateTag}.${params.format}`;

  if (params.format === 'xlsx') {
    const buffer = await generateServiceHistoryExcelBuffer(params.rows);
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    triggerBrowserDownload(blob, filename);
    return filename;
  }

  const headers = [
    'No Pol',
    'Jenis Servis',
    'Tanggal',
    'KM',
    'Kegiatan',
    'Yang Ditambahkan',
    'Liter',
    'Merk Coolant',
    'Merk Accu',
    'Kondisi Accu',
    'Posisi Accu',
    'Qty Accu (Pcs)',
    'Filter Oli',
    'Filter Solar',
    'Kondisi Temuan',
    'Catatan',
    'Dicatat Oleh',
    'Waktu Catat',
  ];

  const csvRows = params.rows.map((r) => [
    r.noPol,
    r.jenisServis,
    r.tanggal,
    r.km !== null ? String(r.km) : '',
    r.kegiatan,
    r.yangDitambahkan,
    r.liter !== null ? String(r.liter) : '',
    r.merkCoolant,
    r.merkAccu,
    r.kondisiAccu,
    r.posisiAccu,
    r.qtyAccu !== null ? String(r.qtyAccu) : '',
    r.filterOli,
    r.filterSolar,
    r.kondisiTemuan,
    r.catatan,
    r.dicatatOleh,
    r.waktuCatat,
  ]);

  const csv = buildCsvContent(headers, csvRows, params.delimiter);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  triggerBrowserDownload(blob, filename);
  return filename;
}

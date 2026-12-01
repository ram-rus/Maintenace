import {
  FleetUnit,
  OdometerLog,
  ServiceLog,
  ServiceType,
} from '../types/fleet';
import { addDaysIso, makeUnitIdFromNoPol, todayIso } from './statusEngine';

export interface SampleDataset {
  units: FleetUnit[];
  serviceTypes: ServiceType[];
  serviceLogs: ServiceLog[];
  odometerLogs: OdometerLog[];
}

export function buildSampleDataset(actorEmail: string): SampleDataset {
  const today = todayIso();
  const nowIso = new Date().toISOString();

  const serviceTypes: ServiceType[] = [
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
      createdAt: nowIso,
      updatedAt: nowIso,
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
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'srv_oli_gardan',
      nama: 'Oli Gardan',
      slug: 'oli-gardan',
      intervalKm: 40000,
      intervalBulan: 12,
      batasWaspada: 80,
      batasSegera: 90,
      isCore: false,
      urutan: 3,
      isDeleted: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const unitSpecs: Array<{
    noPol: string;
    sopir: string;
    tipe: string;
    merkType: string;
    tahun: number;
    aktif: boolean;
    odometerBerfungsi: boolean;
    jenisCairan: 'Coolant' | 'Air Biasa';
    bilasInterval?: number | null;
    bilasTerakhir?: string | null;
    currentKm: number | null;
    prevKm: number | null;
    prevDaysAgo: number;
  }> = [
    {
      noPol: 'B 9101 MMS',
      sopir: 'Hendra Wijaya',
      tipe: 'WB',
      merkType: 'Hino Ranger FL 235 JW',
      tahun: 2020,
      aktif: true,
      odometerBerfungsi: true,
      jenisCairan: 'Coolant',
      currentKm: 245800,
      prevKm: 242100,
      prevDaysAgo: 25,
    },
    {
      noPol: 'B 9204 MMS',
      sopir: 'Dedi Supriyadi',
      tipe: 'CDD',
      merkType: 'Mitsubishi FE 74 HD',
      tahun: 2021,
      aktif: true,
      odometerBerfungsi: true,
      jenisCairan: 'Coolant',
      currentKm: 184200,
      prevKm: 181000,
      prevDaysAgo: 20,
    },
    {
      noPol: 'B 9318 MMS',
      sopir: 'Slamet Riyadi',
      tipe: 'CDD LONG',
      merkType: 'Isuzu Elf NMR 81',
      tahun: 2022,
      aktif: true,
      odometerBerfungsi: true,
      jenisCairan: 'Coolant',
      currentKm: 128900,
      prevKm: 125500,
      prevDaysAgo: 22,
    },
    {
      noPol: 'B 9440 MMS',
      sopir: 'Agus Santoso',
      tipe: 'FUSO',
      merkType: 'Mitsubishi Fuso Fighter FN 61',
      tahun: 2019,
      aktif: true,
      odometerBerfungsi: false, // Odometer tidak berfungsi -> jadwal berdasarkan bulan saja
      jenisCairan: 'Coolant',
      currentKm: 310200,
      prevKm: null,
      prevDaysAgo: 60,
    },
    {
      noPol: 'B 9512 MMS',
      sopir: 'Yusuf Maulana',
      tipe: 'CDE',
      merkType: 'Mitsubishi FE 71',
      tahun: 2018,
      aktif: true,
      odometerBerfungsi: true,
      jenisCairan: 'Air Biasa',
      bilasInterval: 6,
      bilasTerakhir: addDaysIso(today, -200),
      currentKm: 196500,
      prevKm: 194000,
      prevDaysAgo: 18,
    },
    {
      noPol: 'B 9625 MMS',
      sopir: 'Rudi Hartono',
      tipe: 'GRANMAX',
      merkType: 'Daihatsu Gran Max Box 1.5',
      tahun: 2023,
      aktif: true,
      odometerBerfungsi: true,
      jenisCairan: 'Coolant',
      currentKm: 52400,
      prevKm: 49900,
      prevDaysAgo: 19,
    },
    {
      noPol: 'B 9733 MMS',
      sopir: 'Bambang Pamungkas',
      tipe: 'WB',
      merkType: 'Hino 500 FM 260 JD',
      tahun: 2021,
      aktif: true,
      odometerBerfungsi: true,
      jenisCairan: 'Coolant',
      currentKm: 150200, // sengaja lebih kecil dari KM ganti oli terakhir -> Cek Data
      prevKm: null,
      prevDaysAgo: 15,
    },
    {
      noPol: 'B 9844 MMS',
      sopir: 'Eko Prasetyo',
      tipe: 'CDD',
      merkType: 'Isuzu NMR 71 HD',
      tahun: 2022,
      aktif: true,
      odometerBerfungsi: true,
      jenisCairan: 'Air Biasa',
      bilasInterval: 6,
      bilasTerakhir: addDaysIso(today, -45),
      currentKm: 98400,
      prevKm: 96000,
      prevDaysAgo: 20,
    },
  ];

  const units: FleetUnit[] = [];
  const odometerLogs: OdometerLog[] = [];
  const serviceLogs: ServiceLog[] = [];

  unitSpecs.forEach((spec) => {
    const id = makeUnitIdFromNoPol(spec.noPol);
    units.push({
      id,
      noPol: spec.noPol,
      sopir: spec.sopir,
      tipe: spec.tipe,
      merkType: spec.merkType,
      tahun: spec.tahun,
      aktif: spec.aktif,
      odometerBerfungsi: spec.odometerBerfungsi,
      jenisCairan: spec.jenisCairan,
      bilasRadiatorIntervalBulan: spec.bilasInterval ?? null,
      bilasRadiatorTerakhir: spec.bilasTerakhir ?? null,
      customIntervals: {},
      currentKm: spec.currentKm,
      currentKmDate: spec.currentKm !== null ? today : null,
      isDeleted: false,
      createdAt: nowIso,
      createdBy: actorEmail,
      updatedAt: nowIso,
      updatedBy: actorEmail,
    });

    if (spec.prevKm !== null) {
      odometerLogs.push({
        id: `odo_sample_${id}_1`,
        unitId: id,
        noPol: spec.noPol,
        km: spec.prevKm,
        tanggal: addDaysIso(today, -spec.prevDaysAgo),
        sumber: 'manual',
        dicatatOleh: actorEmail,
        isDeleted: false,
        createdAt: nowIso,
      });
    }
    if (spec.currentKm !== null) {
      odometerLogs.push({
        id: `odo_sample_${id}_2`,
        unitId: id,
        noPol: spec.noPol,
        km: spec.currentKm,
        tanggal: today,
        sumber: 'manual',
        dicatatOleh: actorEmail,
        isDeleted: false,
        createdAt: nowIso,
      });
    }
  });

  // B 9101 MMS: Lewat jadwal di Coolant (>200% Cek tanggal ganti) DAN Oli Mesin (Lewat Jadwal)
  serviceLogs.push(
    {
      id: 'log_sample_1',
      unitId: makeUnitIdFromNoPol('B 9101 MMS'),
      noPol: 'B 9101 MMS',
      serviceTypeId: 'srv_coolant',
      serviceTypeName: 'Coolant',
      tanggal: addDaysIso(today, -790),
      kmSaatServis: 155000,
      jenisKegiatan: 'Ganti',
      catatan: 'Penggantian coolant penuh (contoh)',
      dicatatOleh: actorEmail,
      isDeleted: false,
      createdAt: nowIso,
    },
    {
      id: 'log_sample_2',
      unitId: makeUnitIdFromNoPol('B 9101 MMS'),
      noPol: 'B 9101 MMS',
      serviceTypeId: 'srv_oli_mesin',
      serviceTypeName: 'Oli Mesin',
      tanggal: addDaysIso(today, -140),
      kmSaatServis: 233500,
      jenisKegiatan: 'Ganti',
      catatan: 'Ganti oli + filter oli (contoh)',
      dicatatOleh: actorEmail,
      isDeleted: false,
      createdAt: nowIso,
    }
  );

  // B 9204 MMS: Coolant Segera (92%), Oli Mesin Lewat Jadwal, PLUS Curiga Bocor (4x Tambah dalam 30 hari)
  serviceLogs.push(
    {
      id: 'log_sample_3',
      unitId: makeUnitIdFromNoPol('B 9204 MMS'),
      noPol: 'B 9204 MMS',
      serviceTypeId: 'srv_coolant',
      serviceTypeName: 'Coolant',
      tanggal: addDaysIso(today, -280),
      kmSaatServis: 147400, // (184200 - 147400)/40000 = 92%
      jenisKegiatan: 'Ganti',
      catatan: 'Ganti coolant rutin (contoh)',
      dicatatOleh: actorEmail,
      isDeleted: false,
      createdAt: nowIso,
    },
    {
      id: 'log_sample_4',
      unitId: makeUnitIdFromNoPol('B 9204 MMS'),
      noPol: 'B 9204 MMS',
      serviceTypeId: 'srv_oli_mesin',
      serviceTypeName: 'Oli Mesin',
      tanggal: addDaysIso(today, -110),
      kmSaatServis: 173200, // 110%
      jenisKegiatan: 'Ganti',
      catatan: 'Oli mesin 15W-40 (contoh)',
      dicatatOleh: actorEmail,
      isDeleted: false,
      createdAt: nowIso,
    },
    {
      id: 'log_sample_leak_1',
      unitId: makeUnitIdFromNoPol('B 9204 MMS'),
      noPol: 'B 9204 MMS',
      serviceTypeId: 'srv_coolant',
      serviceTypeName: 'Coolant',
      tanggal: addDaysIso(today, -24),
      kmSaatServis: 181500,
      jenisKegiatan: 'Tambah',
      itemDitambahkan: 'Coolant',
      jumlahLiter: 1.5,
      catatan: 'Tambah sebelum berangkat kirim ke Bandung',
      dicatatOleh: actorEmail,
      isDeleted: false,
      createdAt: nowIso,
    },
    {
      id: 'log_sample_leak_2',
      unitId: makeUnitIdFromNoPol('B 9204 MMS'),
      noPol: 'B 9204 MMS',
      serviceTypeId: 'srv_coolant',
      serviceTypeName: 'Coolant',
      tanggal: addDaysIso(today, -17),
      kmSaatServis: 182400,
      jenisKegiatan: 'Tambah',
      itemDitambahkan: 'Coolant',
      jumlahLiter: 2,
      catatan: 'Reservoir berkurang lagi',
      dicatatOleh: actorEmail,
      isDeleted: false,
      createdAt: nowIso,
    },
    {
      id: 'log_sample_leak_3',
      unitId: makeUnitIdFromNoPol('B 9204 MMS'),
      noPol: 'B 9204 MMS',
      serviceTypeId: 'srv_coolant',
      serviceTypeName: 'Coolant',
      tanggal: addDaysIso(today, -9),
      kmSaatServis: 183100,
      jenisKegiatan: 'Tambah',
      itemDitambahkan: 'Air Biasa',
      jumlahLiter: 1.5,
      catatan: 'Tambah darurat di pool',
      dicatatOleh: actorEmail,
      isDeleted: false,
      createdAt: nowIso,
    },
    {
      id: 'log_sample_leak_4',
      unitId: makeUnitIdFromNoPol('B 9204 MMS'),
      noPol: 'B 9204 MMS',
      serviceTypeId: 'srv_coolant',
      serviceTypeName: 'Coolant',
      tanggal: addDaysIso(today, -2),
      kmSaatServis: 183900,
      jenisKegiatan: 'Tambah',
      itemDitambahkan: 'Coolant',
      jumlahLiter: 1.5,
      catatan: 'Perlu cek selang & radiator',
      dicatatOleh: actorEmail,
      isDeleted: false,
      createdAt: nowIso,
    }
  );

  // B 9318 MMS: Waspada (84%) di Oli Mesin, Aman di Coolant
  serviceLogs.push(
    {
      id: 'log_sample_5',
      unitId: makeUnitIdFromNoPol('B 9318 MMS'),
      noPol: 'B 9318 MMS',
      serviceTypeId: 'srv_coolant',
      serviceTypeName: 'Coolant',
      tanggal: addDaysIso(today, -110),
      kmSaatServis: 112000,
      jenisKegiatan: 'Ganti',
      catatan: 'Coolant normal',
      dicatatOleh: actorEmail,
      isDeleted: false,
      createdAt: nowIso,
    },
    {
      id: 'log_sample_6',
      unitId: makeUnitIdFromNoPol('B 9318 MMS'),
      noPol: 'B 9318 MMS',
      serviceTypeId: 'srv_oli_mesin',
      serviceTypeName: 'Oli Mesin',
      tanggal: addDaysIso(today, -75),
      kmSaatServis: 120500, // (128900 - 120500)/10000 = 84%
      jenisKegiatan: 'Ganti',
      catatan: 'Ganti oli berkala',
      dicatatOleh: actorEmail,
      isDeleted: false,
      createdAt: nowIso,
    }
  );

  // B 9440 MMS (Odometer tidak berfungsi -> dihitung berdasar bulan)
  serviceLogs.push(
    {
      id: 'log_sample_7',
      unitId: makeUnitIdFromNoPol('B 9440 MMS'),
      noPol: 'B 9440 MMS',
      serviceTypeId: 'srv_coolant',
      serviceTypeName: 'Coolant',
      tanggal: addDaysIso(today, -390),
      kmSaatServis: 280000,
      jenisKegiatan: 'Ganti',
      catatan: 'Ganti coolant tahun lalu',
      dicatatOleh: actorEmail,
      isDeleted: false,
      createdAt: nowIso,
    },
    {
      id: 'log_sample_8',
      unitId: makeUnitIdFromNoPol('B 9440 MMS'),
      noPol: 'B 9440 MMS',
      serviceTypeId: 'srv_oli_mesin',
      serviceTypeName: 'Oli Mesin',
      tanggal: addDaysIso(today, -135),
      kmSaatServis: 298000,
      jenisKegiatan: 'Ganti',
      catatan: 'Odometer rusak, jadwal pakai bulan',
      dicatatOleh: actorEmail,
      isDeleted: false,
      createdAt: nowIso,
    }
  );

  // B 9512 MMS (Air Biasa, oli mesin Aman)
  serviceLogs.push({
    id: 'log_sample_9',
    unitId: makeUnitIdFromNoPol('B 9512 MMS'),
    noPol: 'B 9512 MMS',
    serviceTypeId: 'srv_oli_mesin',
    serviceTypeName: 'Oli Mesin',
    tanggal: addDaysIso(today, -30),
    kmSaatServis: 192500,
    jenisKegiatan: 'Ganti',
    catatan: 'Servis oli mesin',
    dicatatOleh: actorEmail,
    isDeleted: false,
    createdAt: nowIso,
  });

  // B 9625 MMS (Aman semua)
  serviceLogs.push(
    {
      id: 'log_sample_10',
      unitId: makeUnitIdFromNoPol('B 9625 MMS'),
      noPol: 'B 9625 MMS',
      serviceTypeId: 'srv_coolant',
      serviceTypeName: 'Coolant',
      tanggal: addDaysIso(today, -60),
      kmSaatServis: 45000,
      jenisKegiatan: 'Ganti',
      catatan: 'Coolant baru',
      dicatatOleh: actorEmail,
      isDeleted: false,
      createdAt: nowIso,
    },
    {
      id: 'log_sample_11',
      unitId: makeUnitIdFromNoPol('B 9625 MMS'),
      noPol: 'B 9625 MMS',
      serviceTypeId: 'srv_oli_mesin',
      serviceTypeName: 'Oli Mesin',
      tanggal: addDaysIso(today, -28),
      kmSaatServis: 49200,
      jenisKegiatan: 'Ganti',
      catatan: 'Oli mesin Granmax',
      dicatatOleh: actorEmail,
      isDeleted: false,
      createdAt: nowIso,
    }
  );

  // B 9733 MMS (Cek Data: KM ganti terakhir lebih besar dari KM saat ini!)
  serviceLogs.push({
    id: 'log_sample_12',
    unitId: makeUnitIdFromNoPol('B 9733 MMS'),
    noPol: 'B 9733 MMS',
    serviceTypeId: 'srv_oli_mesin',
    serviceTypeName: 'Oli Mesin',
    tanggal: addDaysIso(today, -20),
    kmSaatServis: 158000,
    jenisKegiatan: 'Ganti',
    catatan: 'Salah ketik KM saat servis atau odometer turun',
    dicatatOleh: actorEmail,
    isDeleted: false,
    createdAt: nowIso,
  });

  return { units, serviceTypes, serviceLogs, odometerLogs };
}

# Konteks Proyek — Jadwal Servis Armada MMS

Dokumen ini menjadi ringkasan konteks aplikasi, istilah bisnis, integrasi GPS, dan catatan keputusan yang sudah berjalan di kode.

## 1. Tujuan Aplikasi
Aplikasi web mobile-first untuk memantau jadwal servis berkala armada truk **PT Mandiri Makmur Sempurna (MMS)**, pencatatan odometer (manual & GPS), pelacakan riwayat perawatan, komponen filter oli/solar, jadwal bilas radiator, serta pemantauan telemetri GPS armada.

## 2. Pengguna & Peran (RBAC)
- Autentikasi: **Login Google** (Firebase Auth).
- Data armada bersifat **bersama** untuk pengguna terotorisasi di koleksi Firestore.
- Peran:
  - `Admin`: kelola master unit, jenis servis, pengguna, pengaturan ambang batas, impor/ekspor, hapus (soft delete).
  - `Input`: catat servis & catat odometer.
  - `Viewer`: melihat dashboard, detail unit, dan laporan.

## 3. Istilah & Aturan Bisnis Utama
- **Normalisasi No Pol**: huruf kapital, spasi tunggal (`B 9526 FXT`).
- **Status Servis**: `Aman`, `Waspada`, `Segera`, `Terlambat`, `Belum Diisi` (diatur lewat ambang batas di Pengaturan).
- **Penanda Curiga Bocor**: deteksi penambahan cairan berulang dalam rentang hari tertentu.
- **Perbedaan Form Pencatatan Servis**:
  - **Oli Mesin**: menampilkan *Checklist Filter* (`Filter Solar` Atas / Bawah 1 / Bawah 2, `Filter Oli Ikut Diganti`, dan aksi cepat `Filter Udara`) saat kegiatan `Ganti`.
  - **Coolant**: tidak memakai checklist filter; mendukung input/dropdown dinamis **Merk Coolant** (`merkCairan`) pada `Ganti` maupun `Tambah Coolant` (merk baru otomatis tersimpan di pilihan berikutnya).
  - **Filter Udara**: kegiatan `Ganti` dan `Cek/Bersihkan` saja (tanpa kolom **Jumlah Liter**).
  - **Accu (`srv_accu`)**: jadwal berbasis bulan saja (`intervalBulan: 12`, `intervalKm: null`; KM bersifat opsional). Angka 12 bulan adalah **batas minimal** ketahanan: accu yang bertahan `>= 12 bulan` (misalnya 1–2 tahun lebih) berstatus **Aman / Awet** (tidak pernah `Lewat Jadwal` atau peringatan `>200%`). Penggantian ulang slot yang sama sebelum 12 bulan memunculkan status **Kendala < 12 Bln** (indikasi masalah pengisian alternator/kelistrikan).
  - **Konfigurasi Jumlah Accu Unit (`accuCount`)**: unit bertipe `N 100` / `NS 100` / `NS 40` memakai `1 Accu` (`Accu 1`), sedangkan `NS70` / `N120` memakai `2 Accu` (`Accu 1` & `Accu 2`) dengan tanggal ganti & batas minimal masing-masing yang independen, mencatat kondisi `Baru` / `Bekas`, `qtyAccu` (`1` / `2` pcs), dan `merkAccu`.
- **Integrasi GPS**:
  - **McEasy (`https://vsms-v2-public.mceasy.com/v1`)**: sumber odometer otomatis, telemetri mesin (`M` = Bergerak, `P` = Parkir, `I` = Idle, `O` = Offline), IMEI, koordinat peta, status offline/sinyal GPS, dan pembuatan link Live Tracking sementara.
  - **GPS.id**: sumber sinkronisasi alternatif untuk unit yang memakai perangkat GPS.id.

## 4. Model Data Firestore (Ringkasan)
- `units` (termasuk field `accuCount`: `1 | 2`), `serviceTypes` (4 layanan inti: `Coolant`, `Oli Mesin`, `Filter Udara`, `Accu`), `serviceLogs` (termasuk `merkCairan`, `merkAccu`, `kondisiAccu`, `posisiAccu`, `qtyAccu`), `odometerLogs`, `settings`, `users`, `auditLogs`.
- Penghapusan memakai *soft delete* (`isDeleted`, `deletedAt`, `deletedBy`).
- Telemetri live McEasy/GPS.id diambil real-time dari proxy backend `/api/gps/*` (tidak disimpan sebagai koleksi tersendiri kecuali sinkronisasi odometer ke `odometerLogs`).

## 5. Catatan Terbuka untuk Dikonfirmasi Pengguna
- [ ] Konfirmasi daftar kolom standar ekspor atau aturan interval khusus per tipe truk jika ada perubahan.
- [ ] Konfirmasi apakah durasi standar link Live Tracking sementara McEasy perlu batas waktu tertentu atau memakai default akun McEasy.

## 6. Riwayat Perubahan Penting
- 2026-12-02: Membuat kerangka `docs/KONTEKS_PROYEK.md` dan menambahkan fitur link Live Tracking sementara McEasy serta indikator Status Offline / Sinyal GPS beserta terjemahan kode status (`M`/`P`/`I`/`O`).
- 2026-12-02: Memperbaiki penanganan `E-LD1/CTLV1-02` pada `/api/gps/mceasy/live-view` (mencoba varian payload `pickedColumns`/`expiredAt` dan cek `GET /live-data/temp_live_view`) serta menambahkan fitur **Pantau Live di Sini** (auto-refresh 15 detik + peta embedded) dan **Salin Info & Peta** langsung di aplikasi.
- 2026-12-02: Menghilangkan tombol **Link Live McEasy** eksternal dari antarmuka (karena API McEasy menolak dengan `E-LD1/CTLV1-02`) dan mempertahankan tombol **Pantau Live di Sini / Pantau Live Aktif (15 dtk)** di Detail Unit maupun panel Pantau Live McEasy.
- 2026-12-02: Memperbaiki pemisahan telemetri GPS.id dan McEasy: daftar GPS.id tetap terhidrasi read-only saat refresh halaman meski masih dalam masa cooldown 5 menit, 404 unit tunggal McEasy tidak lagi menimpa error global, dan unit GPS.id tidak lagi memicu pengambilan/kartu error McEasy.
- 2026-12-02: Menyesuaikan tata letak dan desain visual aplikasi (Sidebar kiri di desktop, Top Header dengan pencarian cepat No Polisi, navigasi bawah di HP, dan palet warna `#f7f9fb` / `#ffffff` / `#f2f4f6` / `#0037b0`) mengikuti referensi desain tanpa mengubah logika, perhitungan, atau data aplikasi.
- 2026-12-02: Merapikan baris ringkasan Dashboard menjadi 4 kolom simetris sejajar (`Coolant`, `Oli Mesin`, `Filter Udara`, `Peringatan Gabungan`) dengan perataan atas konsisten, grid status 2x3, dan baris penuh untuk status `Air Biasa`.
- 2026-12-02: Memasang logo resmi MMS (`/assets/aistudio/LOGO_497374b6.png`) di header sidebar, header mobile, dan halaman login, memakai ikon garis 3 modern untuk mengecilkan/memperbesar sidebar kiri dengan pop-up label saat hover, serta menampilkan nama lengkap **PT MANDIRI MAKMUR SEMPURNA** secara proporsional.
- 2026-12-02: Menambahkan parser, tab impor pratinjau **Interval Oli** di `ImportUnitsModal`, dan sinkronisasi otomatis satu kali (`oli_interval_sync_20261202_v1`) dari `/assets/aistudio/interval_oli_90e49e31.csv` ke `customIntervals.srv_oli_mesin` pada unit yang terdaftar tanpa mengubah pengaturan Coolant atau menghapus data, serta melaporkan No Pol yang belum terdaftar secara transparan.
- 2026-12-02: Menambahkan pemuat CSV terlampir di tab **3. Riwayat Servis** (`ImportUnitsModal`) serta sinkronisasi otomatis satu kali (`oli_history_sync_20261202_v1`) dari `/assets/aistudio/05_riwayat_oli_mesin_TERAKHIR_3a7e8c1c.csv` (117 unit) ke `service_logs` tanpa membuat duplikat pada tanggal/kegiatan yang sama atau menimpa riwayat lain (`KM SAAT SERVIS` kosong dibiarkan `null` agar evaluasi jadwal memakai tanggal dan interval bulan per unit).
- 2026-12-02: Memperbaiki alur dan logika pencatatan servis (`ServiceLogModal` & `FleetContext.addServiceLog`): validasi KM turun kini membandingkan KM terhadap odometer pada/sebelum tanggal servis (sehingga pencatatan tanggal mundur tidak terblokir di klik pertama), pencarian unit yang masih menunjuk unit yang sama tidak lagi mereset KM/konfirmasi manual, kotak konfirmasi KM turun ikut tampil langsung di area pesan error, dan pencatatan ganda (misalnya Oli Mesin + Filter Udara) tidak menduplikasi log odometer pada tanggal & KM yang sama.
- 2026-12-02: Menambahkan loader `fetchAttachedFilterUdaraHistoryDataset` (`/assets/aistudio/08_riwayat_filter_udara_TERAKHIR_da4cc22f.csv`, 151 unit), tombol **Muat CSV Filter Udara Terlampir** di tab **3. Riwayat Servis** (`ImportUnitsModal`), serta sinkronisasi otomatis satu kali (`filter_udara_history_sync_20261202_v1`) ke `service_logs` dengan menjaga `KM SAAT SERVIS` kosong sebagai `null` dan melewati duplikat pada unit/tanggal/kegiatan yang sama.
- 2026-12-02: Menghilangkan banner peringatan skala meter (> 5 juta) di `UnitDetailView`, mengizinkan sinkronisasi GPS McEasy & GPS.id langsung menimpa nilai odometer skala meter (`>= 5.000.000`), serta menambahkan konversi otomatis satu kali (`meter_scale_km_cleanup_20261202_v1`) bagi data `odometer_logs`, `service_logs.kmSaatServis`, dan `units.currentKm` yang terlanjur tersimpan dalam satuan meter agar otomatis menjadi KM (dibagi 1.000).
- 2026-12-02: Memperbaiki `computeUnitAvgKmPerDay` (`statusEngine.ts`) agar memprioritaskan `rata2KmPerHari` unit dan hanya memakai rata-rata riwayat odometer bila rentang hari `>= 7` dan rata-rata `>= 10 km/hari` (mencegah estimasi tanggal KM meleset ke puluhan tahun ke depan); serta menghapus `useEffect` `filteredUnits` pada `ServiceLogModal` yang sebelumnya menimpa `initialUnitId` ke unit pertama daftar pada klik pertama dari halaman Detail Unit.
- 2026-12-06: Membedakan form pencatatan servis (Checklist Filter hanya di `Oli Mesin`, tambahan `Merk Coolant` ber-dropdown dinamis pada `Coolant`), menambahkan layanan inti `Accu` (`12 bulan` batas minimal tanpa KM, pelacakan terpisah `Accu 1` vs `Accu 2` sesuai unit `1`/`2` accu, kondisi `Baru`/`Bekas`, penanda kendala `Ganti < 12 Bln`), memperbarui `firestore.rules` & `firebase-blueprint.json`, serta menambahkan pratinjau impor & sinkronisasi otomatis satu kali (`accu_history_sync_20261206_v1`) dari `/assets/aistudio/accu_dbc3ac1e.csv` dengan melewati 7 No Pol yang belum terdaftar di Master Unit secara transparan.
- 2026-12-06: Menyempurnakan evaluasi status `Accu` (`statusEngine.ts`, `StatusBadge.tsx`, `DashboardView.tsx`, `UnitDetailView.tsx`, `exportData.ts`) agar angka 12 bulan murni menjadi batas minimal ketahanan: accu berumur `>= 12 bulan` tetap berstatus `Aman` (`Awet · Bagus`) tanpa peringatan `Lewat Jadwal` atau `>200%` (termasuk memulihkan slot yang sebelumnya sempat diganti `< 12 bulan` apabila accu terpasang saat ini sudah bertahan `>= 12 bulan`), sedangkan kendala aktif hanya muncul untuk slot yang diganti `< 12 bulan` dan accu barunya masih berumur `< 12 bulan`.
- 2026-12-06: Menyesuaikan impor riwayat Accu (`FleetContext.tsx` & `ImportUnitsModal.tsx`) dan menambahkan pembersihan satu kali (`accu_latest_only_cleanup_20261206_v1`) agar data CSV awal hanya menyimpan **tanggal terakhir per posisi** (`Accu 1` / `Accu 2` / `Keduanya`) sehingga seluruh unit hasil impor awal berstatus `Aman`, dan aturan `Kendala < 12 Bln` berlaku untuk pencatatan penggantian berikutnya ke depan.
- 2026-12-06: Menyembunyikan kolom **Jumlah Liter** dan mengosongkan `jumlahLiter` (`null`) saat mencatat layanan **Filter Udara** di `ServiceLogModal.tsx`.

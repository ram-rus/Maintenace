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
- **Integrasi GPS**:
  - **McEasy (`https://vsms-v2-public.mceasy.com/v1`)**: sumber odometer otomatis, telemetri mesin (`M` = Bergerak, `P` = Parkir, `I` = Idle, `O` = Offline), IMEI, koordinat peta, status offline/sinyal GPS, dan pembuatan link Live Tracking sementara.
  - **GPS.id**: sumber sinkronisasi alternatif untuk unit yang memakai perangkat GPS.id.

## 4. Model Data Firestore (Ringkasan)
- `units`, `serviceTypes`, `serviceLogs`, `odometerLogs`, `settings`, `users`, `auditLogs`.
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

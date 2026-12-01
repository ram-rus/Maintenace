# Spesifikasi Keamanan Firestore — Jadwal Servis Armada MMS

## 1. Invarian Data
1. **Model Data Bersama (Shared Fleet)**: Data armada (`units`, `service_types`, `service_logs`, `odometer_logs`, `settings`, `audit_logs`) tidak bersifat per-pengguna, melainkan milik bersama PT Mandiri Makmur Sempurna yang hanya boleh diakses oleh pengguna dengan email terverifikasi yang terdaftar di `authorized_users` (atau email Admin bootstrap).
2. **RBAC Ketat (Admin / Input / Lihat)**:
   - `Lihat`: hanya boleh membaca data armada (`units`, `service_types`, `service_logs`, `odometer_logs`, `settings`).
   - `Input`: boleh membaca data armada, mencatat servis (`service_logs`), mencatat odometer (`odometer_logs`), memperbarui `currentKm`/`currentKmDate` pada `units`, serta menulis `audit_logs`. Tidak boleh mengubah master `service_types`, `settings`, atau menghapus permanen.
   - `Admin`: akses penuh untuk mengelola unit (termasuk impor & soft delete), jenis servis, pengaturan, manajemen email terdaftar (`authorized_users`), dan membaca `audit_logs`.
3. **Soft Delete & Audit Log**: Tidak ada penghapusan fisik (`allow delete: if false;`) pada koleksi operasional (`units`, `service_types`, `service_logs`, `odometer_logs`, `audit_logs`). Semua penghapusan menggunakan pembaruan flag `isDeleted: true`. `audit_logs` bersifat *append-only* (hanya `create`, dilarang `update`/`delete`).
4. **Anti-Spoofing & Anti-Self-Escalation**: Semua operasi memerlukan `request.auth != null && request.auth.token.email_verified == true`. Pengguna tidak boleh mendaftarkan atau menaikkan peran dirinya sendiri di `authorized_users`.

## 2. Daftar Pengujian Penolakan (Dirty Dozen)
1. Pengguna belum login mencoba membaca `/units`. -> `PERMISSION_DENIED`
2. Pengguna login dengan `email_verified: false` mencoba membaca/menulis `/units`. -> `PERMISSION_DENIED`
3. Pengguna terverifikasi yang emailnya belum didaftarkan Admin mencoba membaca `/units`. -> `PERMISSION_DENIED`
4. Pengguna berstatus `active: false` di `authorized_users` mencoba membaca/menulis. -> `PERMISSION_DENIED`
5. Pengguna berperan `Lihat` mencoba membuat `/service_logs` atau `/odometer_logs`. -> `PERMISSION_DENIED`
6. Pengguna berperan `Input` mencoba mengubah `/service_types` atau `/settings/fleet_config`. -> `PERMISSION_DENIED`
7. Pengguna berperan `Input` mencoba mendaftarkan dirinya sebagai `Admin` di `/authorized_users`. -> `PERMISSION_DENIED`
8. Pengguna berperan `Input` mencoba melakukan soft-delete pada `/units` (`isDeleted: true`). -> `PERMISSION_DENIED`
9. Siapa pun (termasuk Admin) mencoba `delete` fisik pada `/service_logs` atau `/audit_logs`. -> `PERMISSION_DENIED`
10. Pengguna mencoba menulis shadow field (`isAdmin: true`) pada `/units` atau `/service_logs`. -> `PERMISSION_DENIED`
11. Pengguna mencoba menulis `noPol` melebihi 24 karakter atau KM negatif pada `/odometer_logs`. -> `PERMISSION_DENIED`
12. Pengguna mencoba memalsukan `actorUid` pada `/audit_logs` dengan UID pengguna lain. -> `PERMISSION_DENIED`

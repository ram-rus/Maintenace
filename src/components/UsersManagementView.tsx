import React, { useMemo, useState } from 'react';
import { Plus, Shield, UserCheck, UserX, Users, X } from 'lucide-react';
import { useFleet } from '../context/FleetContext';
import { getFriendlyFirestoreErrorMessage } from '../firebase';
import { AuthorizedUser, UserRole } from '../types/fleet';
import { ConfirmDialog } from './ConfirmDialog';

const ROLE_OPTIONS: Array<{ value: UserRole; label: string; desc: string }> = [
  {
    value: 'Lihat',
    label: 'Lihat',
    desc: 'Hanya baca jadwal, detail unit, dan ekspor Excel/CSV',
  },
  {
    value: 'Input',
    label: 'Input',
    desc: 'Baca, ekspor, serta tambah riwayat servis & odometer',
  },
  {
    value: 'Admin',
    label: 'Admin',
    desc: 'Akses penuh: kelola unit, servis, pengaturan, pengguna & audit',
  },
];

function formatDateTimeId(iso: string | null | undefined): string {
  if (!iso) return 'Belum pernah login';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function UsersManagementView() {
  const {
    authorizedUsers,
    user,
    userRole,
    addAuthorizedUser,
    updateAuthorizedUser,
  } = useFleet();

  const currentEmail = (user?.email || '').trim().toLowerCase();

  const [showAddModal, setShowAddModal] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('Input');
  const [submitting, setSubmitting] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const [pendingRoleChange, setPendingRoleChange] = useState<{
    target: AuthorizedUser;
    nextRole: UserRole;
  } | null>(null);

  const [pendingToggleActive, setPendingToggleActive] =
    useState<AuthorizedUser | null>(null);

  const activeAdminsCount = useMemo(
    () => authorizedUsers.filter((u) => u.active && u.role === 'Admin').length,
    [authorizedUsers]
  );

  if (userRole !== 'Admin') {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 text-center text-sm text-red-700 font-medium">
        Anda tidak punya hak untuk mengakses halaman Manajemen Pengguna.
      </div>
    );
  }

  const isLastActiveAdmin = (u: AuthorizedUser) =>
    u.active && u.role === 'Admin' && activeAdminsCount <= 1;

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setSubmitting(true);
    try {
      await addAuthorizedUser({
        email: newEmail,
        displayName: newName,
        role: newRole,
      });
      setFeedback({
        type: 'ok',
        text: `Pengguna ${newEmail.trim().toLowerCase()} (${newRole}) berhasil ditambahkan.`,
      });
      setShowAddModal(false);
      setNewEmail('');
      setNewName('');
      setNewRole('Input');
    } catch (err) {
      setModalError(
        getFriendlyFirestoreErrorMessage(err, 'Gagal menambahkan pengguna.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmRoleChange = async () => {
    if (!pendingRoleChange) return;
    setFeedback(null);
    const { target, nextRole } = pendingRoleChange;
    setPendingRoleChange(null);
    try {
      await updateAuthorizedUser(target.email, { role: nextRole });
      setFeedback({
        type: 'ok',
        text: `Peran ${target.email} diubah dari ${target.role} menjadi ${nextRole}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: getFriendlyFirestoreErrorMessage(
          err,
          'Gagal mengubah peran pengguna.'
        ),
      });
    }
  };

  const handleConfirmToggleActive = async () => {
    if (!pendingToggleActive) return;
    setFeedback(null);
    const target = pendingToggleActive;
    const nextActive = !target.active;
    setPendingToggleActive(null);
    try {
      await updateAuthorizedUser(target.email, { active: nextActive });
      setFeedback({
        type: 'ok',
        text: `${target.email} berhasil ${nextActive ? 'diaktifkan' : 'dinonaktifkan'}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: getFriendlyFirestoreErrorMessage(
          err,
          'Gagal memperbarui status pengguna.'
        ),
      });
    }
  };

  return (
    <div className="space-y-5 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            Manajemen Pengguna
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Kelola akun Google staf yang diizinkan masuk dan peran aksesnya
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setModalError(null);
            setNewEmail('');
            setNewName('');
            setNewRole('Input');
            setShowAddModal(true);
          }}
          className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 shrink-0"
        >
          <Plus className="w-4 h-4" />
          Tambah Pengguna
        </button>
      </div>

      {/* Ringkasan Matriks Peran */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {ROLE_OPTIONS.map((r) => (
          <div
            key={r.value}
            className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-1"
          >
            <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Shield className="w-4 h-4 text-blue-700" />
              <span>{r.label}</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">{r.desc}</p>
          </div>
        ))}
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-sm font-medium ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Tabel Pengguna */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {authorizedUsers.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            <Users className="w-6 h-6 mx-auto mb-2 text-slate-400" />
            Belum ada pengguna terdaftar.
          </div>
        ) : (
          <>
            {/* Desktop */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Nama</th>
                    <th className="py-2.5 px-3 font-semibold">Email</th>
                    <th className="py-2.5 px-3 font-semibold">Peran</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold">Terakhir Login</th>
                    <th className="py-2.5 px-4 font-semibold text-right">
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {authorizedUsers.map((u) => {
                    const isSelf = u.email.toLowerCase() === currentEmail;
                    const lastAdmin = isLastActiveAdmin(u);
                    const lockRoleOrActive = isSelf || lastAdmin;

                    return (
                      <tr key={u.email} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">
                            {u.displayName || '-'}
                          </div>
                          {isSelf && (
                            <span className="text-[11px] font-medium text-blue-700">
                              Akun Anda saat ini
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono-tabular text-xs text-slate-700">
                          {u.email}
                        </td>
                        <td className="py-3 px-3">
                          <select
                            aria-label={`Ubah peran ${u.email}`}
                            value={u.role}
                            disabled={lockRoleOrActive}
                            onChange={(e) => {
                              const nextRole = e.target.value as UserRole;
                              if (nextRole !== u.role) {
                                setPendingRoleChange({ target: u, nextRole });
                              }
                            }}
                            className="min-h-[38px] px-2.5 py-1 text-xs font-semibold border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-500"
                          >
                            <option value="Admin">Admin</option>
                            <option value="Input">Input</option>
                            <option value="Lihat">Lihat</option>
                          </select>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 text-xs font-semibold rounded border ${
                              u.active
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {u.active ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-600 font-mono-tabular">
                          {formatDateTimeId(u.lastLoginAt)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            disabled={lockRoleOrActive}
                            onClick={() => setPendingToggleActive(u)}
                            title={
                              isSelf
                                ? 'Tidak dapat menonaktifkan akun sendiri'
                                : lastAdmin
                                  ? 'Admin aktif terakhir tidak boleh dinonaktifkan'
                                  : undefined
                            }
                            className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-lg border transition-colors disabled:opacity-40 ${
                              u.active
                                ? 'text-red-700 bg-white border-red-200 hover:bg-red-50'
                                : 'text-emerald-700 bg-white border-emerald-200 hover:bg-emerald-50'
                            }`}
                          >
                            {u.active ? (
                              <>
                                <UserX className="w-3.5 h-3.5" />
                                Nonaktifkan
                              </>
                            ) : (
                              <>
                                <UserCheck className="w-3.5 h-3.5" />
                                Aktifkan
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile */}
            <div className="md:hidden divide-y divide-slate-200">
              {authorizedUsers.map((u) => {
                const isSelf = u.email.toLowerCase() === currentEmail;
                const lastAdmin = isLastActiveAdmin(u);
                const lockRoleOrActive = isSelf || lastAdmin;

                return (
                  <div key={u.email} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">
                          {u.displayName || '-'}
                        </div>
                        <div className="text-xs font-mono-tabular text-slate-600 truncate">
                          {u.email}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Login: {formatDateTimeId(u.lastLoginAt)}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 text-xs font-semibold rounded border shrink-0 ${
                          u.active
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {u.active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <select
                        aria-label={`Ubah peran ${u.email}`}
                        value={u.role}
                        disabled={lockRoleOrActive}
                        onChange={(e) => {
                          const nextRole = e.target.value as UserRole;
                          if (nextRole !== u.role) {
                            setPendingRoleChange({ target: u, nextRole });
                          }
                        }}
                        className="min-h-[42px] px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                      >
                        <option value="Admin">Peran: Admin</option>
                        <option value="Input">Peran: Input</option>
                        <option value="Lihat">Peran: Lihat</option>
                      </select>

                      <button
                        type="button"
                        disabled={lockRoleOrActive}
                        onClick={() => setPendingToggleActive(u)}
                        className={`min-h-[42px] px-3.5 py-1.5 text-xs font-semibold rounded-lg border disabled:opacity-40 ${
                          u.active
                            ? 'text-red-700 bg-white border-red-200'
                            : 'text-emerald-700 bg-white border-emerald-200'
                        }`}
                      >
                        {u.active ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Modal Tambah Pengguna */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4">
          <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                Tambah Pengguna Baru
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddUser} className="space-y-3.5">
              <div className="space-y-1">
                <label className="block text-sm font-medium text-slate-700">
                  Alamat Email Google
                </label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="mekanik@gmail.com"
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-sm font-medium text-slate-700">
                  Nama Pengguna
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Nama lengkap staf / mekanik"
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-sm font-medium text-slate-700">
                  Peran Akses
                </label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Lihat">Lihat (Baca & Ekspor saja)</option>
                  <option value="Input">Input (Catat Servis & Odometer)</option>
                  <option value="Admin">Admin (Kontrol Penuh)</option>
                </select>
              </div>

              {modalError && (
                <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {modalError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
                >
                  {submitting ? 'Menyimpan...' : 'Daftarkan Pengguna'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dialog Konfirmasi Ubah Peran */}
      <ConfirmDialog
        open={Boolean(pendingRoleChange)}
        title="Konfirmasi Perubahan Peran"
        message={
          pendingRoleChange
            ? `Ubah peran ${pendingRoleChange.target.displayName || pendingRoleChange.target.email} (${pendingRoleChange.target.email}) dari "${pendingRoleChange.target.role}" menjadi "${pendingRoleChange.nextRole}"?`
            : ''
        }
        confirmLabel="Ya, Ubah Peran"
        onCancel={() => setPendingRoleChange(null)}
        onConfirm={handleConfirmRoleChange}
      />

      {/* Dialog Konfirmasi Aktifkan/Nonaktifkan */}
      <ConfirmDialog
        open={Boolean(pendingToggleActive)}
        title={
          pendingToggleActive?.active
            ? 'Nonaktifkan Pengguna?'
            : 'Aktifkan Pengguna?'
        }
        message={
          pendingToggleActive
            ? pendingToggleActive.active
              ? `Pengguna ${pendingToggleActive.email} tidak akan bisa masuk ke aplikasi hingga diaktifkan kembali.`
              : `Pengguna ${pendingToggleActive.email} akan diizinkan masuk kembali dengan peran ${pendingToggleActive.role}.`
            : ''
        }
        confirmLabel={
          pendingToggleActive?.active ? 'Ya, Nonaktifkan' : 'Ya, Aktifkan'
        }
        danger={Boolean(pendingToggleActive?.active)}
        onCancel={() => setPendingToggleActive(null)}
        onConfirm={handleConfirmToggleActive}
      />
    </div>
  );
}

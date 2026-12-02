import { useState } from 'react';
import { AlertCircle, LogIn, ShieldCheck } from 'lucide-react';
import { useFleet } from '../context/FleetContext';
import { getFriendlyFirestoreErrorMessage } from '../firebase';

export function LoginGateView() {
  const { authStatus, authError, signInGoogle, firebaseOnline } = useFleet();
  const [signingIn, setSigningIn] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleLogin = async () => {
    setLocalError(null);
    setSigningIn(true);
    try {
      await signInGoogle();
    } catch (err) {
      setLocalError(
        getFriendlyFirestoreErrorMessage(
          err,
          'Login Google dibatalkan atau gagal diproses.'
        )
      );
    } finally {
      setSigningIn(false);
    }
  };

  if (authStatus === 'loading') {
    return (
      <div className="min-h-screen bg-[#f7f9fb] flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200/80 shadow-sm rounded-2xl p-8 max-w-sm w-full text-center space-y-4">
          <div className="w-14 h-14 p-2 rounded-xl bg-white border border-slate-200/80 flex items-center justify-center mx-auto shadow-xs">
            <img
              src="/assets/aistudio/LOGO_497374b6.png"
              alt="Logo MMS"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-lg font-bold text-[#0f172a]">
              MMS FLEET
            </h1>
            <p className="text-sm text-[#64748b]">
              Memeriksa sesi login dan hak akses pengguna...
            </p>
          </div>
        </div>
      </div>
    );
  }

  const displayError = authError || localError;

  return (
    <div className="min-h-screen bg-[#f7f9fb] flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200/80 rounded-2xl p-6 sm:p-8 max-w-md w-full space-y-6 shadow-sm">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 p-1.5 rounded-xl bg-white border border-slate-200/80 flex items-center justify-center shrink-0 shadow-xs">
            <img
              src="/assets/aistudio/LOGO_497374b6.png"
              alt="Logo MMS"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <h1 className="font-display text-xl font-extrabold text-[#0f172a] tracking-tight">
              Jadwal Servis Armada MMS
            </h1>
            <p className="text-xs font-medium text-[#64748b]">
              PT Mandiri Makmur Sempurna
            </p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#f2f4f6] space-y-2 text-xs text-[#434655] leading-relaxed">
          <div className="flex items-center gap-2 font-semibold text-[#0f172a]">
            <ShieldCheck className="w-4 h-4 text-[#0037b0] shrink-0" />
            <span>Akses Terbatas Staf Maintenance & Mekanik</span>
          </div>
          <p>
            Masuk menggunakan akun Google yang telah didaftarkan oleh Admin
            untuk memantau jadwal servis coolant, oli mesin, dan riwayat armada.
          </p>
        </div>

        {displayError && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-sm text-red-800"
          >
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">Akses Ditolak</div>
              <div className="text-xs mt-0.5 leading-relaxed">
                {displayError}
              </div>
            </div>
          </div>
        )}

        {!firebaseOnline && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
            Koneksi jaringan ke server database sedang tidak stabil. Pastikan
            koneksi internet aktif sebelum masuk.
          </div>
        )}

        <button
          type="button"
          disabled={signingIn}
          onClick={handleLogin}
          className="w-full min-h-[48px] inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-[#0037b0] rounded-xl hover:bg-[#1d4ed8] transition-colors disabled:opacity-50 shadow-xs"
        >
          <LogIn className="w-4 h-4" />
          {signingIn ? 'Membuka Login Google...' : 'Masuk dengan Google'}
        </button>

        <p className="text-[11px] text-center text-slate-400">
          Tidak tersedia pendaftaran mandiri. Hubungi Admin jika email Anda
          belum terdaftar.
        </p>
      </div>
    </div>
  );
}

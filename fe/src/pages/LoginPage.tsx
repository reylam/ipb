import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Loader2 } from 'lucide-react';
import { AuthCard, AuthError, AuthShell } from '@/components/layout/AuthShell';
import { storeInitials, usePageTitle } from '@/components/ds';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';

const QUICK_ACCOUNTS = [
  {
    email: 'kopi@nalaris.id',
    password: 'nalaris123',
    storeName: 'Kopi Ruang Rasa',
    meta: 'Kedai Kopi · Bogor',
  },
  {
    email: 'bakery@nalaris.id',
    password: 'nalaris123',
    storeName: 'Roti Wangi Bakery',
    meta: 'Bakery & Pastry · Bandung',
  },
] as const;

export default function LoginPage() {
  const { login } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  usePageTitle('Masuk');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeQuickEmail, setActiveQuickEmail] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!email.trim() || !password) {
      setErrorMsg('Mohon isi email dan kata sandi Anda.');
      return;
    }
    setIsSubmitting(true);
    try {
      await login(email.trim(), password);
      pushToast({ variant: 'success', title: 'Berhasil masuk' });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Email atau kata sandi tidak valid.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuickLogin = async (account: (typeof QUICK_ACCOUNTS)[number]) => {
    setErrorMsg(null);
    setActiveQuickEmail(account.email);
    try {
      await login(account.email, account.password);
      pushToast({
        variant: 'success',
        title: 'Berhasil masuk',
        description: `Selamat datang kembali di ${account.storeName}.`,
      });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal masuk ke akun toko.'
      );
    } finally {
      setActiveQuickEmail(null);
    }
  };

  const busy = isSubmitting || Boolean(activeQuickEmail);

  return (
    <AuthShell>
      <AuthCard title="Masuk ke Nalaris" subtitle="Kelola resep, stok FEFO, dan strategi AI dengan persetujuan pemilik.">
        <AuthError message={errorMsg} />
        <form onSubmit={handleSubmit} className="mt-6" noValidate>
          <label htmlFor="login-email" className="p-label block">
            Email usaha
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="anda@usahaanda.com"
            className="p-input mt-1.5"
          />
          <label htmlFor="login-password" className="p-label mt-4 block">
            Kata sandi
          </label>
          <div className="relative mt-1.5">
            <input
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Masukkan kata sandi"
              className="p-input pr-11"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-n-slate/70 hover:text-n-ink"
              aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
            >
              {showPassword ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
            </button>
          </div>
          <button type="submit" disabled={busy} className="p-btn-primary mt-4 h-12 w-full text-[15px]">
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Masuk'}
          </button>
        </form>
      </AuthCard>

      <AuthCard title="Akses Cepat 1-Klik" subtitle="Pilih toko contoh siap pakai (data sintetis) untuk langsung mencoba AI Agent tanpa daftar.">
        <div className="mt-4 space-y-2.5">
          {QUICK_ACCOUNTS.map((account) => {
            const loading = activeQuickEmail === account.email;
            return (
              <button
                key={account.email}
                type="button"
                disabled={busy}
                onClick={() => void handleQuickLogin(account)}
                className="group flex w-full items-center gap-3 rounded-tile border border-n-line bg-n-cream/60 px-3.5 py-3 text-left transition-colors hover:border-n-brand hover:bg-n-soft/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-n-brand/40 disabled:cursor-not-allowed disabled:opacity-55"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-n-soft text-[12px] font-bold text-n-brand">
                  {storeInitials(account.storeName).slice(0, 2)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-bold leading-tight text-n-navy">
                    {account.storeName}
                  </span>
                  <span className="mt-0.5 block truncate text-[12px] font-medium text-n-muted">
                    {account.meta}
                  </span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 text-[12.5px] font-bold text-n-brand">
                  {loading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <>
                      <span>Buka</span>
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-5 border-t border-n-line pt-5">
          <p className="text-[13.5px] font-medium text-n-slate">Baru di Nalaris?</p>
          <Link to="/register" className="p-btn-soft mt-3 w-full">
            Buat akun toko baru
          </Link>
        </div>
      </AuthCard>
    </AuthShell>
  );
}

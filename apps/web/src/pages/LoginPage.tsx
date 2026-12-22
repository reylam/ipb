import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronDown,
  Coffee,
  Croissant,
  Eye,
  EyeOff,
  Loader2,
  Zap,
} from 'lucide-react';
import { BrandMark } from '@/components/ui/BrandLogo';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';

const QUICK_ACCOUNTS = [
  {
    email: 'kopi@nalaris.id',
    password: 'nalaris123',
    storeName: 'Kopi Ruang Rasa',
    meta: 'Coffee Shop • Bogor',
    icon: Coffee,
  },
  {
    email: 'bakery@nalaris.id',
    password: 'nalaris123',
    storeName: 'Roti Wangi Bakery',
    meta: 'Bakery & Pastry • Bandung',
    icon: Croissant,
  },
] as const;

export default function LoginPage() {
  const { login } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();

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
      setErrorMsg('Email dan kata sandi wajib diisi.');
      return;
    }
    setIsSubmitting(true);
    try {
      await login(email.trim(), password);
      pushToast({ variant: 'success', title: 'Login Berhasil' });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Email atau kata sandi tidak sesuai.'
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
        title: 'Login Berhasil',
        description: `Selamat datang di ${account.storeName}.`,
      });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal masuk ke akun usaha.'
      );
    } finally {
      setActiveQuickEmail(null);
    }
  };

  return (
    <div className="animate-page min-h-screen bg-white md:flex md:items-center md:justify-center md:bg-[#F4F7FC] md:p-5">
      <div className="relative grid w-full bg-white md:max-w-[880px] md:grid-cols-12 md:overflow-hidden md:rounded-[1.75rem] md:shadow-[0_24px_70px_-20px_rgba(4,63,165,0.22)]">
        {/* Left Panel — exact PATRA LoginPage curved white cutout */}
        <div className="relative flex flex-col justify-between overflow-hidden rounded-b-[2rem] bg-gradient-to-br from-[#001F6B] via-[#043FA5] to-[#1A58C8] px-6 pb-9 pt-6 text-white md:col-span-5 md:rounded-b-none md:px-8 md:py-10">
          <svg
            viewBox="0 0 80 600"
            preserveAspectRatio="none"
            className="pointer-events-none absolute -right-1 bottom-0 top-0 z-10 hidden h-full w-14 md:block"
            aria-hidden="true"
          >
            <path d="M80 0C16 0 4 46 4 110V600H80V0Z" fill="#FFFFFF" />
          </svg>

          <div className="relative z-20 flex items-center justify-between md:hidden">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-sm"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Beranda</span>
            </Link>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
              Indonesia (WIB)
              <ChevronDown className="h-3.5 w-3.5" />
            </span>
          </div>

          <div className="relative z-20 mt-6 md:mt-2">
            <Link to="/" className="inline-flex items-center gap-2.5">
              <BrandMark className="h-11 w-11 bg-white/20 backdrop-blur" />
              <span className="text-xl font-extrabold tracking-tight text-white">
                NALARIS
              </span>
            </Link>

            <h1 className="mt-6 text-[28px] font-bold leading-[1.1] tracking-tight text-white md:mt-10 md:pr-8">
              Selamat
              <br />
              Datang!
            </h1>
            <p className="mt-2.5 max-w-[240px] text-xs leading-relaxed text-blue-100/90">
              Masuk untuk mengelola stok, margin menu, dan promo usaha Anda.
            </p>
          </div>

          <div className="h-2 md:h-10" />
        </div>

        {/* Right Form Panel — exact PATRA underline inputs on desktop */}
        <div className="relative z-20 flex flex-col justify-between bg-white px-6 pb-8 pt-6 sm:px-8 md:col-span-7 md:px-10 md:py-8">
          <div className="hidden items-center justify-between gap-3 md:flex">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#F4F7FC] px-3 py-1 text-[11px] font-medium text-[#043FA5]/85 transition hover:bg-[#E4EEFC] hover:text-[#043FA5]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Kembali ke Beranda</span>
            </Link>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#F4F7FC] px-3 py-1 text-[11px] text-[#043FA5]/80">
              Bahasa Indonesia (WIB)
              <ChevronDown className="h-3.5 w-3.5" />
            </span>
          </div>

          <div className="mx-auto my-4 w-full max-w-sm">
            <h2 className="hidden text-[26px] font-bold tracking-tight text-[#043FA5] md:block">
              Masuk ke Akun
            </h2>
            <p className="mt-1 hidden text-xs text-slate-500 md:block">
              Gunakan email dan kata sandi usaha yang terdaftar.
            </p>

            {errorMsg && (
              <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 md:mt-4">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5 md:mt-6 md:space-y-5">
              <div>
                <label htmlFor="email" className="sr-only">
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email usaha"
                  className="w-full rounded-full border border-slate-200/90 bg-white px-5 py-3 text-sm text-slate-800 shadow-[0_6px_20px_-6px_rgba(4,63,165,0.16)] placeholder:text-slate-400 focus:border-[#043FA5] focus:outline-none md:rounded-none md:border-0 md:border-b md:border-[#9EC1EB] md:bg-transparent md:px-0 md:py-2 md:shadow-none"
                />
              </div>

              <div className="relative">
                <label htmlFor="password" className="sr-only">
                  Kata Sandi
                </label>
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Kata Sandi"
                  className="w-full rounded-full border border-slate-200/90 bg-white py-3 pl-5 pr-12 text-sm text-slate-800 shadow-[0_6px_20px_-6px_rgba(4,63,165,0.16)] placeholder:text-slate-400 focus:border-[#043FA5] focus:outline-none md:rounded-none md:border-0 md:border-b md:border-[#9EC1EB] md:bg-transparent md:py-2 md:pl-0 md:pr-10 md:shadow-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 p-1 text-[#043FA5]/75 hover:text-[#043FA5] md:right-0 md:top-1.5 md:translate-y-0"
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                >
                  {showPassword ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                </button>
              </div>

              <button
                type="submit"
                disabled={isSubmitting || Boolean(activeQuickEmail)}
                className="mt-2 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[#043FA5] px-5 text-sm font-bold text-white shadow-[0_10px_22px_-10px_rgba(4,63,165,0.6)] transition hover:bg-[#033285] disabled:opacity-60 md:rounded-xl"
              >
                {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Masuk</span>
              </button>
            </form>

            {/* Masuk Cepat 1-Klik (PATRA pattern) */}
            <div className="mt-4 rounded-xl border border-[#9EC1EB]/55 bg-[#F4F7FC]/80 p-2.5 sm:p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#043FA5]">
                  <Zap className="h-3.5 w-3.5" />
                  <span>Masuk Cepat 1-Klik</span>
                </div>
                <span className="text-[10px] font-medium text-slate-500">
                  Akun Siap Pakai
                </span>
              </div>
              <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {QUICK_ACCOUNTS.map((account) => {
                  const Icon = account.icon;
                  const loading = activeQuickEmail === account.email;
                  return (
                    <button
                      key={account.email}
                      type="button"
                      disabled={isSubmitting || Boolean(activeQuickEmail)}
                      onClick={() => void handleQuickLogin(account)}
                      className="flex items-center gap-2 rounded-lg border border-[#9EC1EB]/50 bg-white px-2.5 py-2 text-left transition hover:border-[#043FA5] hover:bg-[#E9F1FD] disabled:opacity-60"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#043FA5]/10 text-[#043FA5]">
                        {loading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Icon className="h-3.5 w-3.5" />
                        )}
                      </span>
                      <span className="min-w-0 leading-tight">
                        <span className="block truncate text-[11px] font-bold text-[#043FA5]">
                          {account.storeName}
                        </span>
                        <span className="block truncate text-[9.5px] text-slate-500">
                          {account.meta}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <p className="text-center text-xs text-slate-600">
            Belum punya akun usaha?{' '}
            <Link to="/register" className="font-bold text-[#043FA5] hover:underline">
              Daftar di sini
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

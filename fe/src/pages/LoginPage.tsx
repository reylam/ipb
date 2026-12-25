import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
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
    meta: 'Coffee Shop · Bogor',
    icon: Coffee,
  },
  {
    email: 'bakery@nalaris.id',
    password: 'nalaris123',
    storeName: 'Roti Wangi Bakery',
    meta: 'Bakery · Bandung',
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
      setErrorMsg('Please enter both your email and password.');
      return;
    }
    setIsSubmitting(true);
    try {
      await login(email.trim(), password);
      pushToast({ variant: 'success', title: 'Signed in successfully' });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Invalid email or password.'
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
        title: 'Signed in',
        description: `Welcome back to ${account.storeName}.`,
      });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to sign in to store account.'
      );
    } finally {
      setActiveQuickEmail(null);
    }
  };

  return (
    <div
      className="relative flex min-h-screen flex-col justify-between overflow-hidden bg-white px-5 py-8 text-[#2B211C]"
      style={{
        backgroundImage:
          'radial-gradient(60% 45% at 50% 0%, rgba(220, 235, 255, 0.55) 0%, rgba(244, 247, 252, 0.35) 55%, rgba(255, 255, 255, 1) 100%)',
      }}
    >
      {/* Top Bar */}
      <div className="mx-auto flex w-full max-w-[1120px] items-center justify-between">
        <Link to="/" className="inline-flex items-center gap-2.5">
          <BrandMark className="h-7 w-7 rounded-lg" />
          <span className="text-[18px] font-semibold tracking-[-0.03em] text-[#2B211C]">
            nalaris
          </span>
        </Link>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 py-2 text-[13px] font-medium text-[#45474D] transition hover:border-slate-300 hover:text-[#2B211C]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to home</span>
        </Link>
      </div>

      {/* Centered Fuse-style Auth Card */}
      <main className="mx-auto my-8 w-full max-w-[440px]">
        <div className="rounded-[22px] border border-slate-200/90 bg-white p-7 shadow-[0_20px_60px_-24px_rgba(4,19,25,0.12)] sm:p-9">
          <div className="text-center">
            <h1 className="text-[28px] font-normal tracking-[-0.03em] text-[#2B211C]">
              Sign in to NALARIS
            </h1>
            <p className="mt-1.5 text-[14px] text-[#797C86]">
              Manage recipes, FEFO stock batches, and owner-approved promos.
            </p>
          </div>

          {errorMsg && (
            <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[13px] font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-[12px] font-medium text-[#45474D]"
              >
                Work email
              </label>
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@yourstore.com"
                className="h-11 w-full rounded-[11px] border border-slate-200 bg-white px-3.5 text-[14px] text-[#2B211C] placeholder:text-[#94A3B8] transition focus:border-[#7C5649] focus:outline-none focus:ring-2 focus:ring-[#7C5649]/10"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-[12px] font-medium text-[#45474D]"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="h-11 w-full rounded-[11px] border border-slate-200 bg-white pl-3.5 pr-11 text-[14px] text-[#2B211C] placeholder:text-[#94A3B8] transition focus:border-[#7C5649] focus:outline-none focus:ring-2 focus:ring-[#7C5649]/10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-[#2B211C]"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || Boolean(activeQuickEmail)}
              className="mt-2 inline-flex h-11 w-full items-center justify-center gap-2 rounded-[11px] bg-[#7C5649] px-5 text-[14px] font-medium text-white transition hover:bg-[#634237] disabled:opacity-60"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <span>Sign in</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          {/* 1-Click Quick Sign-In */}
          <div className="mt-6 border-t border-slate-100 pt-5">
            <div className="flex items-center justify-between text-[12px]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#7C5649]">
                <Zap className="h-3.5 w-3.5" />
                <span>1-Click Store Access</span>
              </span>
              <span className="text-[#797C86]">Pre-seeded stores</span>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {QUICK_ACCOUNTS.map((account) => {
                const Icon = account.icon;
                const loading = activeQuickEmail === account.email;
                return (
                  <button
                    key={account.email}
                    type="button"
                    disabled={isSubmitting || Boolean(activeQuickEmail)}
                    onClick={() => void handleQuickLogin(account)}
                    className="flex items-center gap-2.5 rounded-xl border border-slate-200/90 bg-[#FAF8F1] px-3 py-2.5 text-left transition hover:border-[#7C5649] hover:bg-[#F2ECE7] disabled:opacity-60"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-[#7C5649] shadow-xs ring-1 ring-slate-200/80">
                      {loading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Icon className="h-3.5 w-3.5" />
                      )}
                    </span>
                    <span className="min-w-0 leading-tight">
                      <span className="block truncate text-[12px] font-medium text-[#2B211C]">
                        {account.storeName}
                      </span>
                      <span className="block truncate text-[11px] text-[#797C86]">
                        {account.meta}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <p className="mt-5 text-center text-[13px] text-[#45474D]">
          New to NALARIS?{' '}
          <Link to="/register" className="font-medium text-[#7C5649] hover:underline">
            Create a store account
          </Link>
        </p>
      </main>

      <footer className="mx-auto w-full max-w-[1120px] text-center text-[12px] text-[#797C86]">
        © 2026 NALARIS · Tech League 2026 · GDG on Campus IPB University
      </footer>
    </div>
  );
}

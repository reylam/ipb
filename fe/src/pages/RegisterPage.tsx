import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Loader2 } from 'lucide-react';
import { BrandMark } from '@/components/ui/BrandLogo';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';
import type { BusinessType } from '@/lib/formatters';
import { cn } from '@/lib/utils';

const BUSINESS_CHIPS: { value: BusinessType; label: string }[] = [
  { value: 'COFFEE_SHOP', label: 'Coffee Shop' },
  { value: 'BAKERY_PASTRY', label: 'Bakery & Pastry' },
  { value: 'FAST_CASUAL', label: 'Fast Casual' },
  { value: 'BEVERAGE_BAR', label: 'Beverage Bar' },
  { value: 'CUSTOM', label: 'Custom F&B' },
];

function parseBusinessType(raw: string | null): BusinessType {
  if (raw && BUSINESS_CHIPS.some((c) => c.value === raw)) {
    return raw as BusinessType;
  }
  return 'COFFEE_SHOP';
}

export default function RegisterPage() {
  const { register } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [storeName, setStoreName] = useState('');
  const [email, setEmail] = useState(() => searchParams.get('email') ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [businessType, setBusinessType] = useState<BusinessType>(() =>
    parseBusinessType(searchParams.get('type'))
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!storeName.trim() || !email.trim() || password.length < 6) {
      setErrorMsg('Please enter a store name, valid email, and password (min. 6 characters).');
      return;
    }
    setIsSubmitting(true);
    try {
      await register({
        store_name: storeName.trim(),
        email: email.trim(),
        password,
        business_type: businessType,
        include_starter_catalog: false,
      });
      pushToast({
        variant: 'success',
        title: `${storeName.trim()} created`,
        description: 'Start by importing your ingredients and recipes.',
      });
      navigate('/catalog', { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to register store.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="relative flex min-h-screen flex-col justify-between overflow-hidden bg-white px-5 py-8 text-[#041319]"
      style={{
        backgroundImage:
          'radial-gradient(60% 45% at 50% 0%, rgba(220, 235, 255, 0.55) 0%, rgba(244, 247, 252, 0.35) 55%, rgba(255, 255, 255, 1) 100%)',
      }}
    >
      {/* Top Bar */}
      <div className="mx-auto flex w-full max-w-[1120px] items-center justify-between">
        <Link to="/" className="inline-flex items-center gap-2.5">
          <BrandMark className="h-7 w-7 rounded-lg" />
          <span className="text-[18px] font-semibold tracking-[-0.03em] text-[#041319]">
            nalaris
          </span>
        </Link>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 py-2 text-[13px] font-medium text-[#45474D] transition hover:border-slate-300 hover:text-[#041319]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to home</span>
        </Link>
      </div>

      {/* Centered Fuse-style Register Card */}
      <main className="mx-auto my-8 w-full max-w-[460px]">
        <div className="rounded-[22px] border border-slate-200/90 bg-white p-7 shadow-[0_20px_60px_-24px_rgba(4,19,25,0.12)] sm:p-9">
          <div className="text-center">
            <h1 className="text-[28px] font-normal tracking-[-0.03em] text-[#041319]">
              Create your store workspace
            </h1>
            <p className="mt-1.5 text-[14px] text-[#797C86]">
              Start from zero SKUs or import your Excel/Google Sheet in minutes.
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
                htmlFor="reg-store-name"
                className="mb-1.5 block text-[12px] font-medium text-[#45474D]"
              >
                Store name
              </label>
              <input
                id="reg-store-name"
                name="storeName"
                type="text"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                placeholder="e.g. Kopi Ruang Rasa"
                className="h-11 w-full rounded-[11px] border border-slate-200 bg-white px-3.5 text-[14px] text-[#041319] placeholder:text-[#94A3B8] transition focus:border-[#043FA5] focus:outline-none focus:ring-2 focus:ring-[#043FA5]/10"
              />
            </div>

            <div>
              <label
                htmlFor="reg-email"
                className="mb-1.5 block text-[12px] font-medium text-[#45474D]"
              >
                Work email
              </label>
              <input
                id="reg-email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@yourstore.com"
                className="h-11 w-full rounded-[11px] border border-slate-200 bg-white px-3.5 text-[14px] text-[#041319] placeholder:text-[#94A3B8] transition focus:border-[#043FA5] focus:outline-none focus:ring-2 focus:ring-[#043FA5]/10"
              />
            </div>

            <div>
              <label
                htmlFor="reg-password"
                className="mb-1.5 block text-[12px] font-medium text-[#45474D]"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="reg-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min. 6 characters"
                  className="h-11 w-full rounded-[11px] border border-slate-200 bg-white pl-3.5 pr-11 text-[14px] text-[#041319] placeholder:text-[#94A3B8] transition focus:border-[#043FA5] focus:outline-none focus:ring-2 focus:ring-[#043FA5]/10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-[#041319]"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <span className="mb-2 block text-[12px] font-medium text-[#45474D]">
                Store format
              </span>
              <div className="flex flex-wrap gap-2">
                {BUSINESS_CHIPS.map((chip) => {
                  const active = businessType === chip.value;
                  return (
                    <button
                      key={chip.value}
                      type="button"
                      onClick={() => setBusinessType(chip.value)}
                      className={cn(
                        'h-9 rounded-lg border px-3 text-[12px] font-medium transition',
                        active
                          ? 'border-[#043FA5] bg-[#EEF5FF] text-[#043FA5]'
                          : 'border-slate-200 bg-[#FAFBFD] text-[#45474D] hover:border-slate-300 hover:text-[#041319]'
                      )}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="mt-2 inline-flex h-11 w-full items-center justify-center gap-2 rounded-[11px] bg-[#043FA5] px-5 text-[14px] font-medium text-white transition hover:bg-[#033285] disabled:opacity-60"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <span>Create workspace</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        </div>

        <p className="mt-5 text-center text-[13px] text-[#45474D]">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-[#043FA5] hover:underline">
            Sign in
          </Link>
        </p>
      </main>

      <footer className="mx-auto w-full max-w-[1120px] text-center text-[12px] text-[#797C86]">
        © 2026 NALARIS · Tech League 2026 · GDG on Campus IPB University
      </footer>
    </div>
  );
}

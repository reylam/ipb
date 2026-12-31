import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Check, Eye, EyeOff, Loader2 } from 'lucide-react';
import { AuthCard, AuthError, AuthShell } from '@/components/layout/AuthShell';
import { usePageTitle, useSlidingIndicator } from '@/components/ds';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';
import type { BusinessType } from '@/lib/formatters';
import { cn } from '@/lib/utils';

const BUSINESS_CHIPS: { value: BusinessType; label: string }[] = [
  { value: 'COFFEE_SHOP', label: 'Kedai Kopi' },
  { value: 'BAKERY_PASTRY', label: 'Bakery & Pastry' },
  { value: 'FAST_CASUAL', label: 'Makanan Cepat Saji' },
  { value: 'BEVERAGE_BAR', label: 'Kedai Minuman' },
  { value: 'CUSTOM', label: 'Usaha F&B Lain' },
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
  usePageTitle('Daftar');

  const [storeName, setStoreName] = useState('');
  const [email, setEmail] = useState(() => searchParams.get('email') ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [businessType, setBusinessType] = useState<BusinessType>(() =>
    parseBusinessType(searchParams.get('type'))
  );
  const formatIndicator = useSlidingIndicator(businessType);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!storeName.trim() || !email.trim() || password.length < 6) {
      setErrorMsg('Isi nama usaha, email valid, dan kata sandi minimal 6 karakter.');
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
        title: `${storeName.trim()} berhasil dibuat`,
        description: 'Ikuti panduan persiapan data di Pusat Keputusan.',
      });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mendaftarkan toko.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthShell>
      <AuthCard title="Buat ruang kerja toko" subtitle="Mulai dari 0 menu atau impor Excel/Google Sheets Anda dalam beberapa menit.">
        <AuthError message={errorMsg} />
        <form onSubmit={handleSubmit} className="mt-6" noValidate>
          <label htmlFor="reg-store-name" className="p-label block">
            Nama usaha
          </label>
          <input
            id="reg-store-name"
            name="storeName"
            type="text"
            value={storeName}
            onChange={(e) => setStoreName(e.target.value)}
            placeholder="Contoh: Kopi Ruang Rasa"
            className="p-input mt-1.5"
          />
          <label htmlFor="reg-email" className="p-label mt-4 block">
            Email usaha
          </label>
          <input
            id="reg-email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="anda@usahaanda.com"
            className="p-input mt-1.5"
          />
          <label htmlFor="reg-password" className="p-label mt-4 block">
            Kata sandi
          </label>
          <div className="relative mt-1.5">
            <input
              id="reg-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimal 6 karakter"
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

          <p className="p-label mt-4">Jenis usaha</p>
          <div ref={formatIndicator.containerRef} className="relative mt-2 grid grid-cols-6 gap-2">
            {formatIndicator.rect && (
              <span
                aria-hidden="true"
                style={{
                  width: formatIndicator.rect.width,
                  height: formatIndicator.rect.height,
                  transform: `translate3d(${formatIndicator.rect.left}px, ${formatIndicator.rect.top}px, 0)`,
                  transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                className={cn(
                  'pointer-events-none absolute left-0 top-0 z-10 rounded-full bg-n-soft ring-1 ring-inset ring-n-brand will-change-transform motion-reduce:transition-none',
                  formatIndicator.animate && 'transition-[transform,width,height] duration-300'
                )}
              />
            )}
            {BUSINESS_CHIPS.map((chip, idx) => {
              const active = businessType === chip.value;
              return (
                <button
                  key={chip.value}
                  ref={(el) => formatIndicator.setItemRef(chip.value, el)}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setBusinessType(chip.value)}
                  className={cn(
                    'inline-flex h-10 items-center justify-center rounded-full border border-n-line bg-white px-2.5 text-[13px] transition-colors active:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-n-brand/40',
                    active ? 'font-bold text-n-brand' : 'font-medium text-n-navy hover:bg-n-cream',
                    idx < 2 ? 'col-span-3' : 'col-span-3 sm:col-span-2',
                    idx === 4 && 'col-span-6 sm:col-span-2'
                  )}
                >
                  <span className="relative z-20 inline-flex items-center gap-1.5 truncate">
                    {active && <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} />}
                    <span className="truncate">{chip.label}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <button type="submit" disabled={isSubmitting} className="p-btn-primary mt-6 h-12 w-full text-[15px]">
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Buat ruang kerja'}
          </button>
        </form>
        <div className="mt-5 border-t border-n-line pt-5">
          <p className="text-[13.5px] font-medium text-n-slate">Sudah punya akun?</p>
          <Link to="/login" className="p-btn-soft mt-3 w-full">
            Masuk
          </Link>
        </div>
      </AuthCard>
    </AuthShell>
  );
}

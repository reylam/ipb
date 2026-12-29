import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { AuthCard, AuthError, AuthShell } from '@/components/layout/AuthShell';
import { usePageTitle, useSlidingIndicator } from '@/components/ds';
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
    <AuthShell>
      <AuthCard title="Create your store workspace" subtitle="Start from zero SKUs or import your Excel/Google Sheet in minutes.">
        <AuthError message={errorMsg} />
        <form onSubmit={handleSubmit} className="mt-6" noValidate>
          <label htmlFor="reg-store-name" className="p-label block">
            Store name
          </label>
          <input
            id="reg-store-name"
            name="storeName"
            type="text"
            value={storeName}
            onChange={(e) => setStoreName(e.target.value)}
            placeholder="e.g. Kopi Ruang Rasa"
            className="p-input mt-1.5"
          />
          <label htmlFor="reg-email" className="p-label mt-4 block">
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
            className="p-input mt-1.5"
          />
          <label htmlFor="reg-password" className="p-label mt-4 block">
            Password
          </label>
          <div className="relative mt-1.5">
            <input
              id="reg-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min. 6 characters"
              className="p-input pr-11"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-n-slate/70 hover:text-n-ink"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
            </button>
          </div>

          <p className="mt-5 text-[14px] font-medium text-n-slate">Store format</p>
          <div ref={formatIndicator.containerRef} className="relative mt-3.5 grid grid-cols-6 gap-3">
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
                  'pointer-events-none absolute left-0 top-0 z-10 rounded-full bg-n-brand will-change-transform motion-reduce:transition-none',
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
                    'p-btn-soft px-2 active:transform-none',
                    active && 'text-white hover:bg-n-sky',
                    idx < 2 ? 'col-span-3' : 'col-span-3 sm:col-span-2',
                    idx === 4 && 'col-span-6 sm:col-span-2'
                  )}
                >
                  <span className="relative z-20">{chip.label}</span>
                </button>
              );
            })}
          </div>

          <button type="submit" disabled={isSubmitting} className="p-btn-primary mt-3 w-full">
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Create workspace'}
          </button>
        </form>
        <p className="mt-5 text-[14px] font-medium text-n-slate">Already have an account?</p>
        <Link to="/login" className="p-btn-soft mt-3.5 w-full">
          Sign in
        </Link>
      </AuthCard>
    </AuthShell>
  );
}

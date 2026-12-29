import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { AuthCard, AuthError, AuthShell } from '@/components/layout/AuthShell';
import { usePageTitle } from '@/components/ds';
import { cn } from '@/lib/utils';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';

const QUICK_ACCOUNTS = [
  {
    email: 'kopi@nalaris.id',
    password: 'nalaris123',
    storeName: 'Kopi Ruang Rasa',
    meta: 'Coffee Shop / Bogor',
  },
  {
    email: 'bakery@nalaris.id',
    password: 'nalaris123',
    storeName: 'Roti Wangi Bakery',
    meta: 'Bakery / Bandung',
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

  const busy = isSubmitting || Boolean(activeQuickEmail);

  return (
    <AuthShell>
      <AuthCard title="Sign in to Nalaris" subtitle="Manage recipes, FEFO stock batches, and owner-approved promos.">
        <AuthError message={errorMsg} />
        <form onSubmit={handleSubmit} className="mt-6" noValidate>
          <label htmlFor="login-email" className="p-label block">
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
            className="p-input mt-1.5"
          />
          <label htmlFor="login-password" className="p-label mt-4 block">
            Password
          </label>
          <div className="relative mt-1.5">
            <input
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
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
          <button type="submit" disabled={busy} className="p-btn-primary mt-3.5 w-full">
            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Sign in'}
          </button>
        </form>
      </AuthCard>

      <AuthCard title="1-Click Store Access" subtitle="Pre-seeded stores">
        <div className="mt-3 space-y-3">
          {QUICK_ACCOUNTS.map((account, idx) => {
            const loading = activeQuickEmail === account.email;
            return (
              <button
                key={account.email}
                type="button"
                disabled={busy}
                onClick={() => void handleQuickLogin(account)}
                className={cn(idx === 0 ? 'p-btn-primary' : 'p-btn-soft', 'w-full')}
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span className="truncate">
                  {account.storeName}
                  <span className="mx-2">·</span>
                  {account.meta}
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-5 text-[14px] font-medium text-n-slate">New to Nalaris?</p>
        <Link to="/register" className="p-btn-soft mt-3.5 w-full">
          Create a store account
        </Link>
      </AuthCard>
    </AuthShell>
  );
}

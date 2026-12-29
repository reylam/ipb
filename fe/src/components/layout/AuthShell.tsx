import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';

/** Kerangka halaman masuk / daftar (D02, D03): kanvas #F0F5FF, kartu putih 520px. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-n-auth px-5 py-6 font-jakarta text-n-ink sm:px-14 sm:py-7">
      <div className="flex items-center justify-between">
        <Link to="/" className="text-[26px] font-bold leading-none tracking-[-0.05em] text-n-brand">
          nalaris
        </Link>
        <Link to="/" className="p-btn-soft h-10 px-6">
          Back to home
        </Link>
      </div>
      <main className="mx-auto mt-10 w-full max-w-[520px] flex-1 space-y-[18px] sm:mt-11">{children}</main>
      <footer className="mt-10 text-center text-[12px] font-medium text-n-slate">
        © 2026 Nalaris · Tech League 2026 · GDG on Campus IPB University
      </footer>
    </div>
  );
}

export function AuthCard({ title, subtitle, children, className }: { title: string; subtitle?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-card border border-n-line bg-white p-6', className)}>
      <h1 className="text-[19px] font-bold leading-6 tracking-[-0.02em] text-n-ink">{title}</h1>
      {subtitle && <p className="mt-4 text-[14px] font-medium leading-5 text-n-slate">{subtitle}</p>}
      {children}
    </section>
  );
}

export function AuthError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-5 rounded-field bg-n-danger-bg px-[13px] py-2.5 text-[13px] font-semibold text-n-danger">
      {message}
    </p>
  );
}

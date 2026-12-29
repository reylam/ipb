import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Loader2, Send } from 'lucide-react';
import { useToast, type ToastInput } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';
import { cn } from '@/lib/utils';
import { api, ApiError, type AgentSweepResultDto } from '@/services/api';

function sweepToast(result: AgentSweepResultDto): ToastInput {
  switch (result.status) {
    case 'PROPOSED':
      return {
        variant: 'success',
        title: 'Saran baru siap ditinjau',
        description: result.notified
          ? 'Saran juga sudah dikirim ke Telegram Anda.'
          : result.anomaly_title ?? undefined,
      };
    case 'PENDING_EXISTS':
      return {
        variant: 'info',
        title: 'Masih ada saran yang menunggu keputusan',
        description: 'Putuskan saran ini dulu sebelum agen menyusun yang baru.',
      };
    case 'NO_ANOMALY':
      return { variant: 'success', title: 'Stok dan margin aman', description: 'Tidak ada saran baru saat ini.' };
    case 'ALREADY_CHECKED':
      return {
        variant: 'info',
        title: 'Sudah diperiksa hari ini',
        description: 'Masalah yang sama sudah dianalisis dalam 20 jam terakhir.',
      };
    case 'NO_PROPOSAL':
      return {
        variant: 'info',
        title: 'Belum ada aksi yang layak',
        description: `${result.anomaly_title ?? 'Agen sudah memeriksa toko'}. Laporannya tersimpan di Riwayat.`,
      };
    default:
      return { variant: 'error', title: 'Pengecekan gagal', description: 'Coba lagi beberapa saat lagi.' };
  }
}

/**
 * Agen proaktif: memeriksa toko terjadwal atau sesuai permintaan, lalu mengirim saran ke Telegram.
 * Keputusan tetap di tangan pemilik, baik dari web maupun tombol di Telegram.
 */
export function AutoAgentPanel() {
  const { store } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [waitingLink, setWaitingLink] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const startCommand = (() => {
    if (!waitingLink) return null;
    try {
      const token = new URL(waitingLink).searchParams.get('start');
      return token ? `/start ${token}` : null;
    } catch {
      return null;
    }
  })();

  const copyStartCommand = async () => {
    if (!startCommand) return;
    try {
      await navigator.clipboard.writeText(startCommand);
      setCopiedCmd(true);
      pushToast({
        variant: 'success',
        title: 'Perintah disalin',
        description: 'Tempel dan kirim di chat bot Telegram Anda.',
      });
      window.setTimeout(() => setCopiedCmd(false), 2000);
    } catch {
      pushToast({ variant: 'error', title: 'Gagal menyalin perintah' });
    }
  };

  const statusQuery = useQuery({
    queryKey: ['telegram-status', store?.id],
    queryFn: api.getTelegramStatus,
    staleTime: 60_000,
    refetchInterval: (query) => (waitingLink && !query.state.data?.linked ? 3000 : false),
  });
  const status = statusQuery.data;

  useEffect(() => {
    if (waitingLink && status?.linked) {
      setWaitingLink(null);
      pushToast({
        variant: 'success',
        title: 'Telegram terhubung',
        description: 'Saran agen berikutnya akan masuk ke chat Anda.',
      });
    }
  }, [waitingLink, status?.linked, pushToast]);

  const refreshStatus = () => queryClient.invalidateQueries({ queryKey: ['telegram-status'] });

  const sweepMutation = useMutation({
    mutationFn: api.runAgentSweep,
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ['agent-runs'] });
      void queryClient.invalidateQueries({ queryKey: ['overview'] });
      pushToast(sweepToast(result));
      if ((result.status === 'PROPOSED' || result.status === 'PENDING_EXISTS') && result.run_id) {
        navigate(`/agent/${result.run_id}`);
      }
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Pengecekan gagal',
        description: err instanceof ApiError ? err.message : 'Coba lagi beberapa saat lagi.',
      });
    },
  });

  const linkMutation = useMutation({
    mutationFn: async (tab: Window | null) => {
      try {
        const res = await api.createTelegramLink();
        return { res, tab };
      } catch (err) {
        tab?.close();
        throw err;
      }
    },
    onSuccess: ({ res, tab }) => {
      setWaitingLink(res.deep_link);
      if (tab) {
        tab.opener = null;
        tab.location.href = res.deep_link;
      } else {
        window.location.href = res.deep_link;
      }
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Gagal membuat tautan Telegram',
        description: err instanceof ApiError ? err.message : 'Coba lagi beberapa saat lagi.',
      });
    },
  });

  const testMutation = useMutation({
    mutationFn: api.sendTelegramTest,
    onSuccess: () => pushToast({ variant: 'success', title: 'Pesan uji terkirim', description: 'Cek chat Telegram Anda.' }),
    onError: (err) =>
      pushToast({
        variant: 'error',
        title: 'Pesan uji gagal',
        description: err instanceof ApiError ? err.message : undefined,
      }),
  });

  const unlinkMutation = useMutation({
    mutationFn: api.unlinkTelegram,
    onSuccess: () => {
      void refreshStatus();
      pushToast({ variant: 'info', title: 'Telegram dilepas', description: 'Saran tetap bisa ditinjau di halaman ini.' });
    },
  });

  // Tab dibuka langsung saat klik agar tidak diblokir sebagai popup, lalu diarahkan setelah tautan siap.
  const startLink = () => linkMutation.mutate(window.open('about:blank', '_blank'));

  let telegramArea: ReactNode = null;
  if (statusQuery.isLoading) {
    telegramArea = <span className="h-11 w-44 animate-pulse rounded-full bg-n-soft" aria-hidden />;
  } else if (!status?.configured) {
    telegramArea = (
      <p className="text-[13px] font-medium text-n-muted">Notifikasi Telegram belum diaktifkan untuk server ini.</p>
    );
  } else if (status.linked) {
    telegramArea = (
      <div className="flex min-w-0 items-center gap-1">
        <span className="inline-flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full bg-n-success-bg px-4 text-[13px] font-bold text-n-success sm:flex-none">
          <Send className="h-4 w-4 shrink-0" />
          <span className="truncate">
            Telegram{status.telegram_username ? ` · @${status.telegram_username}` : ' terhubung'}
          </span>
        </span>
        <button
          type="button"
          onClick={() => testMutation.mutate()}
          disabled={testMutation.isPending}
          className="h-11 shrink-0 rounded-full px-3 text-[13px] font-semibold text-n-royal hover:bg-n-soft disabled:opacity-60"
        >
          Kirim uji
        </button>
        <button
          type="button"
          onClick={() => unlinkMutation.mutate()}
          disabled={unlinkMutation.isPending}
          className="h-11 shrink-0 rounded-full px-3 text-[13px] font-semibold text-n-muted hover:bg-n-soft hover:text-n-danger disabled:opacity-60"
        >
          Lepas
        </button>
      </div>
    );
  } else if (waitingLink) {
    telegramArea = (
      <div className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-n-muted">
        <Loader2 className="h-4 w-4 animate-spin text-n-royal" />
        <span>Menunggu konfirmasi di Telegram</span>
        <a href={waitingLink} target="_blank" rel="noreferrer" className="font-semibold text-n-royal hover:underline">
          Buka lagi
        </a>
        {startCommand && (
          <button
            type="button"
            onClick={() => void copyStartCommand()}
            className="inline-flex items-center gap-1 rounded-full bg-n-soft px-3 py-1 text-[12px] font-semibold text-n-royal hover:bg-n-soft-hover"
          >
            {copiedCmd ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedCmd ? 'Tersalin' : 'Salin /start'}
          </button>
        )}
        <button type="button" onClick={() => setWaitingLink(null)} className="font-semibold hover:text-n-navy">
          Batal
        </button>
      </div>
    );
  } else {
    telegramArea = (
      <button type="button" onClick={startLink} disabled={linkMutation.isPending} className="n-btn-soft w-full sm:w-auto">
        {linkMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        Hubungkan Telegram
      </button>
    );
  }

  return (
    <section className="n-card flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="min-w-0">
        <h2 className="text-[16px] font-semibold text-n-navy">Agen otomatis</h2>
        <p className="mt-1 text-[13px] leading-5 text-n-muted">
          Setiap pagi pukul 07.00 WIB agen memeriksa stok dan margin, lalu mengirim saran ke Telegram. Promo baru
          aktif setelah Anda setujui.
        </p>
      </div>
      <div className={cn('flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center', 'lg:shrink-0 lg:justify-end')}>
        {telegramArea}
        <button
          type="button"
          onClick={() => sweepMutation.mutate()}
          disabled={sweepMutation.isPending}
          className="n-btn-primary w-full sm:w-auto"
        >
          {sweepMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          {sweepMutation.isPending ? 'Memeriksa toko' : 'Cek toko sekarang'}
        </button>
      </div>
    </section>
  );
}

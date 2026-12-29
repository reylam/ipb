import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { PageHeader, PillTabs } from '@/components/ds';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';
import { api, ApiError } from '@/services/api';

export type OpsTabKey = 'live' | 'whatif' | 'ml' | 'eval';

/** Unduh laporan eksekutif (PDF) dari backend. Dipakai header dan kartu Evaluasi. */
export function useExecutivePdf() {
  const { pushToast } = useToast();
  const [downloading, setDownloading] = useState(false);
  const download = async (approvalId?: string) => {
    setDownloading(true);
    try {
      const { blob, filename } = await api.downloadExecutivePdf(approvalId || undefined);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      pushToast({ variant: 'success', title: 'Laporan eksekutif diunduh', description: filename });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Laporan belum bisa diunduh',
        description: err instanceof ApiError ? err.message : 'Coba lagi sebentar lagi.',
      });
    } finally {
      setDownloading(false);
    }
  };
  return { downloading, download };
}

/** Header bersama halaman Operasional & Evaluasi (Page 1). */
export function OpsHeader({
  active,
  onSelect,
  approvalId,
}: {
  active: OpsTabKey;
  /** Bila diisi, tab Operasional berpindah tanpa navigasi (halaman Operasional). */
  onSelect?: (key: Exclude<OpsTabKey, 'eval'>) => void;
  approvalId?: string;
}) {
  const { store } = useAuth();
  const { downloading, download } = useExecutivePdf();
  const opsTab = (key: Exclude<OpsTabKey, 'eval'>, label: string, to: string) =>
    onSelect
      ? { key, label, active: active === key, onClick: () => onSelect(key) }
      : { key, label, active: active === key, to };

  return (
    <div className="space-y-4 pb-1">
      <PageHeader
        title="Operasional & Evaluasi"
        storeName={store?.name}
        actions={
          <button type="button" onClick={() => void download(approvalId)} disabled={downloading} className="n-btn-primary px-8">
            {downloading && <Loader2 className="h-4 w-4 animate-spin" />}
            Laporan eksekutif
          </button>
        }
      />
      <PillTabs
        items={[
          opsTab('live', 'Promo & transaksi', '/operations'),
          opsTab('whatif', 'Simulasi harga', '/operations?tab=whatif'),
          opsTab('ml', 'Model ML lokal', '/operations?tab=ml'),
          { key: 'eval', label: 'Evaluasi promo', active: active === 'eval', to: '/evaluations' },
        ]}
      />
    </div>
  );
}

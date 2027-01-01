import { useEffect, useState } from 'react';
import { Clock, Database, Play, RefreshCw, Server, X } from 'lucide-react';
import { travelApi } from '../../services/travelApi';
import type { SystemStatus } from '../../types/explore';

interface IntegrationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export function IntegrationDrawer({ isOpen, onClose, onToast }: IntegrationDrawerProps) {
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [runningEnrich, setRunningEnrich] = useState(false);

  const loadStatus = async () => {
    setLoading(true);
    try {
      setStatus(await travelApi.getSystemStatus());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    void loadStatus();
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  const handleBackupNow = async () => {
    setBackingUp(true);
    try {
      const res = await travelApi.triggerBackup();
      onToast(`Backup SQLite selesai (${Math.round(res.sizeBytes / 1024)} KB).`);
      await loadStatus();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Backup gagal.');
    } finally {
      setBackingUp(false);
    }
  };

  const handleUpdateSchedule = async (patch: {
    enabled?: boolean;
    intervalMinutes?: number;
    batchSize?: number;
  }) => {
    setSavingSchedule(true);
    try {
      const updated = await travelApi.updateAutoEnrich(patch);
      setStatus((prev) => (prev ? { ...prev, autoEnrich: updated } : prev));
      onToast(
        updated.enabled
          ? `Jadwal auto-update aktif tiap ${updated.intervalMinutes} menit (${updated.batchSize} tempat/siklus).`
          : 'Jadwal auto-update berkala dinonaktifkan.',
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal memperbarui jadwal.');
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleRunEnrichNow = async () => {
    setRunningEnrich(true);
    try {
      await travelApi.runAutoEnrichNow();
      onToast('Siklus auto-update foto & detail dimulai di latar belakang (antrean serial).');
      await loadStatus();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal memulai siklus auto-update.');
    } finally {
      setRunningEnrich(false);
    }
  };

  if (!isOpen) return null;

  const auto = status?.autoEnrich;
  const nextMin =
    auto?.nextRunInSeconds !== null && auto?.nextRunInSeconds !== undefined
      ? Math.max(1, Math.ceil(auto.nextRunInSeconds / 60))
      : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="integration-drawer-title"
      className="fixed inset-0 z-50 flex justify-end bg-[#17324D]/45 backdrop-blur-xs dark:bg-[#080608]/75"
      onClick={onClose}
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="animate-drawer-slide-in flex h-full w-full max-w-lg flex-col overflow-y-auto border-l border-[#B8E0FA] bg-gradient-to-b from-[#E5F4FF] via-[#F1F8FF] to-white p-6 shadow-2xl dark:border-[#E9DED5]/[0.10] dark:bg-none dark:bg-[#120E12] sm:p-8"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#B8E0FA] pb-5 dark:border-[#E9DED5]/[0.09]">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[#2463A6] dark:text-[#C48650]">
              <Server className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Live Local Backend · ROG Ally</span>
            </div>
            <h2
              id="integration-drawer-title"
              className="mt-1.5 font-serif text-2xl font-semibold text-[#17324D] dark:text-[#E9DED5]"
            >
              TRAVEL AI System Status
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadStatus()}
              aria-label="Refresh status"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#B8E0FA] bg-white/90 text-[#4B6B8A] dark:border-[#E9DED5]/[0.11] dark:bg-[#191316]"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close system status drawer"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#B8E0FA] bg-white/90 text-[#4B6B8A] hover:border-[#3987D8] hover:text-[#17324D] dark:border-[#E9DED5]/[0.11] dark:bg-[#191316] dark:text-[#A6978E]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {status ? (
          <div className="mt-6 space-y-5 text-xs">
            <div className="rounded-2xl border border-emerald-400/50 bg-white/95 p-4 dark:border-emerald-500/30 dark:bg-[#191316]">
              <p className="font-semibold text-emerald-700 dark:text-emerald-300">
                Connected · FastAPI + SQLite WAL (Single-Origin)
              </p>
              <p className="mt-1 text-[#4B6B8A] dark:text-[#B4A49B]">
                Places: {status.counts.places} · Saved: {status.counts.savedPlaces} · Trips:{' '}
                {status.counts.trips} · Pending Reviews: {status.counts.pendingReviews} · Active Jobs:{' '}
                {status.counts.pendingJobs}
              </p>
            </div>

            {/* Configurable Scheduled Photo & Detail Auto-Enrichment */}
            <div className="space-y-3 rounded-2xl border border-[#B8E0FA] bg-white/95 p-4 dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold text-[#17324D] dark:text-[#E9DED5]">
                  <Clock className="h-3.5 w-3.5 text-[#2463A6] dark:text-[#C48650]" />
                  <span>Jadwal Auto-Update Foto &amp; Detail (AI Lokal)</span>
                </div>
                <button
                  type="button"
                  disabled={savingSchedule}
                  onClick={() => void handleUpdateSchedule({ enabled: !(auto?.enabled ?? true) })}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                    auto?.enabled
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {auto?.enabled ? 'Aktif' : 'Nonaktif'}
                </button>
              </div>

              <p className="leading-relaxed text-[#4B6B8A] dark:text-[#B4A49B]">
                Melengkapi foto toko/hotel resmi, alamat, jam buka, &amp; deskripsi secara bertahap saat antrean kosong (aman untuk RAM ROG Ally).
              </p>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <label className="space-y-1">
                  <span className="block text-[11px] font-medium text-[#58738D] dark:text-[#A6978E]">
                    Interval Jadwal
                  </span>
                  <select
                    disabled={savingSchedule}
                    value={auto?.intervalMinutes ?? 30}
                    onChange={(e) =>
                      void handleUpdateSchedule({ intervalMinutes: Number(e.target.value) })
                    }
                    className="w-full rounded-xl border border-[#B8E0FA] bg-white px-2.5 py-1.5 text-xs dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
                  >
                    <option value={15}>Tiap 15 menit</option>
                    <option value={30}>Tiap 30 menit</option>
                    <option value={60}>Tiap 1 jam</option>
                    <option value={120}>Tiap 2 jam</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="block text-[11px] font-medium text-[#58738D] dark:text-[#A6978E]">
                    Jumlah per Siklus
                  </span>
                  <select
                    disabled={savingSchedule}
                    value={auto?.batchSize ?? 2}
                    onChange={(e) =>
                      void handleUpdateSchedule({ batchSize: Number(e.target.value) })
                    }
                    className="w-full rounded-xl border border-[#B8E0FA] bg-white px-2.5 py-1.5 text-xs dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
                  >
                    <option value={1}>1 tempat / siklus</option>
                    <option value={2}>2 tempat / siklus</option>
                    <option value={3}>3 tempat / siklus</option>
                    <option value={5}>5 tempat / siklus</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <p className="text-[11px] text-[#58738D] dark:text-[#A6978E]">
                  Siklus: {auto?.totalRuns ?? 0} · Diperbarui: {auto?.totalEnriched ?? 0}
                  {auto?.enabled && nextMin !== null ? ` · Berikutnya ~${nextMin} mnt` : ''}
                </p>
                <button
                  type="button"
                  disabled={runningEnrich}
                  onClick={() => void handleRunEnrichNow()}
                  className="inline-flex items-center gap-1 rounded-full bg-[#2463A6] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1D538E] disabled:opacity-50 dark:bg-[#682A30]"
                >
                  <Play className="h-3 w-3" />
                  <span>{runningEnrich ? 'Menjalankan...' : 'Jalankan Sekarang'}</span>
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-[#B8E0FA] bg-white/95 p-4 dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]">
              <p className="font-semibold text-[#17324D] dark:text-[#E9DED5]">
                Local Ollama Models ({status.ollama.reachable ? 'Online' : 'Offline'})
              </p>
              <p className="mt-1 text-[#4B6B8A] dark:text-[#B4A49B]">
                Terpasang: {status.ollama.models.join(', ') || 'Belum ada'}
              </p>
              <div className="mt-2 space-y-1 font-mono text-[11px] text-[#58738D] dark:text-[#A6978E]">
                {Object.entries(status.ollama.routing).map(([k, v]) => (
                  <p key={k}>
                    {k} → {v}
                  </p>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-[#B8E0FA] bg-white/95 p-4 dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]">
              <p className="font-semibold text-[#17324D] dark:text-[#E9DED5]">
                Telegram Group Bot: {status.telegram.configured ? 'Configured' : 'Idle'}
              </p>
              <p className="mt-1 text-[#4B6B8A] dark:text-[#B4A49B]">{status.telegram.status}</p>
            </div>

            <div className="rounded-2xl border border-[#B8E0FA] bg-white/95 p-4 dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#17324D] dark:text-[#E9DED5]">
                    SQLite Atomic Backup ({status.backup.count} arsip)
                  </p>
                  <p className="mt-1 text-[#4B6B8A] dark:text-[#B4A49B]">
                    Terbaru: {status.backup.latest || 'Belum ada'} · Retensi {status.backup.retentionDays} hari
                  </p>
                </div>
                <button
                  type="button"
                  disabled={backingUp}
                  onClick={() => void handleBackupNow()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#2463A6] px-3.5 py-1.5 font-semibold text-white disabled:opacity-50 dark:bg-[#682A30]"
                >
                  <Database className="h-3.5 w-3.5" />
                  <span>{backingUp ? 'Proses...' : 'Backup Sekarang'}</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <p className="mt-6 text-xs text-[#4B6B8A] dark:text-[#A6978E]">Memuat status server...</p>
        )}
      </div>
    </div>
  );
}

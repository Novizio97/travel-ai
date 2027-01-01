import { useEffect, useState, type ChangeEvent } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  ExternalLink,
  Image as ImageIcon,
  Mic,
  Server,
  Sparkles,
} from 'lucide-react';
import { MOCK_DISCOVERY_PROMPTS } from '../../data/mockExploreData';
import { pollJobUntilDone, travelApi } from '../../services/travelApi';
import type { ExplorePlace, JobRecord } from '../../types/explore';
import { PlaceCard } from './PlaceCard';
import { ScrollReveal } from './ScrollReveal';
import { SearchBar } from './SearchBar';
import { EmptyState, ErrorState, LoadingState } from './StateBlocks';

interface AiDiscoveryViewProps {
  initialQuery?: string;
  collectionPlaces: ExplorePlace[];
  onBackToExplore: () => void;
  onOpenPlace: (place: ExplorePlace) => void;
  onToggleSavePlace: (place: ExplorePlace) => void;
  onSaveCandidateToCollection: (place: ExplorePlace) => void;
  onOpenIntegrationDrawer: () => void;
  onToast: (msg: string) => void;
}

interface DiscoveryResultPayload {
  query: string;
  summary: string;
  webAvailable: boolean;
  webProvider?: string | null;
  webNotice?: string;
  webSources: Array<{ title: string; url: string; snippet: string; provider: string }>;
  localMatches: ExplorePlace[];
  candidates: ExplorePlace[];
  modelUsed?: string | null;
  fallbackUsed?: boolean;
  fallbackReason?: string | null;
}

export function AiDiscoveryView({
  initialQuery = '',
  collectionPlaces,
  onBackToExplore,
  onOpenPlace,
  onToggleSavePlace,
  onSaveCandidateToCollection,
  onOpenIntegrationDrawer,
  onToast,
}: AiDiscoveryViewProps) {
  const [query, setQuery] = useState(initialQuery);
  const [runningJob, setRunningJob] = useState<JobRecord | null>(null);
  const [result, setResult] = useState<DiscoveryResultPayload | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);

  const runDiscovery = async (value: string) => {
    const clean = value.trim();
    if (!clean) return;
    setErrorMsg(null);
    setResult(null);
    try {
      const { job } = await travelApi.startDiscovery(clean);
      setRunningJob(job);
      const done = await pollJobUntilDone(job.id, (tick) => setRunningJob(tick));
      setRunningJob(null);
      if (done.status === 'succeeded' && done.result) {
        setResult(done.result as unknown as DiscoveryResultPayload);
      } else {
        setErrorMsg(done.errorMessage || 'Pencarian AI lokal gagal diselesaikan.');
      }
    } catch (err) {
      setRunningJob(null);
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghubungi server lokal.');
    }
  };

  useEffect(() => {
    if (initialQuery.trim()) {
      void runDiscovery(initialQuery);
    }
  }, [initialQuery]);

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMediaNotice('Mengirim screenshot ke Qwen3.5 Vision lokal (antrean serial)...');
    try {
      const { job } = await travelApi.uploadImage(file, query);
      const done = await pollJobUntilDone(job.id);
      if (done.status === 'succeeded' && done.result) {
        const res = done.result as {
          honestyNotice?: string;
          data?: { places?: Array<Record<string, unknown>> };
        };
        const found = res.data?.places ?? [];
        setMediaNotice(
          `${res.honestyNotice || 'Analisis gambar selesai.'} Ditemukan ${found.length} kandidat tempat.`,
        );
        onToast(`Vision lokal selesai: ${found.length} tempat terdeteksi dari gambar.`);
      } else {
        setMediaNotice(done.errorMessage || 'Analisis gambar gagal.');
      }
    } catch (err) {
      setMediaNotice(err instanceof Error ? err.message : 'Upload gambar gagal.');
    } finally {
      e.target.value = '';
    }
  };

  const handleAudioUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMediaNotice('Mentranskripsi berkas unggahan secara lokal via Whisper (file sementara akan dihapus otomatis)...');
    try {
      const { job } = await travelApi.uploadAudio(file);
      const done = await pollJobUntilDone(job.id);
      if (done.status === 'succeeded' && done.result) {
        const tr = done.result as { ok?: boolean; text?: string; error?: string };
        if (tr.ok && tr.text) {
          setQuery(tr.text);
          setMediaNotice(`Transkrip lokal selesai & berkas sementara dibersihkan: "${tr.text}"`);
          onToast('Transkripsi audio lokal selesai.');
        } else {
          setMediaNotice(tr.error || 'Transkripsi lokal belum tersedia.');
        }
      } else {
        setMediaNotice(done.errorMessage || 'Transkripsi gagal.');
      }
    } catch (err) {
      setMediaNotice(err instanceof Error ? err.message : 'Upload audio gagal.');
    } finally {
      e.target.value = '';
    }
  };

  const collectionIds = new Set(collectionPlaces.map((p) => p.id));

  return (
    <div className="space-y-10 pb-16">
      <div className="pt-1">
        <button
          type="button"
          onClick={onBackToExplore}
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#17324D] transition-colors hover:text-[#2463A6] dark:text-[#E9DED5] dark:hover:text-[#C48650]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Explore</span>
        </button>
      </div>

      <header className="space-y-6 border-b border-[#B8E0FA]/90 pb-10 dark:border-[#E9DED5]/[0.08]">
        <div className="max-w-2xl">
          <div className="flex items-center gap-2.5 text-xs font-medium text-[#2463A6] dark:text-[#C48650]">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>TRAVEL AI · Local Ollama Discovery Workspace</span>
          </div>
          <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-[#17324D] dark:text-[#E9DED5] sm:text-4xl lg:text-[42px]">
            Ask TRAVEL AI to find your next favorite spot.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#24476B] dark:text-[#B4A49B] sm:text-[15px]">
            100% inferensi AI lokal di ROG Ally (Qwen3.5 9B/4B + pencarian web gratis) dengan tautan sumber jujur — simpan kandidat terverifikasi langsung ke SQLite.
          </p>
        </div>

        <div className="max-w-3xl space-y-3">
          <SearchBar
            id="ai-discovery-search-input"
            variant="hero"
            showAiIcon
            value={query}
            onChange={setQuery}
            onSubmit={(v) => void runDiscovery(v)}
            label="Ask TRAVEL AI to discover places"
            placeholder="Find the best ramen restaurants in Fukuoka or Tokyo..."
            submitLabel={runningJob ? 'Processing...' : 'Run Local AI'}
          />

          {/* Local-only Screenshot (Vision) & Direct Audio (Whisper) Intake */}
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#9FD0F6] bg-white/90 px-3.5 py-1.5 font-medium text-[#17324D] hover:border-[#3987D8] dark:border-[#E9DED5]/[0.12] dark:bg-[#191316] dark:text-[#E9DED5]">
              <ImageIcon className="h-3.5 w-3.5 text-[#2463A6] dark:text-[#C48650]" />
              <span>Upload Screenshot (Qwen3.5 Vision Lokal)</span>
              <input type="file" accept="image/*" className="hidden" onChange={(e) => void handleImageUpload(e)} />
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#9FD0F6] bg-white/90 px-3.5 py-1.5 font-medium text-[#17324D] hover:border-[#3987D8] dark:border-[#E9DED5]/[0.12] dark:bg-[#191316] dark:text-[#E9DED5]">
              <Mic className="h-3.5 w-3.5 text-[#2463A6] dark:text-[#C48650]" />
              <span>Upload Audio/Video (Whisper Lokal)</span>
              <input type="file" accept="audio/*,video/*" className="hidden" onChange={(e) => void handleAudioUpload(e)} />
            </label>
          </div>

          {mediaNotice && (
            <p className="rounded-2xl border border-[#B8E0FA] bg-white/90 px-4 py-2.5 text-xs text-[#17324D] dark:border-[#E9DED5]/[0.1] dark:bg-[#191316] dark:text-[#E9DED5]">
              {mediaNotice}
            </p>
          )}
        </div>

        <div className="space-y-2.5">
          <p className="text-xs font-medium text-[#24476B] dark:text-[#A6978E]">Suggested prompts</p>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {MOCK_DISCOVERY_PROMPTS.map((item, index) => (
              <ScrollReveal key={item.id} staggerIndex={index} staggerStepMs={75} className="h-full">
                <button
                  type="button"
                  onClick={() => {
                    setQuery(item.query);
                    void runDiscovery(item.query);
                  }}
                  className="group flex h-full w-full flex-col justify-between rounded-2xl border border-[#B8E0FA] bg-white/92 p-4 text-left shadow-[0_8px_22px_rgba(36,99,166,0.08)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#3987D8] hover:bg-[#F1F8FF] dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]/90 dark:hover:border-[#C48650]/35"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#58738D] dark:text-[#A6978E]">
                    <span>
                      {item.cityHint} · {item.categoryHint}
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-[#3987D8] dark:text-[#C48650]" />
                  </div>
                  <p className="mt-2 text-xs font-medium leading-relaxed text-[#17324D] dark:text-[#E9DED5]">
                    {item.query}
                  </p>
                </button>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </header>

      <ScrollReveal>
        <section className="flex flex-col gap-4 rounded-2xl border border-[#B8E0FA] bg-white/92 p-5 shadow-xs dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]/90 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3.5">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#B8E0FA] bg-[#E5F4FF] text-[#2463A6] dark:border-[#682A30]/50 dark:bg-[#261419] dark:text-[#C48650]">
              <Server className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-semibold text-[#17324D] dark:text-[#E9DED5]">
                Connected to Local TRAVEL AI Queue · POST /api/ai/discover
              </p>
              <p className="mt-1 max-w-3xl text-xs leading-relaxed text-[#4B6B8A] dark:text-[#B4A49B]">
                Tugas AI diproses serial satu per satu pada Ollama lokal. Jika pencarian web gratis tidak tersedia, sistem melaporkannya jujur tanpa memakai API berbayar.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenIntegrationDrawer}
            className="inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-full border border-[#9FD0F6] bg-[#F1F8FF] px-4 py-1.5 text-xs font-semibold text-[#17324D] dark:border-[#E9DED5]/[0.13] dark:bg-[#261419]/80 dark:text-[#E9DED5]"
          >
            Inspect Live Status
          </button>
        </section>
      </ScrollReveal>

      {runningJob && (
        <div className="space-y-4">
          <p className="text-xs font-medium text-[#2463A6] dark:text-[#C48650]">
            Antrean serial berjalan ({runningJob.status}) · ID {runningJob.id}...
          </p>
          <LoadingState count={3} />
        </div>
      )}

      {errorMsg && (
        <ErrorState
          title="Gagal menjalankan AI Discovery lokal"
          message={errorMsg}
          retryLabel="Coba lagi"
          onRetry={() => void runDiscovery(query)}
        />
      )}

      {result && (
        <section className="space-y-6">
          <div className="rounded-3xl border border-[#B8E0FA] bg-white/92 p-6 dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]/90">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#58738D] dark:text-[#A6978E]">
              <span>
                Model: <strong className="font-mono">{result.modelUsed || 'local-search'}</strong>
                {result.fallbackUsed ? ' (fallback 4B aktif)' : ''}
              </span>
              <span>{result.webNotice}</span>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[#17324D] dark:text-[#E9DED5]">
              {result.summary}
            </p>

            {result.webSources.length > 0 && (
              <div className="mt-4 space-y-1.5 border-t border-[#D4ECFC] pt-4 dark:border-[#E9DED5]/[0.08]">
                <p className="text-xs font-semibold text-[#2463A6] dark:text-[#C48650]">
                  Tautan Sumber Web ({result.webSources.length})
                </p>
                {result.webSources.map((src) => (
                  <a
                    key={src.url}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 text-xs text-[#17324D] hover:text-[#2463A6] hover:underline dark:text-[#E9DED5] dark:hover:text-[#C48650]"
                  >
                    <ExternalLink className="h-3 w-3 shrink-0" />
                    <span className="truncate">{src.title}</span>
                  </a>
                ))}
              </div>
            )}
          </div>

          {result.candidates.length > 0 ? (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
              {result.candidates.map((cand) => (
                <PlaceCard
                  key={cand.id}
                  place={{ ...cand, inCollection: collectionIds.has(cand.id) }}
                  aspect="landscape"
                  showCollectButton
                  onOpenPlace={onOpenPlace}
                  onToggleSave={onToggleSavePlace}
                  onSaveToCollection={onSaveCandidateToCollection}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              title="Belum ada kandidat baru terstruktur"
              description="Periksa tautan sumber di atas atau tambah tempat secara manual jika sudah menemukan alamat dan kotanya."
            />
          )}
        </section>
      )}
    </div>
  );
}

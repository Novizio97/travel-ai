import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, Check, Cpu, GitMerge, History, Plus, X } from 'lucide-react';
import { travelApi } from '../../services/travelApi';
import type { JobRecord, KnowledgeItem, ReviewItem } from '../../types/explore';

interface KnowledgeReviewViewProps {
  onToast: (msg: string) => void;
  onPlacesChanged: () => Promise<void>;
}

export function KnowledgeReviewView({ onToast, onPlacesChanged }: KnowledgeReviewViewProps) {
  const [knowledge, setKnowledge] = useState<KnowledgeItem[]>([]);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('transport');
  const [content, setContent] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [sourceType, setSourceType] = useState<'user' | 'web'>('user');

  const loadAll = async () => {
    const [k, r, j] = await Promise.all([
      travelApi.listKnowledge(),
      travelApi.listReviews('pending'),
      travelApi.listJobs(),
    ]);
    setKnowledge(k);
    setReviews(r);
    setJobs(j.jobs);
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handlePropose = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    await travelApi.createKnowledge({
      title: title.trim(),
      topic: topic.trim() || 'general',
      content: content.trim(),
      sourceLabel: sourceType === 'user' ? 'Pengguna (koreksi pengalaman)' : 'Sumber Web',
      sourceUrl: sourceUrl.trim() || null,
      sourceType,
      status: 'proposed',
    });
    setTitle('');
    setContent('');
    setSourceUrl('');
    await loadAll();
    onToast('Usulan pengetahuan dibuat dan menunggu 1 persetujuan di dashboard.');
  };

  const handleDecideKnowledge = async (id: string, decision: 'approved' | 'rejected') => {
    await travelApi.decideKnowledge(id, decision);
    await loadAll();
    onToast(decision === 'approved' ? 'Pengetahuan disetujui & aktif.' : 'Usulan ditolak.');
  };

  const handleResolveReview = async (id: string, action: 'approve' | 'reject' | 'merge') => {
    await travelApi.resolveReview(id, action);
    await loadAll();
    if (action === 'merge') {
      await onPlacesChanged();
    }
    onToast(`Review diselesaikan (${action}).`);
  };

  return (
    <div className="space-y-10 pb-16">
      <header className="border-b border-[#B8E0FA]/90 pb-8 pt-2 dark:border-[#E9DED5]/[0.08]">
        <div className="flex items-center gap-2 text-xs font-medium text-[#2463A6] dark:text-[#C48650]">
          <BookOpen className="h-3.5 w-3.5" />
          <span>Shared Travel-Only Knowledge · Conflict Review · Serial AI Queue</span>
        </div>
        <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-[#17324D] dark:text-[#E9DED5] sm:text-4xl">
          Knowledge &amp; Review Queue
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[#24476B] dark:text-[#B4A49B]">
          Kelola fakta perjalanan bersama dengan riwayat versi, setujui usulan/koreksi pengguna, tinjau kandidat duplikat tempat, dan pantau antrean model lokal.
        </p>
      </header>

      {/* Pending Review Queue */}
      <section className="space-y-4">
        <h2 className="font-serif text-2xl font-semibold text-[#17324D] dark:text-[#E9DED5]">
          Antrean Tinjauan ({reviews.length})
        </h2>
        {reviews.length === 0 ? (
          <p className="rounded-2xl border border-[#B8E0FA] bg-white/80 p-4 text-xs text-[#58738D] dark:border-[#E9DED5]/[0.08] dark:bg-[#191316]/80 dark:text-[#A6978E]">
            Tidak ada konflik atau kandidat duplikat yang menunggu tinjauan saat ini.
          </p>
        ) : (
          <div className="space-y-3">
            {reviews.map((rev) => (
              <div
                key={rev.id}
                className="flex flex-col gap-3 rounded-2xl border border-amber-300/80 bg-white/95 p-4 dark:border-amber-500/30 dark:bg-[#191316] sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                    {rev.itemType}
                  </span>
                  <h3 className="mt-0.5 text-sm font-semibold">{rev.title}</h3>
                  <p className="mt-1 text-xs text-[#4B6B8A] dark:text-[#B4A49B]">{rev.summary}</p>
                  {rev.branchComparison && (
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {Object.entries(rev.branchComparison).map(([side, branch]) => (
                        <div key={side} className="rounded-lg border border-[#B8E0FA] p-2 text-sm dark:border-white/15">
                          <p className="text-xs font-semibold">{side === 'existing' ? 'Tempat tersimpan' : 'Kandidat baru'}</p>
                          {branch ? <>
                            <p className="font-semibold">{branch.name}</p>
                            <p>{branch.address || 'Alamat belum tercatat'}</p>
                            <p>{branch.city_name}, {branch.country_name}</p>
                            {branch.maps_url && /^https?:\/\//i.test(branch.maps_url)
                              ? <a href={branch.maps_url} target="_blank" rel="noreferrer" className="underline">Buka listing peta</a>
                              : <p className="text-xs">Listing peta belum tercatat</p>}
                          </> : <p>Tempat tidak tersedia</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {rev.itemType === 'duplicate_place' ? (
                    <button
                      type="button"
                      onClick={() => void handleResolveReview(rev.id, 'merge')}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#2463A6] px-3.5 py-1.5 text-xs font-semibold text-white dark:bg-[#682A30]"
                    >
                      <GitMerge className="h-3.5 w-3.5" />
                      <span>Gabungkan Sumber</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleResolveReview(rev.id, 'approve')}
                      className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Setujui</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleResolveReview(rev.id, 'reject')}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#B8E0FA] px-3.5 py-1.5 text-xs font-semibold text-[#4B6B8A] dark:border-[#E9DED5]/[0.12] dark:text-[#A6978E]"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>{rev.itemType === 'duplicate_place' ? 'Biarkan Terpisah' : 'Tolak'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Propose Knowledge Form */}
      <section className="space-y-4">
        <h2 className="font-serif text-2xl font-semibold text-[#17324D] dark:text-[#E9DED5]">
          Usulkan Pengetahuan / Koreksi Perjalanan
        </h2>
        <form
          onSubmit={handlePropose}
          className="space-y-3 rounded-3xl border border-[#B8E0FA] bg-white/92 p-5 dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]/90"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Judul fakta (cth. IC Card Suica di Tokyo)"
              className="rounded-xl border border-[#B8E0FA] bg-white px-3 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12] sm:col-span-2"
            />
            <select
              value={sourceType}
              onChange={(e) => setSourceType(e.target.value as 'user' | 'web')}
              className="rounded-xl border border-[#B8E0FA] bg-white px-3 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
            >
              <option value="user">Sumber: Pengguna (pengalaman)</option>
              <option value="web">Sumber: Referensi Web</option>
            </select>
          </div>
          <textarea
            required
            rows={2}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Isi catatan atau koreksi perjalanan..."
            className="block w-full rounded-xl border border-[#B8E0FA] bg-white px-3 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="URL sumber (opsional)"
              className="min-w-[240px] flex-1 rounded-xl border border-[#B8E0FA] bg-white px-3 py-2 text-xs dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#2463A6] px-5 py-2 text-xs font-semibold text-white dark:bg-[#682A30]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Buat Usulan</span>
            </button>
          </div>
        </form>
      </section>

      {/* Knowledge Items List */}
      <section className="space-y-4">
        <h2 className="font-serif text-2xl font-semibold text-[#17324D] dark:text-[#E9DED5]">
          Basis Pengetahuan Lokal ({knowledge.length})
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {knowledge.map((k) => (
            <div
              key={k.id}
              className="rounded-2xl border border-[#B8E0FA] bg-white/92 p-5 dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]/90"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-medium text-[#2463A6] dark:text-[#C48650]">
                    {k.sourceLabel} · v{k.activeVersion} · {k.status}
                  </span>
                  <h3 className="mt-0.5 font-serif text-lg font-semibold">{k.title}</h3>
                </div>
                {k.status !== 'approved' && (
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleDecideKnowledge(k.id, 'approved')}
                      className="rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-semibold text-white"
                    >
                      Setujui
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDecideKnowledge(k.id, 'rejected')}
                      className="rounded-full border border-[#B8E0FA] px-3 py-1 text-[11px] font-semibold"
                    >
                      Tolak
                    </button>
                  </div>
                )}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#355370] dark:text-[#B4A49B]">
                {k.content}
              </p>
              <div className="mt-3 flex items-center justify-between text-[11px] text-[#58738D] dark:text-[#8A7B73]">
                <span>Dicek: {k.lastCheckedAt.slice(0, 10)}</span>
                <span className="inline-flex items-center gap-1">
                  <History className="h-3 w-3" /> {k.versions.length} versi
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Live Serial Job Queue */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="inline-flex items-center gap-2 font-serif text-2xl font-semibold text-[#17324D] dark:text-[#E9DED5]">
            <Cpu className="h-5 w-5 text-[#2463A6] dark:text-[#C48650]" />
            <span>Antrean Serial Local AI ({jobs.length} terbaru)</span>
          </h2>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="rounded-full border border-[#9FD0F6] px-3.5 py-1.5 text-xs font-semibold"
          >
            Refresh
          </button>
        </div>
        <div className="overflow-x-auto rounded-2xl border border-[#B8E0FA] bg-white/92 dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]/90">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#D4ECFC] text-[#58738D] dark:border-[#E9DED5]/[0.08] dark:text-[#A6978E]">
              <tr>
                <th className="px-4 py-2.5">Job</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Model</th>
                <th className="px-4 py-2.5">Waktu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5F4FF] dark:divide-[#E9DED5]/[0.06]">
              {jobs.slice(0, 12).map((j) => (
                <tr key={j.id}>
                  <td className="px-4 py-2.5 font-mono">{j.jobType}</td>
                  <td className="px-4 py-2.5 font-semibold">{j.status}</td>
                  <td className="px-4 py-2.5">
                    {j.modelUsed || '-'} {j.fallbackUsed ? '(fallback 4B)' : ''}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px]">{j.createdAt.slice(11, 19)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

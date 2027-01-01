import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, Plus, Search, ShoppingBag, Trash2, Wand2 } from 'lucide-react';
import { travelApi } from '../../services/travelApi';
import type { ShoppingItem } from '../../types/explore';

interface ShoppingListViewProps {
  onToast: (msg: string) => void;
}

export function ShoppingListView({ onToast }: ShoppingListViewProps) {
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'planned' | 'bought' | 'skipped'>('all');
  const [enrichingId, setEnrichingId] = useState<string | null>(null);

  const [itemName, setItemName] = useState('');
  const [countryName, setCountryName] = useState('Japan');
  const [storeName, setStoreName] = useState('');
  const [estimatedPrice, setEstimatedPrice] = useState('');
  const [forWhom, setForWhom] = useState('');
  const [notes, setNotes] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      setItems(await travelApi.listShopping());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return [item.itemName, item.countryName, item.storeName, item.notes, item.forWhom]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [items, searchQuery, statusFilter]);

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!itemName.trim() || !countryName.trim()) return;
    await travelApi.createShoppingItem({
      itemName: itemName.trim(),
      countryName: countryName.trim(),
      storeName: storeName.trim(),
      estimatedPrice: estimatedPrice.trim(),
      forWhom: forWhom.trim(),
      notes: notes.trim(),
      status: 'planned',
    });
    setItemName('');
    setStoreName('');
    setEstimatedPrice('');
    setForWhom('');
    setNotes('');
    setShowAddForm(false);
    await load();
    onToast('Barang ditambahkan ke daftar Shopping.');
  };

  const handleCycleStatus = async (item: ShoppingItem) => {
    const next =
      item.status === 'planned' ? 'bought' : item.status === 'bought' ? 'skipped' : 'planned';
    const updated = await travelApi.updateShoppingItem(item.id, { status: next });
    setItems((prev) => prev.map((x) => (x.id === item.id ? updated : x)));
  };

  const handleEnrichItem = async (item: ShoppingItem) => {
    setEnrichingId(item.id);
    try {
      const res = await travelApi.enrichShoppingItem(item.id);
      setItems((prev) => prev.map((x) => (x.id === item.id ? res.item : x)));
      if (res.updatedFields.length > 0) {
        onToast(`Info "${item.itemName}" dilengkapi AI lokal (${res.updatedFields.join(', ')}).`);
      } else {
        onToast(`Belum ditemukan informasi tambahan terverifikasi untuk "${item.itemName}".`);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal mencari info barang.');
    } finally {
      setEnrichingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    await travelApi.deleteShoppingItem(id);
    setItems((prev) => prev.filter((x) => x.id !== id));
    onToast('Item belanja dihapus.');
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-16">
      <header className="flex flex-col gap-4 border-b border-[#B8E0FA]/90 pb-6 pt-2 dark:border-[#E9DED5]/[0.08] sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-[#2463A6] dark:text-[#C48650]">
            <ShoppingBag className="h-3.5 w-3.5" />
            <span>Rekomendasi Oleh-oleh &amp; Daftar Belanja · SQLite Lokal</span>
          </div>
          <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-[#17324D] dark:text-[#E9DED5] sm:text-4xl">
            Shopping List
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#24476B] dark:text-[#B4A49B]">
            Daftar ringkas barang &amp; oleh-oleh perjalanan tanpa foto — lengkap dengan toko target, estimasi harga, dan tombol <strong>Info AI</strong> untuk mencari penjelasan barang.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddForm((p) => !p)}
          className="inline-flex min-h-[40px] items-center gap-2 self-start rounded-full bg-[#2463A6] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1D538E] dark:border dark:border-[#C48650]/30 dark:bg-[#682A30] dark:text-[#E9DED5] dark:hover:bg-[#7D343A] sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          <span>{showAddForm ? 'Tutup Form' : 'Tambah Barang'}</span>
        </button>
      </header>

      {showAddForm && (
        <form
          onSubmit={handleAdd}
          className="max-w-3xl space-y-4 rounded-3xl border border-[#B8E0FA] bg-white/92 p-5 shadow-xs dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]/90 sm:p-6"
        >
          <h2 className="font-serif text-lg font-semibold text-[#17324D] dark:text-[#E9DED5]">
            Tambah Barang / Oleh-oleh Baru
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-xs font-medium text-[#4B6B8A] dark:text-[#A6978E]">
                Nama Barang / Oleh-oleh *
              </span>
              <input
                required
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="cth. Tokyo Banana / APAGARD Serena"
                className="w-full rounded-xl border border-[#B8E0FA] bg-white px-3.5 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-[#4B6B8A] dark:text-[#A6978E]">
                Negara / Area *
              </span>
              <input
                required
                value={countryName}
                onChange={(e) => setCountryName(e.target.value)}
                placeholder="cth. Japan"
                className="w-full rounded-xl border border-[#B8E0FA] bg-white px-3.5 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-[#4B6B8A] dark:text-[#A6978E]">
                Toko / Tempat Beli (opsional)
              </span>
              <input
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                placeholder="cth. Matsumoto Kiyoshi, Don Quijote"
                className="w-full rounded-xl border border-[#B8E0FA] bg-white px-3.5 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-[#4B6B8A] dark:text-[#A6978E]">
                Perkiraan Harga (opsional)
              </span>
              <input
                value={estimatedPrice}
                onChange={(e) => setEstimatedPrice(e.target.value)}
                placeholder="cth. ¥1.400–¥1.600"
                className="w-full rounded-xl border border-[#B8E0FA] bg-white px-3.5 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-[#4B6B8A] dark:text-[#A6978E]">
                Untuk Siapa (opsional)
              </span>
              <input
                value={forWhom}
                onChange={(e) => setForWhom(e.target.value)}
                placeholder="cth. Pribadi / Keluarga / Kantor"
                className="w-full rounded-xl border border-[#B8E0FA] bg-white px-3.5 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-[#4B6B8A] dark:text-[#A6978E]">
                Catatan Singkat (opsional)
              </span>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Varian rasa, ukuran, daya tahan..."
                className="w-full rounded-xl border border-[#B8E0FA] bg-white px-3.5 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
              />
            </label>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#2463A6] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1D538E] dark:bg-[#682A30] dark:text-[#E9DED5]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Simpan Barang</span>
            </button>
          </div>
        </form>
      )}

      {/* Compact Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#58738D] dark:text-[#A6978E]" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari barang, toko, atau catatan..."
            className="w-full rounded-full border border-[#B8E0FA] bg-white/92 py-2 pl-9 pr-4 text-xs dark:border-[#E9DED5]/[0.12] dark:bg-[#191316]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(
            [
              ['all', `Semua (${items.length})`],
              ['planned', `Rencana (${items.filter((i) => i.status === 'planned').length})`],
              ['bought', `Dibeli (${items.filter((i) => i.status === 'bought').length})`],
              ['skipped', `Lewati (${items.filter((i) => i.status === 'skipped').length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`rounded-full px-3 py-1.5 font-medium transition-colors ${
                statusFilter === key
                  ? 'bg-[#2463A6] text-white dark:bg-[#682A30] dark:text-[#E9DED5]'
                  : 'border border-[#B8E0FA] bg-white/85 text-[#4B6B8A] dark:border-[#E9DED5]/[0.1] dark:bg-[#191316] dark:text-[#A6978E]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-[#4B6B8A] dark:text-[#A6978E]">Memuat daftar belanja...</p>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#9FD0F6] bg-white/80 p-10 text-center dark:border-[#E9DED5]/[0.12] dark:bg-[#191316]/80">
          <p className="font-serif text-lg font-semibold">Belum ada barang yang cocok</p>
          <p className="mt-1 text-xs text-[#4B6B8A] dark:text-[#A6978E]">
            Klik &ldquo;Tambah Barang&rdquo; atau import sheet oleh-oleh dari Excel.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-3xl border border-[#B8E0FA] bg-white/94 shadow-xs dark:border-[#E9DED5]/[0.10] dark:bg-[#191316]/94">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#D4ECFC] bg-[#F1F8FF]/90 text-[11px] font-semibold uppercase tracking-wide text-[#4B6B8A] dark:border-[#E9DED5]/[0.08] dark:bg-[#140F13] dark:text-[#A6978E]">
                  <th className="px-4 py-3.5">Nama Barang</th>
                  <th className="px-4 py-3.5">Toko / Tempat Beli</th>
                  <th className="px-4 py-3.5">Harga</th>
                  <th className="px-4 py-3.5">Info &amp; Catatan</th>
                  <th className="px-4 py-3.5">Untuk</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4ECFC]/80 dark:divide-[#E9DED5]/[0.07]">
                {filteredItems.map((item) => (
                  <tr
                    key={item.id}
                    className="transition-colors hover:bg-[#F6FBFF] dark:hover:bg-[#22161A]/75"
                  >
                    <td className="px-4 py-3.5 align-top">
                      <p
                        className={`text-sm font-semibold text-[#17324D] dark:text-[#E9DED5] ${
                          item.status === 'bought' ? 'line-through opacity-60' : ''
                        }`}
                      >
                        {item.itemName}
                      </p>
                      <span className="mt-0.5 inline-block text-[11px] text-[#58738D] dark:text-[#A6978E]">
                        {item.countryName}
                      </span>
                    </td>
                    <td className="max-w-[190px] px-4 py-3.5 align-top text-[#24476B] dark:text-[#C9B9B0]">
                      {item.storeName || <span className="italic opacity-60">Belum tercatat</span>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 align-top font-mono text-[12px] text-[#17324D] dark:text-[#E9DED5]">
                      {item.estimatedPrice || <span className="font-sans italic opacity-60">—</span>}
                    </td>
                    <td className="max-w-[300px] px-4 py-3.5 align-top leading-relaxed text-[#355370] dark:text-[#B4A49B]">
                      {item.notes || (
                        <span className="italic opacity-60">
                          Klik &ldquo;Info AI&rdquo; untuk cari penjelasan barang
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 align-top text-[#4B6B8A] dark:text-[#A6978E]">
                      {item.forWhom || '—'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 align-top">
                      <button
                        type="button"
                        onClick={() => void handleCycleStatus(item)}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                          item.status === 'bought'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : item.status === 'skipped'
                              ? 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                              : 'bg-[#E5F4FF] text-[#2463A6] dark:bg-[#261419] dark:text-[#C48650]'
                        }`}
                      >
                        {item.status === 'bought' && <Check className="h-3 w-3" />}
                        <span>
                          {item.status === 'bought'
                            ? 'Dibeli'
                            : item.status === 'skipped'
                              ? 'Lewati'
                              : 'Rencana'}
                        </span>
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right align-top">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={enrichingId === item.id}
                          onClick={() => void handleEnrichItem(item)}
                          title="Cari informasi barang dengan AI lokal"
                          className="inline-flex items-center gap-1 rounded-full border border-[#9FD0F6] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#2463A6] hover:bg-[#E5F4FF] disabled:opacity-50 dark:border-[#C48650]/35 dark:bg-[#261419] dark:text-[#C48650]"
                        >
                          <Wand2
                            className={`h-3 w-3 ${enrichingId === item.id ? 'animate-spin' : ''}`}
                          />
                          <span>{enrichingId === item.id ? 'Cari...' : 'Info AI'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(item.id)}
                          aria-label="Hapus item"
                          className="rounded-full p-1.5 text-[#58738D] hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-950/50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

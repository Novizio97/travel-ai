import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  Calculator,
  FileSpreadsheet,
  Link2,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { travelApi } from '../../services/travelApi';
import type { ShoppingItem } from '../../types/explore';

interface ShoppingListViewProps {
  onToast: (msg: string) => void;
}

const CURRENCIES = [
  { code: 'JPY', symbol: '¥', label: 'Yen Jepang (JPY)', taxFreeMin: 5500, taxRate: 0.1 },
  { code: 'MYR', symbol: 'RM', label: 'Ringgit Malaysia (MYR)', taxFreeMin: 0, taxRate: 0 },
  { code: 'VND', symbol: '₫', label: 'Dong Vietnam (VND)', taxFreeMin: 0, taxRate: 0 },
  { code: 'KRW', symbol: '₩', label: 'Won Korea (KRW)', taxFreeMin: 15000, taxRate: 0.08 },
  { code: 'THB', symbol: '฿', label: 'Baht Thailand (THB)', taxFreeMin: 2000, taxRate: 0.07 },
  { code: 'SGD', symbol: 'S$', label: 'Dolar Singapura (SGD)', taxFreeMin: 100, taxRate: 0.09 },
  { code: 'TWD', symbol: 'NT$', label: 'Dolar Taiwan (TWD)', taxFreeMin: 2000, taxRate: 0.05 },
  { code: 'HKD', symbol: 'HK$', label: 'Dolar Hong Kong (HKD)', taxFreeMin: 0, taxRate: 0 },
] as const;

const DEFAULT_RATES: Record<string, number> = {
  JPY: 106,
  MYR: 3650,
  VND: 0.64,
  KRW: 11.4,
  THB: 470,
  SGD: 12200,
  TWD: 500,
  HKD: 2080,
};

function parseEstimatedYenValue(priceText: string): number {
  if (!priceText) return 0;
  if (!/[¥￥]|jpy|yen/i.test(priceText)) return 0;
  const nums = priceText
    .replace(/,/g, '')
    .replace(/\.(\d{3})\b/g, '$1')
    .match(/\d+/g);
  if (!nums || nums.length === 0) return 0;
  const parsed = nums.map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (parsed.length === 0) return 0;
  return parsed.length >= 2 ? Math.round((parsed[0] + parsed[1]) / 2) : parsed[0];
}

function formatIdr(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
}

export function ShoppingListView({ onToast }: ShoppingListViewProps) {
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [enrichingId, setEnrichingId] = useState<string | null>(null);

  // Add item modal (Manual + Link TikTok/IG AI)
  const [showAddModal, setShowAddModal] = useState(false);
  const [addMode, setAddMode] = useState<'manual' | 'link'>('manual');
  const [itemName, setItemName] = useState('');
  const [countryName, setCountryName] = useState('Japan');
  const [storeName, setStoreName] = useState('');
  const [estimatedPrice, setEstimatedPrice] = useState('');
  const [notes, setNotes] = useState('');

  // Link AI extractor state
  const [linkUrl, setLinkUrl] = useState('');
  const [linkNote, setLinkNote] = useState('');
  const [extractingLink, setExtractingLink] = useState(false);
  const [linkNotice, setLinkNotice] = useState<string | null>(null);

  // Import Excel modal state
  const [showImportModal, setShowImportModal] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importCountry, setImportCountry] = useState('Japan');
  const [importingXlsx, setImportingXlsx] = useState(false);

  // Currency & Tax-Free Calculator state
  const [currencyCode, setCurrencyCode] = useState<string>('JPY');
  const [calcAmount, setCalcAmount] = useState<string>('5500');
  const [rates, setRates] = useState<Record<string, number>>(DEFAULT_RATES);
  const [ratesMeta, setRatesMeta] = useState<{ live: boolean; source: string }>({
    live: false,
    source: 'Kurs referensi',
  });
  const [loadingRates, setLoadingRates] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      setItems(await travelApi.listShopping());
    } finally {
      setLoading(false);
    }
  };

  const loadRates = async (refresh = false) => {
    setLoadingRates(true);
    try {
      const res = await travelApi.getCurrencyRates(refresh);
      setRates((prev) => ({ ...prev, ...res.idrPerUnit }));
      setRatesMeta({ live: res.live, source: res.source });
      if (refresh) {
        onToast(res.live ? 'Kurs live berhasil diperbarui.' : 'Menggunakan kurs referensi offline.');
      }
    } catch {
      // Keep fallback rates
    } finally {
      setLoadingRates(false);
    }
  };

  useEffect(() => {
    void load();
    void loadRates(false);
  }, []);

  useEffect(() => {
    if (!showAddModal && !showImportModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowAddModal(false);
        setShowImportModal(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showAddModal, showImportModal]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (!q) return true;
      return [item.itemName, item.countryName, item.storeName, item.notes]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [items, searchQuery]);

  const activeCurrency =
    CURRENCIES.find((c) => c.code === currencyCode) ?? CURRENCIES[0];
  const numericAmount = Number(calcAmount.replace(/[^0-9.]/g, '')) || 0;
  const activeRate = rates[currencyCode] ?? DEFAULT_RATES[currencyCode] ?? 1;
  const convertedIdr = numericAmount * activeRate;
  const taxFreeEligible =
    activeCurrency.taxFreeMin > 0 && numericAmount >= activeCurrency.taxFreeMin;
  const taxFreeRemaining =
    activeCurrency.taxFreeMin > 0
      ? Math.max(0, activeCurrency.taxFreeMin - numericAmount)
      : 0;
  const taxFreeSavingsForeign = taxFreeEligible
    ? Math.round(numericAmount * activeCurrency.taxRate)
    : 0;
  const taxFreeSavingsIdr = taxFreeSavingsForeign * activeRate;

  const listEstimatedYenTotal = useMemo(
    () => items.reduce((sum, it) => sum + parseEstimatedYenValue(it.estimatedPrice), 0),
    [items],
  );

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!itemName.trim() || !countryName.trim()) return;
    await travelApi.createShoppingItem({
      itemName: itemName.trim(),
      countryName: countryName.trim(),
      storeName: storeName.trim(),
      estimatedPrice: estimatedPrice.trim(),
      notes: notes.trim(),
      status: 'planned',
    });
    setItemName('');
    setStoreName('');
    setEstimatedPrice('');
    setNotes('');
    setLinkUrl('');
    setLinkNote('');
    setLinkNotice(null);
    setShowAddModal(false);
    await load();
    onToast('Barang ditambahkan ke daftar Shopping.');
  };

  const handleExtractLink = async () => {
    if (!linkUrl.trim() && !linkNote.trim()) {
      onToast('Tempel tautan TikTok/Instagram/Web atau tulis catatan barang terlebih dahulu.');
      return;
    }
    setExtractingLink(true);
    setLinkNotice(null);
    try {
      const res = await travelApi.extractShoppingFromLink(linkUrl.trim(), linkNote.trim());
      if (res.ok && res.draft) {
        setItemName(res.draft.itemName);
        setCountryName(res.draft.countryName || 'Japan');
        setStoreName(res.draft.storeName || '');
        setEstimatedPrice(res.draft.estimatedPrice || '');
        setNotes(res.draft.notes || '');
        setAddMode('manual');
        onToast(`AI lokal mengekstrak "${res.draft.itemName}" — periksa lalu klik Simpan.`);
      } else {
        setLinkNotice(
          res.message || 'Nama barang belum terbaca jelas. Tambahkan sedikit catatan lalu coba lagi.',
        );
      }
    } catch (err) {
      setLinkNotice(err instanceof Error ? err.message : 'Gagal menganalisa tautan.');
    } finally {
      setExtractingLink(false);
    }
  };

  const handleImportXlsx = async (e: FormEvent) => {
    e.preventDefault();
    if (!importFile) return;
    setImportingXlsx(true);
    try {
      const res = await travelApi.importShoppingXlsx(importFile, importCountry.trim() || 'Japan');
      setShowImportModal(false);
      setImportFile(null);
      await load();
      onToast(
        `Import Excel Shopping selesai: ${res.createdCount} barang baru, ${res.mergedCount} digabung (${res.sheets.join(', ') || 'sheet'}).`,
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal mengimpor Excel belanja.');
    } finally {
      setImportingXlsx(false);
    }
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

  const addItemModal =
    showAddModal && typeof document !== 'undefined'
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-shopping-modal-title"
            onClick={() => setShowAddModal(false)}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-[#17324D]/45 p-4 backdrop-blur-md dark:bg-[#080608]/72"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-dropdown-enter max-h-[86vh] w-full max-w-xl space-y-5 overflow-y-auto rounded-3xl border border-[#B8E0FA] bg-white/98 p-6 shadow-2xl dark:border-[#E9DED5]/[0.12] dark:bg-[#191316]/98"
            >
              <div className="flex items-start justify-between gap-4 border-b border-[#D4ECFC] pb-3.5 dark:border-[#E9DED5]/[0.08]">
                <div>
                  <h2
                    id="add-shopping-modal-title"
                    className="font-serif text-xl font-semibold text-[#17324D] dark:text-[#E9DED5]"
                  >
                    Tambah Barang / Oleh-oleh
                  </h2>
                  <p className="mt-1 text-xs text-[#58738D] dark:text-[#A6978E]">
                    Input manual atau tempel link TikTok / Instagram agar diekstrak oleh AI lokal.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  aria-label="Tutup"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#B8E0FA] text-[#4B6B8A] dark:border-[#E9DED5]/[0.12] dark:text-[#A6978E]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Mode Switcher */}
              <div className="inline-flex rounded-full border border-[#B8E0FA] bg-[#F1F8FF] p-1 text-xs dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]">
                <button
                  type="button"
                  onClick={() => setAddMode('manual')}
                  className={`rounded-full px-4 py-1.5 font-semibold transition-colors ${
                    addMode === 'manual'
                      ? 'bg-[#2463A6] text-white dark:bg-[#682A30] dark:text-[#E9DED5]'
                      : 'text-[#4B6B8A] dark:text-[#A6978E]'
                  }`}
                >
                  Input Manual
                </button>
                <button
                  type="button"
                  onClick={() => setAddMode('link')}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 font-semibold transition-colors ${
                    addMode === 'link'
                      ? 'bg-[#2463A6] text-white dark:bg-[#682A30] dark:text-[#E9DED5]'
                      : 'text-[#4B6B8A] dark:text-[#A6978E]'
                  }`}
                >
                  <Link2 className="h-3.5 w-3.5" />
                  <span>Dari Link TikTok / IG (AI Lokal)</span>
                </button>
              </div>

              {addMode === 'link' ? (
                <div className="space-y-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
                      Tautan Video / Web Produk (TikTok, Instagram Reel, atau Website)
                    </span>
                    <input
                      value={linkUrl}
                      onChange={(e) => setLinkUrl(e.target.value)}
                      placeholder="https://vt.tiktok.com/... atau https://www.instagram.com/reel/..."
                      className="w-full rounded-xl border border-[#B8E0FA] bg-white px-3.5 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
                      Caption / Keterangan Tambahan (Opsional)
                    </span>
                    <textarea
                      rows={3}
                      value={linkNote}
                      onChange={(e) => setLinkNote(e.target.value)}
                      placeholder="Tempel caption video atau nama produk jika tidak tertulis di judul tautan..."
                      className="w-full rounded-xl border border-[#B8E0FA] bg-white px-3.5 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
                    />
                  </label>

                  {linkNotice && (
                    <p className="rounded-xl border border-amber-400/50 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
                      {linkNotice}
                    </p>
                  )}

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAddModal(false)}
                      className="rounded-full border border-[#B8E0FA] px-4 py-2 text-xs font-semibold text-[#4B6B8A] dark:border-[#E9DED5]/[0.14] dark:text-[#A6978E]"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={extractingLink}
                      onClick={() => void handleExtractLink()}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#2463A6] px-5 py-2 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[#682A30] dark:text-[#E9DED5]"
                    >
                      <Sparkles className={`h-3.5 w-3.5 ${extractingLink ? 'animate-spin' : ''}`} />
                      <span>{extractingLink ? 'AI Lokal menganalisa...' : 'Analisa Link (AI Lokal)'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleAdd} className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="space-y-1">
                      <span className="text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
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
                      <span className="text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
                        Negara / Area *
                      </span>
                      <input
                        required
                        value={countryName}
                        onChange={(e) => setCountryName(e.target.value)}
                        placeholder="cth. Japan (Osaka)"
                        className="w-full rounded-xl border border-[#B8E0FA] bg-white px-3.5 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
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
                      <span className="text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
                        Perkiraan Harga (opsional)
                      </span>
                      <input
                        value={estimatedPrice}
                        onChange={(e) => setEstimatedPrice(e.target.value)}
                        placeholder="cth. ¥1.400–¥1.600"
                        className="w-full rounded-xl border border-[#B8E0FA] bg-white px-3.5 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
                      />
                    </label>
                    <label className="space-y-1 sm:col-span-2">
                      <span className="text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
                        Info &amp; Catatan Singkat (opsional)
                      </span>
                      <textarea
                        rows={2}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Varian rasa, ukuran, daya tahan, atau biarkan kosong untuk diisi Info AI..."
                        className="w-full rounded-xl border border-[#B8E0FA] bg-white px-3.5 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
                      />
                    </label>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAddModal(false)}
                      className="rounded-full border border-[#B8E0FA] px-4 py-2 text-xs font-semibold text-[#4B6B8A] dark:border-[#E9DED5]/[0.14] dark:text-[#A6978E]"
                    >
                      Batal
                    </button>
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
            </div>
          </div>,
          document.body,
        )
      : null;

  const importExcelModal =
    showImportModal && typeof document !== 'undefined'
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="import-shopping-modal-title"
            onClick={() => setShowImportModal(false)}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-[#17324D]/45 p-4 backdrop-blur-md dark:bg-[#080608]/72"
          >
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleImportXlsx}
              className="animate-dropdown-enter w-full max-w-lg space-y-5 rounded-3xl border border-[#B8E0FA] bg-white/98 p-6 shadow-2xl dark:border-[#E9DED5]/[0.12] dark:bg-[#191316]/98"
            >
              <div className="flex items-start justify-between gap-4 border-b border-[#D4ECFC] pb-3.5 dark:border-[#E9DED5]/[0.08]">
                <div>
                  <h2
                    id="import-shopping-modal-title"
                    className="font-serif text-xl font-semibold text-[#17324D] dark:text-[#E9DED5]"
                  >
                    Import Excel Belanja / Oleh-oleh
                  </h2>
                  <p className="mt-1 text-xs text-[#58738D] dark:text-[#A6978E]">
                    Otomatis membaca sheet &ldquo;Rekomendasi Oleh oleh&rdquo;, &ldquo;Belanja&rdquo;, atau tabel barang (.xlsx). Duplikat digabung rapi.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  aria-label="Tutup"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#B8E0FA] text-[#4B6B8A] dark:border-[#E9DED5]/[0.12] dark:text-[#A6978E]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#9FD0F6] bg-[#F8FCFF] p-6 text-center transition-colors hover:border-[#2463A6] dark:border-[#E9DED5]/[0.14] dark:bg-[#120E12]">
                <Upload className="h-6 w-6 text-[#2463A6] dark:text-[#C48650]" />
                <span className="mt-2 text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
                  {importFile ? importFile.name : 'Pilih berkas Excel (.xlsx)'}
                </span>
                <span className="mt-0.5 text-[11px] text-[#58738D] dark:text-[#A6978E]">
                  {importFile
                    ? `${Math.round(importFile.size / 1024)} KB`
                    : 'Mendukung tabel berdampingan maupun bertingkat'}
                </span>
                <input
                  type="file"
                  accept=".xlsx"
                  className="hidden"
                  onChange={(e) => setImportFile(e.target.files?.[0] ?? null)}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]">
                  Negara Default (bila tidak ada kolom Negara)
                </span>
                <input
                  value={importCountry}
                  onChange={(e) => setImportCountry(e.target.value)}
                  className="w-full rounded-xl border border-[#B8E0FA] bg-white px-3.5 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
                />
              </label>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="rounded-full border border-[#B8E0FA] px-4 py-2 text-xs font-semibold text-[#4B6B8A] dark:border-[#E9DED5]/[0.14] dark:text-[#A6978E]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={!importFile || importingXlsx}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#2463A6] px-5 py-2 text-xs font-semibold text-white disabled:opacity-45 dark:bg-[#682A30] dark:text-[#E9DED5]"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>{importingXlsx ? 'Mengimpor...' : 'Import ke Shopping'}</span>
                </button>
              </div>
            </form>
          </div>,
          document.body,
        )
      : null;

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
            Tabel ringkas barang &amp; oleh-oleh, tambah lewat link TikTok/IG (AI lokal), import Excel, dan kalkulator kurs + Tax-Free.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowImportModal(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#9FD0F6] bg-white/92 px-4 py-2 text-xs font-semibold text-[#17324D] hover:border-[#3987D8] dark:border-[#E9DED5]/[0.14] dark:bg-[#191316] dark:text-[#E9DED5]"
          >
            <FileSpreadsheet className="h-4 w-4 text-[#2463A6] dark:text-[#C48650]" />
            <span>Import Excel</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAddMode('link');
              setShowAddModal(true);
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#9FD0F6] bg-[#E5F4FF] px-4 py-2 text-xs font-semibold text-[#2463A6] hover:bg-white dark:border-[#C48650]/35 dark:bg-[#261419] dark:text-[#C48650]"
          >
            <Link2 className="h-4 w-4" />
            <span>Dari Link TikTok / IG</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAddMode('manual');
              setShowAddModal(true);
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#2463A6] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1D538E] dark:border dark:border-[#C48650]/30 dark:bg-[#682A30] dark:text-[#E9DED5] dark:hover:bg-[#7D343A]"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah Barang</span>
          </button>
        </div>
      </header>

      {/* Currency Converter & Tax-Free Helper */}
      <section className="rounded-3xl border border-[#B8E0FA] bg-white/94 p-5 shadow-xs dark:border-[#E9DED5]/[0.10] dark:bg-[#191316]/94">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D4ECFC] pb-3.5 dark:border-[#E9DED5]/[0.08]">
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-[#2463A6] dark:text-[#C48650]" />
            <h2 className="font-serif text-lg font-semibold text-[#17324D] dark:text-[#E9DED5]">
              Kalkulator Kurs &amp; Tax-Free Helper
            </h2>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-[#58738D] dark:text-[#A6978E]">
            <span>
              {ratesMeta.live ? 'Kurs Live' : 'Kurs Referensi'} · 1 {activeCurrency.code} ≈{' '}
              {formatIdr(activeRate)}
            </span>
            <button
              type="button"
              disabled={loadingRates}
              onClick={() => void loadRates(true)}
              className="inline-flex items-center gap-1 rounded-full border border-[#B8E0FA] px-2.5 py-1 font-semibold text-[#2463A6] hover:bg-[#E5F4FF] disabled:opacity-50 dark:border-[#E9DED5]/[0.12] dark:text-[#C48650]"
            >
              <RefreshCw className={`h-3 w-3 ${loadingRates ? 'animate-spin' : ''}`} />
              <span>Refresh Kurs</span>
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:col-span-7">
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-[#4B6B8A] dark:text-[#A6978E]">
                Mata Uang Asal
              </span>
              <select
                value={currencyCode}
                onChange={(e) => setCurrencyCode(e.target.value)}
                className="w-full rounded-xl border border-[#B8E0FA] bg-white px-3 py-2 text-xs font-medium dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-[#4B6B8A] dark:text-[#A6978E]">
                Harga ({activeCurrency.symbol})
              </span>
              <input
                type="number"
                min={0}
                value={calcAmount}
                onChange={(e) => setCalcAmount(e.target.value)}
                className="w-full rounded-xl border border-[#B8E0FA] bg-white px-3 py-2 font-mono text-sm font-semibold dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
              />
            </label>

            <div className="rounded-2xl border border-[#B8E0FA] bg-[#F1F8FF] px-3.5 py-2 dark:border-[#E9DED5]/[0.10] dark:bg-[#120E12]">
              <p className="text-[11px] font-medium text-[#58738D] dark:text-[#A6978E]">
                Estimasi Rupiah (IDR)
              </p>
              <p className="mt-0.5 font-mono text-base font-bold text-[#2463A6] dark:text-[#C48650]">
                {formatIdr(convertedIdr)}
              </p>
            </div>
          </div>

          {/* Tax-Free Status & Shopping List Total */}
          <div className="flex flex-col justify-center gap-2 rounded-2xl border border-[#D4ECFC] bg-[#F8FCFF] px-4 py-3 text-xs dark:border-[#E9DED5]/[0.08] dark:bg-[#140F13] lg:col-span-5">
            {activeCurrency.taxFreeMin > 0 ? (
              taxFreeEligible ? (
                <p className="font-semibold text-emerald-700 dark:text-emerald-300">
                  ✓ Memenuhi syarat Tax-Free ({activeCurrency.symbol}
                  {activeCurrency.taxFreeMin.toLocaleString('id-ID')}+) · Hemat est.{' '}
                  {activeCurrency.symbol}
                  {taxFreeSavingsForeign.toLocaleString('id-ID')} ({formatIdr(taxFreeSavingsIdr)})
                </p>
              ) : (
                <p className="text-[#355370] dark:text-[#C9B9B0]">
                  Kurang{' '}
                  <strong className="font-mono text-[#2463A6] dark:text-[#C48650]">
                    {activeCurrency.symbol}
                    {taxFreeRemaining.toLocaleString('id-ID')}
                  </strong>{' '}
                  lagi dalam 1 struk untuk bebas pajak ({Math.round(activeCurrency.taxRate * 100)}%).
                </p>
              )
            ) : (
              <p className="text-[#4B6B8A] dark:text-[#A6978E]">
                Konversi cepat {activeCurrency.label} ke Rupiah untuk estimasi belanja.
              </p>
            )}

            {listEstimatedYenTotal > 0 && (
              <p className="text-[11px] text-[#58738D] dark:text-[#A6978E]">
                Total harga Yen tercatat di tabel:{' '}
                <strong className="font-mono text-[#17324D] dark:text-[#E9DED5]">
                  ¥{listEstimatedYenTotal.toLocaleString('id-ID')}
                </strong>{' '}
                (≈ {formatIdr(listEstimatedYenTotal * (rates.JPY ?? 106))})
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#58738D] dark:text-[#A6978E]" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari barang, toko, atau catatan..."
            className="w-full rounded-full border border-[#B8E0FA] bg-white/92 py-2 pl-9 pr-4 text-xs dark:border-[#E9DED5]/[0.12] dark:bg-[#191316]"
          />
        </div>
        <span className="text-xs text-[#58738D] dark:text-[#A6978E]">
          Total {filteredItems.length} barang
        </span>
      </div>

      {loading ? (
        <p className="text-sm text-[#4B6B8A] dark:text-[#A6978E]">Memuat daftar belanja...</p>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#9FD0F6] bg-white/80 p-10 text-center dark:border-[#E9DED5]/[0.12] dark:bg-[#191316]/80">
          <p className="font-serif text-lg font-semibold">Belum ada barang yang cocok</p>
          <p className="mt-1 text-xs text-[#4B6B8A] dark:text-[#A6978E]">
            Klik &ldquo;Tambah Barang&rdquo;, &ldquo;Dari Link TikTok / IG&rdquo;, atau &ldquo;Import Excel&rdquo;.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-3xl border border-[#B8E0FA] bg-white/94 shadow-xs dark:border-[#E9DED5]/[0.10] dark:bg-[#191316]/94">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#D4ECFC] bg-[#F1F8FF]/90 text-[11px] font-semibold uppercase tracking-wide text-[#4B6B8A] dark:border-[#E9DED5]/[0.08] dark:bg-[#140F13] dark:text-[#A6978E]">
                  <th className="px-4 py-3.5">Nama Barang</th>
                  <th className="px-4 py-3.5">Toko / Tempat Beli</th>
                  <th className="px-4 py-3.5">Harga</th>
                  <th className="px-4 py-3.5">Info &amp; Catatan</th>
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
                      <p className="text-sm font-semibold text-[#17324D] dark:text-[#E9DED5]">
                        {item.itemName}
                      </p>
                      <span className="mt-0.5 inline-block text-[11px] text-[#58738D] dark:text-[#A6978E]">
                        {item.countryName}
                      </span>
                    </td>
                    <td className="max-w-[200px] px-4 py-3.5 align-top text-[#24476B] dark:text-[#C9B9B0]">
                      {item.storeName || <span className="italic opacity-60">Belum tercatat</span>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 align-top font-mono text-[12px] text-[#17324D] dark:text-[#E9DED5]">
                      {item.estimatedPrice || <span className="font-sans italic opacity-60">—</span>}
                    </td>
                    <td className="max-w-[360px] px-4 py-3.5 align-top leading-relaxed text-[#355370] dark:text-[#B4A49B]">
                      {item.notes || (
                        <span className="italic opacity-60">
                          Klik &ldquo;Info AI&rdquo; untuk cari penjelasan barang
                        </span>
                      )}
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

      {addItemModal}
      {importExcelModal}
    </div>
  );
}

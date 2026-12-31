import { useEffect, useState, type FormEvent } from 'react';
import { Check, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { travelApi } from '../../services/travelApi';
import type { ShoppingItem } from '../../types/explore';

interface ShoppingListViewProps {
  onToast: (msg: string) => void;
}

export function ShoppingListView({ onToast }: ShoppingListViewProps) {
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [itemName, setItemName] = useState('');
  const [countryName, setCountryName] = useState('Japan');
  const [storeName, setStoreName] = useState('');
  const [estimatedPrice, setEstimatedPrice] = useState('');
  const [forWhom, setForWhom] = useState('');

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

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!itemName.trim() || !countryName.trim()) return;
    await travelApi.createShoppingItem({
      itemName: itemName.trim(),
      countryName: countryName.trim(),
      storeName: storeName.trim(),
      estimatedPrice: estimatedPrice.trim(),
      forWhom: forWhom.trim(),
      status: 'planned',
    });
    setItemName('');
    setStoreName('');
    setEstimatedPrice('');
    setForWhom('');
    await load();
    onToast('Item belanja ditambahkan ke SQLite.');
  };

  const handleCycleStatus = async (item: ShoppingItem) => {
    const next =
      item.status === 'planned' ? 'bought' : item.status === 'bought' ? 'skipped' : 'planned';
    const updated = await travelApi.updateShoppingItem(item.id, { status: next });
    setItems((prev) => prev.map((x) => (x.id === item.id ? updated : x)));
  };

  const handleDelete = async (id: string) => {
    await travelApi.deleteShoppingItem(id);
    setItems((prev) => prev.filter((x) => x.id !== id));
    onToast('Item belanja dihapus.');
  };

  return (
    <div className="space-y-8 pb-16">
      <header className="border-b border-[#B8E0FA]/90 pb-8 pt-2 dark:border-[#E9DED5]/[0.08]">
        <div className="flex items-center gap-2 text-xs font-medium text-[#2463A6] dark:text-[#C48650]">
          <ShoppingBag className="h-3.5 w-3.5" />
          <span>Daftar Belanja Perjalanan · SQLite Lokal</span>
        </div>
        <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-[#17324D] dark:text-[#E9DED5] sm:text-4xl">
          Shopping List
        </h1>
        <p className="mt-2 text-sm text-[#24476B] dark:text-[#B4A49B]">
          Catat oleh-oleh, barang titipan, toko target, perkiraan harga, dan status pembelian.
        </p>
      </header>

      <form
        onSubmit={handleAdd}
        className="grid grid-cols-1 gap-3 rounded-3xl border border-[#B8E0FA] bg-white/92 p-5 shadow-xs dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]/90 sm:grid-cols-6"
      >
        <input
          required
          value={itemName}
          onChange={(e) => setItemName(e.target.value)}
          placeholder="Nama barang *"
          className="rounded-xl border border-[#B8E0FA] bg-white px-3 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12] sm:col-span-2"
        />
        <input
          required
          value={countryName}
          onChange={(e) => setCountryName(e.target.value)}
          placeholder="Negara *"
          className="rounded-xl border border-[#B8E0FA] bg-white px-3 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
        />
        <input
          value={storeName}
          onChange={(e) => setStoreName(e.target.value)}
          placeholder="Toko (cth. Don Quijote)"
          className="rounded-xl border border-[#B8E0FA] bg-white px-3 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
        />
        <input
          value={estimatedPrice}
          onChange={(e) => setEstimatedPrice(e.target.value)}
          placeholder="Perkiraan harga"
          className="rounded-xl border border-[#B8E0FA] bg-white px-3 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
        />
        <input
          value={forWhom}
          onChange={(e) => setForWhom(e.target.value)}
          placeholder="Untuk siapa"
          className="rounded-xl border border-[#B8E0FA] bg-white px-3 py-2 text-sm dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12]"
        />
        <div className="flex justify-end sm:col-span-6">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#2463A6] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1D538E] dark:bg-[#682A30] dark:text-[#E9DED5]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Barang</span>
          </button>
        </div>
      </form>

      {loading ? (
        <p className="text-sm text-[#4B6B8A] dark:text-[#A6978E]">Memuat daftar belanja...</p>
      ) : items.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#9FD0F6] bg-white/80 p-10 text-center dark:border-[#E9DED5]/[0.12] dark:bg-[#191316]/80">
          <p className="font-serif text-lg font-semibold">Daftar belanja masih kosong</p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex flex-col gap-3 rounded-2xl border border-[#B8E0FA] bg-white/92 p-4 shadow-xs dark:border-[#E9DED5]/[0.09] dark:bg-[#191316]/90 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`font-serif text-lg font-semibold ${
                      item.status === 'bought' ? 'line-through opacity-65' : ''
                    }`}
                  >
                    {item.itemName}
                  </span>
                  <span className="rounded-full bg-[#E5F4FF] px-2.5 py-0.5 text-[11px] font-medium text-[#2463A6] dark:bg-[#261419] dark:text-[#C48650]">
                    {item.countryName}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#4B6B8A] dark:text-[#A6978E]">
                  Toko: {item.storeName || '-'} · Harga: {item.estimatedPrice || '-'} · Untuk:{' '}
                  {item.forWhom || '-'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCycleStatus(item)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                    item.status === 'bought'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : item.status === 'skipped'
                        ? 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        : 'bg-[#E5F4FF] text-[#2463A6] dark:bg-[#261419] dark:text-[#C48650]'
                  }`}
                >
                  {item.status === 'bought' && <Check className="h-3.5 w-3.5" />}
                  <span>
                    {item.status === 'bought'
                      ? 'Sudah Dibeli'
                      : item.status === 'skipped'
                        ? 'Dilewati'
                        : 'Direncanakan'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(item.id)}
                  aria-label="Hapus item"
                  className="rounded-full p-2 text-[#58738D] hover:text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

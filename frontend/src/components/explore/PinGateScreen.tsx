import { useState, type FormEvent } from 'react';
import { ArrowRight, Compass, Eye, EyeOff, Lock, Moon, ShieldCheck, Sun } from 'lucide-react';
import { ApiError, travelApi } from '../../services/travelApi';
import type { ThemeMode } from '../../types/explore';
import { NightFestivalBackgroundLayer } from './NightFestivalBackgroundLayer';
import { SkyBackgroundLayer } from './SkyBackgroundLayer';

interface PinGateScreenProps {
  theme: ThemeMode;
  pinConfigured: boolean;
  onToggleTheme: () => void;
  onAuthenticated: (actorLabel: string) => void;
}

const AUDIT_LABEL_PRESETS = ['Marshal', 'Partner', 'Traveler'];

export function PinGateScreen({
  theme,
  pinConfigured,
  onToggleTheme,
  onAuthenticated,
}: PinGateScreenProps) {
  const [pin, setPin] = useState('');
  const [actorLabel, setActorLabel] = useState('Marshal');
  const [showPin, setShowPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!pin.trim()) {
      setErrorMessage('Masukkan shared PIN dashboard.');
      return;
    }
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const res = await travelApi.login(pin.trim(), actorLabel.trim() || 'Traveler');
      onAuthenticated(res.actorLabel);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Tidak dapat terhubung ke server lokal Travel AI.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col justify-between text-[#17324D] transition-colors duration-300 dark:text-[#E9DED5]">
      <SkyBackgroundLayer />
      <NightFestivalBackgroundLayer />

      <header className="relative z-10 mx-auto flex w-full max-w-[1360px] items-center justify-between px-6 py-5">
        <div className="inline-flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[#3987D8] to-[#2463A6] text-white shadow-[0_4px_12px_rgba(36,99,166,0.28)] dark:border dark:border-[#C48650]/35 dark:from-[#682A30] dark:to-[#3A1D23] dark:text-[#E9DED5]">
            <Compass className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="font-serif text-xl font-semibold tracking-tight">TRAVEL AI</span>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-2 rounded-full border border-[#9FD0F6] bg-white/90 px-3.5 py-2 text-xs font-medium text-[#17324D] shadow-xs transition-colors hover:bg-white dark:border-[#E9DED5]/[0.11] dark:bg-[#191316]/90 dark:text-[#E9DED5] dark:hover:bg-[#261419]"
        >
          {theme === 'dark' ? (
            <Sun className="h-3.5 w-3.5 text-[#C48650]" aria-hidden="true" />
          ) : (
            <Moon className="h-3.5 w-3.5 text-[#2463A6]" aria-hidden="true" />
          )}
          <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
        </button>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-md flex-1 items-center px-4 py-10">
        <div className="w-full rounded-3xl border border-[#B8E0FA] bg-white/92 p-7 shadow-[0_24px_56px_rgba(36,99,166,0.16)] backdrop-blur-xl dark:border-[#E9DED5]/[0.11] dark:bg-[#191316]/92 dark:shadow-[0_24px_60px_rgba(0,0,0,0.6)] sm:p-9">
          <div className="flex items-center gap-2 text-xs font-medium text-[#2463A6] dark:text-[#C48650]">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>Local-First Private Workspace</span>
          </div>

          <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-[#17324D] dark:text-[#E9DED5]">
            Buka TRAVEL AI
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-[#4B6B8A] dark:text-[#B4A49B]">
            Verifikasi shared PIN dilakukan di server lokal dengan session cookie aman dan batas percobaan.
          </p>

          {!pinConfigured && (
            <div className="mt-4 rounded-2xl border border-amber-400/50 bg-amber-50/90 p-3.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
              Shared PIN belum dikonfigurasi di server. Jalankan{' '}
              <code className="font-mono">python3 scripts/set_pin.py</code> di host ROG Ally.
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
            <div>
              <label
                htmlFor="audit-label-input"
                className="block text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]"
              >
                Label Nama (hanya untuk catatan audit, bukan autentikasi)
              </label>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {AUDIT_LABEL_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setActorLabel(preset)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      actorLabel === preset
                        ? 'border-[#2463A6] bg-[#E5F4FF] text-[#2463A6] dark:border-[#C48650] dark:bg-[#261419] dark:text-[#C48650]'
                        : 'border-[#B8E0FA] bg-white/80 text-[#4B6B8A] hover:border-[#3987D8] dark:border-[#E9DED5]/[0.1] dark:bg-[#140F13] dark:text-[#A6978E]'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <input
                id="audit-label-input"
                type="text"
                value={actorLabel}
                onChange={(e) => setActorLabel(e.target.value)}
                maxLength={40}
                placeholder="Nama label audit..."
                className="mt-2 block w-full rounded-xl border border-[#B8E0FA] bg-white/95 px-3.5 py-2 text-sm text-[#17324D] focus:border-[#3987D8] focus:outline-none dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12] dark:text-[#E9DED5] dark:focus:border-[#C48650]"
              />
            </div>

            <div>
              <label
                htmlFor="shared-pin-input"
                className="block text-xs font-semibold text-[#17324D] dark:text-[#E9DED5]"
              >
                Shared PIN
              </label>
              <div className="relative mt-2">
                <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-[#58738D] dark:text-[#A6978E]">
                  <Lock className="h-4 w-4" aria-hidden="true" />
                </span>
                <input
                  id="shared-pin-input"
                  type={showPin ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={pin}
                  onChange={(e) => {
                    setPin(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="Masukkan shared PIN..."
                  className="block w-full rounded-xl border border-[#B8E0FA] bg-white/95 py-2.5 pl-10 pr-11 text-sm text-[#17324D] focus:border-[#3987D8] focus:outline-none dark:border-[#E9DED5]/[0.12] dark:bg-[#120E12] dark:text-[#E9DED5] dark:focus:border-[#C48650]"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((p) => !p)}
                  aria-label={showPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                  className="absolute inset-y-0 right-0 flex items-center pr-3 text-[#58738D] hover:text-[#17324D] dark:text-[#A6978E] dark:hover:text-[#E9DED5]"
                >
                  {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errorMessage && (
                <p role="alert" className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-300">
                  {errorMessage}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting || !pinConfigured}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#2463A6] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_10px_24px_rgba(36,99,166,0.24)] transition-all hover:bg-[#1D538E] disabled:opacity-50 dark:border dark:border-[#C48650]/30 dark:bg-[#682A30] dark:text-[#E9DED5] dark:shadow-none dark:hover:bg-[#7D343A]"
            >
              <span>{submitting ? 'Memverifikasi...' : 'Masuk ke Dashboard'}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </div>
      </main>

      <footer className="relative z-10 pb-6 text-center text-xs text-[#4B6B8A] dark:text-[#8A7B73]">
        TRAVEL AI · Local SQLite + Local Ollama on ROG Ally · Tailscale Private Access
      </footer>
    </div>
  );
}

import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, ArrowRight } from 'lucide-react';
import { validateLoginPassword } from '../utils/places';

interface LoginScreenProps {
  onLoginSuccess: () => void;
}

const LOGIN_IMAGE_PATH = '/src/assets/images/travel_login_editorial_1798638418877.jpg';

export function LoginScreen({ onLoginSuccess }: LoginScreenProps) {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [imageError, setImageError] = useState(false);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const error = validateLoginPassword(password);
    if (error) {
      setErrorMessage(error);
      return;
    }
    setErrorMessage(null);
    onLoginSuccess();
  };

  const handleFillDemoPassword = () => {
    setPassword('travel2026');
    setErrorMessage(null);
  };

  return (
    <div className="travel-pastel-canvas min-h-screen text-[#F0FDFB] lg:grid lg:grid-cols-12">
      {/* Editorial visual panel — desktop (atmospheric twilight & emerald travel hero) */}
      <aside className="relative hidden overflow-hidden bg-[#061817] lg:col-span-6 lg:flex lg:flex-col lg:justify-between">
        {!imageError ? (
          <img
            src={LOGIN_IMAGE_PATH}
            alt="Suasana jalan kecil tenang di pagi hari sebagai latar belakang Travel AI"
            referrerPolicy="no-referrer"
            onError={() => setImageError(true)}
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-br from-[#071D1C] via-[#113A37] to-[#0D1E2B]"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#061817]/95 via-[#071E1D]/45 to-[#081F22]/35"
        />

        <div className="relative z-10 flex items-center gap-2.5 p-10 text-white">
          <span className="font-serif text-2xl font-semibold tracking-tight text-white">
            Travel AI
          </span>
        </div>

        <div className="relative z-10 max-w-xl p-10 text-white">
          <p className="text-xs font-medium tracking-wide text-[#5EEAD4]">
            Catatan Perjalanan Jaringan Lokal · Simulasi
          </p>
          <h1 className="mt-3 text-3xl font-bold leading-tight tracking-tight text-white text-balance xl:text-4xl">
            Jelajahi &amp; Simpan{' '}
            <span className="text-[#4EE6C8]">Destinasi Pilihan.</span>
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-[#C4DFDB]">
            Kumpulan tempat makan dan tempat menarik dari obrolan grup, disusun rapi menggantikan
            Google Sheets dalam satu katalog lintas kota dan rencana perjalanan harian.
          </p>

          <div className="mt-7 grid grid-cols-3 gap-4 border-t border-white/15 pt-5">
            <div className="border-b-2 border-[#EA6A47] pb-2.5">
              <p className="text-xs font-semibold text-white">Katalog Terpadu</p>
              <p className="mt-1 text-[11px] leading-snug text-[#B4D4CF]">
                Semua negara dalam satu daftar rapi
              </p>
            </div>
            <div className="border-b border-white/15 pb-2.5">
              <p className="text-xs font-semibold text-white">Peta Ringkas</p>
              <p className="mt-1 text-[11px] leading-snug text-[#B4D4CF]">
                Sebaran titik lokasi lintas kota
              </p>
            </div>
            <div className="border-b border-white/15 pb-2.5">
              <p className="text-xs font-semibold text-white">Rencana Trip</p>
              <p className="mt-1 text-[11px] leading-snug text-[#B4D4CF]">
                Susun jadwal harian dari daftar
              </p>
            </div>
          </div>
        </div>
      </aside>

      {/* Clean shared-password login form */}
      <main className="flex min-h-screen flex-col justify-between px-6 py-10 sm:px-10 lg:col-span-6 lg:px-16">
        <div className="flex items-center gap-2.5 lg:invisible">
          <span className="font-serif text-xl font-semibold tracking-tight text-white">
            Travel AI
          </span>
        </div>

        <div className="mx-auto my-auto w-full max-w-md py-8">
          <div className="rounded-3xl border border-white/10 bg-[#0A2220]/85 p-8 backdrop-blur-md sm:p-10">
            <div>
              <h2 className="font-serif text-3xl font-semibold tracking-tight text-white">
                Travel AI
              </h2>
              <p className="mt-1 text-xs text-[#8BB9B2]">
                Katalog Rekomendasi Makan &amp; Destinasi
              </p>
            </div>

            <p className="mt-6 text-sm leading-relaxed text-[#BEDAD5]">
              Masukkan kata sandi bersama untuk membuka daftar tempat makan dan tempat menarik.
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
              <div>
                <label
                  htmlFor="shared-password"
                  className="block text-sm font-medium text-[#E0F5F1]"
                >
                  Password bersama
                </label>
                <div className="relative mt-2">
                  <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-[#7CA8A2]">
                    <Lock className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <input
                    id="shared-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      if (errorMessage) {
                        setErrorMessage(null);
                      }
                    }}
                    placeholder="Masukkan password bersama"
                    aria-invalid={Boolean(errorMessage)}
                    aria-describedby={errorMessage ? 'login-error-msg' : 'login-helper-msg'}
                    className={`block w-full rounded-xl border bg-[#071C1B] py-2.5 pl-10 pr-11 text-sm text-white placeholder:text-[#6B9791] transition-colors focus:outline-none ${
                      errorMessage
                        ? 'border-rose-400 focus:border-rose-300'
                        : 'border-[#255954] focus:border-[#2DD4BF]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    className="absolute inset-y-0 right-0 flex items-center pr-3 text-[#8BB9B2] hover:text-white"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>

                {errorMessage ? (
                  <p id="login-error-msg" role="alert" className="mt-2 text-xs text-rose-300">
                    {errorMessage}
                  </p>
                ) : (
                  <p id="login-helper-msg" className="mt-2 text-xs text-[#8BB9B2]">
                    Simulasi lokal — tanpa autentikasi sungguhan. Masukkan kata sandi contoh apa
                    saja, atau{' '}
                    <button
                      type="button"
                      onClick={handleFillDemoPassword}
                      className="font-medium text-[#5EEAD4] underline decoration-[#5EEAD4]/40 underline-offset-2 hover:text-[#99F6E4]"
                    >
                      isi password contoh
                    </button>
                    .
                  </p>
                )}
              </div>

              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#2DD4BF] to-[#14B8A6] px-4 py-2.5 text-sm font-semibold text-[#042320] shadow-[0_8px_20px_rgba(20,184,166,0.28)] transition-all hover:from-[#5EEAD4] hover:to-[#2DD4BF] whitespace-nowrap"
              >
                <span>Masuk</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>

        <footer className="text-center text-xs text-[#79A6A0] lg:text-left">
          Prototype antarmuka lokal · Tidak terhubung ke Telegram, Google Sheets, API, atau
          internet.
        </footer>
      </main>
    </div>
  );
}

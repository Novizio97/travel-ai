import type { DashboardStats, StatusFilterValue } from '../types/place';

interface StatsSummaryProps {
  stats: DashboardStats;
  activeStatus: StatusFilterValue;
  onQuickFilterStatus: (status: StatusFilterValue) => void;
}

export function StatsSummary({
  stats,
  activeStatus,
  onQuickFilterStatus,
}: StatsSummaryProps) {
  return (
    <section
      aria-label="Ringkasan data tempat"
      className="border-t border-white/[0.1] pt-5"
    >
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4 sm:gap-x-0 sm:divide-x sm:divide-white/[0.1]">
        {/* Metric 1: Total tempat */}
        <button
          type="button"
          onClick={() => onQuickFilterStatus('semua')}
          className="group flex flex-col items-start text-left sm:pr-5"
        >
          <div className="flex items-baseline gap-2">
            <span
              data-testid="stat-total-tempat"
              className="font-mono text-2xl font-semibold tracking-tight text-white tabular-nums transition-colors group-hover:text-[#5EEAD4]"
            >
              {stats.totalTempat}
            </span>
          </div>
          <span
            className={`mt-1 pb-1 text-xs font-medium transition-colors ${
              activeStatus === 'semua'
                ? 'border-b-2 border-[#4EE6C8] text-[#E6FAF7]'
                : 'text-[#8EB7B1] group-hover:text-white'
            }`}
          >
            Total tempat
          </span>
        </button>

        {/* Metric 2: Negara / Wilayah */}
        <div className="flex flex-col items-start text-left sm:px-5">
          <span
            data-testid="stat-jumlah-negara"
            className="font-mono text-2xl font-semibold tracking-tight text-white tabular-nums"
          >
            {stats.jumlahNegara}
          </span>
          <span className="mt-1 pb-1 text-xs font-medium text-[#8EB7B1]">
            Negara / Wilayah
          </span>
        </div>

        {/* Metric 3: Perlu ditinjau */}
        <button
          type="button"
          onClick={() =>
            onQuickFilterStatus(
              activeStatus === 'Perlu ditinjau' ? 'semua' : 'Perlu ditinjau',
            )
          }
          className="group flex flex-col items-start text-left sm:px-5"
        >
          <span
            data-testid="stat-perlu-ditinjau"
            className="font-mono text-2xl font-semibold tracking-tight text-white tabular-nums transition-colors group-hover:text-[#FDBA74]"
          >
            {stats.perluDitinjau}
          </span>
          <span
            className={`mt-1 pb-1 text-xs font-medium transition-colors ${
              activeStatus === 'Perlu ditinjau'
                ? 'border-b-2 border-[#EA6A47] text-[#FDE2D2]'
                : 'text-[#8EB7B1] group-hover:text-white'
            }`}
          >
            Perlu ditinjau
          </span>
        </button>

        {/* Metric 4: Baru ditambahkan */}
        <button
          type="button"
          onClick={() =>
            onQuickFilterStatus(
              activeStatus === 'Baru ditambahkan' ? 'semua' : 'Baru ditambahkan',
            )
          }
          className="group flex flex-col items-start text-left sm:pl-5"
        >
          <span
            data-testid="stat-baru-ditambahkan"
            className="font-mono text-2xl font-semibold tracking-tight text-white tabular-nums transition-colors group-hover:text-[#5EEAD4]"
          >
            {stats.baruDitambahkan}
          </span>
          <span
            className={`mt-1 pb-1 text-xs font-medium transition-colors ${
              activeStatus === 'Baru ditambahkan'
                ? 'border-b-2 border-[#4EE6C8] text-[#E6FAF7]'
                : 'text-[#8EB7B1] group-hover:text-white'
            }`}
          >
            Baru ditambahkan
          </span>
        </button>
      </div>
    </section>
  );
}

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react';

interface ImageGalleryProps {
  images: string[];
  placeName: string;
}

export function ImageGallery({ images, placeName }: ImageGalleryProps) {
  const safeImages = images.length > 0 ? images : [];
  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [brokenIndices, setBrokenIndices] = useState<Record<number, boolean>>({});

  useEffect(() => {
    setActiveIndex(0);
    setBrokenIndices({});
  }, [placeName]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setLightboxOpen(false);
      } else if (event.key === 'ArrowRight' && safeImages.length > 1) {
        setActiveIndex((prev) => (prev + 1) % safeImages.length);
      } else if (event.key === 'ArrowLeft' && safeImages.length > 1) {
        setActiveIndex((prev) => (prev - 1 + safeImages.length) % safeImages.length);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [lightboxOpen, safeImages.length]);

  const currentSrc = safeImages[activeIndex];
  const secondaryImages = safeImages.slice(0, 4);

  return (
    <>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Main Editorial Hero Photo */}
        <div className="relative aspect-[16/10] overflow-hidden rounded-3xl border border-[#B8E0FA] bg-[#102942] shadow-[0_14px_34px_rgba(36,99,166,0.16)] dark:border-[#E9DED5]/[0.10] dark:bg-[#191316] dark:shadow-[0_16px_40px_rgba(0,0,0,0.5)] lg:col-span-8 lg:aspect-[16/10]">
          {currentSrc && !brokenIndices[activeIndex] ? (
            <img
              src={currentSrc}
              alt={`${placeName} — photo ${activeIndex + 1}`}
              referrerPolicy="no-referrer"
              onError={() =>
                setBrokenIndices((prev) => ({ ...prev, [activeIndex]: true }))
              }
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#2463A6] to-[#102942] text-sm text-[#D6ECFF] dark:from-[#261419] dark:to-[#100D10] dark:text-[#A6978E]">
              Image preview unavailable
            </div>
          )}

          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            aria-label={`Expand ${placeName} photo gallery`}
            className="absolute bottom-4 right-4 inline-flex min-h-[38px] items-center gap-2 rounded-full border border-white/25 bg-[#17324D]/75 px-4 py-1.5 text-xs font-medium text-white backdrop-blur-md transition-colors hover:bg-[#17324D]/90 dark:border-[#E9DED5]/15 dark:bg-[#100D10]/75 dark:text-[#E9DED5] dark:hover:border-[#C48650]/35 dark:hover:bg-[#261419]/90"
          >
            <Expand className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="tabular-nums">
              View gallery ({activeIndex + 1}/{Math.max(safeImages.length, 1)})
            </span>
          </button>
        </div>

        {/* Side Thumbnail Mosaic */}
        <div className="grid grid-cols-3 gap-3 lg:col-span-4 lg:grid-cols-1 lg:grid-rows-2">
          {secondaryImages.slice(0, 2).map((src, index) => {
            const isSelected = index === activeIndex;
            return (
              <button
                key={`${src}-${index}`}
                type="button"
                onClick={() => setActiveIndex(index)}
                aria-label={`Show photo ${index + 1} of ${placeName}`}
                className={`relative aspect-[4/3] overflow-hidden rounded-2xl border bg-[#102942] transition-all dark:bg-[#191316] lg:aspect-auto lg:h-full ${
                  isSelected
                    ? 'border-[#2463A6] ring-2 ring-[#3987D8]/40 dark:border-[#A95635] dark:ring-[#A95635]/35'
                    : 'border-[#B8E0FA] opacity-90 hover:opacity-100 dark:border-[#E9DED5]/[0.09] dark:opacity-85'
                }`}
              >
                {!brokenIndices[index] ? (
                  <img
                    src={src}
                    alt={`${placeName} preview ${index + 1}`}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setBrokenIndices((prev) => ({ ...prev, [index]: true }))
                    }
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-[#E5F4FF] text-xs text-[#58738D] dark:bg-[#191316] dark:text-[#A6978E]">
                    Photo {index + 1}
                  </div>
                )}
              </button>
            );
          })}

          {secondaryImages.length > 2 && (
            <button
              type="button"
              onClick={() => setActiveIndex(2)}
              className={`relative aspect-[4/3] overflow-hidden rounded-2xl border bg-[#D7ECFC] transition-all dark:bg-[#191316] lg:hidden ${
                activeIndex === 2
                  ? 'border-[#2463A6] ring-2 ring-[#3987D8]/40 dark:border-[#A95635] dark:ring-[#A95635]/35'
                  : 'border-[#B8E0FA] opacity-85 hover:opacity-100 dark:border-[#E9DED5]/[0.09]'
              }`}
            >
              <img
                src={secondaryImages[2]}
                alt={`${placeName} preview 3`}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </button>
          )}
        </div>
      </div>

      {/* Fullscreen Lightbox Modal */}
      {lightboxOpen && currentSrc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${placeName} fullscreen gallery`}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/92 p-4 backdrop-blur-md sm:p-8"
        >
          <div className="flex w-full max-w-5xl items-center justify-between pb-4 text-white">
            <div className="text-sm font-medium">
              {placeName}{' '}
              <span className="ml-2 font-mono text-xs text-white/60 tabular-nums">
                {activeIndex + 1} / {safeImages.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label="Close gallery"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white hover:bg-white/20"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div className="relative flex w-full max-w-5xl flex-1 items-center justify-center">
            {safeImages.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setActiveIndex((prev) => (prev - 1 + safeImages.length) % safeImages.length)
                }
                aria-label="Previous photo"
                className="absolute left-2 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm hover:bg-black/80 sm:left-4"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
            )}

            <img
              src={currentSrc}
              alt={`${placeName} enlarged view ${activeIndex + 1}`}
              referrerPolicy="no-referrer"
              className="max-h-[78vh] w-auto rounded-2xl object-contain"
            />

            {safeImages.length > 1 && (
              <button
                type="button"
                onClick={() => setActiveIndex((prev) => (prev + 1) % safeImages.length)}
                aria-label="Next photo"
                className="absolute right-2 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm hover:bg-black/80 sm:right-4"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

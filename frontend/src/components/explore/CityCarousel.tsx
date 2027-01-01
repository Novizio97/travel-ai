import type { ReactNode } from 'react';
import type { CityItem } from '../../types/explore';
import { CityCard } from './CityCard';
import { HorizontalCardCarousel } from './HorizontalCardCarousel';

interface CityCarouselProps {
  cities: CityItem[];
  eyebrow: string;
  heading: string;
  resetKey: string;
  getCollectedCount: (citySlug: string) => number;
  onSelectCity: (city: CityItem) => void;
  headerAction?: ReactNode;
}

export function CityCarousel({
  cities,
  eyebrow,
  heading,
  resetKey,
  getCollectedCount,
  onSelectCity,
  headerAction,
}: CityCarouselProps) {
  return (
    <HorizontalCardCarousel
      items={cities}
      getItemKey={(city) => city.slug}
      eyebrow={eyebrow}
      eyebrowTone="muted"
      heading={heading}
      headingId="heading-popular-cities"
      controlsAriaLabel="Popular Cities carousel controls"
      prevButtonAriaLabel="Scroll cities left"
      nextButtonAriaLabel="Scroll cities right"
      trackAriaLabel="City destinations carousel"
      trackTestId="city-carousel-track"
      headerAction={headerAction}
      resetKey={resetKey}
      revealSlides
      showSideScroll
      infinite
      renderItem={(city, { shouldIgnoreClick }) => (
        <CityCard
          city={city}
          collectedCount={getCollectedCount(city.slug)}
          onSelect={(selected) => {
            if (shouldIgnoreClick()) return;
            onSelectCity(selected);
          }}
        />
      )}
    />
  );
}

import type { ReactNode } from 'react';
import type { CountryItem } from '../../types/explore';
import { CountryCard } from './CountryCard';
import { HorizontalCardCarousel } from './HorizontalCardCarousel';

interface CountryCarouselProps {
  countries: CountryItem[];
  selectedCountrySlug: string | null;
  getCollectedCount: (countrySlug: string) => number;
  onSelectCountry: (country: CountryItem) => void;
  headerAction?: ReactNode;
}

export function CountryCarousel({
  countries,
  selectedCountrySlug,
  getCollectedCount,
  onSelectCountry,
  headerAction,
}: CountryCarouselProps) {
  return (
    <HorizontalCardCarousel
      items={countries}
      getItemKey={(country) => country.slug}
      eyebrow="Asia Focus"
      eyebrowTone="accent"
      heading="Explore Countries"
      headingId="heading-explore-countries"
      controlsAriaLabel="Explore Countries carousel controls"
      prevButtonAriaLabel="Scroll countries left"
      nextButtonAriaLabel="Scroll countries right"
      trackAriaLabel="Asian countries destination carousel"
      trackTestId="country-carousel-track"
      headerAction={headerAction}
      showSideScroll
      infinite
      renderItem={(country, { shouldIgnoreClick }) => (
        <CountryCard
          country={country}
          collectedCount={getCollectedCount(country.slug)}
          isSelected={selectedCountrySlug === country.slug}
          onSelect={(selected) => {
            if (shouldIgnoreClick()) return;
            onSelectCountry(selected);
          }}
        />
      )}
    />
  );
}

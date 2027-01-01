import { SEED_PLACES } from './seedPlaces';
import type {
  CityItem,
  CountryItem,
  DiscoveryPromptItem,
  ExploreCategory,
  ExplorePlace,
  SourceReference,
} from '../types/explore';
import type { PlaceItem } from '../types/place';

export const EXPLORE_IMAGES = {
  heroAsia: new URL('../assets/images/hero_fuji_night.jpg', import.meta.url).href,
  heroFujiDay: new URL('../assets/images/hero_fuji_day.jpg', import.meta.url).href,
  heroFujiNight: new URL('../assets/images/hero_fuji_night.jpg', import.meta.url).href,
  japan: new URL('../assets/images/country_japan.jpg', import.meta.url).href,
  tokyo: new URL('../assets/images/city_tokyo.jpg', import.meta.url).href,
  osaka: new URL('../assets/images/city_osaka.jpg', import.meta.url).href,
  kyoto: new URL('../assets/images/city_kyoto.jpg', import.meta.url).href,
  fukuoka: new URL('../assets/images/city_fukuoka.jpg', import.meta.url).href,
  sapporo: new URL('../assets/images/city_sapporo.jpg', import.meta.url).href,
  yokohama: new URL('../assets/images/city_yokohama.jpg', import.meta.url).href,
  kawasaki: new URL('../assets/images/city_kawasaki.jpg', import.meta.url).href,
  seoul: new URL('../assets/images/city_seoul.jpg', import.meta.url).href,
  bangkok: new URL('../assets/images/city_bangkok.jpg', import.meta.url).href,
  taipei: new URL('../assets/images/city_taipei.jpg', import.meta.url).href,
  singapore: new URL('../assets/images/city_singapore.jpg', import.meta.url).href,
  hongKong: new URL('../assets/images/city_hong_kong.jpg', import.meta.url).href,
  kualaLumpur: new URL('../assets/images/city_kuala_lumpur.jpg', import.meta.url).href,
  penang: new URL('../assets/images/city_penang.jpg', import.meta.url).href,
  hanoi: new URL('../assets/images/city_hanoi.jpg', import.meta.url).href,
  hcmc: new URL('../assets/images/city_hcmc.jpg', import.meta.url).href,
  danang: new URL('../assets/images/city_danang.jpg', import.meta.url).href,
  bali: new URL('../assets/images/city_bali.jpg', import.meta.url).href,
  jogja: new URL('../assets/images/city_jogja.jpg', import.meta.url).href,
  bandung: new URL('../assets/images/city_bandung.jpg', import.meta.url).href,
  hotel: new URL('../assets/images/category_hotel.jpg', import.meta.url).href,
  kyotoAlley: new URL('../assets/images/travel_login_editorial_1798638418877.jpg', import.meta.url)
    .href,
} as const;

export const EXPLORE_CATEGORIES: Array<{
  id: ExploreCategory;
  label: string;
  subtitle: string;
  image: string;
}> = [
  {
    id: 'Restaurants',
    label: 'Restaurants',
    subtitle: 'Counter ramen, local izakaya, and neighborhood dining.',
    image: EXPLORE_IMAGES.osaka,
  },
  {
    id: 'Cafes',
    label: 'Cafes',
    subtitle: 'Architectural roasteries, tea rooms, and quiet courtyards.',
    image: EXPLORE_IMAGES.seoul,
  },
  {
    id: 'Hotel',
    label: 'Hotel',
    subtitle: 'Boutique hotels, ryokan stays, and city apartments.',
    image: EXPLORE_IMAGES.hotel,
  },
  {
    id: 'Shopping',
    label: 'Shopping',
    subtitle: 'Design markets, craft boutiques, and independent districts.',
    image: EXPLORE_IMAGES.tokyo,
  },
  {
    id: 'Attractions',
    label: 'Attractions',
    subtitle: 'Heritage quarters, iconic temples, and skyline vistas.',
    image: EXPLORE_IMAGES.bangkok,
  },
  {
    id: 'Local Experiences',
    label: 'Local Experiences',
    subtitle: 'Night lanes, hillside tea houses, and evening walks.',
    image: EXPLORE_IMAGES.taipei,
  },
];

/**
 * Asian country showcase definitions (UI catalog structure).
 * Collected place counts are computed dynamically from real + collection state.
 */
export const MOCK_COUNTRIES: CountryItem[] = [
  {
    slug: 'japan',
    name: 'Japan',
    regionLabel: 'East Asia',
    shortDescription: 'Backstreet ramen counters, quiet heritage alleys, and neighborhood dining.',
    coverImage: EXPLORE_IMAGES.japan,
    featuredCitySlugs: ['tokyo', 'osaka', 'kyoto', 'fukuoka', 'sapporo', 'yokohama', 'kawasaki'],
  },
  {
    slug: 'indonesia',
    name: 'Indonesia',
    regionLabel: 'Southeast Asia',
    shortDescription: 'Island sunsets, cultural temples, highland coffee retreats, and vibrant culinary cities.',
    coverImage: EXPLORE_IMAGES.bali,
    featuredCitySlugs: ['bali', 'yogyakarta', 'bandung'],
  },
  {
    slug: 'malaysia',
    name: 'Malaysia',
    regionLabel: 'Southeast Asia',
    shortDescription: 'Iconic skyline towers, heritage street art quarters, and legendary hawker fare.',
    coverImage: EXPLORE_IMAGES.kualaLumpur,
    featuredCitySlugs: ['kuala-lumpur', 'penang'],
  },
  {
    slug: 'vietnam',
    name: 'Vietnam',
    regionLabel: 'Southeast Asia',
    shortDescription: 'Lakeside old quarters, coastal bridges, specialty egg coffee, and bustling night streets.',
    coverImage: EXPLORE_IMAGES.hanoi,
    featuredCitySlugs: ['ho-chi-minh-city', 'hanoi', 'da-nang'],
  },
  {
    slug: 'south-korea',
    name: 'South Korea',
    regionLabel: 'East Asia',
    shortDescription: 'Courtyard specialty cafes, riverside walks, and design-led neighborhoods.',
    coverImage: EXPLORE_IMAGES.seoul,
    featuredCitySlugs: ['seoul'],
  },
  {
    slug: 'thailand',
    name: 'Thailand',
    regionLabel: 'Southeast Asia',
    shortDescription: 'Golden-hour river terraces, vibrant night markets, and creative dining.',
    coverImage: EXPLORE_IMAGES.bangkok,
    featuredCitySlugs: ['bangkok'],
  },
  {
    slug: 'taiwan',
    name: 'Taiwan',
    regionLabel: 'East Asia',
    shortDescription: 'Lantern-lit hillside lanes, late-night culinary markets, and tea houses.',
    coverImage: EXPLORE_IMAGES.taipei,
    featuredCitySlugs: ['taipei'],
  },
  {
    slug: 'singapore',
    name: 'Singapore',
    regionLabel: 'Southeast Asia',
    shortDescription: 'Restored heritage shophouses, botanical courtyards, and hawker icons.',
    coverImage: EXPLORE_IMAGES.singapore,
    featuredCitySlugs: ['singapore'],
  },
  {
    slug: 'hong-kong',
    name: 'Hong Kong',
    regionLabel: 'East Asia',
    shortDescription: 'Dense twilight alleys, Victoria Harbour vistas, and storied dim sum halls.',
    coverImage: EXPLORE_IMAGES.hongKong,
    featuredCitySlugs: ['hong-kong'],
  },
];

/**
 * Popular Asian cities with unique iconic landmark photography + cities in local collection.
 */
export const MOCK_CITIES: CityItem[] = [
  {
    slug: 'tokyo',
    name: 'Tokyo',
    countrySlug: 'japan',
    countryName: 'Japan',
    shortIntro:
      'Intimate late-night counter dining, tucked-away coffee bars, and distinct neighborhood wards across Shibuya, Shinjuku, Ginza, and Asakusa.',
    coverImage: EXPLORE_IMAGES.tokyo,
    isPopularExample: true,
  },
  {
    slug: 'osaka',
    name: 'Osaka',
    countrySlug: 'japan',
    countryName: 'Japan',
    shortIntro:
      'Neon-lit Dotonbori canals, Kuromon market bites, and lively street food and shopping quarters in Namba and Umeda.',
    coverImage: EXPLORE_IMAGES.osaka,
    isPopularExample: true,
  },
  {
    slug: 'kyoto',
    name: 'Kyoto',
    countrySlug: 'japan',
    countryName: 'Japan',
    shortIntro:
      'Historic wooden machiya lanes, Kiyomizu-dera hillside temples, matcha tea houses, and lantern-lit Gion streets.',
    coverImage: EXPLORE_IMAGES.kyoto,
    isPopularExample: true,
  },
  {
    slug: 'fukuoka',
    name: 'Fukuoka',
    countrySlug: 'japan',
    countryName: 'Japan',
    shortIntro:
      'Kyushu coastal hub famous for Hakata tonkotsu ramen, riverside yatai stalls, and laid-back Tenjin shopping alleys.',
    coverImage: EXPLORE_IMAGES.fukuoka,
    isPopularExample: true,
  },
  {
    slug: 'sapporo',
    name: 'Sapporo',
    countrySlug: 'japan',
    countryName: 'Japan',
    shortIntro:
      'Hokkaido capital known for Susukino night dining, miso ramen, fresh dairy desserts, and snowy winter avenues.',
    coverImage: EXPLORE_IMAGES.sapporo,
    isPopularExample: true,
  },
  {
    slug: 'yokohama',
    name: 'Yokohama',
    countrySlug: 'japan',
    countryName: 'Japan',
    shortIntro:
      'Minato Mirai bayfront skyline, Red Brick Warehouse promenades, and Japan’s largest Chinatown culinary district.',
    coverImage: EXPLORE_IMAGES.yokohama,
    isPopularExample: true,
  },
  {
    slug: 'bali',
    name: 'Bali',
    countrySlug: 'indonesia',
    countryName: 'Indonesia',
    shortIntro:
      'Cliffside sea temples, Ubud rice terraces, Canggu specialty cafes, and beach sunset clubs across the Island of the Gods.',
    coverImage: EXPLORE_IMAGES.bali,
    isPopularExample: true,
  },
  {
    slug: 'yogyakarta',
    name: 'Yogyakarta',
    countrySlug: 'indonesia',
    countryName: 'Indonesia',
    shortIntro:
      'Cultural heart of Java featuring Prambanan & Borobudur heritage, Malioboro batik lanes, and cozy artisan coffee spots.',
    coverImage: EXPLORE_IMAGES.jogja,
    isPopularExample: true,
  },
  {
    slug: 'bandung',
    name: 'Bandung',
    countrySlug: 'indonesia',
    countryName: 'Indonesia',
    shortIntro:
      'Cool highland city famed for Gedung Sate heritage, Braga cafe strips, creative fashion outlets, and Sundanese dining.',
    coverImage: EXPLORE_IMAGES.bandung,
    isPopularExample: true,
  },
  {
    slug: 'kuala-lumpur',
    name: 'Kuala Lumpur',
    countrySlug: 'malaysia',
    countryName: 'Malaysia',
    shortIntro:
      'Petronas Twin Towers skyline, Bukit Bintang shopping avenues, Petaling Street heritage, and late-night Jalan Alor eats.',
    coverImage: EXPLORE_IMAGES.kualaLumpur,
    isPopularExample: true,
  },
  {
    slug: 'penang',
    name: 'Penang',
    countrySlug: 'malaysia',
    countryName: 'Malaysia',
    shortIntro:
      'UNESCO-listed George Town shophouses, vibrant street murals, coastal cafes, and Malaysia’s most celebrated hawker food.',
    coverImage: EXPLORE_IMAGES.penang,
    isPopularExample: true,
  },
  {
    slug: 'ho-chi-minh-city',
    name: 'Ho Chi Minh City',
    countrySlug: 'vietnam',
    countryName: 'Vietnam',
    shortIntro:
      'Energetic Saigon boulevards, hidden apartment cafes, Ben Thanh markets, and aromatic southern Vietnamese cuisine.',
    coverImage: EXPLORE_IMAGES.hcmc,
    isPopularExample: true,
  },
  {
    slug: 'hanoi',
    name: 'Hanoi',
    countrySlug: 'vietnam',
    countryName: 'Vietnam',
    shortIntro:
      'Hoan Kiem Lake reflections, Old Quarter lantern alleys, iconic egg coffee shops, and traditional northern pho counters.',
    coverImage: EXPLORE_IMAGES.hanoi,
    isPopularExample: true,
  },
  {
    slug: 'da-nang',
    name: 'Da Nang',
    countrySlug: 'vietnam',
    countryName: 'Vietnam',
    shortIntro:
      'Golden coastal beaches, the illuminated Dragon Bridge over Han River, and easy access to Hoi An ancient town.',
    coverImage: EXPLORE_IMAGES.danang,
    isPopularExample: true,
  },
  {
    slug: 'seoul',
    name: 'Seoul',
    countrySlug: 'south-korea',
    countryName: 'South Korea',
    shortIntro:
      'Minimalist concrete cafes in Seongsu, riverside twilight paths, and independent fashion lanes.',
    coverImage: EXPLORE_IMAGES.seoul,
    isPopularExample: true,
  },
  {
    slug: 'bangkok',
    name: 'Bangkok',
    countrySlug: 'thailand',
    countryName: 'Thailand',
    shortIntro:
      'Chao Phraya sunset dining, lively street food pockets, and craft retail quarters.',
    coverImage: EXPLORE_IMAGES.bangkok,
    isPopularExample: true,
  },
  {
    slug: 'singapore',
    name: 'Singapore',
    countrySlug: 'singapore',
    countryName: 'Singapore',
    shortIntro:
      'Lush tropical architecture, heritage shophouse dining rows, and vibrant neighborhood haunts.',
    coverImage: EXPLORE_IMAGES.singapore,
    isPopularExample: true,
  },
  {
    slug: 'taipei',
    name: 'Taipei',
    countrySlug: 'taiwan',
    countryName: 'Taiwan',
    shortIntro:
      'Lantern-warm hillside tea houses, late-night culinary alleys, and relaxed urban trails.',
    coverImage: EXPLORE_IMAGES.taipei,
    isPopularExample: true,
  },
  {
    slug: 'hong-kong',
    name: 'Hong Kong',
    countrySlug: 'hong-kong',
    countryName: 'Hong Kong',
    shortIntro:
      'Victoria Harbour twilight skyline, layered hillside neighborhoods, and classic dim sum halls.',
    coverImage: EXPLORE_IMAGES.hongKong,
    isPopularExample: true,
  },
  {
    slug: 'kawasaki',
    name: 'Kawasaki',
    countrySlug: 'japan',
    countryName: 'Japan',
    shortIntro:
      'Greater Tokyo bayfront city connecting local neighborhood spots from your personal collection.',
    coverImage: EXPLORE_IMAGES.kawasaki,
    isPopularExample: false,
  },
];

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/\(contoh\)/g, '')
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function mapLegacyCategory(category: PlaceItem['kategori']): ExploreCategory | null {
  if (category === 'Tempat Makan') return 'Restaurants';
  if (category === 'Tempat Menarik') return 'Attractions';
  return null;
}

function mapLegacyCountry(raw: string): { slug: string; name: string } {
  const lower = raw.toLowerCase();
  if (lower.includes('jepang') || lower.includes('japan')) {
    return { slug: 'japan', name: 'Japan' };
  }
  if (lower.includes('korea')) {
    return { slug: 'south-korea', name: 'South Korea' };
  }
  if (lower.includes('taiwan')) {
    return { slug: 'taiwan', name: 'Taiwan' };
  }
  if (lower.includes('thailand')) {
    return { slug: 'thailand', name: 'Thailand' };
  }
  if (lower.includes('singapore') || lower.includes('singapura')) {
    return { slug: 'singapore', name: 'Singapore' };
  }
  if (lower.includes('hong kong')) {
    return { slug: 'hong-kong', name: 'Hong Kong' };
  }
  if (lower.includes('indonesia')) {
    return { slug: 'indonesia', name: 'Indonesia' };
  }
  if (lower.includes('malaysia')) {
    return { slug: 'malaysia', name: 'Malaysia' };
  }
  if (lower.includes('vietnam')) {
    return { slug: 'vietnam', name: 'Vietnam' };
  }
  const cleanName = raw.replace(/\s*\(contoh\)/i, '').trim() || 'Other';
  return { slug: slugify(cleanName) || 'other', name: cleanName };
}

function pickCityCoverImage(citySlug: string): string {
  const found = MOCK_CITIES.find((c) => c.slug === citySlug);
  if (found) return found.coverImage;
  if (citySlug === 'bandung') return EXPLORE_IMAGES.bandung;
  if (citySlug === 'jogja' || citySlug === 'yogyakarta') return EXPLORE_IMAGES.jogja;
  if (citySlug === 'bali') return EXPLORE_IMAGES.bali;
  return EXPLORE_IMAGES.heroAsia;
}

/**
 * Maps existing local seed places into ExplorePlace records WITHOUT fabricating
 * missing addresses, opening hours, prices, or descriptions.
 */
export function buildInitialLocalPlaces(): ExplorePlace[] {
  const mappedLegacy: ExplorePlace[] = SEED_PLACES.filter(
    (item) => item.id === 'place-menya-ishii' || item.id === 'place-machi-chuka-agattei',
  ).map((item, idx) => {
    const country = mapLegacyCountry(item.negaraWilayah);
    const citySlug = slugify(item.city) || 'unknown';
    const cityName = item.city.replace(/\s*\(contoh\)/i, '').trim() || 'Unknown City';
    const coverImage =
      item.id === 'place-menya-ishii' ? EXPLORE_IMAGES.tokyo : EXPLORE_IMAGES.kyotoAlley;
    const sources: SourceReference[] = [
      {
        id: `src-${item.id}-origin`,
        platform: 'Telegram',
        label: item.asalData || 'Personal Telegram Collection',
        url: item.linkVideo.trim() || null,
        note: 'Imported from existing local seed record (no external link stored yet).',
      },
    ];

    return {
      id: item.id,
      name: item.nama,
      category: mapLegacyCategory(item.kategori),
      countrySlug: country.slug,
      countryName: country.name,
      citySlug,
      cityName,
      district: item.daerah.trim() || null,
      shortDescription: item.penjelasan.trim() || null,
      description: item.penjelasan.trim() || null,
      address: null,
      openingHours: null,
      menuPriceInfo: null,
      coordinates: null,
      mapsUrl: item.lokasi.trim() || null,
      coverImage,
      galleryImages: [coverImage, EXPLORE_IMAGES.heroAsia],
      sources,
      inCollection: true,
      isSaved: item.favorit,
      addedAtLabel: 'Local seed collection',
      addedOrder: 100 - idx,
      dataOrigin: 'local-collection',
    };
  });

  /**
   * Clearly labeled UI design preview cards (no fabricated real restaurant claims).
   * Separated from live backend data so visual layouts can be reviewed across Asian cities.
   */
  const uiPreviewPlaces: ExplorePlace[] = [
    {
      id: 'preview-tokyo-ramen-alley',
      name: 'Backstreet Ramen Counter (UI Example)',
      category: 'Restaurants',
      countrySlug: 'japan',
      countryName: 'Japan',
      citySlug: 'tokyo',
      cityName: 'Tokyo',
      district: 'Example Ward',
      shortDescription: 'Design preview card illustrating a saved TikTok ramen recommendation.',
      description:
        'UI placeholder entry demonstrating how TRAVEL AI displays a restaurant collected from short-form video. Connect your local TRAVEL AI backend to populate verified place details.',
      address: null,
      openingHours: null,
      menuPriceInfo: null,
      coordinates: null,
      mapsUrl: null,
      coverImage: EXPLORE_IMAGES.tokyo,
      galleryImages: [EXPLORE_IMAGES.tokyo, EXPLORE_IMAGES.heroAsia, EXPLORE_IMAGES.kyotoAlley],
      sources: [
        {
          id: 'src-preview-tokyo-1',
          platform: 'TikTok',
          label: 'TikTok Video Reference (Example)',
          url: null,
          note: 'UI preview source placeholder — awaiting backend link sync.',
        },
        {
          id: 'src-preview-tokyo-2',
          platform: 'Instagram',
          label: 'Instagram Reel Bookmark (Example)',
          url: null,
        },
      ],
      inCollection: true,
      isSaved: true,
      addedAtLabel: 'Recently collected · Example',
      addedOrder: 95,
      dataOrigin: 'design-preview',
    },
    {
      id: 'preview-seoul-courtyard-cafe',
      name: 'Courtyard Roastery Space (UI Example)',
      category: 'Cafes',
      countrySlug: 'south-korea',
      countryName: 'South Korea',
      citySlug: 'seoul',
      cityName: 'Seoul',
      district: 'Seongsu Area (Example)',
      shortDescription: 'Design preview card for an architectural coffee spot saved from Instagram.',
      description:
        'UI placeholder entry demonstrating cafe detail layout, image gallery, and unavailable metadata states before backend enrichment runs.',
      address: null,
      openingHours: null,
      menuPriceInfo: null,
      coordinates: null,
      mapsUrl: null,
      coverImage: EXPLORE_IMAGES.seoul,
      galleryImages: [EXPLORE_IMAGES.seoul, EXPLORE_IMAGES.singapore],
      sources: [
        {
          id: 'src-preview-seoul-1',
          platform: 'Instagram',
          label: 'Instagram Saved Post (Example)',
          url: null,
          note: 'UI preview source placeholder.',
        },
      ],
      inCollection: true,
      isSaved: true,
      addedAtLabel: 'Recently collected · Example',
      addedOrder: 94,
      dataOrigin: 'design-preview',
    },
    {
      id: 'preview-bangkok-river-terrace',
      name: 'Riverside Twilight Terrace (UI Example)',
      category: 'Attractions',
      countrySlug: 'thailand',
      countryName: 'Thailand',
      citySlug: 'bangkok',
      cityName: 'Bangkok',
      district: 'Riverside (Example)',
      shortDescription: 'Design preview card for a golden-hour river viewpoint and dining deck.',
      description:
        'UI placeholder entry illustrating waterfront attractions and sunset dining spots in Bangkok. Real hours, address, and pricing appear once connected to your local database.',
      address: null,
      openingHours: null,
      menuPriceInfo: null,
      coordinates: null,
      mapsUrl: null,
      coverImage: EXPLORE_IMAGES.bangkok,
      galleryImages: [EXPLORE_IMAGES.bangkok, EXPLORE_IMAGES.taipei],
      sources: [
        {
          id: 'src-preview-bkk-1',
          platform: 'TikTok',
          label: 'TikTok Travel Clip (Example)',
          url: null,
        },
      ],
      inCollection: true,
      isSaved: false,
      addedAtLabel: 'Recently collected · Example',
      addedOrder: 93,
      dataOrigin: 'design-preview',
    },
    {
      id: 'preview-taipei-lantern-teahouse',
      name: 'Hillside Lantern Teahouse (UI Example)',
      category: 'Local Experiences',
      countrySlug: 'taiwan',
      countryName: 'Taiwan',
      citySlug: 'taipei',
      cityName: 'Taipei',
      district: 'Hillside Quarter (Example)',
      shortDescription: 'Design preview card for an evening tea walk collected from web notes.',
      description:
        'UI placeholder entry showcasing Local Experiences cards in Taipei. Missing details remain marked unavailable rather than fabricated.',
      address: null,
      openingHours: null,
      menuPriceInfo: null,
      coordinates: null,
      mapsUrl: null,
      coverImage: EXPLORE_IMAGES.taipei,
      galleryImages: [EXPLORE_IMAGES.taipei, EXPLORE_IMAGES.heroAsia],
      sources: [
        {
          id: 'src-preview-tpe-1',
          platform: 'Website',
          label: 'Editorial Guide Bookmark (Example)',
          url: null,
        },
      ],
      inCollection: true,
      isSaved: true,
      addedAtLabel: 'Recently collected · Example',
      addedOrder: 92,
      dataOrigin: 'design-preview',
    },
    {
      id: 'preview-singapore-shophouse-row',
      name: 'Heritage Shophouse Arcade (UI Example)',
      category: 'Shopping',
      countrySlug: 'singapore',
      countryName: 'Singapore',
      citySlug: 'singapore',
      cityName: 'Singapore',
      district: 'Heritage District (Example)',
      shortDescription: 'Design preview card for independent boutiques and tropical dining lanes.',
      description:
        'UI placeholder entry showcasing Shopping & lifestyle discovery in Singapore. Connect TRAVEL AI backend endpoints to hydrate verified store metadata.',
      address: null,
      openingHours: null,
      menuPriceInfo: null,
      coordinates: null,
      mapsUrl: null,
      coverImage: EXPLORE_IMAGES.singapore,
      galleryImages: [EXPLORE_IMAGES.singapore, EXPLORE_IMAGES.seoul],
      sources: [
        {
          id: 'src-preview-sg-1',
          platform: 'Instagram',
          label: 'Instagram Guide (Example)',
          url: null,
        },
      ],
      inCollection: true,
      isSaved: false,
      addedAtLabel: 'Recently collected · Example',
      addedOrder: 91,
      dataOrigin: 'design-preview',
    },
    {
      id: 'preview-kyoto-twilight-lane',
      name: 'Lantern Preservation Walk (UI Example)',
      category: 'Attractions',
      countrySlug: 'japan',
      countryName: 'Japan',
      citySlug: 'kyoto',
      cityName: 'Kyoto',
      district: 'Eastern District (Example)',
      shortDescription: 'Design preview card illustrating twilight heritage walks in Kyoto.',
      description:
        'UI placeholder entry showing how multi-city destinations under Japan organize inside TRAVEL AI Explore.',
      address: null,
      openingHours: null,
      menuPriceInfo: null,
      coordinates: null,
      mapsUrl: null,
      coverImage: EXPLORE_IMAGES.heroAsia,
      galleryImages: [EXPLORE_IMAGES.heroAsia, EXPLORE_IMAGES.kyotoAlley],
      sources: [
        {
          id: 'src-preview-kyoto-1',
          platform: 'Website',
          label: 'Travel Essay Reference (Example)',
          url: null,
        },
      ],
      inCollection: true,
      isSaved: false,
      addedAtLabel: 'Recently collected · Example',
      addedOrder: 90,
      dataOrigin: 'design-preview',
    },
  ];

  // Ensure every city cover helper stays referenced cleanly
  void pickCityCoverImage;

  return [...mappedLegacy, ...uiPreviewPlaces];
}

export const MOCK_DISCOVERY_PROMPTS: DiscoveryPromptItem[] = [
  {
    id: 'prompt-tokyo-ramen',
    query: 'Find the best ramen restaurants in Tokyo.',
    cityHint: 'Tokyo',
    categoryHint: 'Restaurants',
  },
  {
    id: 'prompt-seoul-cafes',
    query: 'Recommend aesthetic cafes in Seoul.',
    cityHint: 'Seoul',
    categoryHint: 'Cafes',
  },
  {
    id: 'prompt-bangkok-shopping',
    query: 'Find affordable shopping areas in Bangkok.',
    cityHint: 'Bangkok',
    categoryHint: 'Shopping',
  },
  {
    id: 'prompt-taipei-evening',
    query: 'Suggest atmospheric evening teahouses in Taipei.',
    cityHint: 'Taipei',
    categoryHint: 'Local Experiences',
  },
];

/**
 * UI-only candidate layout previews for AI Discovery (NEVER presented as live AI search output).
 * Displayed only when the user inspects the UI result layout preview before connecting POST /api/ai/discover.
 */
export const MOCK_AI_DISCOVERY_LAYOUT_CANDIDATES: ExplorePlace[] = [
  {
    id: 'ai-candidate-tokyo-ramen',
    name: 'Noren Alley Ramen Spot (Discovery Layout Preview)',
    category: 'Restaurants',
    countrySlug: 'japan',
    countryName: 'Japan',
    citySlug: 'tokyo',
    cityName: 'Tokyo',
    district: 'Awaiting live backend result',
    shortDescription:
      'Layout preview card demonstrating how TRAVEL AI will render discovered ramen venues with source citations.',
    description:
      'This is a static frontend layout preview card. Connect POST /api/ai/discover on your local TRAVEL AI backend to retrieve real AI-curated places.',
    address: null,
    openingHours: null,
    menuPriceInfo: null,
    coordinates: null,
    mapsUrl: null,
    coverImage: EXPLORE_IMAGES.tokyo,
    galleryImages: [EXPLORE_IMAGES.tokyo, EXPLORE_IMAGES.heroAsia],
    sources: [
      {
        id: 'src-ai-1',
        platform: 'TikTok',
        label: 'Source citation slot (TikTok)',
        url: null,
        note: 'Populated by backend discovery pipeline.',
      },
      {
        id: 'src-ai-2',
        platform: 'Website',
        label: 'Source citation slot (Editorial Guide)',
        url: null,
      },
    ],
    inCollection: false,
    isSaved: false,
    addedAtLabel: 'AI Discovery Preview',
    addedOrder: 10,
    dataOrigin: 'design-preview',
  },
  {
    id: 'ai-candidate-seoul-cafe',
    name: 'Travertine Courtyard Coffee (Discovery Layout Preview)',
    category: 'Cafes',
    countrySlug: 'south-korea',
    countryName: 'South Korea',
    citySlug: 'seoul',
    cityName: 'Seoul',
    district: 'Awaiting live backend result',
    shortDescription:
      'Layout preview card illustrating aesthetic Seoul cafe recommendations with Save to Collection.',
    description:
      'Static frontend layout preview card. Real cafe descriptions, opening hours, and source URLs will flow from POST /api/ai/discover.',
    address: null,
    openingHours: null,
    menuPriceInfo: null,
    coordinates: null,
    mapsUrl: null,
    coverImage: EXPLORE_IMAGES.seoul,
    galleryImages: [EXPLORE_IMAGES.seoul, EXPLORE_IMAGES.singapore],
    sources: [
      {
        id: 'src-ai-3',
        platform: 'Instagram',
        label: 'Source citation slot (Instagram)',
        url: null,
      },
    ],
    inCollection: false,
    isSaved: false,
    addedAtLabel: 'AI Discovery Preview',
    addedOrder: 9,
    dataOrigin: 'design-preview',
  },
  {
    id: 'ai-candidate-bangkok-market',
    name: 'Riverside Design Market (Discovery Layout Preview)',
    category: 'Shopping',
    countrySlug: 'thailand',
    countryName: 'Thailand',
    citySlug: 'bangkok',
    cityName: 'Bangkok',
    district: 'Awaiting live backend result',
    shortDescription:
      'Layout preview card illustrating Bangkok shopping area candidates returned by TRAVEL AI.',
    description:
      'Static frontend layout preview card. Connect your local TRAVEL AI assistant endpoint to query live shopping recommendations.',
    address: null,
    openingHours: null,
    menuPriceInfo: null,
    coordinates: null,
    mapsUrl: null,
    coverImage: EXPLORE_IMAGES.bangkok,
    galleryImages: [EXPLORE_IMAGES.bangkok, EXPLORE_IMAGES.singapore],
    sources: [
      {
        id: 'src-ai-4',
        platform: 'TikTok',
        label: 'Source citation slot (TikTok)',
        url: null,
      },
      {
        id: 'src-ai-5',
        platform: 'Website',
        label: 'Source citation slot (Local Blog)',
        url: null,
      },
    ],
    inCollection: false,
    isSaved: false,
    addedAtLabel: 'AI Discovery Preview',
    addedOrder: 8,
    dataOrigin: 'design-preview',
  },
];

import { useState } from 'react';
import skyCloudTexture from '../../assets/images/nico_bright_sky_clouds_1798687603948.jpg';

/**
 * Seamless horizontal photographic sky-cloud track:
 * Renders a 200%-wide track composed of 2 mirrored-pair cycles (4 seamless segments total,
 * so the left edge of the second half matches the right edge of the first half identically).
 * Translating 0% -> -50% creates a mathematically seamless infinite photographic cloud drift
 * with zero hard seams and fast compositor-only transform rendering.
 */
function SeamlessCloudPhotoTrack({ src }: { src: string }) {
  return (
    <>
      {/* Cycle 1 (0% to 50%): normal + horizontally mirrored for seamless edge joining */}
      <div className="flex h-full w-1/2 shrink-0 overflow-hidden">
        <img
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-1/2 shrink-0 object-cover object-center"
        />
        <img
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-1/2 shrink-0 -scale-x-100 object-cover object-center"
        />
      </div>
      {/* Cycle 2 (50% to 100%): identical twin of Cycle 1 for seamless -50% wrap */}
      <div className="flex h-full w-1/2 shrink-0 overflow-hidden">
        <img
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-1/2 shrink-0 object-cover object-center"
        />
        <img
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-1/2 shrink-0 -scale-x-100 object-cover object-center"
        />
      </div>
    </>
  );
}

/**
 * Seamless twin atmospheric cloud-veil track:
 * Repeats an identical soft-feathered multi-lobe cloud bank across both halves of a 200%-wide
 * strip so continuous linear translate3d(0% <-> -50%) loops with zero seam and zero geometric
 * oval outlines.
 */
function SeamlessCloudVeilTrack({
  backgroundImage,
}: {
  backgroundImage: string;
}) {
  return (
    <>
      <div
        className="h-full w-1/2 shrink-0"
        style={{ backgroundImage }}
      />
      <div
        className="h-full w-1/2 shrink-0"
        style={{ backgroundImage }}
      />
    </>
  );
}

const MID_CLOUD_VEIL_GRADIENT = [
  'radial-gradient(ellipse 24% 20% at 20% 24%, rgba(255,255,255,0.44) 0%, rgba(242,250,255,0.22) 38%, transparent 72%)',
  'radial-gradient(ellipse 22% 16% at 32% 20%, rgba(255,255,255,0.34) 0%, rgba(235,248,255,0.14) 42%, transparent 74%)',
  'radial-gradient(ellipse 30% 22% at 54% 34%, rgba(255,255,255,0.40) 0%, rgba(238,249,255,0.18) 40%, transparent 72%)',
  'radial-gradient(ellipse 24% 18% at 66% 30%, rgba(255,255,255,0.30) 0%, rgba(235,248,255,0.12) 44%, transparent 74%)',
  'radial-gradient(ellipse 26% 22% at 77% 64%, rgba(255,255,255,0.42) 0%, rgba(240,250,255,0.20) 38%, transparent 72%)',
  'radial-gradient(ellipse 28% 18% at 34% 72%, rgba(255,255,255,0.36) 0%, rgba(235,248,255,0.16) 42%, transparent 74%)',
].join(', ');

const NEAR_CLOUD_WISP_GRADIENT = [
  'radial-gradient(ellipse 30% 16% at 25% 48%, rgba(255,255,255,0.38) 0%, rgba(244,251,255,0.16) 42%, transparent 72%)',
  'radial-gradient(ellipse 26% 13% at 38% 44%, rgba(255,255,255,0.28) 0%, rgba(238,249,255,0.10) 44%, transparent 74%)',
  'radial-gradient(ellipse 30% 18% at 72% 18%, rgba(255,255,255,0.34) 0%, rgba(240,250,255,0.14) 40%, transparent 72%)',
  'radial-gradient(ellipse 32% 18% at 68% 84%, rgba(255,255,255,0.42) 0%, rgba(242,251,255,0.18) 42%, transparent 74%)',
  'radial-gradient(ellipse 24% 14% at 22% 82%, rgba(255,255,255,0.32) 0%, rgba(236,248,255,0.12) 44%, transparent 74%)',
].join(', ');

/**
 * Global Living Blue Sky background layer rendered exclusively in Light Mode.
 * Combines:
 * - A clear sunlit blue sky gradient base
 * - 3 independently animated, seamless continuous horizontal cloud layers at distinct
 *   speeds and directions (far photographic deck: 112s, mid soft cloud banks: 80s opposite
 *   parallax, foreground sunlit wisps: 62s)
 * - Slow moving ambient blue-white daylight illumination
 */
export function SkyBackgroundLayer() {
  const [textureFailed, setTextureFailed] = useState(false);

  return (
    <div
      aria-hidden="true"
      data-bg-layer="living-blue-sky"
      className="sky-daylight-gradient contain-strict pointer-events-none fixed inset-0 z-0 overflow-hidden select-none dark:hidden"
    >
      {/* Hidden preload error detector for fallback resilience */}
      {!textureFailed && (
        <img
          src={skyCloudTexture}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setTextureFailed(true)}
          className="hidden"
        />
      )}

      {/* Layer 1: Far Background Photographic Sky & Cloud Deck — slowest seamless drift (112s linear) */}
      <div
        data-cloud-layer="far"
        className="animate-cloud-far will-change-transform absolute inset-y-0 left-0 flex h-full w-[200%] opacity-[0.76]"
      >
        {!textureFailed ? (
          <SeamlessCloudPhotoTrack src={skyCloudTexture} />
        ) : (
          <SeamlessCloudVeilTrack backgroundImage={MID_CLOUD_VEIL_GRADIENT} />
        )}
      </div>

      {/* Layer 2: Mid-Altitude Translucent Cloud Banks — moderate continuous drift in opposite parallax (80s linear) */}
      <div
        data-cloud-layer="mid"
        className="animate-cloud-mid will-change-transform absolute inset-y-0 left-0 flex h-full w-[200%]"
      >
        <SeamlessCloudVeilTrack backgroundImage={MID_CLOUD_VEIL_GRADIENT} />
      </div>

      {/* Layer 3: Foreground Sunlit Cloud Wisps — faster continuous parallax drift (62s linear) */}
      <div
        data-cloud-layer="near"
        className="animate-cloud-near will-change-transform absolute inset-y-0 left-0 flex h-full w-[200%]"
      >
        <SeamlessCloudVeilTrack backgroundImage={NEAR_CLOUD_WISP_GRADIENT} />
      </div>

      {/* Layer 4: Ambient Daylight Sun Illumination — slow blue-white brightness & position drift */}
      <div
        data-ambient-source="sky-daylight-primary"
        className="animate-sky-daylight absolute -right-[14%] -top-[18%] h-[82vh] w-[68vw] min-h-[540px] min-w-[540px]"
        style={{
          background:
            'radial-gradient(ellipse at 50% 50%, rgba(255,255,255,0.46) 0%, rgba(235,248,255,0.22) 34%, rgba(210,238,255,0.06) 56%, transparent 70%)',
        }}
      />
      <div
        data-ambient-source="sky-daylight-secondary"
        className="animate-sky-daylight-secondary absolute -bottom-[18%] -left-[12%] h-[72vh] w-[70vw] min-h-[500px] min-w-[520px]"
        style={{
          background:
            'radial-gradient(ellipse at 50% 50%, rgba(255,255,255,0.36) 0%, rgba(220,242,255,0.14) 38%, transparent 68%)',
        }}
      />

      {/* Layer 5: Delicate daylight sky tint preserving rich blue tone & crisp ink contrast */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(66,154,230,0.20) 0%, rgba(114,188,244,0.10) 44%, rgba(188,225,252,0.10) 78%, rgba(220,241,255,0.16) 100%)',
        }}
      />
    </div>
  );
}

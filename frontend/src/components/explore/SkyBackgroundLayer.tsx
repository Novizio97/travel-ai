import { useState } from 'react';
import skyCloudTexture from '../../assets/images/nico_bright_sky_clouds_1798687603948.jpg';

/**
 * Global Living Blue Sky background layer rendered exclusively in Light Mode.
 * Optimized for silky 60/120fps scrolling on 4K displays (single GPU-composited slow cloud layer + static daylight radial).
 */
export function SkyBackgroundLayer() {
  const [textureFailed, setTextureFailed] = useState(false);

  return (
    <div
      aria-hidden="true"
      data-bg-layer="living-blue-sky"
      className="sky-daylight-gradient pointer-events-none fixed inset-0 z-0 overflow-hidden select-none dark:hidden"
      style={{ contain: 'strict', transform: 'translateZ(0)' }}
    >
      {!textureFailed && (
        <div
          data-cloud-layer="far"
          className="animate-cloud-far will-change-transform absolute inset-y-0 left-0 flex h-full w-[200%] opacity-[0.72]"
        >
          <div className="flex h-full w-1/2 shrink-0 overflow-hidden">
            <img
              src={skyCloudTexture}
              alt=""
              referrerPolicy="no-referrer"
              decoding="async"
              onError={() => setTextureFailed(true)}
              className="h-full w-1/2 shrink-0 object-cover object-center"
            />
            <img
              src={skyCloudTexture}
              alt=""
              referrerPolicy="no-referrer"
              decoding="async"
              className="h-full w-1/2 shrink-0 -scale-x-100 object-cover object-center"
            />
          </div>
          <div className="flex h-full w-1/2 shrink-0 overflow-hidden">
            <img
              src={skyCloudTexture}
              alt=""
              referrerPolicy="no-referrer"
              decoding="async"
              className="h-full w-1/2 shrink-0 object-cover object-center"
            />
            <img
              src={skyCloudTexture}
              alt=""
              referrerPolicy="no-referrer"
              decoding="async"
              className="h-full w-1/2 shrink-0 -scale-x-100 object-cover object-center"
            />
          </div>
        </div>
      )}

      <div
        className="absolute inset-0"
        style={{
          background: [
            'radial-gradient(ellipse 56% 52% at 86% 10%, rgba(255,255,255,0.44) 0%, rgba(235,248,255,0.18) 38%, transparent 70%)',
            'radial-gradient(ellipse 52% 48% at 14% 88%, rgba(255,255,255,0.34) 0%, rgba(220,242,255,0.12) 40%, transparent 68%)',
            'linear-gradient(180deg, rgba(66,154,230,0.20) 0%, rgba(114,188,244,0.10) 44%, rgba(188,225,252,0.10) 78%, rgba(220,241,255,0.16) 100%)',
          ].join(', '),
        }}
      />
    </div>
  );
}

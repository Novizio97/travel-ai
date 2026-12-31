/**
 * Global Moody Japanese Night Festival background layer rendered exclusively in Dark Mode.
 *
 * Distributes 5 large, overlapping, soft-feathered radial light sources across the entire viewport
 * (including central areas behind headers and between card grids) over a deep nocturnal burgundy-charcoal
 * base so warm paper-lantern light and burgundy depth remain clearly visible from normal viewing distance:
 * 1. Upper-left: dark crimson illumination (#78303A / #54202B)
 * 2. Upper-center: soft burgundy ambient glow (#54202B / #78303A)
 * 3. Center-right: muted warm burnt-orange lantern illumination (#A85B38 / #963D36)
 * 4. Lower-left: warm reddish ambient light (#963D36 / #78303A)
 * 5. Lower-right: muted warm amber lantern illumination (#B77B49 / #A85B38)
 */
export function NightFestivalBackgroundLayer() {
  return (
    <div
      aria-hidden="true"
      data-bg-layer="night-festival"
      className="contain-strict pointer-events-none fixed inset-0 z-0 hidden overflow-hidden select-none dark:block"
    >
      {/* Base: Deep nocturnal charcoal-to-burgundy foundation (#100C0F -> #181014 -> #241218) */}
      <div className="matsuri-night-gradient absolute inset-0" />

      {/* 1. Upper-Left — Subtle Dark Crimson Illumination */}
      <div
        data-ambient-source="matsuri-crimson-ul"
        className="animate-matsuri-burgundy will-change-transform absolute -left-[8%] -top-[10%] h-[68vh] w-[68vw] min-h-[540px] min-w-[600px]"
        style={{
          background:
            'radial-gradient(ellipse 68% 64% at 50% 50%, rgba(120, 48, 58, 0.42) 0%, rgba(84, 32, 43, 0.24) 36%, rgba(52, 20, 28, 0.08) 56%, transparent 72%)',
        }}
      />

      {/* 2. Upper-Center — Soft Burgundy Ambient Glow (illuminates central upper background) */}
      <div
        data-ambient-source="matsuri-burgundy-uc"
        className="animate-matsuri-center will-change-transform absolute left-[18%] top-[2%] h-[64vh] w-[66vw] min-h-[520px] min-w-[620px]"
        style={{
          background:
            'radial-gradient(ellipse 72% 62% at 50% 50%, rgba(114, 42, 54, 0.40) 0%, rgba(84, 32, 43, 0.25) 38%, rgba(54, 20, 30, 0.09) 58%, transparent 74%)',
        }}
      />

      {/* 3. Center-Right — Muted Warm Orange Lantern Illumination */}
      <div
        data-ambient-source="matsuri-orange-cr"
        className="animate-matsuri-lantern-right will-change-transform absolute left-[38%] top-[22%] h-[66vh] w-[66vw] min-h-[520px] min-w-[580px]"
        style={{
          background:
            'radial-gradient(ellipse 68% 64% at 50% 50%, rgba(168, 91, 56, 0.38) 0%, rgba(150, 61, 54, 0.21) 34%, rgba(84, 32, 43, 0.08) 56%, transparent 72%)',
        }}
      />

      {/* 4. Lower-Left — Subtle Warm Reddish Ambient Light */}
      <div
        data-ambient-source="matsuri-red-ll"
        className="animate-matsuri-lantern-mid will-change-transform absolute -left-[6%] top-[46%] h-[66vh] w-[66vw] min-h-[520px] min-w-[580px]"
        style={{
          background:
            'radial-gradient(ellipse 70% 62% at 50% 50%, rgba(150, 61, 54, 0.34) 0%, rgba(120, 48, 58, 0.20) 36%, rgba(68, 24, 34, 0.07) 56%, transparent 72%)',
        }}
      />

      {/* 5. Lower-Right — Warm Muted Amber Lantern Illumination */}
      <div
        data-ambient-source="matsuri-amber-lr"
        className="animate-matsuri-lantern-lower will-change-transform absolute left-[32%] top-[50%] h-[64vh] w-[68vw] min-h-[500px] min-w-[600px]"
        style={{
          background:
            'radial-gradient(ellipse 68% 64% at 50% 50%, rgba(183, 123, 73, 0.32) 0%, rgba(168, 91, 56, 0.18) 36%, rgba(84, 32, 43, 0.07) 56%, transparent 74%)',
        }}
      />

      {/* Delicate Atmospheric Depth Framing — preserves dark perimeter without crushing inner warmth */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 108% 108% at 50% 50%, transparent 68%, rgba(10, 6, 9, 0.16) 100%)',
        }}
      />
    </div>
  );
}

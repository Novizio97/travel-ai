/**
 * Global Moody Japanese Night Festival background layer rendered exclusively in Dark Mode.
 * Uses GPU-static composited radial light layers (zero per-frame 4K repainting) for silky 60/120fps scrolling.
 */
export function NightFestivalBackgroundLayer() {
  return (
    <div
      aria-hidden="true"
      data-bg-layer="night-festival"
      className="pointer-events-none fixed inset-0 z-0 hidden overflow-hidden select-none dark:block"
      style={{ contain: 'strict', transform: 'translateZ(0)' }}
    >
      <div className="matsuri-night-gradient absolute inset-0" />
      <div
        className="absolute inset-0"
        style={{
          background: [
            'radial-gradient(ellipse 52% 48% at 14% 16%, rgba(120, 48, 58, 0.40) 0%, rgba(84, 32, 43, 0.18) 42%, transparent 72%)',
            'radial-gradient(ellipse 50% 44% at 50% 24%, rgba(114, 42, 54, 0.34) 0%, rgba(84, 32, 43, 0.16) 44%, transparent 74%)',
            'radial-gradient(ellipse 48% 46% at 84% 38%, rgba(168, 91, 56, 0.34) 0%, rgba(150, 61, 54, 0.14) 40%, transparent 72%)',
            'radial-gradient(ellipse 48% 46% at 18% 76%, rgba(150, 61, 54, 0.30) 0%, rgba(120, 48, 58, 0.14) 42%, transparent 72%)',
            'radial-gradient(ellipse 50% 46% at 78% 82%, rgba(183, 123, 73, 0.28) 0%, rgba(168, 91, 56, 0.12) 42%, transparent 72%)',
          ].join(', '),
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 108% 108% at 50% 50%, transparent 68%, rgba(10, 6, 9, 0.18) 100%)',
        }}
      />
    </div>
  );
}

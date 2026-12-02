/**
 * The PerPlex logo: three nested triangles drawn as one even-odd path, so the gaps are transparent and
 * it sits on any background. Same artwork as /icon.svg and the Android app icon.
 */
export function Logo({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} role="img" aria-label="PerPlex">
      <path
        fill="#EC751E"
        fillRule="evenodd"
        d="M17.8,4 L17.8,96 L94.63,50 Z M26.77,19.83 L26.77,80.17 L77.15,50 Z M35.74,35.92 L35.74,64.08 L59.25,50 Z"
      />
    </svg>
  );
}

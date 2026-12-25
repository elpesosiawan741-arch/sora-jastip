/** The shopping bag from the landing page story, for empty and lost states. */
export function Bag({ className }: { className?: string }) {
  return (
    <svg viewBox="-50 -118 100 124" className={className} aria-hidden="true">
      <path d="M-34-84h68l6 84h-80z" fill="#fffaf0" stroke="#171b26" strokeWidth="3" />
      <path d="M20-84h14l6 84H22z" fill="#d9cdb8" />
      <path d="M-16-84c0-28 32-28 32 0" fill="none" stroke="#171b26" strokeWidth="4" />
      <circle cx="-6" cy="-42" r="17" fill="#c8402e" />
    </svg>
  );
}

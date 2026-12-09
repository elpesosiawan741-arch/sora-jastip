export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg viewBox="0 0 64 64" className="h-8 w-8" aria-hidden="true">
        <rect width="64" height="64" rx="16" fill={light ? '#ffffff' : '#1648c8'} />
        <circle cx="32" cy="30" r="12" fill={light ? '#1648c8' : '#ffffff'} />
        <path d="M12 46c6-4 13-6 20-6s14 2 20 6" stroke={light ? '#59a1fd' : '#bcdaff'} strokeWidth="4" fill="none" strokeLinecap="round" />
      </svg>
      <span className={`text-lg font-extrabold tracking-tight ${light ? 'text-white' : 'text-ink-900'}`}>
        Sora <span className={light ? 'text-brand-200' : 'text-brand-700'}>Jastip</span>
      </span>
    </span>
  );
}

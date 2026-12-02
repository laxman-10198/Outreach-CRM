export function LogoMark({ className = "size-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden>
      <defs>
        <linearGradient id="lx-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0ea5b7" />
          <stop offset="1" stopColor="#1e3a8a" />
        </linearGradient>
      </defs>
      <path d="M6 34 L18 6 L23 6 L12 34 Z" fill="#0f2a4a" />
      <path d="M16 34 L26 12 L34 34 Z" fill="url(#lx-g)" />
    </svg>
  );
}

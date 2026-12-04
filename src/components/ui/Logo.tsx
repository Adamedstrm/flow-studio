/** Flow Studio mark: three steps joined by one continuous curve. */
export function LogoMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 6.5c6 0 6 11 14 11" stroke="#8b9dff" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M5 6.5c5 0 7 0 14 0" stroke="#8b9dff" strokeOpacity=".35" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="5" cy="6.5" r="2.6" fill="#f2a93b" />
      <circle cx="19" cy="6.5" r="2.3" fill="#161b25" stroke="#2dd4bf" strokeWidth="1.8" />
      <circle cx="19" cy="17.5" r="2.6" fill="#f472b6" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2">
      <LogoMark />
      <span className="text-[15px] font-semibold tracking-[-0.01em] text-fg">Flow Studio</span>
    </span>
  );
}

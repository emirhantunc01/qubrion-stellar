export function Stellar() {
  return (
    <svg
      aria-hidden="true"
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    >
      <path d="M3.1 13a9 9 0 0113.8-8.6M21 11a9 9 0 01-13.8 8.6M1 14 23 3M1 21 23 10" />
    </svg>
  );
}
export function Coin() {
  return (
    <svg aria-hidden="true" width="26" height="26" viewBox="0 0 32 32">
      <circle cx="16" cy="16" r="16" fill="#2775ca" />
      <path
        d="M12 5a11.7 11.7 0 0 0 0 22m8-22a11.7 11.7 0 0 1 0 22M20 12.5c-.8-3.6-8-3.5-8 .3 0 4.5 8.2 1.5 8.2 6.1 0 4.4-8 4.2-8.6.2M16 8v2m0 12v2"
        stroke="white"
        fill="none"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}
export function Identicon({ address }: { address: string }) {
  const seed = Array.from(address).reduce(
    (a, c) => Math.imul(a ^ c.charCodeAt(0), 16777619),
    2166136261,
  );
  return (
    <svg className="ident" aria-hidden="true" viewBox="0 0 5 5">
      {Array.from({ length: 25 }, (_, i) => {
        const x = i % 5,
          y = Math.floor(i / 5);
        const bit = y * 3 + Math.min(x, 4 - x);
        return (
          <rect
            key={i}
            x={x}
            y={y}
            width={1}
            height={1}
            fill={seed & (1 << bit) ? "#498bce" : seed & (1 << (bit + 15)) ? "#a4d0f7" : "#d5e9fa"}
          />
        );
      })}
    </svg>
  );
}

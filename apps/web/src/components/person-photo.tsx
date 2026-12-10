// Profile picture for staff views. Uses the person's photo when there is one,
// otherwise a simple generated portrait (same person, same picture) so lists
// still scan by face. No third-party avatar service: nothing leaves our origin.

const SKIN = ["#f1c7a5", "#e0ac84", "#c68a62", "#a86b47", "#7d4a2f", "#5a3522"];
const HAIR = ["#1f1a17", "#3b2a20", "#6b4428", "#a0703c", "#d4b07a", "#8c8c8c", "#4a2a1a"];
const BG = ["#dbe4ee", "#e5e0d6", "#dfe8df", "#e8dde3", "#e2e2ea", "#ece4d8"];
const SHIRT = ["#334155", "#7f1d1d", "#1e3a5f", "#3f3f46", "#14532d", "#57534e"];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function PersonPhoto({ id, name, url, size = 40, className = "" }: { id: string; name: string; url?: string | null; size?: number; className?: string }) {
  const style = { width: size, height: size };
  if (url) {
    // biome-ignore lint/performance/noImgElement: gym-uploaded photos, any host the gym configures later
    return <img src={url} alt={name} width={size} height={size} style={style} className={`shrink-0 rounded-full object-cover ${className}`} />;
  }
  const h = hash(id);
  const skin = SKIN[h % SKIN.length];
  const hair = HAIR[(h >>> 3) % HAIR.length];
  const bg = BG[(h >>> 6) % BG.length];
  const shirt = SHIRT[(h >>> 9) % SHIRT.length];
  const style2 = (h >>> 12) % 4; // 0 short, 1 long, 2 buzz, 3 bun
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} style={style} role="img" aria-label={name} className={`shrink-0 rounded-full ${className}`}>
      <rect width="64" height="64" fill={bg} />
      {style2 === 1 && <path d="M17 30c0-12 6-19 15-19s15 7 15 19v16H17z" fill={hair} />}
      <path d="M10 64c1-12 10-18 22-18s21 6 22 18z" fill={shirt} />
      <rect x="27" y="38" width="10" height="10" rx="3" fill={skin} />
      <ellipse cx="32" cy="29" rx="11" ry="13" fill={skin} />
      {style2 === 0 && <path d="M21 27c0-9 5-13 11-13s11 4 11 13c-3-5-7-6-11-6s-8 1-11 6z" fill={hair} />}
      {style2 === 1 && <path d="M21 28c0-9 5-14 11-14s11 5 11 14c-4-6-8-7-11-7s-7 1-11 7z" fill={hair} />}
      {style2 === 2 && <path d="M21.5 25c1-7 5-10 10.5-10s9.5 3 10.5 10c-3-3-7-4-10.5-4s-7.5 1-10.5 4z" fill={hair} opacity=".85" />}
      {style2 === 3 && (
        <>
          <circle cx="32" cy="12" r="5" fill={hair} />
          <path d="M21 27c0-9 5-13 11-13s11 4 11 13c-3-5-7-6-11-6s-8 1-11 6z" fill={hair} />
        </>
      )}
    </svg>
  );
}

// Clay-style pastel dawn SVG illustrations for Findwell cards, stickers, and camera

export function getStickerSvg(kind) {
  if (kind === 'key') {
    return `<svg viewBox="0 0 120 120" width="100%" height="100%" aria-hidden="true">
      <defs>
        <radialGradient id="fw-ring" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stop-color="#FFFDFB"/>
          <stop offset="60%" stop-color="#EDE5DF"/>
          <stop offset="100%" stop-color="#C8BDB5"/>
        </radialGradient>
        <linearGradient id="fw-brass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#F7DFC7"/>
          <stop offset="55%" stop-color="#DDAD95"/>
          <stop offset="100%" stop-color="#B9846A"/>
        </linearGradient>
      </defs>
      <circle cx="38" cy="40" r="21" fill="none" stroke="url(#fw-ring)" stroke-width="10"/>
      <circle cx="38" cy="40" r="21" fill="none" stroke="rgba(255,255,255,0.65)" stroke-width="2.5"/>
      <g transform="translate(48,44) rotate(36)">
        <rect x="0" y="-12" width="28" height="24" rx="12" fill="url(#fw-brass)"/>
        <circle cx="11" cy="0" r="4.5" fill="#F1ECEA"/>
        <rect x="24" y="-5" width="38" height="10" rx="5" fill="url(#fw-brass)"/>
        <rect x="44" y="4" width="6" height="9" rx="2.5" fill="url(#fw-brass)"/>
        <rect x="54" y="4" width="6" height="12" rx="2.5" fill="url(#fw-brass)"/>
        <ellipse cx="14" cy="-6" rx="7" ry="2.5" fill="rgba(255,255,255,0.45)"/>
      </g>
    </svg>`;
  }
  if (kind === 'pearl') {
    return `<svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true">
      <defs>
        <radialGradient id="fw-pearl" cx="35%" cy="30%" r="68%">
          <stop offset="0%" stop-color="#FFF9F5"/>
          <stop offset="45%" stop-color="#F4D7C8"/>
          <stop offset="85%" stop-color="#DDA992"/>
          <stop offset="100%" stop-color="#B88774"/>
        </radialGradient>
      </defs>
      <circle cx="50" cy="50" r="40" fill="url(#fw-pearl)"/>
      <ellipse cx="36" cy="32" rx="13" ry="8" transform="rotate(-24 36 32)" fill="rgba(255,255,255,0.72)"/>
    </svg>`;
  }
  if (kind === 'tag') {
    return `<svg viewBox="0 0 120 120" width="100%" height="100%" aria-hidden="true">
      <defs>
        <linearGradient id="fw-tag" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#F5D3CA"/>
          <stop offset="55%" stop-color="#DDAD95"/>
          <stop offset="100%" stop-color="#BF8D8A"/>
        </linearGradient>
      </defs>
      <path d="M58 26 C52 10, 74 6, 74 22" fill="none" stroke="#EBC9AE" stroke-width="4.5" stroke-linecap="round"/>
      <g transform="translate(22,22) rotate(10 38 42)">
        <path d="M24 8 L54 8 L66 24 L66 86 Q66 94 58 94 L20 94 Q12 94 12 86 L12 24 Z" fill="url(#fw-tag)"/>
        <circle cx="39" cy="21" r="5.5" fill="#1F2430" opacity="0.75"/>
        <rect x="22" y="40" width="34" height="24" rx="5" fill="#F8F3EF"/>
        <line x1="27" y1="49" x2="51" y2="49" stroke="#C5B9B5" stroke-width="3" stroke-linecap="round"/>
        <line x1="27" y1="56" x2="43" y2="56" stroke="#D8CECA" stroke-width="3" stroke-linecap="round"/>
      </g>
    </svg>`;
  }
  // paper plane
  return `<svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true">
    <defs>
      <linearGradient id="fw-plane-top" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#FFFFFF"/>
        <stop offset="100%" stop-color="#E7E0DC"/>
      </linearGradient>
    </defs>
    <polygon points="8,54 92,18 66,86 44,62" fill="url(#fw-plane-top)"/>
    <polygon points="92,18 44,62 52,82" fill="#C9C3C9"/>
    <polygon points="92,18 44,62 32,56" fill="#DFD8D5"/>
  </svg>`;
}

export function getCameraSvg() {
  // Lens center sits right at 54% horizontal, 31% vertical!
  return `<svg viewBox="0 0 360 330" width="100%" height="100%" aria-hidden="true">
    <defs>
      <linearGradient id="cam-body" x1="0" y1="0" x2="0.8" y2="1">
        <stop offset="0%" stop-color="#FCF9F6"/>
        <stop offset="60%" stop-color="#EDE4DE"/>
        <stop offset="100%" stop-color="#D7CBC3"/>
      </linearGradient>
      <linearGradient id="cam-base" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#4A4D58"/>
        <stop offset="100%" stop-color="#272A34"/>
      </linearGradient>
      <radialGradient id="cam-lens-outer" cx="42%" cy="35%" r="65%">
        <stop offset="0%" stop-color="#5E6373"/>
        <stop offset="65%" stop-color="#282B36"/>
        <stop offset="100%" stop-color="#171922"/>
      </radialGradient>
      <radialGradient id="cam-glass" cx="38%" cy="34%" r="65%">
        <stop offset="0%" stop-color="#A8C4D8"/>
        <stop offset="40%" stop-color="#4B5D73"/>
        <stop offset="80%" stop-color="#1A1E2B"/>
        <stop offset="100%" stop-color="#0E1018"/>
      </radialGradient>
    </defs>
    <!-- Main pastel cream shell -->
    <rect x="44" y="34" width="272" height="196" rx="44" fill="url(#cam-body)" stroke="rgba(255,255,255,0.75)" stroke-width="3"/>
    <!-- Lower dark base / film slot -->
    <path d="M52 212 L308 212 Q316 212 316 226 L306 276 Q302 296 280 296 L80 296 Q58 296 54 276 L44 226 Q44 212 52 212 Z" fill="url(#cam-base)"/>
    <rect x="86" y="242" width="188" height="12" rx="6" fill="#12141B"/>
    <!-- Pastel rainbow stripe -->
    <rect x="166" y="182" width="28" height="30" fill="#DDAD95"/>
    <rect x="175" y="182" width="10" height="30" fill="#BAD9E6"/>
    <!-- Flash & Viewfinder -->
    <rect x="74" y="58" width="54" height="34" rx="11" fill="#D5DBE4" stroke="#F8F5F2" stroke-width="3"/>
    <rect x="82" y="65" width="38" height="20" rx="6" fill="#EFEAE6"/>
    <rect x="248" y="64" width="34" height="28" rx="9" fill="#2A2E39" stroke="#D9CFC8" stroke-width="2.5"/>
    <circle cx="265" cy="78" r="7" fill="#5D6C80"/>
    <!-- Shutter button -->
    <circle cx="84" cy="144" r="19" fill="#DDAD95" stroke="#FAF6F2" stroke-width="4"/>
    <!-- Center lens (centered around 194, 103 => ~54%, 31%) -->
    <circle cx="194" cy="112" r="64" fill="#DDD2CA"/>
    <circle cx="194" cy="108" r="56" fill="url(#cam-lens-outer)" stroke="#F9F5F2" stroke-width="4"/>
    <circle cx="194" cy="108" r="40" fill="#1A1D26" stroke="#535A6B" stroke-width="3"/>
    <circle cx="194" cy="108" r="28" fill="url(#cam-glass)"/>
    <ellipse cx="183" cy="96" rx="10" ry="6" transform="rotate(-25 183 96)" fill="rgba(255,255,255,0.55)"/>
    <circle cx="206" cy="118" r="4.5" fill="rgba(239,206,190,0.65)"/>
  </svg>`;
}

const CARD_THEMES = {
  0: { name: 'phone', bg1: '#C8C5DA', bg2: '#EFCEBE', glyph: 'phone' },
  1: { name: 'keys', bg1: '#D2CFE4', bg2: '#EBC9AE', glyph: 'keys' },
  2: { name: 'id', bg1: '#C5C9DE', bg2: '#E8D9D5', glyph: 'id' },
  3: { name: 'wallet', bg1: '#EFCEBE', bg2: '#DDAD95', glyph: 'wallet' },
  4: { name: 'laptop', bg1: '#F1D4C4', bg2: '#C0C9D9', glyph: 'laptop' },
  5: { name: 'watch', bg1: '#B8C9D8', bg2: '#EFCEBE', glyph: 'watch' },
  6: { name: 'certificate', bg1: '#EBC9AE', bg2: '#F1ECEA', glyph: 'certificate' },
  7: { name: 'earbuds', bg1: '#BAD9E6', bg2: '#EAE4EB', glyph: 'earbuds' },
  8: { name: 'backpack', bg1: '#EFCEBE', bg2: '#C5C2DC', glyph: 'backpack' },
  9: { name: 'notebook', bg1: '#BFD8CB', bg2: '#DCE8F0', glyph: 'notebook' },
  10: { name: 'charger', bg1: '#F3D6D9', bg2: '#C9D3E0', glyph: 'charger' },
  11: { name: 'umbrella', bg1: '#D5BDC3', bg2: '#C0C9D9', glyph: 'umbrella' },
};

export function getGlyphSvg(glyph) {
  switch (glyph) {
    case 'phone':
      return `<rect x="44" y="24" width="52" height="92" rx="14" fill="#E9BFA9" stroke="#F8F1EC" stroke-width="3"/>
        <rect x="50" y="31" width="40" height="76" rx="10" fill="#B9CBE0"/>
        <rect x="62" y="34" width="16" height="4" rx="2" fill="#2A3040" opacity="0.5"/>`;
    case 'keys':
      return `<circle cx="52" cy="54" r="18" fill="none" stroke="#F6F1ED" stroke-width="7"/>
        <rect x="64" y="54" width="38" height="10" rx="5" transform="rotate(35 64 54)" fill="#E4B49A"/>
        <rect x="56" y="64" width="34" height="9" rx="4.5" transform="rotate(62 56 64)" fill="#C9B7C8"/>
        <circle cx="86" cy="84" r="9" fill="#DDAD95"/>`;
    case 'id':
      return `<path d="M58 26 C58 10, 82 10, 82 26" fill="none" stroke="#8C97AE" stroke-width="6" stroke-linecap="round"/>
        <rect x="34" y="36" width="72" height="52" rx="10" fill="#FBF8F6" stroke="#DCD3D6" stroke-width="3"/>
        <rect x="44" y="48" width="18" height="22" rx="5" fill="#DDAD95"/>
        <line x1="68" y1="53" x2="94" y2="53" stroke="#9AA3B5" stroke-width="4" stroke-linecap="round"/>
        <line x1="68" y1="63" x2="88" y2="63" stroke="#C5CAD4" stroke-width="4" stroke-linecap="round"/>`;
    case 'wallet':
      return `<rect x="30" y="42" width="80" height="54" rx="13" fill="#B98A74" stroke="#EBD8CC" stroke-width="2.5"/>
        <rect x="74" y="58" width="40" height="22" rx="9" fill="#D5A892"/>
        <circle cx="85" cy="69" r="4" fill="#FBF5F0"/>`;
    case 'laptop':
      return `<path d="M36 40 Q36 32 44 32 L96 32 Q104 32 104 40 L104 76 L36 76 Z" fill="#DDE2EA" stroke="#F7F8FA" stroke-width="2.5"/>
        <rect x="43" y="39" width="54" height="31" rx="4" fill="#9FB6CA"/>
        <path d="M26 78 L114 78 L106 94 Q104 98 98 98 L42 98 Q36 98 34 94 Z" fill="#C9D0DC"/>`;
    case 'watch':
      return `<rect x="60" y="20" width="20" height="96" rx="10" fill="#E2B9A1"/>
        <circle cx="70" cy="68" r="22" fill="#FBF7F4" stroke="#B79E99" stroke-width="4"/>
        <line x1="70" y1="68" x2="70" y2="56" stroke="#1F2430" stroke-width="3" stroke-linecap="round"/>
        <line x1="70" y1="68" x2="79" y2="72" stroke="#1F2430" stroke-width="3" stroke-linecap="round"/>`;
    case 'certificate':
      return `<rect x="30" y="54" width="80" height="24" rx="12" transform="rotate(-14 70 66)" fill="#F9F4EE" stroke="#E5D8CE" stroke-width="2.5"/>
        <rect x="64" y="46" width="12" height="38" rx="4" transform="rotate(-14 70 66)" fill="#DDAD95"/>
        <circle cx="71" cy="67" r="7" fill="#EBC9AE"/>`;
    case 'earbuds':
      return `<rect x="42" y="44" width="56" height="52" rx="18" fill="#F9F6F4" stroke="#DDE4EC" stroke-width="3"/>
        <line x1="44" y1="64" x2="96" y2="64" stroke="#D5DCE4" stroke-width="2.5"/>
        <circle cx="58" cy="40" r="8" fill="#FFFFFF"/>
        <circle cx="82" cy="40" r="8" fill="#FFFFFF"/>`;
    case 'backpack':
      return `<path d="M58 28 C58 20, 82 20, 82 28" fill="none" stroke="#9B94AE" stroke-width="5" stroke-linecap="round"/>
        <rect x="38" y="30" width="64" height="72" rx="22" fill="#B9B3CC" stroke="#EAE6F2" stroke-width="2.5"/>
        <rect x="48" y="62" width="44" height="28" rx="11" fill="#EBC9AE"/>
        <line x1="56" y1="70" x2="84" y2="70" stroke="#A78874" stroke-width="3" stroke-linecap="round"/>`;
    case 'notebook':
      return `<rect x="40" y="28" width="60" height="78" rx="10" fill="#BFD8CB" stroke="#EDF5F0" stroke-width="2.5"/>
        <rect x="48" y="28" width="8" height="78" fill="#9BBBA9"/>
        <rect x="90" y="36" width="8" height="58" rx="4" fill="#EBC9AE"/>`;
    case 'charger':
      return `<rect x="44" y="34" width="42" height="44" rx="12" fill="#F9F6F4" stroke="#E2D9DD" stroke-width="2.5"/>
        <rect x="55" y="22" width="5" height="12" rx="2" fill="#AEB5C2"/>
        <rect x="70" y="22" width="5" height="12" rx="2" fill="#AEB5C2"/>
        <path d="M65 78 C65 98, 96 96, 94 74 C92 56, 76 62, 82 82" fill="none" stroke="#F8F4F2" stroke-width="6" stroke-linecap="round"/>`;
    default:
      // umbrella
      return `<path d="M32 62 C36 32, 104 32, 108 62 Z" fill="#6D7F8E" stroke="#DDE4EA" stroke-width="2.5"/>
        <line x1="70" y1="62" x2="70" y2="94" stroke="#D7B198" stroke-width="5" stroke-linecap="round"/>
        <path d="M70 94 C70 104, 82 104, 82 95" fill="none" stroke="#D7B198" stroke-width="5" stroke-linecap="round"/>`;
  }
}

export function getCardArtSvg(index) {
  const theme = CARD_THEMES[index % 12];
  return `<svg viewBox="0 0 140 160" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="cg-${index}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${theme.bg1}"/>
        <stop offset="100%" stop-color="${theme.bg2}"/>
      </linearGradient>
    </defs>
    <rect width="140" height="160" fill="url(#cg-${index})"/>
    <ellipse cx="30" cy="36" rx="46" ry="20" fill="rgba(255,255,255,0.28)"/>
    <ellipse cx="114" cy="48" rx="38" ry="18" fill="rgba(255,255,255,0.22)"/>
    <circle cx="70" cy="64" r="46" fill="rgba(255,255,255,0.22)"/>
    <g transform="translate(0, 6)">${getGlyphSvg(theme.glyph)}</g>
  </svg>`;
}

export function getCategoryGlyph(category) {
  if (category === 'Electronics') return 'phone';
  if (category === 'Documents') return 'id';
  if (category === 'Accessories') return 'wallet';
  return 'umbrella';
}

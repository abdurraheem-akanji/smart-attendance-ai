/**
 * Small inline SVG illustrations (teal brand colour).
 * Decorative images: hidden from screen readers with aria-hidden="true".
 * Keep them simple and lightweight for fast loading.
 */

const T = '#0b6b61'
const TSoft = '#d9ece9'
const TMid = '#7fb8b0'
const Ink = '#29413e'
const Accent = '#f2a33a' // warm accent (used sparingly)

export function HeroIllustration({ className = '' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 480 400"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="heroCard" x1="90" y1="70" x2="390" y2="330" gradientUnits="userSpaceOnUse">
          <stop stopColor="#ffffff" />
          <stop offset="1" stopColor="#f0f8f6" />
        </linearGradient>
      </defs>
      {/* background blobs */}
      <circle cx="390" cy="90" r="70" fill={TSoft} />
      <circle cx="70" cy="320" r="52" fill="#fbeed8" />
      <circle cx="420" cy="310" r="34" fill={TSoft} />

      {/* main card */}
      <rect x="88" y="72" width="304" height="256" rx="20" fill="url(#heroCard)" stroke="#cfe2de" strokeWidth="2" />
      {/* card header */}
      <rect x="88" y="72" width="304" height="54" rx="20" fill={T} />
      <rect x="88" y="106" width="304" height="20" fill={T} />
      <circle cx="118" cy="99" r="14" fill="#ffffff" fillOpacity="0.22" />
      <path d="M113 99.5l3.5 3.5 6.5-7" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="142" y="91" width="86" height="7" rx="3.5" fill="#ffffff" fillOpacity="0.9" />
      <rect x="142" y="103" width="54" height="5" rx="2.5" fill="#ffffff" fillOpacity="0.45" />
      <rect x="320" y="88" width="52" height="22" rx="11" fill="#ffffff" fillOpacity="0.2" />
      <circle cx="332" cy="99" r="3" fill="#7dd9a8" />
      <rect x="339" y="96" width="24" height="6" rx="3" fill="#ffffff" fillOpacity="0.9" />

      {/* row 1 */}
      <rect x="114" y="152" width="252" height="44" rx="10" fill="#f6fbfa" stroke="#deebe8" />
      <circle cx="138" cy="174" r="13" fill={TSoft} />
      <path d="M134 174.5l2.8 2.8 5.2-5.8" stroke={T} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="160" y="165" width="92" height="6" rx="3" fill="#c9d9d6" />
      <rect x="160" y="177" width="56" height="5" rx="2.5" fill="#dfe9e7" />
      <rect x="312" y="163" width="40" height="22" rx="11" fill="#e5f5ee" />
      <rect x="322" y="171" width="20" height="6" rx="3" fill="#4f9a78" />

      {/* row 2 */}
      <rect x="114" y="204" width="252" height="44" rx="10" fill="#f6fbfa" stroke="#deebe8" />
      <circle cx="138" cy="226" r="13" fill={TSoft} />
      <path d="M134 226.5l2.8 2.8 5.2-5.8" stroke={T} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="160" y="217" width="80" height="6" rx="3" fill="#c9d9d6" />
      <rect x="160" y="229" width="64" height="5" rx="2.5" fill="#dfe9e7" />
      <rect x="312" y="215" width="40" height="22" rx="11" fill="#e5f5ee" />
      <rect x="322" y="223" width="20" height="6" rx="3" fill="#4f9a78" />

      {/* row 3 */}
      <rect x="114" y="256" width="252" height="44" rx="10" fill="#f6fbfa" stroke="#deebe8" />
      <circle cx="138" cy="278" r="13" fill="#fbeed8" />
      <circle cx="138" cy="278" r="4" fill={Accent} />
      <rect x="160" y="269" width="74" height="6" rx="3" fill="#c9d9d6" />
      <rect x="160" y="281" width="48" height="5" rx="2.5" fill="#dfe9e7" />
      <rect x="306" y="267" width="46" height="22" rx="11" fill="#fbf1df" />
      <rect x="314" y="275" width="30" height="6" rx="3" fill="#d08a2a" />

      {/* floating phone / OTP card */}
      <g transform="translate(318 228)">
        <rect x="0" y="0" width="118" height="132" rx="16" fill="#ffffff" stroke="#cfe2de" strokeWidth="2" />
        <rect x="14" y="16" width="40" height="40" rx="12" fill={TSoft} />
        <path d="M27 36.5a6 6 0 1 1 5.1-9.2H46v4.1h-3v4.1h-4.1v-4.2h-7.4a6 6 0 0 1-4.5 5.2Z" stroke={T} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="27" cy="30.5" r="1.6" fill={T} />
        <rect x="14" y="68" width="64" height="6" rx="3" fill={Ink} fillOpacity="0.7" />
        <rect x="14" y="80" width="86" height="5" rx="2.5" fill="#cfddda" />
        <rect x="14" y="98" width="22" height="22" rx="7" fill={T} />
        <text x="25" y="113" textAnchor="middle" fontSize="13" fontWeight="800" fill="#ffffff" fontFamily="Arial, sans-serif">4</text>
        <rect x="40" y="98" width="22" height="22" rx="7" fill={T} />
        <text x="51" y="113" textAnchor="middle" fontSize="13" fontWeight="800" fill="#ffffff" fontFamily="Arial, sans-serif">8</text>
        <rect x="66" y="98" width="22" height="22" rx="7" fill={T} />
        <text x="77" y="113" textAnchor="middle" fontSize="13" fontWeight="800" fill="#ffffff" fontFamily="Arial, sans-serif">1</text>
        <rect x="92" y="98" width="12" height="22" rx="6" fill={TSoft} />
      </g>

      {/* shield badge */}
      <g transform="translate(34 52)">
        <circle cx="34" cy="34" r="34" fill="#ffffff" stroke="#cfe2de" strokeWidth="2" />
        <path d="M34 16l15 6v10c0 9.6-6.2 16.4-15 19.8-8.8-3.4-15-10.2-15-19.8V22l15-6Z" fill={TSoft} stroke={T} strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M28 35.5l4 4 8.5-9" stroke={T} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </g>

      {/* sparkles */}
      <path d="M430 170l4 10 10 4-10 4-4 10-4-10-10-4 10-4 4-10Z" fill={Accent} />
      <path d="M72 150l3 7 7 3-7 3-3 7-3-7-7-3 7-3 3-7Z" fill={TMid} />
    </svg>
  )
}

export function LoginIllustration({ className = '' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 360 260"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="286" cy="70" r="52" fill="#e7f3f1" />
      <circle cx="62" cy="200" r="40" fill="#fbeed8" />
      <rect x="64" y="34" width="232" height="182" rx="20" fill="#ffffff" stroke="#cfe2de" strokeWidth="2" />
      <rect x="64" y="34" width="232" height="48" rx="20" fill={T} />
      <rect x="64" y="64" width="232" height="18" fill={T} />
      <circle cx="90" cy="58" r="10" fill="#ffffff" fillOpacity="0.22" />
      <path d="M86.5 58.2l2.4 2.4 4.6-5" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="108" y="52" width="72" height="6" rx="3" fill="#ffffff" fillOpacity="0.9" />
      <rect x="108" y="62" width="42" height="4" rx="2" fill="#ffffff" fillOpacity="0.45" />

      {/* avatar */}
      <circle cx="180" cy="120" r="28" fill={TSoft} stroke="#bcd6d1" strokeWidth="2" />
      <circle cx="180" cy="114" r="10" fill="#8ebdb5" />
      <ellipse cx="180" cy="146" rx="18" ry="12" fill="#8ebdb5" />

      {/* form lines */}
      <rect x="108" y="160" width="144" height="12" rx="6" fill="#edf4f3" stroke="#dbe8e6" />
      <circle cx="118" cy="166" r="2.5" fill="#9bb5b1" />
      <circle cx="128" cy="166" r="2.5" fill="#9bb5b1" />
      <circle cx="138" cy="166" r="2.5" fill="#9bb5b1" />
      <circle cx="148" cy="166" r="2.5" fill="#9bb5b1" />
      <circle cx="158" cy="166" r="2.5" fill="#9bb5b1" />
      <circle cx="168" cy="166" r="2.5" fill="#9bb5b1" />
      <rect x="108" y="182" width="144" height="18" rx="9" fill={T} />
      <rect x="162" y="188" width="36" height="6" rx="3" fill="#ffffff" fillOpacity="0.95" />

      {/* lock badge */}
      <g transform="translate(246 126)">
        <circle cx="30" cy="30" r="30" fill="#ffffff" stroke="#cfe2de" strokeWidth="2" />
        <rect x="20" y="28" width="20" height="16" rx="4" fill={TSoft} stroke={T} strokeWidth="1.6" />
        <path d="M24 28v-4a6 6 0 0 1 12 0v4" stroke={T} strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="30" cy="36" r="1.8" fill={T} />
      </g>
    </svg>
  )
}

export function EmptyCoursesIllustration({ className = '' }) {
  return (
    <svg className={className} viewBox="0 0 200 160" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
      <circle cx="100" cy="84" r="58" fill="#eef7f5" />
      <rect x="52" y="46" width="76" height="92" rx="8" fill="#ffffff" stroke="#cfe2de" strokeWidth="2" />
      <rect x="66" y="36" width="76" height="92" rx="8" fill="#ffffff" stroke="#bcd6d1" strokeWidth="2" />
      <path d="M66 44a8 8 0 0 1 8-8h60a8 8 0 0 1 8 8v10H66V44Z" fill={TSoft} />
      <rect x="80" y="66" width="40" height="5" rx="2.5" fill="#cfddda" />
      <rect x="80" y="78" width="48" height="5" rx="2.5" fill="#e0e9e7" />
      <rect x="80" y="90" width="34" height="5" rx="2.5" fill="#e0e9e7" />
      <circle cx="142" cy="112" r="22" fill={T} />
      <path d="M142 104v16M134 112h16" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  )
}

export function EmptyAttendanceIllustration({ className = '' }) {
  return (
    <svg className={className} viewBox="0 0 200 160" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
      <circle cx="100" cy="84" r="58" fill="#eef7f5" />
      <rect x="48" y="40" width="104" height="84" rx="10" fill="#ffffff" stroke="#cfe2de" strokeWidth="2" />
      <path d="M48 50a10 10 0 0 1 10-10h84a10 10 0 0 1 10 10v8H48v-8Z" fill={TSoft} />
      <path d="M72 100l16-18 16 12 18-24 14 10" stroke={T} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="72" cy="100" r="3.5" fill={T} />
      <circle cx="88" cy="82" r="3.5" fill={T} />
      <circle cx="104" cy="94" r="3.5" fill={T} />
      <circle cx="122" cy="70" r="3.5" fill={T} />
      <circle cx="136" cy="80" r="3.5" fill={T} />
      <path d="M148 118l10 10" stroke={Accent} strokeWidth="3" strokeLinecap="round" />
      <circle cx="140" cy="110" r="12" fill="#fbf1df" stroke={Accent} strokeWidth="2.4" />
    </svg>
  )
}

export function EmptyStudentsIllustration({ className = '' }) {
  return (
    <svg className={className} viewBox="0 0 200 160" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
      <circle cx="100" cy="84" r="58" fill="#eef7f5" />
      <circle cx="100" cy="74" r="20" fill="#ffffff" stroke="#bcd6d1" strokeWidth="2" />
      <circle cx="100" cy="70" r="7" fill="#9bc7bf" />
      <ellipse cx="100" cy="92" rx="12" ry="8" fill="#9bc7bf" />
      <circle cx="64" cy="88" r="14" fill="#ffffff" stroke="#cfe2de" strokeWidth="2" />
      <circle cx="64" cy="85" r="5" fill="#c5d8d4" />
      <ellipse cx="64" cy="101" rx="8.5" ry="5.5" fill="#c5d8d4" />
      <circle cx="136" cy="88" r="14" fill="#ffffff" stroke="#cfe2de" strokeWidth="2" />
      <circle cx="136" cy="85" r="5" fill="#c5d8d4" />
      <ellipse cx="136" cy="101" rx="8.5" ry="5.5" fill="#c5d8d4" />
      <circle cx="152" cy="122" r="16" fill={TSoft} stroke={T} strokeWidth="2" />
      <path d="M152 116v12M146 122h12" stroke={T} strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}

// 화면에서 쓰는 아이콘 (선 아이콘, 색은 글자색을 따라갑니다)
const P = {
  home: <><path d="M3 11.5 12 4l9 7.5" /><path d="M5.5 10v9.5h13V10" /><path d="M10 19.5v-5h4v5" /></>,
  pay: <><rect x="3" y="6" width="18" height="13" rx="3" /><path d="M3 10.5h18" /><circle cx="16.5" cy="14.8" r="1" /></>,
  users: <><circle cx="9" cy="8.5" r="3.2" /><path d="M3.2 19c.5-3.2 2.9-5 5.8-5s5.3 1.8 5.8 5" /><path d="M16 5.6a3.1 3.1 0 0 1 0 5.8M17.5 14.4c2 .5 3.3 2.2 3.5 4.6" /></>,
  request: <><rect x="5" y="4" width="14" height="17" rx="3" /><path d="M9 4.5V3h6v1.5M9 10h6M9 14h6" /></>,
  ledger: <><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z" /><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3M9 8h6M9 12h4" /></>,
  admin: <><circle cx="12" cy="12" r="3.2" /><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6" /></>,
  bell: <><path d="M6 17.5V11a6 6 0 0 1 12 0v6.5l1.5 1.5h-15z" /><path d="M10 21h4" /></>,
  chevron: <path d="m9 6 6 6-6 6" />
};

export default function Icon({name, size = 24}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P[name]}</svg>
  );
}

// 연구실 로고 (파비콘과 같은 모양)
export function Logo({size = 28}) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#2563eb" />
      <g fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M30 22a12 12 0 1 0 0 20" /><path d="M34 20l8 24 8-24" />
      </g>
    </svg>
  );
}

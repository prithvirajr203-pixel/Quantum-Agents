import { useId } from 'react';

export default function BrandMark({ width = 54, height = 48 }) {
  const gradId = useId();
  return (
    <svg viewBox="0 0 64 56" width={width} height={height} fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="4" y1="52" x2="58" y2="4" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#9333ea" />
          <stop offset="48%" stopColor="#e1306c" />
          <stop offset="100%" stopColor="#fb923c" />
        </linearGradient>
      </defs>
      <rect x="7" y="38" width="9" height="14" rx="2" fill={`url(#${gradId})`} />
      <rect x="20" y="30" width="9" height="22" rx="2" fill={`url(#${gradId})`} />
      <rect x="33" y="21" width="9" height="31" rx="2" fill={`url(#${gradId})`} />
      <rect x="46" y="13" width="10" height="39" rx="2" fill={`url(#${gradId})`} />
      <path
        d="M5 35 L20 22 L31 27 L55 7"
        stroke={`url(#${gradId})`}
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M44 6 L57 6 L55 19"
        stroke={`url(#${gradId})`}
        strokeWidth="4.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

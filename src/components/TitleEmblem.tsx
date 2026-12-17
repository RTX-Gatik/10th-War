export function TitleEmblem({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 560 154"
      className={className}
      role="img"
      aria-label="10th-War"
      fill="none"
    >
      {/* Angled collegiate banner plaque */}
      <polygon
        points="24,22 544,14 532,126 12,136"
        fill="#1B1512"
        stroke="#F59E0B"
        strokeWidth="5"
      />
      <polygon
        points="32,30 535,23 525,118 22,127"
        fill="#281E19"
        stroke="#7C2D12"
        strokeWidth="2.5"
      />

      {/* Varsity corner slash accents */}
      <polygon points="22,127 56,28 74,27 40,126" fill="#B91C1C" />
      <polygon points="484,23 502,23 468,120 450,120" fill="#D97706" />

      {/* Main bold athletic display lettering */}
      <text
        x="280"
        y="99"
        textAnchor="middle"
        fontFamily="'Barlow Condensed', sans-serif"
        fontWeight="800"
        fontStyle="italic"
        fontSize="84"
        letterSpacing="4"
        fill="#FAF5EC"
        stroke="#120D0A"
        strokeWidth="9"
        style={{ paintOrder: 'stroke fill' }}
      >
        10TH-WAR
      </text>

      {/* Subtle collegiate bottom ribbon accent */}
      <rect x="172" y="118" width="216" height="24" rx="2" fill="#B91C1C" stroke="#120D0A" strokeWidth="3" />
      <text
        x="280"
        y="135"
        textAnchor="middle"
        fontFamily="'Barlow Condensed', sans-serif"
        fontWeight="700"
        fontSize="15"
        letterSpacing="3"
        fill="#FEF3C7"
      >
        CANTEEN SHOWDOWN
      </text>
    </svg>
  );
}

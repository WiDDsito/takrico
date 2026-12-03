export function BurgerMark({ className }: { className: string }) {
  return <svg className={className} viewBox="0 0 100 70" aria-hidden="true" fill="none" strokeWidth="4" strokeLinecap="round">
      <path pathLength="1" stroke="#ffc44e" d="M9 30 Q13 4 50 4 Q87 4 91 30 Z M9 54 Q11 65 23 65 H78 Q89 64 91 54 Z"/>
      <path pathLength="1" stroke="#52dec4" d="M9 39 Q15 33 23 39 T37 39 T51 39 T66 39 T80 39 T91 39"/>
      <path pathLength="1" stroke="#ff7460" d="M10 47 H90"/>
    </svg>
}

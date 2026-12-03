export function BurgerBadge({ quantity }: { quantity: number }) {
  const stage = quantity === 0 ? 0 : quantity < 3 ? 1 : quantity < 5 ? 2 : quantity < 7 ? 3 : 4
  return <svg viewBox="0 0 60 44" width="42" height="34" aria-hidden="true">
    <defs><mask id="cart-bites"><rect width="60" height="44" fill="white"/>
      {[0,1,2].slice(0, stage).map((bite) => <g key={bite} transform={'translate('+(-bite*15)+' 0)'}>
        <circle cx="59" cy="8" r="16"/><circle cx="61" cy="26" r="20"/><circle cx="62" cy="40" r="15"/>
      </g>)}</mask></defs>
    {stage < 4 && <g mask="url(#cart-bites)">
      <path fill="#f7b855" d="M3 19 Q5 2 29 2 Q53 2 56 19Z"/><path fill="#ffdf96" d="m17 10 4-2 1 2-4 2zm16-3 4 1-1 2-4-1z"/>
      <path fill="#82bd73" d="m3 21 9-2 9 3 10-3 10 3 14-2v5H3Z"/><rect x="4" y="25" width="52" height="4" rx="2" fill="#ed6950"/>
      <rect x="3" y="29" width="53" height="5" rx="2" fill="#9c6043"/><path fill="#e6a24b" d="M3 35h53q-3 8-12 8H15Q6 43 3 35Z"/>
    </g>}
    {stage > 0 && <g fill="#ffd289"><circle cx="49" cy="35" r="2"/><circle cx="40" cy="31" r="1.5"/><circle cx="28" cy="37" r="2.3"/></g>}
  </svg>
}

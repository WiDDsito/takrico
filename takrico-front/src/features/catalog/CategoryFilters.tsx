import { categoryLabel } from './categories'

interface Props {
  categories: readonly string[]
  selected: string
  onSelect: (category: string) => void
  showAll?: boolean
}

export function CategoryFilters({ categories, selected, onSelect, showAll = false }: Props) {
  return (
    <div className="categories" role="group" aria-label="Categorías">
      {showAll && <button type="button" aria-pressed={selected === ''} onClick={() => onSelect('')}>Todas</button>}
      {categories.map(category => (
        <button key={category} type="button" aria-pressed={selected === category} onClick={() => onSelect(category)}>
          {categoryLabel(category)}
        </button>
      ))}
    </div>
  )
}

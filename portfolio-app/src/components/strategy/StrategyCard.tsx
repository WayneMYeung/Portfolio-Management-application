import { InvestmentStrategy, StrategyBucket, StrategyLeaf } from '@/types'
import { Target, CheckCircle2, Copy, Edit2, Trash2 } from 'lucide-react'

interface StrategyCardProps {
  strategy: InvestmentStrategy
  isSelected: boolean
  isActive: boolean
  onSelect: (strategy: InvestmentStrategy) => void
  onActivate: (strategy: InvestmentStrategy) => void
  onClone: (strategy: InvestmentStrategy) => void
  onEdit?: (strategy: InvestmentStrategy) => void
  onDelete?: (strategy: InvestmentStrategy) => void
}

export default function StrategyCard({
  strategy,
  isSelected,
  isActive,
  onSelect,
  onActivate,
  onClone,
  onEdit,
  onDelete,
}: StrategyCardProps) {
  const isCustom = strategy.portfolioId !== 'PRESET'

  const renderTree = (node: StrategyBucket | StrategyLeaf) => {
    if (!('children' in node)) return null

    return (
      <div className="flex flex-wrap gap-2 mt-3">
        {node.children.map((child, i) => (
          <div
            key={i}
            className="px-2 py-1 bg-slate-100 dark:bg-slate-800 rounded-md text-[10px] font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
          >
            {child.label} <span className="text-slate-400">{(child.weight * 100).toFixed(0)}%</span>
          </div>
        ))}
      </div>
    )
  }

  return (
    <div
      className={`card p-5 cursor-pointer border-2 transition-all duration-200 ${
        isSelected
          ? 'border-blue-500 shadow-lg shadow-blue-500/10 bg-blue-50/30 dark:bg-blue-900/10'
          : 'border-transparent hover:border-slate-200 dark:hover:border-slate-700'
      }`}
      onClick={() => onSelect(strategy)}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              isActive
                ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400'
                : 'bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400'
            }`}
          >
            {isActive ? <CheckCircle2 className="w-5 h-5" /> : <Target className="w-5 h-5" />}
          </div>
          <div className="min-w-0">
            <h3 className="font-bold text-slate-900 dark:text-white truncate">{strategy.name}</h3>
            <div className="flex items-center gap-2">
              {isActive && (
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  Active Strategy
                </span>
              )}
              {isCustom && (
                <span className="text-[10px] font-semibold uppercase tracking-wider text-indigo-500">
                  Custom
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0" onClick={e => e.stopPropagation()}>
          <button
            onClick={() => onClone(strategy)}
            className="btn-ghost p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            title="Clone & customize"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          {isCustom && onEdit && (
            <button
              onClick={() => onEdit(strategy)}
              className="btn-ghost p-1.5 text-slate-400 hover:text-blue-600"
              title="Edit custom strategy"
            >
              <Edit2 className="w-3.5 h-3.5" />
            </button>
          )}
          {isCustom && onDelete && (
            <button
              onClick={() => onDelete(strategy)}
              className="btn-ghost p-1.5 text-slate-400 hover:text-red-500"
              title="Delete custom strategy"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {strategy.description && (
        <p className="mt-3 text-sm text-slate-500 line-clamp-2">{strategy.description}</p>
      )}

      {renderTree(strategy.tree)}

      {isSelected && !isActive && (
        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end">
          <button
            onClick={e => {
              e.stopPropagation()
              onActivate(strategy)
            }}
            className="text-xs font-bold text-blue-600 bg-blue-100 px-3 py-1.5 rounded-lg hover:bg-blue-200 transition-colors dark:bg-blue-900/50 dark:text-blue-400 dark:hover:bg-blue-800"
          >
            Set as Active Target
          </button>
        </div>
      )}
    </div>
  )
}

interface DayPlanSidebarFooterProps {
  totalCostLabel: string | null
  t: (key: string, params?: Record<string, any>) => string
}

export function DayPlanSidebarFooter({ totalCostLabel, t }: DayPlanSidebarFooterProps) {
  if (!totalCostLabel) return null
  return (
    <div className="border-t border-edge-faint bg-surface-hover" style={{ flexShrink: 0, padding: '10px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontVariantNumeric: 'tabular-nums' }}>
      <span className="text-content-muted" style={{ fontSize: 'calc(12px * var(--fs-scale-caption, 1))' }}>{t('dayplan.totalCost')}</span>
      <span className="text-content" style={{ fontSize: 'calc(13px * var(--fs-scale-body, 1))', fontWeight: 600 }}>{totalCostLabel}</span>
    </div>
  )
}

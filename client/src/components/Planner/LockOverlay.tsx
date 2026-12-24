import { Lock } from 'lucide-react';
import { LOCK_OVERLAY, LOCK_OVERLAY_HOVER } from './dayPlanSurfaces';

/** The lock over a stop's avatar: full once the stop is kept in its place, lighter while the pointer offers it. */
export function LockOverlay({ locked }: { locked: boolean }) {
  return (
    <span
      className="absolute inset-0 grid place-items-center rounded-full transition-colors"
      style={{ background: locked ? LOCK_OVERLAY : LOCK_OVERLAY_HOVER }}
    >
      <Lock size={14} strokeWidth={2.5} className="text-accent-text" style={{ color: 'white' }} />
    </span>
  );
}

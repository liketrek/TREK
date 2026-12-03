import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { typeInfo } from '../../../components/Planner/bookings/bookingsModel';

export const ITINERARY_TIME_CHIP =
  'flex-none whitespace-nowrap rounded-[6px] bg-[color:var(--m-ic)] px-[6px] py-px text-caption font-semibold';

export function MItineraryBookingMarker({ type, icon: Icon }: { type: string; icon: LucideIcon }) {
  const { color } = typeInfo(type);
  return (
    <span
      className="m-glass-elevated grid size-[30px] shrink-0 place-items-center rounded-full border border-m-rowbr"
      style={{
        backgroundColor: `color-mix(in srgb, ${color} 23%, var(--m-sheetop))`,
        color: `color-mix(in srgb, ${color} 62%, var(--m-ink))`,
      }}
      aria-hidden
    >
      <Icon size={14} strokeWidth={2} />
    </span>
  );
}

export default function MItineraryBookingCard({
  icon,
  type,
  marker,
  title,
  time,
  subtitle,
  children,
  plain = false,
  singleLineTitle = false,
}: {
  icon?: LucideIcon;
  type: string;
  marker?: ReactNode;
  title: string;
  time?: string;
  subtitle?: ReactNode;
  children?: ReactNode;
  plain?: boolean;
  singleLineTitle?: boolean;
}) {
  const { color } = typeInfo(type);
  const timeChip = time && (
    <span
      dir="ltr"
      className={`${ITINERARY_TIME_CHIP} tabular-nums text-m-ink`}
      style={plain ? undefined : { backgroundColor: `color-mix(in srgb, ${color} 22%, var(--m-sheetop))` }}
    >
      {time}
    </span>
  );
  return (
    <>
      {marker ?? (icon && <MItineraryBookingMarker type={type} icon={icon} />)}
      <span
        className={`flex min-w-0 flex-1 gap-3 text-start ${plain ? 'items-start' : 'items-center rounded-[14px] bg-m-ic px-3 py-2'}`}
      >
        <span className="block min-w-0 flex-1">
          <span className={plain ? 'flex min-h-5 items-start justify-between gap-1.5' : 'block'}>
            <span
              dir="auto"
              title={singleLineTitle ? title : undefined}
              className={`min-w-0 text-body font-semibold ${plain ? 'leading-5' : ''} ${plain && !singleLineTitle ? 'line-clamp-2' : 'block truncate'}`}
            >
              {title}
            </span>
            {plain && timeChip}
          </span>
          {subtitle && (
            <span
              dir="auto"
              className={`mt-px block truncate text-caption text-m-muted ${plain ? 'leading-tight' : ''}`}
            >
              {subtitle}
            </span>
          )}
          {children}
        </span>
        {!plain && timeChip}
      </span>
    </>
  );
}

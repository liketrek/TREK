import { SWATCH_COLORS } from './collectionsMobileModel';

export default function MCollColorSwatches({
  color,
  onPick,
  label,
}: {
  color: string;
  onPick: (color: string) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="grid grid-cols-4 gap-1 [@container(min-width:312px)]:grid-cols-8">
      {SWATCH_COLORS.map((swatch) => (
        <button
          key={swatch}
          type="button"
          onClick={() => onPick(swatch)}
          aria-label={swatch}
          aria-pressed={color === swatch}
          className="grid min-h-11 place-items-center rounded-full"
        >
          <span
            className={`size-6 rounded-full ${color === swatch ? 'ring-2 ring-m-act ring-offset-2 ring-offset-m-ic' : ''}`}
            style={{ background: swatch }}
          />
        </button>
      ))}
    </div>
  );
}

import { Trash2, X } from 'lucide-react';
import type { PlaceFileRemoval } from '../../../../components/Planner/usePlaceFileRemoval';

/** Removes one file from the place on the phone; the icon says whether it goes to the trash or only comes off. */
export default function MRemoveFileButton({ removal, name }: { removal: PlaceFileRemoval; name: string }) {
  const Icon = removal.kind === 'trash' ? Trash2 : X;
  return (
    <button
      type="button"
      onClick={() => void removal.run()}
      aria-label={`${removal.label}: ${name}`}
      className="grid size-11 shrink-0 place-items-center rounded-full text-m-muted"
    >
      <Icon size={16} strokeWidth={2} aria-hidden />
    </button>
  );
}

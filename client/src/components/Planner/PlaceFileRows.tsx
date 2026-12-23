import { File, FileImage, Trash2, X } from 'lucide-react';
import type { TripFile } from '../../types';
import { fs } from '../shared/DialogShell';
import { Tooltip } from '../shared/Tooltip';
import { useOpenFile } from './bookings/bookingParts';
import type { PlaceFileRemoval, PlaceFileRemovalOf } from './usePlaceFileRemoval';

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Removes one file from the place; the icon says whether it goes to the trash or only comes off. */
function RemoveFileButton({ removal, name }: { removal: PlaceFileRemoval; name: string }) {
  const Icon = removal.kind === 'trash' ? Trash2 : X;
  return (
    <Tooltip label={removal.label}>
      <button
        type="button"
        onClick={() => void removal.run()}
        aria-label={`${removal.label}: ${name}`}
        className="grid h-7 w-7 flex-none place-items-center rounded-full text-content-faint transition-colors hover:bg-danger-soft hover:text-danger"
      >
        <Icon size={13} strokeWidth={2} aria-hidden="true" />
      </button>
    </Tooltip>
  );
}

/** The files of a place or tour: the name opens one, the button at the end removes it. */
export function PlaceFileRows({ files, removalOf }: { files: TripFile[]; removalOf: PlaceFileRemovalOf }) {
  const openFile = useOpenFile();
  return (
    <div className="flex flex-col gap-0.5 p-1">
      {files.map((file) => {
        const removal = removalOf(file);
        const Icon = (file.mime_type || '').startsWith('image/') ? FileImage : File;
        return (
          <div
            key={file.id}
            className="flex items-center gap-0.5 rounded-[8px] transition-colors hover:bg-surface-hover"
          >
            <button
              type="button"
              onClick={() => openFile(file)}
              className="flex min-w-0 flex-1 items-center gap-2 rounded-[8px] px-2 py-1.5 text-start"
            >
              <Icon size={12} strokeWidth={2} className="flex-none text-content-muted" />
              <Tooltip label={file.original_name}>
                <span className="min-w-0 flex-1 truncate text-content-secondary" style={fs(12, 'body')}>
                  {file.original_name}
                </span>
              </Tooltip>
              {file.file_size ? (
                <span className="flex-none tabular-nums text-content-faint" style={fs(11)}>
                  {formatFileSize(file.file_size)}
                </span>
              ) : null}
            </button>
            {removal && <RemoveFileButton removal={removal} name={file.original_name} />}
          </div>
        );
      })}
    </div>
  );
}

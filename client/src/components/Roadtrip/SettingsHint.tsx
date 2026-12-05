import { Tooltip } from '../shared/Tooltip'

export default function SettingsHint({ children, id }: { children: string; id?: string }) {
  return <Tooltip label={children} placement="top">
    <button type="button" id={id} className="block min-w-0 truncate text-start text-caption leading-snug text-content-faint">{children}</button>
  </Tooltip>
}

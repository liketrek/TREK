export function formOptionClass(active: boolean) {
  return `flex min-h-10 items-center gap-1.5 rounded-full border px-3 py-1.5 text-start text-caption font-semibold ${
    active ? 'border-transparent bg-m-act text-m-actfg' : 'border-m-rowbr bg-m-sheetop text-m-ink'
  }`;
}

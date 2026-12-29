import { useLayoutEffect, useRef, type ReactNode } from 'react';

/** Studio clips its contents. Keep the menu inside the panel even when the picker wraps. */
export function StudioMenu({ role, children }: { role: 'menu' | 'listbox'; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const menu = ref.current;
    const picker = menu?.parentElement;
    if (!menu || !picker) return;
    const panel = picker.closest('.st-panel, .st-root');
    const fit = () => {
      const { top, bottom } = picker.getBoundingClientRect();
      const bounds = panel?.getBoundingClientRect();
      const below = (bounds?.bottom ?? window.innerHeight) - bottom;
      const above = top - (bounds?.top ?? 0);
      const flip = below < 160 && above > below;
      menu.style.top = flip ? 'auto' : '';
      menu.style.bottom = flip ? 'calc(100% + 8px)' : '';
      menu.style.maxHeight = Math.max(0, (flip ? above : below) - 16) + 'px';
    };
    fit();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    observer?.observe(picker);
    if (panel) observer?.observe(panel);
    window.addEventListener('resize', fit);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, []);

  return (
    <div ref={ref} className="st-menu [&>*]:shrink-0" role={role} style={{ overflowY: 'auto' }}>
      {children}
    </div>
  );
}

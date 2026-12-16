import { useEffect, useState, type ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import './ai-thinking-block.css';

function Elapsed({ locale }: { locale: string }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = performance.now();
    const interval = window.setInterval(() => {
      setSeconds(Math.floor((performance.now() - start) / 1000));
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  return <time role="timer" dateTime={`PT${seconds}S`} className="shrink-0 text-caption tabular-nums text-content-secondary">
    {seconds.toLocaleString(locale, { style: 'unit', unit: 'second', unitDisplay: 'narrow' })}
  </time>;
}

type Props = { label: string; locale: string; children: ReactNode };

export default function AIThinkingBlock({ label, locale, children }: Props) {
  return <div className="thinking-block mb-4">
    <div className="mb-3 flex items-center gap-2">
      <LoaderCircle size={18} aria-hidden="true" className="thinking-spinner shrink-0 text-content-secondary" />
      <h2 role="status" className="min-w-0 text-body font-semibold">
        <span key={label} className="thinking-label block">{label}</span>
      </h2>
      <Elapsed locale={locale} />
    </div>
    <div className="rounded-lg bg-surface-secondary">{children}</div>
  </div>;
}

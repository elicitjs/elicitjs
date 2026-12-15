import Link from 'next/link';
import { elicitIconLetter, elicitWordmark } from '@/components/site/brand-marks';
import { cn } from '@/lib/utils';

/**
 * The Elicit.js icon: the open E of the wordmark on the brand blue. Drawn from
 * tokens, so it follows the palette in styles/brand.css. The shape comes from
 * brand/build.py; see brand/README.md.
 */
export function ElicitMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 1000 1000" aria-hidden="true" className={cn('size-6 shrink-0', className)}>
      <rect width="1000" height="1000" rx="220" fill="var(--blue-600)" />
      <path d={elicitIconLetter} fill="var(--teal-500)" />
    </svg>
  );
}

/**
 * The Elicit.js wordmark: Raleway outlines in the brand blue, with the open E
 * in teal. Size it by height; the width follows.
 */
export function ElicitWordmark({ className }: { className?: string }) {
  return (
    <svg viewBox={elicitWordmark.viewBox} aria-hidden="true" className={cn('h-[1.375rem] w-auto shrink-0', className)}>
      <path d={elicitWordmark.ink} className="fill-[var(--blue-600)] dark:fill-[var(--blue-300)]" />
      <path d={elicitWordmark.accent} className="fill-[var(--teal-500)] dark:fill-[var(--teal-400)]" />
    </svg>
  );
}

export function SiteBrand({ className, onNavigate }: { className?: string; onNavigate?: () => void }) {
  return (
    <Link
      href="/"
      onClick={onNavigate}
      className={cn(
        'flex items-center rounded-md no-underline outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
        className,
      )}
    >
      <ElicitWordmark />
      <span className="sr-only">Elicit.js</span>
    </Link>
  );
}

/**
 * The lab credit: the Data & Dialogue Lab logo, lifted for dark backgrounds.
 * Wrap it in a link once the lab has a public URL.
 */
export function LabCredit({ className }: { className?: string }) {
  return (
    <div className={cn('group flex items-center justify-between gap-3', className)}>
      <span className="text-[0.68rem] leading-tight font-medium tracking-wide text-faint-foreground uppercase">
        A project of
      </span>
      {/* eslint-disable-next-line @next/next/no-img-element -- static export, no optimiser */}
      <img
        src="/brand/data-dialogue-lab.png"
        alt="Data & Dialogue Lab"
        width={536}
        height={328}
        className="h-auto w-[4.5rem] opacity-90 transition-opacity group-hover:opacity-100 dark:brightness-[1.9] dark:saturate-[0.7]"
      />
    </div>
  );
}

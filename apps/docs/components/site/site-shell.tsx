'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { DocsNav } from '@/components/site/docs-nav';
import { LabCredit, SiteBrand } from '@/components/site/brand';
import { ThemeToggle } from '@/components/site/theme';
import { cn } from '@/lib/utils';

const GITHUB = 'https://github.com/elicitjs/elicitjs';

/** The navbar's sections. `match` says which routes light each one. */
const SECTIONS = [
  { href: '/', label: 'Home', match: (p: string) => p === '/' },
  { href: '/intro', label: 'Docs', match: (p: string) => isDocs(p) && p !== '/start/agents' },
  // The MCP server has no page of its own yet; the coding-agents guide covers it.
  { href: '/start/agents', label: 'MCP', match: (p: string) => p === '/start/agents' },
  { href: '/playground', label: 'Playground', match: (p: string) => p.startsWith('/playground') },
];

/** Every route but the landing page and the playground is a docs page, with the sidebar. */
const isDocs = (p: string) => p !== '/' && !p.startsWith('/playground');

/**
 * The frame around every route: a sticky navbar, then the docs sidebar beside
 * the page. It lives in the root layout, so it stays mounted from page to page.
 *
 * ≥ lg the sidebar is a grid column that is 0 wide off the docs and 16.5rem on
 * them. Moving between the two eases the column open or shut while its nav
 * slides in or out, so the docs never appear in a single frame. Moving between
 * two docs pages changes nothing. < lg the nav opens in a sheet from the navbar.
 */
export function SiteShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || '/';
  const route = pathname === '/' ? '/' : pathname.replace(/\/$/, '');
  const docs = isDocs(route);
  const [open, setOpen] = useState(false);

  // Close the mobile sheet whenever the route changes.
  useEffect(() => setOpen(false), [route]);

  return (
    <>
      <header className="site-header">
        <div className="flex h-full items-center gap-2 px-3 sm:px-5 lg:gap-7 lg:px-6">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Open navigation" className="lg:hidden">
                <Menu className="size-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-[min(20rem,85vw)] gap-0 bg-sidebar p-0 text-sidebar-foreground">
              <SheetTitle className="sr-only">Navigation</SheetTitle>
              <SheetDescription className="sr-only">Site sections and documentation pages</SheetDescription>
              <div className="flex h-14 items-center border-b border-sidebar-border px-5">
                <SiteBrand onNavigate={() => setOpen(false)} />
              </div>
              <ScrollArea className="min-h-0 flex-1">
                <nav aria-label="Site" className="flex flex-col gap-0.5 border-b border-sidebar-border px-3 py-3">
                  {SECTIONS.map((s) => (
                    <Link
                      key={s.href}
                      href={s.href}
                      onClick={() => setOpen(false)}
                      aria-current={s.match(route) ? 'page' : undefined}
                      className={cn(
                        'rounded-md px-2.5 py-1.5 text-sm no-underline',
                        s.match(route) ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground' : 'text-sidebar-foreground',
                      )}
                    >
                      {s.label}
                    </Link>
                  ))}
                </nav>
                <div className="pt-4">
                  <DocsNav active={route} scrollKey="sheet" onNavigate={() => setOpen(false)} />
                </div>
              </ScrollArea>
              <SidebarFooter />
            </SheetContent>
          </Sheet>

          <div className="flex items-center gap-2">
            <SiteBrand />
            <Badge variant="secondary" className="h-[1.15rem] px-1.5 text-[0.65rem]">
              alpha
            </Badge>
          </div>

          <nav aria-label="Site" className="hidden items-center gap-6 lg:flex">
            {SECTIONS.map((s) => (
              <Link
                key={s.href}
                href={s.href}
                aria-current={s.match(route) ? 'page' : undefined}
                data-nav={s.label}
                style={{ '--nav-k': `var(--nav-${s.label.toLowerCase()}, 1)` } as CSSProperties}
                className={cn(
                  'text-sm no-underline transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                  s.match(route) ? 'font-medium text-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {s.label}
              </Link>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-1">
            <Button variant="ghost" size="icon-sm" asChild>
              <a href={GITHUB} aria-label="GitHub repository">
                <GitHubIcon />
              </a>
            </Button>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <div className="site-body" data-docs={docs}>
        {/* Off the docs the column is 0 wide; `inert` keeps its links out of the tab order. */}
        <aside className="site-sidebar" inert={!docs} aria-hidden={!docs}>
          <div className="site-sidebar-inner">
            <ScrollArea className="min-h-0 flex-1">
              <div className="pt-5">
                <DocsNav active={route} scrollKey="sidebar" />
              </div>
            </ScrollArea>
            <SidebarFooter />
          </div>
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </>
  );
}

function SidebarFooter() {
  return (
    <div className="border-t border-sidebar-border px-5 py-3.5">
      <LabCredit />
    </div>
  );
}

function GitHubIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor" className={className ?? 'size-4'}>
      <path d="M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.37-3.87-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.69 5.39-5.25 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}

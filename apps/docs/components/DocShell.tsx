"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { PageToc, type Anchor } from "@/components/site/docs-nav";
import { useCodeRefs } from "@/components/CodeRefs";

type Props = {
  children: ReactNode;
  /** Let `main` fill the width under the navbar, with no page rail. The
   * playground is a full-screen surface with its own panes. */
  chromeless?: boolean;
};

/**
 * The page column of a docs route: the page itself and, from 1440px, an "On this
 * page" rail beside it. The navbar and the sidebar are the site shell's
 * (components/site/site-shell.tsx, in the root layout), so they stay put from
 * page to page.
 */
export function DocShell({ children, chromeless }: Props) {
  const pathname = usePathname() || "/";

  // A page's sections are <Section> elements inside its own MDX tree, so the
  // shell can't know them at render time — it reads them back after mount.
  // ApiReference emits <section id="api"> too, so the API anchor comes along in
  // document order for free.
  const [anchors, setAnchors] = useState<Anchor[]>([]);
  useEffect(() => {
    const nodes = document.querySelectorAll("main section[id]");
    setAnchors(
      Array.from(nodes).map((n) => ({
        id: n.id,
        title:
          n.id === "api"
            ? "API reference"
            : n.querySelector("h2")?.textContent?.trim() || n.id,
      }))
    );
  }, [pathname]);

  const current = useCurrentSection(anchors);

  // Inline code in a section's prose lights the lines it names in that section's code.
  useCodeRefs();

  if (chromeless) {
    return (
      <div className="layout-chromeless">
        <main className="main-chromeless docs-content">{children}</main>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[1480px] justify-center gap-10 px-4 sm:px-6 lg:px-10">
      <main className="docs-content w-full max-w-[1200px] min-w-0 pt-6 pb-24 sm:pt-8 lg:pt-10">
        {children}
      </main>
      <aside className="hidden w-52 shrink-0 min-[1440px]:block">
        <PageToc anchors={anchors} current={current} />
      </aside>
    </div>
  );
}

/** Tracks which page section is under the top of the viewport. */
function useCurrentSection(anchors: Anchor[]) {
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => {
    if (!anchors.length) return;
    const els = anchors
      .map((a) => document.getElementById(a.id))
      .filter((el): el is HTMLElement => !!el);
    const pick = () => {
      const line = window.innerHeight * 0.3;
      let id: string | null = null;
      for (const el of els) {
        if (el.getBoundingClientRect().top <= line) id = el.id;
      }
      setCurrent(id ?? els[0]?.id ?? null);
    };
    pick();
    window.addEventListener("scroll", pick, { passive: true });
    window.addEventListener("resize", pick);
    return () => {
      window.removeEventListener("scroll", pick);
      window.removeEventListener("resize", pick);
    };
  }, [anchors]);
  return current;
}

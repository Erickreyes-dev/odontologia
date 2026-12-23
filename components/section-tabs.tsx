"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { useI18n } from "@/components/i18n/i18n-provider";
import { AJUSTES_URL, findSection, type NavSection } from "@/lib/navigation";
import { cn } from "@/lib/utils";

/** Páginas hermanas del módulo abierto. En páginas internas, como una consulta, no aparece. */
export function SectionTabs({ sections }: { sections: NavSection[] }) {
  const pathname = usePathname() ?? "";
  const { t } = useI18n();
  const activeRef = useRef<HTMLAnchorElement>(null);
  const section = findSection(pathname, sections);
  const isListed = section?.pages.some((page) => page.url === pathname) || pathname === "/contabilidad";

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [pathname]);

  if (!section || !isListed) return null;

  if (section.key === "ajustes") {
    return (
      <Link
        href={AJUSTES_URL}
        prefetch={false}
        className="flex h-9 items-center gap-1 rounded-md pl-1 pr-3 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600"
      >
        <ChevronLeft className="size-4" aria-hidden />
        {t("nav.settings")}
      </Link>
    );
  }

  if (section.pages.length < 2) return null;

  return (
    <nav aria-label={t(section.titleKey)} className="-my-1 min-w-0 overflow-x-auto py-1 [scrollbar-width:thin]">
      <ul className="flex w-max gap-1">
        {section.pages.map((page) => {
          const active = page.url === pathname;
          return (
            <li key={page.url}>
              <Link
                ref={active ? activeRef : undefined}
                href={page.url}
                prefetch={false}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-9 items-center whitespace-nowrap rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-600",
                  active
                    ? "bg-cyan-700/10 text-cyan-800 dark:bg-cyan-300/15 dark:text-cyan-200"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
              >
                {t(page.titleKey)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

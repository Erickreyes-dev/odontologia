import Link from "next/link";
import type { Lang } from "./content";

export function LanguageSwitch({ lang }: { lang: Lang }) {
  return (
    <div className="flex items-center text-sm">
      {(["es", "en"] as const).map((item) => (
        <Link
          key={item}
          href={`/?lang=${item}`}
          hrefLang={item}
          aria-current={lang === item ? "true" : undefined}
          className={`rounded px-1.5 py-1 uppercase ${lang === item ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground"}`}
        >
          {item}
        </Link>
      ))}
    </div>
  );
}

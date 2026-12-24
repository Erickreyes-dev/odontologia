import type { ReactNode } from "react";
import { Words } from "./words";

export const h2 = "text-balance font-[family-name:var(--font-landing)] text-[clamp(2.1rem,5vw,4.4rem)] font-semibold leading-[1.04] tracking-[-0.03em]";

export function Heading({ title, soft, children }: { title: string; soft?: string; children?: ReactNode }) {
  return (
    <div className="mb-10 max-w-4xl sm:mb-16">
      <h2 data-words className={h2}>
        <Words text={title} />
        {soft ? (
          <span className="text-muted-foreground lg:block">
            <Words text={soft} />
          </span>
        ) : null}
      </h2>
      {children}
    </div>
  );
}

import type { ReactNode } from "react";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="font-display text-[2rem] leading-[1.1] font-extrabold tracking-[-0.035em] text-balance text-ink sm:text-[2.375rem]">
          {title}
        </h1>
        {description && <p className="mt-1.5 text-base text-ink-muted">{description}</p>}
      </div>
      {actions}
    </div>
  );
}

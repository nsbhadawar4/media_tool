import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  /** Small line above the title — a count, a path, a greeting. */
  eyebrow?: ReactNode;
  /** Icon shown in a tinted tile before the title. */
  icon?: LucideIcon;
}

export function PageHeader({ title, description, actions, eyebrow, icon: Icon }: PageHeaderProps) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
      {/* The title keeps at least ~26rem; when wide actions would squeeze it, they wrap below instead. */}
      <div className="flex min-w-0 items-center gap-4 sm:min-w-[min(100%,26rem)] sm:flex-1">
        {Icon && (
          <span className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br from-[#8CC6EC] to-[#6BB3E2] text-white sm:flex">
            <Icon className="h-6 w-6" strokeWidth={1.75} />
          </span>
        )}
        <div className="min-w-0">
          {eyebrow && (
            <div className="mb-1 flex items-center gap-2.5 text-xs font-bold uppercase tracking-[0.18em] text-accent-2">
              <span aria-hidden className="h-0.5 w-8 shrink-0 rounded-full bg-[#F59E0B]" />
              {eyebrow}
            </div>
          )}
          <h1 className="brand-title text-[28px] leading-tight text-foreground sm:text-[34px]">
            {title}
          </h1>
          {description && <p className="mt-1.5 max-w-2xl text-sm text-muted sm:text-[15px]">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

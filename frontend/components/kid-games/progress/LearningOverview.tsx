'use client';

import { ArrowRight } from 'lucide-react';
import { PageLink } from '@/components/navigation/PageLink';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { useContentCatalog } from '@/lib/content/useContentCatalog';
import { summarise, useKidProgress, weekStrip } from '@/lib/kid-games/progress';

/**
 * The dashboard's learning summary: three figures in one row, and the way into the classes. Every
 * number is the user's own saved Kid Games progress or the catalog — nothing is estimated.
 */
export function LearningOverview() {
  const progress = useKidProgress();
  const catalog = useContentCatalog();
  const thisWeek = weekStrip(progress).reduce((n, d) => n + Object.values(progress.days[d.key] ?? {}).reduce((sum, v) => sum + (v || 0), 0), 0);
  const overall = summarise(progress);
  const figures = [
    { label: 'Courses', value: catalog.fromServer ? String(catalog.coursesFor().length) : null, hint: 'Open to you' },
    { label: 'Games completed', value: progress.ready ? String(overall.completed) : null, hint: `of ${overall.total}` },
    { label: 'This week', value: progress.ready ? String(thisWeek) : null, hint: thisWeek === 1 ? 'game played' : 'games played' },
  ];

  return (
    <Card className="min-w-0">
      <CardHeader className="flex items-center justify-between gap-3">
        <h2 className="brand-title text-base font-semibold tracking-tight text-foreground">Learning</h2>
        <PageLink
          href="/classes"
          className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-medium text-accent transition hover:underline lg:min-h-8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        >
          Continue learning
          <ArrowRight aria-hidden className="h-3.5 w-3.5" />
        </PageLink>
      </CardHeader>
      <CardBody>
        <dl className="grid grid-cols-3 divide-x divide-border">
          {figures.map((f) => (
            <div key={f.label} className="flex min-w-0 flex-col px-3 first:pl-0 last:pr-0 sm:px-5">
              <dt className="text-xs text-muted">{f.label}</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums tracking-tight text-foreground">{f.value ?? '—'}</dd>
              <dd className="text-xs text-subtle">{f.hint}</dd>
            </div>
          ))}
        </dl>
      </CardBody>
    </Card>
  );
}

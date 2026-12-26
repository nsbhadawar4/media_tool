import Link from 'next/link';
import { ArrowLeft, SearchX } from 'lucide-react';

/** /knowledge/<not there, not published or switched off>: a real 404 with a way back. */
export default function ArticleNotFound() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-20">
      <div className="max-w-md text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-surface text-accent-2">
          <SearchX aria-hidden className="h-6 w-6" />
        </span>
        <h1 className="mt-5 text-2xl font-bold text-foreground">Article not found</h1>
        <p className="mt-2 text-sm text-muted">This article doesn&apos;t exist or isn&apos;t available right now.</p>
        <Link href="/knowledge" className="mk-btn-ghost mt-6 inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-semibold text-foreground">
          <ArrowLeft aria-hidden className="h-4 w-4" />
          Back to the Knowledge Hub
        </Link>
      </div>
    </div>
  );
}

import { Badge } from '@/components/ui/Badge';
import type { KnowledgeStatus } from '@/lib/api/knowledge';

const LABEL: Record<KnowledgeStatus, string> = { draft: 'Draft', published: 'Published', archived: 'Archived' };
const VARIANT = { draft: 'warning', published: 'success', archived: 'default' } as const;

/** An article's status — and "Disabled" beside it when it is switched off. */
export function StatusBadge({ status, isEnabled = true }: { status: KnowledgeStatus; isEnabled?: boolean }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Badge variant={VARIANT[status]}>{LABEL[status]}</Badge>
      {!isEnabled && <Badge variant="default">Disabled</Badge>}
    </span>
  );
}

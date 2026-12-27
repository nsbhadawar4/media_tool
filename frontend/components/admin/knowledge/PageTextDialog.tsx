'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KNOWLEDGE_KEY, knowledgeApi, type KnowledgePageText } from '@/lib/api/knowledge';
import { useToast } from '@/lib/toast/ToastContext';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input, Label, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';

const PAGE_KEY = [...KNOWLEDGE_KEY, 'page'];

/** The heading and introduction at the top of the public Knowledge Hub page. */
export function PageTextDialog({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const page = useQuery({ queryKey: PAGE_KEY, queryFn: async ({ signal }) => (await knowledgeApi.page(signal)).data, enabled: isOpen });
  return (
    <Modal isOpen={isOpen} onClose={onClose} size="lg" title="Knowledge Hub page text">
      <div className="px-6 pb-6">
        {page.data ? <PageTextForm saved={page.data} onClose={onClose} /> : page.isError ? <ErrorState error={page.error} onRetry={() => void page.refetch()} subject="the page text" /> : <Skeleton className="h-56 w-full rounded-xl" />}
      </div>
    </Modal>
  );
}

function PageTextForm({ saved, onClose }: { saved: KnowledgePageText; onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [text, setText] = useState(saved);
  const save = useMutation({
    mutationFn: () => knowledgeApi.updatePage({ heading: text.heading.trim(), intro: text.intro.trim() }),
    onSuccess: (res) => {
      queryClient.setQueryData(PAGE_KEY, res.data);
      toast.success(res.message ?? 'Page text saved');
      onClose();
    },
    onError: (err) => toast.error(err instanceof Error && err.message ? err.message : 'Something went wrong'),
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <p className="text-sm text-muted">Shown at the top of the public page. A category shows its own name and description instead. Leave a field empty to go back to the original text.</p>
      <div>
        <Label htmlFor="kp-heading">Main heading</Label>
        <Input id="kp-heading" value={text.heading} maxLength={120} onChange={(e) => setText({ ...text, heading: e.target.value })} />
      </div>
      <div>
        <Label htmlFor="kp-intro">Introduction</Label>
        <Textarea id="kp-intro" rows={4} value={text.intro} maxLength={400} onChange={(e) => setText({ ...text, intro: e.target.value })} />
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" size="sm" className="h-10 px-5 text-sm" isLoading={save.isPending}>
          Save
        </Button>
      </div>
    </form>
  );
}

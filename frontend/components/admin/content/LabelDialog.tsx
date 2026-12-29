'use client';

import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { adminContentApi, type AdminContentItem } from '@/lib/api/adminContent';
import { useToast } from '@/lib/toast/ToastContext';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Field, fieldClass, fieldErrors } from './ContentFormDialog';

const NAV_LABEL_MAX = 24;

/** Edit a nav link's label, or a dashboard block's title and note. */
export function LabelDialog({ item, isNav, onClose, onSaved }: { item: AdminContentItem | null; isNav: boolean; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  if (item && loadedFor !== item.id) {
    setLoadedFor(item.id);
    setTitle(item.title);
    setDescription(item.description);
    setErrors({});
  }
  const save = useMutation({
    mutationFn: () => adminContentApi.update(item!.id, { title: title.trim(), description: description.trim() }),
    onSuccess: (res) => {
      toast.success(`Saved “${res.data.title}”`);
      onSaved();
      onClose();
    },
    onError: (err: Error) => {
      setErrors(fieldErrors(err));
      toast.error(err.message);
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const label = title.trim();
    if (!label) return setErrors({ title: isNav ? 'Enter a label' : 'Enter a title' });
    if (isNav && label.length > NAV_LABEL_MAX) return setErrors({ title: `Keep it to ${NAV_LABEL_MAX} characters` });
    save.mutate();
  };
  return (
    <Modal isOpen={item !== null} onClose={() => !save.isPending && onClose()} title={isNav ? `Edit “${item?.title ?? ''}” link` : `Edit “${item?.title ?? ''}” section`}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field id="sb-title" label={isNav ? 'Label' : 'Title'} hint={isNav ? `What the header shows (max ${NAV_LABEL_MAX}). Where it goes is fixed by the app.` : 'Shown here in the admin panel.'} error={errors.title}>
          <input id="sb-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={isNav ? NAV_LABEL_MAX : 120} className={fieldClass} autoFocus />
        </Field>
        <Field id="sb-description" label="Note" hint="For administrators: what this is for." error={errors.description}>
          <textarea id="sb-description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} rows={3} className={fieldClass} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button type="submit" isLoading={save.isPending}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}

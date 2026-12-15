'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ChevronDown, CircleAlert, CircleCheck, LoaderCircle, Send } from 'lucide-react';
import { api, ApiError } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/AuthContext';

/** Keep in step with ENQUIRY_TOPICS in backend/src/validators/enquiryValidators.ts. */
const TOPICS = ['General question', 'My account', 'Files and storage', 'Courses and games', 'Something isn’t working', 'Feedback'] as const;
const MESSAGE_MAX = 2000;
const FIELDS = ['name', 'email', 'topic', 'message'] as const;

type Field = (typeof FIELDS)[number];
type Errors = Partial<Record<Field, string>>;

function validate(values: Record<Field, string>): Errors {
  const errors: Errors = {};
  if (values.name.trim().length < 2) errors.name = 'Please enter your name';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) errors.email = 'Please enter a valid email address';
  if (!values.topic) errors.topic = 'Please choose a topic';
  if (values.message.trim().length < 10) errors.message = 'Please write at least 10 characters';
  return errors;
}

/** The API's per-field messages (a 400), for anything the checks above let through. */
function serverErrors(err: unknown): Errors {
  const errors: Errors = {};
  if (err instanceof ApiError && err.status === 400 && Array.isArray(err.details)) {
    for (const { path, message } of err.details as { path: string; message: string }[]) {
      if ((FIELDS as readonly string[]).includes(path)) errors[path as Field] ??= message;
    }
  }
  return errors;
}

function FieldRow({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-bold text-[#111417]">{label}</label>
        {hint && <span className="text-sm tabular-nums text-[#555b60]">{hint}</span>}
      </div>
      {children}
      {error && <p id={`${id}-error`} className="mt-1.5 text-sm font-medium text-[#c52f35]">{error}</p>}
    </div>
  );
}

/** The Contact page's enquiry form. The message is emailed to support; a signed-in person's name and email are filled in. */
export function EnquiryForm() {
  const { user } = useAuth();
  const [typed, setTyped] = useState<Partial<Record<Field, string>>>({});
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [sentTo, setSentTo] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const done = useRef<HTMLDivElement>(null);

  // What was typed wins over the account's details, which can arrive after the first keystroke.
  const values: Record<Field, string> = {
    name: typed.name ?? user?.name ?? '',
    email: typed.email ?? user?.email ?? '',
    topic: typed.topic ?? '',
    message: typed.message ?? '',
  };

  useEffect(() => {
    if (status === 'sent') done.current?.focus();
  }, [status]);

  const showErrors = (found: Errors) => {
    setErrors(found);
    const first = FIELDS.find((f) => found[f]);
    if (first) form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (status === 'sending') return;
    const website = String(new FormData(event.currentTarget).get('website') ?? '');
    setFailure(null);
    const found = validate(values);
    showErrors(found);
    if (Object.keys(found).length > 0) return;

    setStatus('sending');
    try {
      await api.post('/api/enquiries', { ...values, website });
      setSentTo(values.email.trim());
      setTyped({});
      setStatus('sent');
    } catch (err) {
      setStatus('idle');
      const fields = serverErrors(err);
      if (Object.keys(fields).length > 0) showErrors(fields);
      else setFailure(err instanceof ApiError && err.status > 0 ? err.message : 'We couldn’t reach the server. Check your connection and try again.');
    }
  };

  const bind = (field: Field) => ({
    id: `enquiry-${field}`,
    name: field,
    value: values[field],
    onChange: (e: { target: { value: string } }) => {
      setTyped((t) => ({ ...t, [field]: e.target.value }));
      setErrors((x) => ({ ...x, [field]: undefined }));
    },
    'aria-required': true,
    'aria-invalid': Boolean(errors[field]),
    'aria-describedby': errors[field] ? `enquiry-${field}-error` : undefined,
    className: 'ct-field',
  });

  if (status === 'sent') {
    return (
      <div ref={done} tabIndex={-1} role="status" className="ct-card flex flex-col items-center justify-center rounded-3xl px-6 py-16 text-center outline-none">
        <CircleCheck aria-hidden className="h-14 w-14 text-[#266569]" strokeWidth={1.6} />
        <h3 className="mt-5 text-2xl font-bold text-[#111417]">Message sent</h3>
        <p className="mt-2 max-w-sm text-[15px] leading-relaxed text-[#555b60] [overflow-wrap:anywhere]">Thank you. We’ll reply to {sentTo}.</p>
        <button type="button" onClick={() => setStatus('idle')} className="ct-btn mt-7 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-8 text-[15px] font-bold">
          <Send aria-hidden className="h-4 w-4" />
          Send another message
        </button>
      </div>
    );
  }

  return (
    <form ref={form} onSubmit={submit} noValidate aria-label="Enquiry" className="ct-card space-y-5 rounded-3xl p-5 sm:p-8">
      <div className="grid gap-5 sm:grid-cols-2">
        <FieldRow id="enquiry-name" label="Your name" error={errors.name}>
          <input {...bind('name')} type="text" autoComplete="name" maxLength={80} />
        </FieldRow>
        <FieldRow id="enquiry-email" label="Email address" error={errors.email}>
          <input {...bind('email')} type="email" autoComplete="email" maxLength={254} placeholder="you@example.com" />
        </FieldRow>
      </div>
      <FieldRow id="enquiry-topic" label="What is it about?" error={errors.topic}>
        <div className="relative">
          <select {...bind('topic')} className="ct-field appearance-none pr-11">
            <option value="" disabled>Choose a topic</option>
            {TOPICS.map((topic) => <option key={topic} value={topic}>{topic}</option>)}
          </select>
          <ChevronDown aria-hidden className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#555b60]" />
        </div>
      </FieldRow>
      <FieldRow id="enquiry-message" label="Your message" error={errors.message} hint={`${values.message.length}/${MESSAGE_MAX}`}>
        <textarea {...bind('message')} rows={6} maxLength={MESSAGE_MAX} placeholder="How can we help?" className="ct-field resize-y" />
      </FieldRow>
      {/* Hidden from people; bots fill it in and are ignored by the server. */}
      <div aria-hidden className="sr-only">
        <label>Website <input type="text" name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      {failure && (
        <p role="alert" className="flex items-start gap-2.5 rounded-xl bg-[#fdecec] px-4 py-3 text-[15px] text-[#a3262b]">
          <CircleAlert aria-hidden className="mt-0.5 h-5 w-5 shrink-0" /> {failure}
        </p>
      )}
      <button type="submit" aria-disabled={status === 'sending'} className="ct-btn inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-8 text-[15px] font-bold sm:w-auto">
        {status === 'sending' ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" /> : <Send aria-hidden className="h-4 w-4" />}
        {status === 'sending' ? 'Sending…' : 'Send enquiry'}
      </button>
    </form>
  );
}

import { redirect } from 'next/navigation';
import { billPath } from '@/lib/calculations/paths';

/** A bill's address before Uploaded Bills had its own page: links saved then still work. */
export default async function OldBillPage({ params }: { params: Promise<{ id: string }> }) {
  redirect(billPath((await params).id));
}

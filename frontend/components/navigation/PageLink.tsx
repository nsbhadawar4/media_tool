'use client';

import type { ComponentProps } from 'react';
import Link from 'next/link';
import { usePageAccess } from '@/lib/navigation/usePageAccess';

/** A link to a page of the user app; not rendered while that page is hidden (Admin → Manage Pages). */
export function PageLink({ href, ...props }: Omit<ComponentProps<typeof Link>, 'href'> & { href: string }) {
  return usePageAccess().isOpen(href) ? <Link href={href} {...props} /> : null;
}

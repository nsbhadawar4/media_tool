import { z } from 'zod';

export const pageKeyParamSchema = z.object({ pageKey: z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/, 'Not found') });
/** Visibility only: anything else about a page is fixed by the app. */
export const setPageEnabledSchema = z.object({ enabled: z.boolean() }).strict();

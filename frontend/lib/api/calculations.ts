import { API_BASE_URL, ApiError, api } from './client';

/** Amounts are whole numbers of the currency's smallest unit (paise); show them with formatMoney. */
export type CalculationStatus = 'draft' | 'processing' | 'needs_review' | 'completed' | 'archived';
export type CalculationView = 'all' | 'draft' | 'completed' | 'archived' | 'trash';
export type CalculationPeriod = 'all' | 'week' | '1m' | '2m' | '6m' | '1y';

export interface CalculationItem {
  id: string;
  name: string;
  /** As text, so "1.5" stays exact. Null: not known. */
  quantity: string | null;
  unit: string;
  unitPriceMinor: number | null;
  totalMinor: number | null;
  state: 'ok' | 'check' | 'missing';
  unclear: Array<'name' | 'quantity' | 'price'>;
  /** Its number was written over or changed by hand on the bill. */
  corrected: boolean;
  /** The user has corrected or confirmed it. */
  checked: boolean;
  source: 'scan' | 'manual';
  billText: string;
  billAmountMinor: number | null;
}

export interface CalculationSummary {
  id: string;
  title: string;
  /** Empty: not given. The buyer is needed to save the list. */
  buyerName: string;
  sellerName: string;
  status: CalculationStatus;
  currency: string;
  itemCount: number;
  /** Null while the bill is being read. */
  grandTotalMinor: number | null;
  /** `version` changes when the photo is replaced. */
  file: { kind: 'image' | 'pdf'; version: string } | null;
  trashedAt: string | null;
  /** When the user last changed its contents. Null: never. */
  editedAt: string | null;
  /** When it was uploaded (or started by hand). */
  createdAt: string;
  updatedAt: string;
}

export interface Calculation extends CalculationSummary {
  items: CalculationItem[];
  deletedItems: CalculationItem[];
  discountMinor: number;
  extraChargesMinor: number;
  receiptTotalMinor: number | null;
  totals: {
    subtotalMinor: number;
    grandTotalMinor: number;
    discountTooBig: boolean;
    missing: number;
    toCheck: number;
    receipt: 'match' | 'mismatch' | 'incomplete' | null;
  } | null;
  processing: { step: 'received' | 'reading' | 'checking' | 'done' | 'failed'; error: 'unreadable' | 'busy' | 'failed' | 'unavailable' | null } | null;
}

/** As typed: the server reads the numbers and works out every total. */
export interface ItemInput {
  name: string;
  quantity: string;
  unit: string;
  price: string;
}

export interface DetailsInput {
  title?: string;
  buyerName?: string;
  sellerName?: string;
  discount?: string;
  extraCharges?: string;
  receiptTotal?: string | null;
}

export const CALCULATIONS_KEY = ['calculations'] as const;
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const at = (id: string, path = '') => `/api/calculations/${id}${path}`;
const billForm = (file: File) => {
  const form = new FormData();
  form.append('tz', timeZone());
  form.append('bill', file);
  return form;
};

export const calculationsApi = {
  list: (params: { view?: CalculationView; period?: CalculationPeriod; search?: string; page?: number; limit?: number }, signal?: AbortSignal) =>
    api.get<CalculationSummary[]>('/api/calculations', { ...params, tz: timeZone() }, signal),
  get: (id: string, signal?: AbortSignal) => api.get<Calculation>(at(id), undefined, signal),
  create: () => api.post<Calculation>('/api/calculations', { tz: timeZone() }),
  scan: (file: File) => api.postForm<Calculation>('/api/calculations/scan', billForm(file)),
  attachBill: (id: string, file: File) => api.postForm<Calculation>(at(id, '/bill'), billForm(file)),
  readAgain: (id: string) => api.post<Calculation>(at(id, '/process')),
  update: (id: string, input: DetailsInput) => api.patch<Calculation>(at(id), input),
  complete: (id: string, confirm: boolean) => api.post<Calculation>(at(id, '/complete'), { confirm }),
  duplicate: (id: string) => api.post<Calculation>(at(id, '/duplicate')),
  archive: (id: string) => api.post<Calculation>(at(id, '/archive')),
  unarchive: (id: string) => api.post<Calculation>(at(id, '/unarchive')),
  trash: (id: string) => api.delete<Calculation>(at(id)),
  restore: (id: string) => api.post<Calculation>(at(id, '/restore')),
  deleteForever: (id: string) => api.delete<null>(at(id, '/permanent')),
  addItem: (id: string, input: ItemInput) => api.post<Calculation>(at(id, '/items'), input),
  /** Saving an item, with changes or none, also means "I have checked it". */
  updateItem: (id: string, itemId: string, input: Partial<ItemInput>) => api.patch<Calculation>(at(id, `/items/${itemId}`), input),
  deleteItem: (id: string, itemId: string) => api.delete<Calculation>(at(id, `/items/${itemId}`)),
  restoreItem: (id: string, itemId: string) => api.post<Calculation>(at(id, `/items/${itemId}/restore`)),
  deleteItemForever: (id: string, itemId: string) => api.delete<Calculation>(at(id, `/items/${itemId}/permanent`)),
  /** The bill, fetched with the session: it has no address anyone else could open. */
  file: async (id: string, signal?: AbortSignal): Promise<Blob> => {
    const response = await fetch(`${API_BASE_URL}${at(id, '/file')}`, { credentials: 'include', signal });
    if (!response.ok) throw new ApiError('The photo of this bill could not be loaded.', response.status);
    return response.blob();
  },
  stats: (signal?: AbortSignal) => api.get<{ total: number; completed: number; thisWeek: number; billsRead: number; billsFailed: number }>('/api/admin/calculations/stats', undefined, signal),
};

/** Smart Calculation's pages. All of them are below the one page switched in Admin → Manage Pages. */
export const UPLOAD_PATH = '/calculations';
export const BILLS_PATH = '/calculations/bills';
export const SAVED_PATH = '/calculations/saved';
export const DELETED_PATH = '/calculations/trash';

/** A bill opens to look at; changing it takes the Edit button, here or on its own page. */
export const billPath = (id: string, edit = false) => `${BILLS_PATH}/${id}${edit ? '?edit=1' : ''}`;

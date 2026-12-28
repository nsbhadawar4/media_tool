import type { UserRole } from '../models/User';
import type { Audience } from '../utils/audience';

declare global {
  namespace Express {
    interface Request {
      /** Set by requireAuth. Ownership checks read this and never a client-supplied id. */
      user?: {
        id: string;
        email: string;
        name: string;
        role: UserRole;
        /** From the stored age, read with the account on every request; null when none is stored. */
        audience: Audience | null;
      };
      /** The session token behind req.user, as verified by requireAuth. Never sent to clients. */
      authSession?: {
        /** Absent for tokens issued before session ids existed. */
        id?: string;
        expiresAt: Date;
        persistent: boolean;
      };
    }
  }
}

export {};

import type { IFolder } from '../models/Folder';
import type { IMedia } from '../models/Media';
import { serializeMedia } from './mediaUrls';

/**
 * A folder as the app reads it. `cover` is the photo its card shows (services/folderCovers), sent with
 * its signed links (viewUrl, thumbnailUrl), which are minted per response and never stored.
 */
export function serializeFolder(folder: IFolder, adminId: string, cover: IMedia | undefined) {
  return {
    ...(folder.toObject({ virtuals: false }) as Record<string, unknown>),
    coverImage: cover ? serializeMedia(cover, adminId) : null,
  };
}

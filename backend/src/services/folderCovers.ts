import { Types } from 'mongoose';
import { Folder, type IFolder } from '../models/Folder';
import { Media, type IMedia } from '../models/Media';

/** The first photo uploaded into each of these folders (not their subfolders), by folder id. */
async function firstImages(ownerId: Types.ObjectId, folderIds: Types.ObjectId[]): Promise<Map<string, IMedia>> {
  if (folderIds.length === 0) return new Map();
  const first = await Media.aggregate<{ _id: Types.ObjectId; media: Types.ObjectId }>([
    { $match: { ownerId, folderId: { $in: folderIds }, isDeleted: false, fileType: 'image' } },
    { $sort: { createdAt: 1, _id: 1 } },
    { $group: { _id: '$folderId', media: { $first: '$_id' } } },
  ]);
  const media = await Media.find({ _id: { $in: first.map((f) => f.media) }, ownerId });
  return new Map(media.map((m) => [String(m.folderId), m]));
}

/**
 * The photo each folder's card shows, by folder id. `folders` must have `coverImage` populated.
 *
 * The stored cover counts only while that photo is still in the folder: one that was moved away or put in
 * Trash gives way to the folder's first photo, and in a folder without photos of its own, to the first
 * one in its nearest subfolder. Worked out on reading, so no way of removing a photo has to remember it,
 * and a cover restored from Trash is back by itself. No entry: nothing to show, a plain folder.
 */
export async function folderCovers(ownerId: string, folders: readonly IFolder[]): Promise<Map<string, IMedia>> {
  const owner = new Types.ObjectId(ownerId);
  const covers = new Map<string, IMedia>();
  for (const folder of folders) {
    const cover = folder.coverImage as unknown as IMedia | null;
    if (cover && 'mimeType' in cover && !cover.isDeleted && String(cover.folderId) === String(folder._id)) covers.set(String(folder._id), cover);
  }

  const without = () => folders.filter((f) => !covers.has(String(f._id))).map((f) => f._id as Types.ObjectId);
  for (const [id, media] of await firstImages(owner, without())) covers.set(id, media);

  const empty = without();
  if (empty.length === 0) return covers;
  const inside = await Folder.find({ ownerId: owner, path: { $in: empty }, isDeleted: false }, { path: 1 }).sort({ createdAt: 1, _id: 1 }).lean<{ _id: Types.ObjectId; path: Types.ObjectId[] }[]>();
  const images = await firstImages(owner, inside.map((f) => f._id));
  // Shallowest first, so a folder takes the photo nearest to it.
  for (const sub of inside.sort((a, b) => a.path.length - b.path.length)) {
    const image = images.get(String(sub._id));
    if (!image) continue;
    for (const ancestor of sub.path) if (empty.some((id) => id.equals(ancestor)) && !covers.has(String(ancestor))) covers.set(String(ancestor), image);
  }
  return covers;
}

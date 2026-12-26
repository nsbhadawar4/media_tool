import type { ImageSuggestion, KnowledgePicture } from '@/lib/api/knowledge';

/** An article's pictures: up to four, cover first, none twice. Without React; unit-tested. */
export const MAX_PICTURES = 4;

/** What makes two pictures the same one: the page they came from, or for an upload its address. */
export const pictureKey = (p: KnowledgePicture) => p.credit?.sourceUrl || p.url;
export const suggestionKey = (s: ImageSuggestion) => s.sourceUrl || s.imageUrl;

/** Adds a picture at the end — unless it is there already or there are four. */
export function addPicture(list: KnowledgePicture[], picture: KnowledgePicture): KnowledgePicture[] {
  if (list.length >= MAX_PICTURES || list.some((p) => pictureKey(p) === pictureKey(picture) || p.url === picture.url)) return list;
  return [...list, picture];
}

export const removePicture = (list: KnowledgePicture[], key: string) => list.filter((p) => pictureKey(p) !== key);

/** Puts one first; the others keep their order. */
export function makeCover(list: KnowledgePicture[], key: string): KnowledgePicture[] {
  const cover = list.find((p) => pictureKey(p) === key);
  return cover ? [cover, ...list.filter((p) => p !== cover)] : list;
}

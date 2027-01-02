import { useCallback, useMemo, useState } from 'react';
import type { Media } from '@/types/api';

/**
 * Drives the fullscreen preview modals for a grid of media. Image next/prev navigation
 * cycles only through the images in the current list (matching how a photo viewer
 * behaves), while video/document previews are always single-item.
 */
export function useMediaViewer(media: Media[]) {
  const [activeId, setActiveId] = useState<string | null>(null);
  /** Counts steps taken, never wrapping: it tells the viewer which way to slide, also from the last image to the first. */
  const [imageStep, setImageStep] = useState(0);

  const images = useMemo(() => media.filter((m) => m.fileType === 'image'), [media]);
  const activeMedia = useMemo(() => media.find((m) => m.id === activeId) ?? null, [media, activeId]);
  const activeImageIndex = activeMedia ? images.findIndex((m) => m.id === activeMedia.id) : -1;

  const openAt = useCallback((id: string) => setActiveId(id), []);
  const close = useCallback(() => setActiveId(null), []);

  const goNextImage = useCallback(() => {
    if (images.length === 0 || activeImageIndex === -1) return;
    const next = images[(activeImageIndex + 1) % images.length];
    if (!next) return;
    setActiveId(next.id);
    setImageStep((step) => step + 1);
  }, [images, activeImageIndex]);

  const goPrevImage = useCallback(() => {
    if (images.length === 0 || activeImageIndex === -1) return;
    const prev = images[(activeImageIndex - 1 + images.length) % images.length];
    if (!prev) return;
    setActiveId(prev.id);
    setImageStep((step) => step - 1);
  }, [images, activeImageIndex]);

  return {
    activeMedia,
    openAt,
    close,
    goNextImage,
    goPrevImage,
    imageIndex: activeImageIndex,
    images,
    imageStep,
  };
}

export type MediaViewerState = ReturnType<typeof useMediaViewer>;

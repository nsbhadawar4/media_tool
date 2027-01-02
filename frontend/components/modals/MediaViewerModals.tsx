'use client';

import type { MediaViewerState } from '@/hooks/useMediaViewer';
import { ImageViewerModal } from './ImageViewerModal';
import { VideoPlayerModal } from './VideoPlayerModal';
import { DocumentViewerModal } from './DocumentViewerModal';

/** Renders whichever preview modal fits the currently active media item, or nothing. */
export function MediaViewerModals({ viewer }: { viewer: MediaViewerState }) {
  const {
    activeMedia,
    close,
    goNextImage,
    goPrevImage,
    imageIndex,
    images,
    imageStep,
  } = viewer;

  if (!activeMedia) return null;

  if (activeMedia.fileType === 'image') {
    // No key: the viewer stays open while its images slide.
    return (
      <ImageViewerModal
        images={images}
        index={imageIndex}
        step={imageStep}
        onClose={close}
        onNext={goNextImage}
        onPrev={goPrevImage}
      />
    );
  }

  if (activeMedia.fileType === 'video') {
    return <VideoPlayerModal key={activeMedia.id} media={activeMedia} onClose={close} />;
  }

  return <DocumentViewerModal key={activeMedia.id} media={activeMedia} onClose={close} />;
}

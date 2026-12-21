/** PhotoViewer — 커플 사진 크게 보기(틀은 AlbumViewer). 내가 올린 사진만 지울 수 있다. */
import { useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import type { CouplePhoto } from '@/services/couplePhotoService';
import { AlbumViewer } from './AlbumViewer';

export interface PhotoViewerProps {
  /** 보여 줄 사진 — null 이면 닫힘 */
  photo: CouplePhoto | null;
  /** 지우기 버튼을 보일까(내가 올린 사진) */
  canDelete: boolean;
  /** 지우는 중 */
  deleting: boolean;
  onClose: () => void;
  onDelete: (photo: CouplePhoto) => void;
}

export function PhotoViewer({ photo, canDelete, deleting, onClose, onDelete }: PhotoViewerProps) {
  const { width, height } = useWindowDimensions();
  return (
    <AlbumViewer
      itemKey={photo?.id ?? null}
      caption={photo?.takenOn.replace(/-/g, '. ') ?? ''}
      canDelete={canDelete}
      deleting={deleting}
      onClose={onClose}
      onDelete={() => { if (photo) onDelete(photo); }}
    >
      {photo?.url && (
        <Image
          source={{ uri: photo.url, cacheKey: photo.storagePath }}
          style={{ flex: 1, width: Math.min(width, 900), maxHeight: height * 0.78 }}
          contentFit="contain"
          accessibilityIgnoresInvertColors
        />
      )}
    </AlbumViewer>
  );
}

/**
 * 사진 올리기 — 폰(Hermes)에는 전역 crypto 가 없다. 그 환경에서도 파일 올리기까지 가는지 본다.
 * (12-23: 전역 crypto.randomUUID 를 써서 시험·웹에서는 되고 폰에서는 늘 실패했다)
 */
const mockUpload = jest.fn();

jest.mock('expo-crypto', () => ({ randomUUID: () => 'photo-1' }));
jest.mock('expo-image-manipulator', () => ({
  manipulateAsync: jest.fn(async () => ({ uri: 'file:///small.jpg' })),
  SaveFormat: { JPEG: 'jpeg' },
}));
jest.mock('@/lib/supabase', () => ({
  getCurrentUserId: jest.fn(async () => 'user-1'),
  supabase: { storage: { from: () => ({ upload: mockUpload }) } },
}));
jest.mock('@/services/space/_internals', () => ({ supa: { from: jest.fn() } }));

import { uploadPhoto } from '@/services/couplePhotoService';

it('전역 crypto 가 없어도 공간 폴더 아래로 올린다', async () => {
  const savedCrypto = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  const savedFetch = globalThis.fetch;
  Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
  globalThis.fetch = jest.fn(async () => ({ arrayBuffer: async () => new ArrayBuffer(4) })) as never;
  // 올리기에서 멈춰 세운다 — 그 뒤(기록)는 이 시험의 관심사가 아니다
  mockUpload.mockResolvedValue({ error: new Error('stop') });
  try {
    await expect(uploadPhoto('space-1', { uri: 'ph://1', width: 10, height: 10, exif: null })).rejects.toThrow('stop');
    expect(mockUpload.mock.calls[0][0]).toMatch(/^space-1\/photos\/.+\.jpg$/);
  } finally {
    if (savedCrypto) Object.defineProperty(globalThis, 'crypto', savedCrypto);
    globalThis.fetch = savedFetch;
  }
});

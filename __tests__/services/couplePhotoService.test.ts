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

import { manipulateAsync } from 'expo-image-manipulator';
import { supa } from '@/services/space/_internals';
import { isPhotoUnreadableError, setPhotoCaption, uploadPhoto } from '@/services/couplePhotoService';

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

it('인터넷이 끊겨 실패하면 어느 단계였는지 적는다 — 원래 글(Network request failed)은 Sentry 가 걸러 버린다', async () => {
  const savedFetch = globalThis.fetch;
  globalThis.fetch = jest.fn(async () => ({ arrayBuffer: async () => new ArrayBuffer(4) })) as never;
  mockUpload.mockResolvedValue({ error: new Error('Network request failed') });
  try {
    await expect(uploadPhoto('space-1', { uri: 'ph://1', width: 10, height: 10, exif: null })).rejects.toThrow(/^photo upload: no response$/);
  } finally {
    globalThis.fetch = savedFetch;
  }
});

it('사진 줄이기가 영영 안 끝나면 60초 뒤 실패로 돌린다', async () => {
  jest.useFakeTimers();
  jest.mocked(manipulateAsync).mockReturnValueOnce(new Promise(() => {}));
  try {
    const result = expect(uploadPhoto('space-1', { uri: 'ph://1', width: 10, height: 10, exif: null })).rejects.toThrow('photo prepare: timed out');
    await jest.advanceTimersByTimeAsync(60_000);
    await result;
  } finally {
    jest.useRealTimers();
  }
});

it('사진을 읽지 못한 실패와 통신 실패를 가른다 — 권할 행동이 다르다', () => {
  expect(isPhotoUnreadableError(new Error('photo prepare: timed out'))).toBe(true);
  expect(isPhotoUnreadableError(new Error('photo read: no file'))).toBe(true);
  expect(isPhotoUnreadableError(new Error('photo upload: no response'))).toBe(false);
  expect(isPhotoUnreadableError(new Error('photo record: denied'))).toBe(false);
});

describe('메모', () => {
  const update = jest.fn();
  /** 고친 줄 수를 정해 둔 가짜 표 */
  const table = (rows: { id: string }[]) => {
    update.mockReturnValue({ eq: () => ({ select: async () => ({ data: rows, error: null }) }) });
    jest.mocked(supa.from).mockReturnValue({ update } as never);
  };

  it('앞뒤 빈칸을 떼고, 비우면 지운다', async () => {
    table([{ id: 'p1' }]);
    await expect(setPhotoCaption('p1', '  첫눈 ')).resolves.toBe('첫눈');
    await expect(setPhotoCaption('p1', '   ')).resolves.toBeNull();
    expect(update.mock.calls).toEqual([[{ caption: '첫눈' }], [{ caption: null }]]);
  });

  it('남의 사진이라 한 줄도 안 바뀌면 실패로 알린다', async () => {
    table([]);
    await expect(setPhotoCaption('p2', '첫눈')).rejects.toThrow();
  });
});

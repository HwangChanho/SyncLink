/**
 * currentCouple — 상대가 여럿일 때 «지금 보고 있는 상대»에 관한 작은 상태(097).
 *
 * 일정 서비스·일정 스토어가 읽고 coupleStore 가 쓴다. coupleStore 가 그 둘을 불러오므로,
 * 여기에 따로 두지 않으면 서로가 서로를 불러온다.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = '@uriharu/current-couple';

/** 지금 보고 있지 않은 다른 상대와의 공간들. 내용이 같으면 같은 객체를 지킨다(바뀌었는지 === 로 본다) */
let hidden: ReadonlySet<string> = new Set();

/** 화면에 섞이면 안 되는 공간 id. 읽는 사이 바뀌었는지도 이 값을 견줘 안다 */
export const hiddenSpaces = (): ReadonlySet<string> => hidden;

/** @param ids - 다른 상대와의 공간들 */
export function setHiddenSpaces(ids: string[]): void {
  if (ids.length === hidden.size && ids.every((id) => hidden.has(id))) return;
  hidden = new Set(ids);
}

/** 이 휴대폰에서 고른 상대의 공간 id(고른 적 없거나 상대가 하나면 null) */
export const readCurrentSpace = (): Promise<string | null> => AsyncStorage.getItem(KEY);

/** 고른 상대를 기기에 남긴다. null = 지운다 */
export const saveCurrentSpace = (id: string | null): Promise<void> =>
  id ? AsyncStorage.setItem(KEY, id) : AsyncStorage.removeItem(KEY);

/**
 * Event service — CRUD operations on the `events` table.
 *
 * Responsibilities:
 *  - Fetch events in a date range (own + shared via event_shares)
 *  - Fetch a single event by ID
 *  - Create, update, and delete events
 *
 * RLS guarantees:
 *  - Users can INSERT only their own events
 *  - 커플 공간에 공유된 일정은 둘 다 UPDATE/DELETE(088). 그 밖에는 넣은 사람만
 *  - Users can SELECT events shared to their spaces via event_shares
 *
 * Related services:
 *  - eventShareService.ts  — share/unshare an event to a space
 *  - eventRealtimeService.ts — Supabase Realtime subscription
 *
 * NOTE: Uses `supabase as any` workaround for supabase-js v2 Relationships
 * type limitation — same pattern as spaceService.ts.
 */

import { supabase, getCurrentUserId } from '@/lib/supabase';
import { logError } from '@/lib/errorLogger';
import { getMemberColor } from '@/constants/colors';
import { hiddenSpaces } from '@/lib/currentCouple';
import { shareEventToSpace, unshareEventFromSpace } from '@/services/eventShareService';
import { cancelEventReminders } from '@/services/notificationService';
import { trackFunnel } from '@/services/funnelService';
import { recordPositiveMoment } from '@/services/storeReviewService';
import type {
  Event, EventSummary, CreateEventInput, UpdateEventInput,
  EventRow, DateRange,
} from '@/types';

// Re-export for backward compatibility (canonical source: @/types)
export type { DateRange };

// Workaround: Database type lacks `Relationships` required by supabase-js v2.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const supa = supabase as any;

// ─── Internal helpers ─────────────────────────────────────────────────────────

/** Converts an EventRow to an EventSummary for calendar rendering. */
function toEventSummary(
  row: EventRow,
  isOwn: boolean,
  color: string,
  ownerNickname?: string,
): EventSummary {
  return {
    id:     row.id,
    title:  row.title,
    startAt: new Date(row.start_at),
    endAt:   new Date(row.end_at),
    allDay:  row.all_day,
    color:   row.color ?? color,
    isOwn,
    // Build-94 — 공유 받은 이벤트만 nickname. own 이면 undefined → 캘린더가
    // prefix 표시 안 함.
    ...(ownerNickname && !isOwn ? { ownerNickname } : {}),
    // v1.2.9 — recurrence expansion 메타데이터. eventStore.fetchEvents 가
    // expandRecurrence 호출 시 사용. row 가 repeat 정보 없으면 undefined.
    ...(row.repeat_type && row.repeat_type !== 'none' ? { repeatType: row.repeat_type } : {}),
    ...(Array.isArray(row.repeat_weekdays) && row.repeat_weekdays.length > 0
      ? { repeatWeekdays: row.repeat_weekdays }
      : {}),
    ...(row.repeat_until ? { repeatUntil: new Date(row.repeat_until) } : {}),
  };
}

/** Converts an EventRow + enriched data to a full Event domain object. */
function toEvent(
  row: EventRow,
  sharedSpaceIds: string[],
  ownerNickname: string,
  isOwn: boolean,
): Event {
  return {
    id:           row.id,
    userId:       row.user_id,
    title:        row.title,
    description:  row.description,
    location:     row.location,
    startAt:      new Date(row.start_at),
    endAt:        new Date(row.end_at),
    allDay:       row.all_day,
    repeatType:   row.repeat_type,
    repeatWeekdays: row.repeat_weekdays ?? null,
    repeatUntil:  row.repeat_until ? new Date(row.repeat_until) : null,
    color:        row.color,
    sharedSpaceIds,
    ownerNickname,
    isOwn,
    createdAt:    new Date(row.created_at),
    updatedAt:    new Date(row.updated_at),
  };
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Fetch all events visible to the current user within a date range.
 *
 * Strategy:
 *  1. Fetch the user's own events in range.
 *  2. Get the user's space memberships (to know which shared events to include).
 *  3. Fetch event_shares for those spaces, then fetch the actual events.
 *  4. Merge own + shared, sort by startAt.
 *
 * Color assignment (ADR-014 / IDEA-012):
 *  - Own events: event.color or getMemberColor(0) (golden-angle hue 0)
 *  - Shared events: event owner's space_members.color, fallback getMemberColor(1)
 *
 * @param range - Inclusive start and end dates
 * @returns EventSummary[] sorted by startAt
 */
export async function getEventsInRange(range: DateRange): Promise<EventSummary[]> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('로그인이 필요합니다.');

  const startIso = range.start.toISOString();
  const endIso   = range.end.toISOString();

  // v1.2.9 — 반복 일정은 start_at 이 range 이전이라도 occurrence 가 range
  // 안에 떨어질 수 있어 별도 OR 절로 포함. 단 repeat_until 가 range.start
  // 이전이면 제외 (이미 끝난 반복). 내 일정·공유 일정이 같은 조건을 쓴다 —
  // 공유 쪽에 빠져 있어 상대의 반복 일정은 첫 회만 보였다(12-21).
  const inRange =
    `and(start_at.lte.${endIso},end_at.gte.${startIso}),` +
    `and(repeat_type.neq.none,start_at.lte.${endIso},or(repeat_until.is.null,repeat_until.gte.${startIso}))`;

  // ─── 1. Own events in range ─────────────────────────────────────────────
  const { data: ownRows, error: ownError } = await supa
    .from('events')
    .select('*')
    .eq('user_id', userId)
    .or(inRange)
    .order('start_at') as { data: EventRow[] | null; error: Error | null };

  if (ownError) throw ownError;

  const ownSummaries: EventSummary[] = (ownRows ?? []).map(row =>
    toEventSummary(row, true, getMemberColor(0)),
  );
  const ownEventIds = new Set(ownSummaries.map(e => e.id));

  // ─── 2. Space memberships ──────────────────────────────────────────────
  const { data: myMemberships, error: memberError } = await supa
    .from('space_members')
    .select('space_id, color')
    .eq('user_id', userId) as {
      data: { space_id: string; color: string }[] | null;
      error: Error | null;
    };

  if (memberError) throw memberError;

  const mySpaceIds = (myMemberships ?? []).map(m => m.space_id);
  if (mySpaceIds.length === 0) return ownSummaries;

  // ─── 3. Event IDs shared to my spaces ─────────────────────────────────
  const { data: sharedRefs, error: shareError } = await supa
    .from('event_shares')
    .select('event_id, space_id')
    .in('space_id', mySpaceIds) as {
      data: { event_id: string; space_id: string }[] | null;
      error: Error | null;
    };

  if (shareError) throw shareError;

  // 상대가 여럿이면 지금 보고 있지 않은 상대와의 일정은 뺀다(097) — 상대가 넣은 것도, 내가 그 상대와 보려고 넣은 것도.
  // 아무와도 공유하지 않은 내 일정은 누구를 보고 있든 남는다.
  const hidden = hiddenSpaces();
  const shownIds = new Set((sharedRefs ?? []).filter(r => !hidden.has(r.space_id)).map(r => r.event_id));
  const elsewhere = new Set((sharedRefs ?? []).map(r => r.event_id).filter(id => !shownIds.has(id)));
  const own = ownSummaries.filter(e => !elsewhere.has(e.id));

  // Exclude own events
  const sharedEventIds = [...shownIds].filter(id => !ownEventIds.has(id));

  if (sharedEventIds.length === 0) return own;

  // ─── 4. Fetch shared events within range ──────────────────────────────
  const { data: sharedRows, error: sharedError } = await supa
    .from('events')
    .select('*')
    .in('id', sharedEventIds)
    .or(inRange)
    .order('start_at') as { data: EventRow[] | null; error: Error | null };

  if (sharedError) throw sharedError;

  if (!sharedRows || sharedRows.length === 0) return own;

  // ─── 5. Resolve member colors for event owners ─────────────────────────
  const ownerIds = [...new Set(sharedRows.map(r => r.user_id))];
  const { data: ownerMemberships } = await supa
    .from('space_members')
    .select('user_id, color')
    .in('user_id', ownerIds)
    .in('space_id', mySpaceIds) as {
      data: { user_id: string; color: string }[] | null;
      error: Error | null;
    };

  // user_id → color map (first found membership wins)
  const ownerColorMap = new Map<string, string>();
  for (const m of ownerMemberships ?? []) {
    if (!ownerColorMap.has(m.user_id)) {
      ownerColorMap.set(m.user_id, m.color);
    }
  }

  // Build-94 — owner nickname 도 함께 — 캘린더 셀에 "누가 등록" 표시.
  // 2026-10-13: users 대신 공개 프로필 뷰(migration 077)에서 읽는다.
  const { data: ownerProfiles } = await supa
    .from('member_profiles')
    .select('id, nickname')
    .in('id', ownerIds) as {
      data: { id: string; nickname: string | null }[] | null;
      error: Error | null;
    };
  const ownerNicknameMap = new Map<string, string>();
  for (const u of ownerProfiles ?? []) {
    if (u.nickname) ownerNicknameMap.set(u.id, u.nickname);
  }

  const sharedSummaries: EventSummary[] = sharedRows.map(row =>
    toEventSummary(
      row,
      false,
      ownerColorMap.get(row.user_id) ?? getMemberColor(1),
      ownerNicknameMap.get(row.user_id),
    ),
  );

  // ─── 6. Merge and sort ─────────────────────────────────────────────────
  return [...own, ...sharedSummaries].sort(
    (a, b) => a.startAt.getTime() - b.startAt.getTime(),
  );
}

/**
 * Fetch full event details by ID.
 * Populates sharedSpaceIds and ownerNickname via supplementary queries.
 *
 * @param eventId - UUID of the event
 * @returns Full Event object
 * @throws If event not found or user has no access
 */
export async function getEventById(eventId: string): Promise<Event> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('로그인이 필요합니다.');

  // Fetch event row
  const { data: row, error } = await supa
    .from('events')
    .select('*')
    .eq('id', eventId)
    .single() as { data: EventRow | null; error: Error | null };

  if (error || !row) throw new Error('일정을 찾을 수 없습니다.');

  // Fetch space IDs this event is shared to
  const { data: shares } = await supa
    .from('event_shares')
    .select('space_id')
    .eq('event_id', eventId) as {
      data: { space_id: string }[] | null;
      error: Error | null;
    };

  // Fetch owner's nickname — 2026-10-13: users 대신 공개 프로필 뷰(migration 077)
  const { data: ownerRow } = await supa
    .from('member_profiles')
    .select('nickname')
    .eq('id', row.user_id)
    .single() as { data: { nickname: string } | null; error: Error | null };

  return toEvent(
    row,
    (shares ?? []).map(s => s.space_id),
    ownerRow?.nickname ?? '알 수 없음',
    row.user_id === userId,
  );
}

/**
 * Create a new event. Optionally share it to one or more spaces immediately.
 *
 * After INSERT, fetches the full Event (with sharedSpaceIds and ownerNickname)
 * via getEventById to guarantee a consistent return type.
 *
 * @param input - Event creation payload
 * @returns Newly created Event
 */
export async function createEvent(input: CreateEventInput): Promise<Event> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('로그인이 필요합니다.');

  try {
    // Build-57 — repeat_weekdays 는 migration 024 가 적용된 환경에서만
    // 컬럼이 존재. 적용 안 된 환경에서 항상 INSERT payload 에 포함하면
    // PG 가 unknown column 으로 거부 → "일정을 저장하지 못했습니다"
    // 회귀가 발생한다 (LEAD 보고). custom_weekly 일 때만 키를 추가.
    const insertPayload: Record<string, unknown> = {
      user_id:      userId,
      title:        input.title,
      description:  input.description || null,
      location:     input.location || null,
      start_at:     input.startAt.toISOString(),
      end_at:       input.endAt.toISOString(),
      all_day:      input.allDay ?? false,
      repeat_type:  input.repeatType ?? 'none',
      repeat_until: input.repeatUntil?.toISOString() ?? null,
      color:        input.color ?? null,
    };
    if (input.repeatType === 'custom_weekly') {
      insertPayload.repeat_weekdays = input.repeatWeekdays ?? [];
    }
    const { data: row, error } = await supa
      .from('events')
      .insert(insertPayload)
      .select()
      .single() as { data: EventRow | null; error: Error | null };

    if (error || !row) throw error ?? new Error('일정 생성에 실패했습니다.');

    // Build-60 fix — LEAD 보고: "일정 등록하면 실패했다고 뜨는데 등록은 돼".
    // INSERT 가 성공한 시점에서 사용자 입장에선 "일정이 만들어졌다". 후속
    // share / getEventById 가 RLS / 네트워크 등으로 throw 해도 INSERT 결과
    // 자체는 살아 있으므로 caller 에 에러를 surface 하면 사용자가 "실패"
    // 알림을 본 뒤 캘린더에는 일정이 떠 있는 모순이 생긴다. share + 재조회
    // 는 모두 best-effort 로 격리하고, 둘 다 fail 해도 INSERT row 로 합성한
    // Event 를 반환한다.

    // 퍼널(1.4.14) — 이 앱의 핵심 행동. **INSERT 성공 직후, 후속 처리보다 먼저** 남긴다.
    // 공유·재조회는 실패해도 "일정은 만들어졌다"가 사실이기 때문이다.
    //
    // 🔴 화면이 아니라 여기서 남기는 이유: 1.4.13 까지 일반 일정 폼 한 곳에서만
    //    남기고 있었고, 운동·D-Day·상대일·AI 입력바(2곳)·투표전환은 통째로
    //    빠져 있었다. 그래서 "일정생성 0건"이 실제 0 인지 계측 누락인지 알 수 없었다.
    //    생성 지점이 한 곳이므로 여기 두면 **어떤 경로로 만들어도 반드시 세어진다.**
    //
    // ⚠️ 이 함수는 "사용자가 앱에서 일정을 만든다"의 단일 통로라는 전제 위에 있다.
    //    캘린더 동기화·일괄 가져오기 같은 **배치 경로는 이 함수를 쓰지 말 것**
    //    (쓰면 사람이 안 한 행동이 퍼널에 섞인다). 현재 호출부 7곳은 모두 사용자 행동이다.
    void trackFunnel('event_created', { always: true });

    // 2026-09-13 — 일정 등록 성공도 인앱 리뷰의 "긍정 순간"으로 센다(LEAD 결정).
    // 계측과 같은 이유로 여기(단일 통로)에 둔다: 화면마다 두면 새 등록 경로가 생길 때 빠진다.
    // 조건이 차면 잠시 뒤 네이티브 시트가 뜬다(사전 질문 없음 — Google 정책).
    // 실패는 storeReviewService 안에서 삼키지만, 호출부에서도 한 번 더 막는다 —
    // `void` 는 거부된 Promise 를 잡지 않아 unhandled rejection 이 되고, 일정 생성 흐름에 소음을 남긴다.
    void recordPositiveMoment().catch(() => { /* 리뷰 요청은 부가 기능 — 무시 */ });

    if (input.shareToSpaceIds && input.shareToSpaceIds.length > 0) {
      try {
        await Promise.all(
          input.shareToSpaceIds.map(spaceId => shareEventToSpace(row.id, spaceId)),
        );
      } catch (shareErr) {
        void logError({
          context: 'event.create.share',
          error:   shareErr,
          userId,
          details: { eventId: row.id, spaceIds: input.shareToSpaceIds },
        });
        // share 실패해도 caller 에 throw 하지 않음 — 일정은 이미 저장.
      }
    }

    // NOTE: Reminder scheduling 은 reminderService (TASK-1304) 가 caller 에서
    // 호출. 여기는 events 행만 책임.

    try {
      return await getEventById(row.id);
    } catch (refetchErr) {
      void logError({
        context: 'event.create.refetch',
        error:   refetchErr,
        userId,
        details: { eventId: row.id },
      });
      // 재조회 실패 시 INSERT row 로 partial Event 합성 — 캘린더 화면이
      // upsertEvent 로 쓰는 필드 (id/title/start/end/allDay/color/isOwn) 만
      // 있으면 충분.
      return {
        id:            row.id,
        userId:        userId,
        title:         row.title,
        description:   row.description,
        location:      row.location,
        startAt:       new Date(row.start_at),
        endAt:         new Date(row.end_at),
        allDay:        row.all_day,
        repeatType:    row.repeat_type,
        repeatWeekdays: row.repeat_weekdays ?? null,
        repeatUntil:   row.repeat_until ? new Date(row.repeat_until) : null,
        color:         row.color,
        sharedSpaceIds: input.shareToSpaceIds ?? [],
        ownerNickname: '',
        isOwn:         true,
        createdAt:     new Date(row.created_at),
        updatedAt:     new Date(row.updated_at),
      };
    }
  } catch (err) {
    // 생성 실패를 중앙 로그로 보내 LEAD가 어떤 필드/RLS 위반인지 즉시 파악 가능
    const pgErr = err as { code?: string; hint?: string; details?: string; message?: string };
    await logError({
      context: 'event.create',
      error:   err,
      userId,
      details: {
        hasTitle:       !!input.title,
        hasDescription: !!input.description,
        allDay:         input.allDay ?? false,
        shareToCount:   input.shareToSpaceIds?.length ?? 0,
        // Supabase/Postgrest 에러 필드 명시적 추출 (RLS 위반·FK 등 즉시 식별 가능)
        supabaseCode:    pgErr.code,
        supabaseHint:    pgErr.hint,
        supabaseDetails: pgErr.details,
      },
    });
    throw err;
  }
}

/**
 * Update an existing event — 넣은 사람 또는 연결 중인 상대(RLS 088 이 가른다).
 *
 * Builds a partial patch object from non-undefined fields only to avoid
 * accidentally overwriting fields that weren't included in the update payload.
 *
 * @param eventId - UUID of the event to update
 * @param updates - Fields to change
 * @returns Updated Event
 */
export async function updateEvent(eventId: string, updates: UpdateEventInput): Promise<Event> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('로그인이 필요합니다.');

  try {
    // Build patch with only the provided fields
    const patch: Record<string, unknown> = {};
    if (updates.title       !== undefined) patch.title        = updates.title;
    if (updates.description !== undefined) patch.description  = updates.description || null;
    if (updates.location    !== undefined) patch.location     = updates.location || null;
    if (updates.startAt     !== undefined) patch.start_at     = updates.startAt.toISOString();
    if (updates.endAt       !== undefined) patch.end_at       = updates.endAt.toISOString();
    if (updates.allDay      !== undefined) patch.all_day      = updates.allDay;
    if (updates.repeatType  !== undefined) patch.repeat_type  = updates.repeatType;
    // Build-57 — repeat_weekdays 는 migration 024 적용 환경에서만 컬럼이
    // 존재한다. 'custom_weekly' 로 바뀌거나 weekdays 자체가 들어왔을
    // 때만 patch 에 포함 — 컬럼 없는 환경에서도 다른 update 흐름은 깨지지
    // 않게 한다 (LEAD 보고: "일정을 저장하지 못했다" 회귀).
    const targetType = updates.repeatType ?? null;
    if (targetType === 'custom_weekly') {
      patch.repeat_weekdays = updates.repeatWeekdays ?? [];
    } else if (updates.repeatWeekdays !== undefined) {
      // 명시적으로 빈 배열/특정 값 들어온 경우만 set. 그 외엔 컬럼 미언급.
      patch.repeat_weekdays = updates.repeatWeekdays;
    }
    if (updates.color       !== undefined) patch.color        = updates.color;
    if (updates.repeatUntil !== undefined) patch.repeat_until = updates.repeatUntil?.toISOString() ?? null;
    if (Object.keys(patch).length > 0) {
      const { error } = await supa
        .from('events')
        .update(patch)
        .eq('id', eventId) as { error: Error | null };

      if (error) throw error;
    }

    // Apply space sharing changes if specified
    if (updates.shareToSpaceIds !== undefined) {
      const current = await getEventById(eventId);
      const toAdd    = updates.shareToSpaceIds.filter(id => !current.sharedSpaceIds.includes(id));
      const toRemove = current.sharedSpaceIds.filter(id => !updates.shareToSpaceIds!.includes(id));
      await Promise.all([
        ...toAdd.map(id    => shareEventToSpace(eventId, id)),
        ...toRemove.map(id => unshareEventFromSpace(eventId, id)),
      ]);
    }

    const updatedEvent = await getEventById(eventId);

    // NOTE: Reminder rescheduling is now handled by reminderService (TASK-1304).
    // The edit screen calls reminderService.updateReminders() on save.
    // cancelEventReminders is still called here only if startAt changed, to
    // prevent stale local notifications from a previous state.
    // 다 지운 뒤에 돌아간다 — 기다리지 않으면 화면이 새로 건 알림까지 지울 수 있다(웹엔 기기 알림이 없어 실패를 넘긴다)
    if (updates.startAt !== undefined) {
      await cancelEventReminders(eventId).catch(() => undefined);
    }

    return updatedEvent;
  } catch (err) {
    await logError({
      context: 'event.update',
      error:   err,
      userId,
      details: {
        eventId,
        // 어떤 필드를 수정하려 했는지만 남기고 값은 생략 (개인정보 최소화)
        changedKeys: Object.keys(updates),
      },
    });
    throw err;
  }
}

/**
 * Delete an event permanently — 넣은 사람 또는 연결 중인 상대(RLS 088 이 가른다).
 * Cascade-deletes all event_shares rows in the DB. 이 기기에 걸린 알림도 뺀다.
 *
 * @param eventId - UUID of the event to delete
 */
export async function deleteEvent(eventId: string): Promise<void> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('로그인이 필요합니다.');

  const { error } = await supa
    .from('events')
    .delete()
    .eq('id', eventId) as { error: Error | null };

  if (error) throw error;
  await cancelEventReminders(eventId).catch(() => undefined);
}

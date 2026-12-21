/**
 * Event domain types.
 *
 * These are the "application layer" types used in components and stores.
 * They differ from DbRow types: camelCase fields, enriched with relations.
 */

import type { RepeatTypeDb } from './database';

// ─── Enums ────────────────────────────────────────────────────────────────────

/** How an event repeats. Maps 1:1 to DB enum. */
export type RepeatType = RepeatTypeDb;

/** Built-in event category types (user can also create custom categories). */
export type BuiltinCategory =
  | 'personal'
  | 'work'
  | 'date'          // couple-specific
  | 'family'
  | 'health'
  | 'social'
  | 'travel'
  | 'holiday'
  | 'other';

// ─── Core domain type ─────────────────────────────────────────────────────────

/** Full event object used in UI and stores (camelCase, enriched). */
export interface Event {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  location: string | null;
  startAt: Date;
  endAt: Date;
  allDay: boolean;
  repeatType: RepeatType;
  /** 'custom_weekly' 일 때만 사용. 0=일, 1=월, … 6=토 (JS Date.getDay() 호환). */
  repeatWeekdays: number[] | null;
  repeatUntil: Date | null;
  /** Hex color for display. Falls back to user's space member color if null. */
  color: string | null;
  /** IDs of spaces this event is shared to. */
  sharedSpaceIds: string[];
  /** Owner's display name (populated from join). */
  ownerNickname: string;
  /** True if the current user owns this event. */
  isOwn: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/** Minimal event summary used in calendar grid cells. */
export interface EventSummary {
  id: string;
  title: string;
  startAt: Date;
  endAt: Date;
  allDay: boolean;
  color: string;
  isOwn: boolean;
  /**
   * Build-94 — 공유 받은 (isOwn=false) 이벤트의 등록자 닉네임. 캘린더
   * 셀에 누가 등록했는지 prefix 로 표시. own event 는 undefined.
   */
  ownerNickname?: string;
  /**
   * v1.2.9 — recurrence expansion 메타데이터. 캘린더 cell 에 매 occurrence
   * 표시하기 위해 stores/eventStore.fetchEvents 에서 expandRecurrence 가
   * 참조한다. 'none' / null 이면 expansion 없이 원본만 표시.
   */
  repeatType?: string | null;
  repeatWeekdays?: number[] | null;
  repeatUntil?: Date | null;
}

/** Payload when creating a new event (omit server-generated fields). */
export interface CreateEventInput {
  title: string;
  description?: string;
  location?: string;
  startAt: Date;
  endAt: Date;
  allDay?: boolean;
  repeatType?: RepeatType;
  /** repeatType === 'custom_weekly' 일 때 필수. 0..6 부분집합. */
  repeatWeekdays?: number[];
  repeatUntil?: Date;
  /** Space IDs to share this event to immediately upon creation. */
  shareToSpaceIds?: string[];
}

/** Payload when updating an event. */
export type UpdateEventInput = Partial<CreateEventInput>;

// ─── Date range ───────────────────────────────────────────────────────────────

/**
 * Inclusive date range used across eventService, freeTimeService, and eventStore.
 * Promoted from eventService.ts (ADR decision: shared domain type → @/types).
 */
export interface DateRange {
  start: Date;
  end: Date;
}

// ─── Time slot (free-time finder) ────────────────────────────────────────────

/** A contiguous free window in a calendar, shared across participants. */
export interface FreeTimeSlot {
  startAt: Date;
  endAt: Date;
  /** Duration in minutes. */
  durationMinutes: number;
  /** User IDs who are all free during this window. */
  participantIds: string[];
}

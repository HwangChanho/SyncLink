/**
 * Space domain types.
 *
 * A Space is the core sharing unit. Users belong to one or more Spaces.
 * Events are shared to Spaces, not directly to users.
 */

import type { SpaceTypeDb, SpaceMemberRoleDb } from './database';

// ─── Enums ────────────────────────────────────────────────────────────────────

/** Space type — determines max members and UI affordances. */
export type SpaceType = SpaceTypeDb;

/** Role within a space. Owner can manage members; member can only participate. */
export type SpaceMemberRole = SpaceMemberRoleDb;

// ─── Core domain types ────────────────────────────────────────────────────────

/** Member of a space with enriched profile info. */
export interface SpaceMember {
  userId: string;
  nickname: string;
  avatarUrl: string | null;
  role: SpaceMemberRole;
  /** Hex color assigned to this member's events in the shared calendar. */
  color: string;
  joinedAt: Date;
}

/** Full space object used in UI. */
export interface Space {
  id: string;
  name: string;
  type: SpaceType;
  inviteCode: string;
  coverImageUrl: string | null;
  createdBy: string;
  members: SpaceMember[];
  /** Calculated: days since or until anniversary (if applicable). */
  dDayCount: number | null;
  createdAt: Date;
  updatedAt: Date;
}

// ─── Input types ─────────────────────────────────────────────────────────────

/** Payload to create a new space. */
export interface CreateSpaceInput {
  name: string;
  type: SpaceType;
  coverImageUrl?: string;
}

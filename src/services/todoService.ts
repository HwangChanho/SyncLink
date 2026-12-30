/**
 * Todo service — CRUD operations on the `todos` table.
 *
 * Responsibilities:
 *  - Fetch todos / notes with optional filters
 *  - Create, update, delete todos and notes
 *  - Toggle completion state (with completedAt timestamp)
 *  - Batch reorder (sort_order update)
 *
 * Notes are stored as todos with content_type = 'note' (ADR-003).
 * getNotes / createNote are convenience wrappers over the core CRUD.
 *
 * DB column ↔ domain field mapping:
 *  - todos.description → Todo.content  (unified field name)
 *  - todos.is_completed → Todo.isCompleted
 *  - todos.content_type → Todo.contentType
 */

import { supabase, getCurrentUserId } from '@/lib/supabase';
import { logError, serializePgError } from '@/lib/errorLogger';
// 🔴 마감일(due_date)은 «기기 지역 달력 날짜» — toISOString 은 UTC 라 한국 자정이 전날로 저장됐다(12-21 캘린더 실측).
//    읽을 때도 'YYYY-MM-DD' 를 new Date() 로 읽으면 UTC 자정이 되어 서쪽 시간대에서 하루 밀린다 → 지역 날짜로 읽는다.
import { toDateKey } from '@/lib/calendarRange';
import { hiddenSpaces } from '@/lib/currentCouple';
import { parseLocalDate } from '@/lib/coupleDays';
import type {
  Todo, TodoSummary, CreateTodoInput, UpdateTodoInput,
  TodoFilter, NoteFilter, ContentType,
  Note, CreateNoteInput, UpdateNoteInput,
  TodoRow,
} from '@/types';

// supabase-js v2 workaround for missing Relationships types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const supa = supabase as any;

// ─── Mapper ───────────────────────────────────────────────────────────────────

/**
 * Maps a raw TodoRow (snake_case) to a typed Todo domain object (camelCase).
 * The `description` DB column is exposed as `content` in the domain.
 */
function toTodo(row: TodoRow): Todo {
  return {
    id:           row.id,
    userId:       row.user_id,
    spaceId:      row.space_id,
    title:        row.title,
    content:      row.description,
    contentType:  (row.content_type ?? 'todo') as ContentType,
    dueDate:      row.due_date    ? parseLocalDate(row.due_date) : null,
    dueAt:        row.due_at       ? new Date(row.due_at)       : null,
    priority:     row.priority,
    isCompleted:  row.is_completed,
    completedAt:  row.completed_at ? new Date(row.completed_at) : null,
    categoryId:   row.category_id,
    sortOrder:    row.sort_order  ?? 0,
    eventId:      row.event_id    ?? null,
    createdAt:    new Date(row.created_at),
    updatedAt:    new Date(row.updated_at),
  };
}

/**
 * Maps a raw TodoRow to a lightweight TodoSummary for list rendering.
 */
function toTodoSummary(row: TodoRow): TodoSummary {
  return {
    id:          row.id,
    userId:      row.user_id,
    title:       row.title,
    dueDate:     row.due_date ? parseLocalDate(row.due_date) : null,
    dueAt:       row.due_at   ? new Date(row.due_at)   : null,
    priority:    row.priority,
    isCompleted: row.is_completed,
    contentType: (row.content_type ?? 'todo') as ContentType,
    categoryId:  row.category_id,
    spaceId:     row.space_id,
    content:     row.description,
  };
}

/**
 * Converts a Todo domain object back to a Note shape (for Note-specific callers).
 */
function todoToNote(todo: Todo): Note {
  return {
    id:        todo.id,
    userId:    todo.userId,
    title:     todo.title,
    content:   todo.content ?? '',
    createdAt: todo.createdAt,
    updatedAt: todo.updatedAt,
  };
}

// ─── Public API — Todos ───────────────────────────────────────────────────────

/**
 * Fetch todos for the current user, optionally filtered.
 *
 * Default behavior: returns only contentType='todo' items unless
 * filter.contentType is explicitly set to 'note' or left undefined.
 *
 * @param filter - Optional filter criteria
 * @returns Array of TodoSummary sorted by sort_order ASC, then created_at DESC
 */
export async function getTodos(filter?: TodoFilter): Promise<TodoSummary[]> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('로그인이 필요합니다.');

  let query = supa
    .from('todos')
    .select('*');
  // 내 것만 — 또는 2.0 둘의 할 일이면 «내 것 + 커플 공간에 공유된 것»(상대 것 포함)
  query = filter?.withSpaceId
    ? query.or(`user_id.eq.${userId},space_id.eq.${filter.withSpaceId}`)
    : query.eq('user_id', userId);
  // Default to 'todo' unless caller overrides content_type filter
  query = query.eq('content_type', filter?.contentType ?? 'todo');

  // Optional filters
  if (filter?.categoryId !== undefined) {
    query = query.eq('category_id', filter.categoryId);
  }
  if (filter?.isCompleted !== undefined) {
    query = query.eq('is_completed', filter.isCompleted);
  }
  if (filter?.dueBefore !== undefined) {
    query = query.lte('due_date', toDateKey(filter.dueBefore));
  }
  if (filter?.dueAfter !== undefined) {
    query = query.gte('due_date', toDateKey(filter.dueAfter));
  }
  if (filter?.spaceId !== undefined) {
    query = query.eq('space_id', filter.spaceId);
  }

  const { data, error } = await query
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: false }) as {
      data: TodoRow[] | null;
      error: Error | null;
    };

  if (error) throw error;
  // 상대가 여럿이면 내 할 일이라도 다른 상대와 함께 보는 것은 뺀다(097)
  const hidden = hiddenSpaces();
  return (data ?? []).filter((row) => !row.space_id || !hidden.has(row.space_id)).map(toTodoSummary);
}

/**
 * Fetch a single todo by ID.
 *
 * @param todoId - UUID of the todo
 * @returns Full Todo object
 * @throws If not found or access denied
 */
export async function getTodoById(todoId: string): Promise<Todo> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('로그인이 필요합니다.');

  const { data, error } = await supa
    .from('todos')
    .select('*')
    .eq('id', todoId)
    .eq('user_id', userId)
    .single() as { data: TodoRow | null; error: Error | null };

  if (error || !data) throw new Error('할일을 찾을 수 없습니다.');
  return toTodo(data);
}

/**
 * Create a new todo (or note).
 *
 * @param input - Todo creation payload
 * @returns Newly created Todo
 */
export async function createTodo(input: CreateTodoInput): Promise<Todo> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('로그인이 필요합니다.');

  // Build-65 — due_at 컬럼은 migration 025 적용 환경에서만 존재. conditional
  // spread 로 컬럼 없는 환경 호환 (Build-57 repeat_weekdays 동일 패턴).
  // dueAt 우선 — 시간 있는 todo 면 due_date 도 자동으로 그 날짜 (날짜 기반
  // 쿼리 호환).
  const insertPayload: Record<string, unknown> = {
    user_id:      userId,
    title:        input.title,
    description:  input.content ?? null,
    content_type: input.contentType ?? 'todo',
    due_date:     (() => { const d = input.dueAt ?? input.dueDate; return d ? toDateKey(d) : null; })(),
    priority:     input.priority ?? 'medium',
    space_id:     input.spaceId ?? null,
    category_id:  input.categoryId ?? null,
    event_id:     input.eventId ?? null,
    is_completed: false,
    sort_order:   0,
  };
  if (input.dueAt) {
    insertPayload.due_at = input.dueAt.toISOString();
  }

  const { data, error } = await supa
    .from('todos')
    .insert(insertPayload)
    .select()
    .single() as { data: TodoRow | null; error: Error | null };

  if (error || !data) {
    void logError({
      context: 'todo.create',
      error:   error ?? new Error('todo INSERT no row'),
      userId,
      details: { supabaseError: serializePgError(error), spaceId: input.spaceId, contentType: input.contentType ?? 'todo' },
    });
    throw error ?? new Error('할일 생성에 실패했습니다.');
  }
  return toTodo(data);
}

/**
 * Update a todo's fields (owner only — enforced by RLS).
 *
 * Builds a partial patch from non-undefined fields to avoid overwriting
 * unchanged values.
 *
 * @param todoId  - UUID of the todo
 * @param updates - Fields to change
 * @returns Updated Todo
 */
export async function updateTodo(todoId: string, updates: UpdateTodoInput): Promise<Todo> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('로그인이 필요합니다.');

  // Build patch from only the provided fields
  const patch: Record<string, unknown> = {};
  if (updates.title       !== undefined) patch.title        = updates.title;
  if (updates.content     !== undefined) patch.description  = updates.content ?? null;
  if (updates.dueDate     !== undefined) patch.due_date     = updates.dueDate ? toDateKey(updates.dueDate) : null;
  // Build-65 — dueAt explicit 변경 시만 set. 컬럼 없는 환경 호환을 위해
  // null 일 때만 명시적으로 null 보내고, undefined 면 키 자체 미포함.
  if (updates.dueAt !== undefined) {
    patch.due_at = updates.dueAt?.toISOString() ?? null;
    // dueAt set/clear 시 due_date 도 동기화 (날짜 기반 쿼리 호환).
    if (updates.dueAt) {
      patch.due_date = toDateKey(updates.dueAt);
    }
  }
  if (updates.priority    !== undefined) patch.priority     = updates.priority;
  if (updates.categoryId  !== undefined) patch.category_id  = updates.categoryId ?? null;
  if (updates.isCompleted !== undefined) patch.is_completed = updates.isCompleted;
  if (updates.eventId     !== undefined) patch.event_id     = updates.eventId ?? null;

  if (Object.keys(patch).length === 0) return getTodoById(todoId);

  const { error } = await supa
    .from('todos')
    .update(patch)
    .eq('id', todoId)
    .eq('user_id', userId) as { error: Error | null };

  if (error) {
    void logError({
      context: 'todo.update',
      error,
      userId,
      details: { todoId, changedKeys: Object.keys(patch), supabaseError: serializePgError(error) },
    });
    throw error;
  }
  return getTodoById(todoId);
}

/**
 * Delete a todo permanently (owner only — enforced by RLS).
 *
 * @param todoId - UUID of the todo
 */
export async function deleteTodo(todoId: string): Promise<void> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('로그인이 필요합니다.');

  const { error } = await supa
    .from('todos')
    .delete()
    .eq('id', todoId)
    .eq('user_id', userId) as { error: Error | null };

  if (error) {
    void logError({
      context: 'todo.delete',
      error,
      userId,
      details: { todoId, supabaseError: serializePgError(error) },
    });
    throw error;
  }
}

/**
 * Toggle a todo's completion state.
 * Sets completedAt to now when marking complete; clears it when unchecking.
 *
 * @param todoId      - UUID of the todo
 * @param isCompleted - Target completion state
 * @returns Updated Todo
 */
/**
 * 상대가 넣은(커플 공간에 공유된) 할 일의 완료/되돌리기 — 2.0 · LEAD 12-21 «둘 다 체크 가능».
 *
 * 표의 UPDATE 정책은 만든 사람만이라, 완료 칸만 바꾸는 서버 함수(086 set_couple_todo_completed)를 부른다.
 * 서버가 «연결 중 커플 구성원 + 공유된 할 일»인지 확인한다. 상대 할 일은 단건 다시 읽기(getTodoById)가
 * 내 것만 읽어서 돌려주지 않는다 — 부른 쪽(store)이 미리 바꿔 둔 값을 그대로 쓴다.
 *
 * @param todoId      - 할 일 id
 * @param isCompleted - 완료로 바꾸면 true, 되돌리면 false
 * @throws 서버가 거절하거나(권한 없음·없는 할 일) 네트워크 오류
 */
export async function setCoupleTodoCompleted(todoId: string, isCompleted: boolean): Promise<void> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('로그인이 필요합니다.');
  const { error } = await supa.rpc('set_couple_todo_completed', { p_todo: todoId, p_completed: isCompleted }) as { error: Error | null };
  if (error) {
    void logError({
      context: 'todo.coupleComplete',
      error,
      userId,
      details: { todoId, isCompleted, supabaseError: serializePgError(error) },
    });
    throw error;
  }
}

export async function toggleTodoComplete(todoId: string, isCompleted: boolean): Promise<Todo> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('로그인이 필요합니다.');

  const { error } = await supa
    .from('todos')
    .update({
      is_completed: isCompleted,
      // Set completedAt on completion; clear on uncheck
      completed_at: isCompleted ? new Date().toISOString() : null,
    })
    .eq('id', todoId)
    .eq('user_id', userId) as { error: Error | null };

  if (error) {
    void logError({
      context: 'todo.toggleComplete',
      error,
      userId,
      details: { todoId, isCompleted, supabaseError: serializePgError(error) },
    });
    throw error;
  }
  return getTodoById(todoId);
}

/**
 * 위젯에서 누른 체크를 서버에 적는다. 위젯은 누가 넣은 할 일인지 모른다 →
 * 내 할 일로 먼저 해 보고, 아니면 둘의 할 일(상대가 넣은 것)로 다시 한다.
 *
 * @param todoId      - 할 일 id
 * @param isCompleted - 완료로 바꾸면 true
 * @throws 둘 다 안 되면(없는 할 일·네트워크 오류)
 */
export async function setTodoCompletedFromWidget(todoId: string, isCompleted: boolean): Promise<void> {
  try {
    await toggleTodoComplete(todoId, isCompleted);
  } catch {
    await setCoupleTodoCompleted(todoId, isCompleted);
  }
}

/** 할 일 고치기 값 */
export interface CoupleTodoEdit {
  title: string;
  dueDate: Date;
  /** 시각이 있는 할 일이면 그 시각, 없으면 null */
  dueAt: Date | null;
}

/**
 * 할 일의 제목·날짜를 고친다 — 내가 넣은 것도, 상대가 넣어 함께 보는 것도(108).
 * @throws 서버가 거절하거나(권한 없음·지워진 할 일) 네트워크 오류
 */
export async function editCoupleTodo(todoId: string, edit: CoupleTodoEdit): Promise<void> {
  await callCoupleTodo('edit_couple_todo', todoId, {
    p_title: edit.title, p_due_date: toDateKey(edit.dueDate), p_due_at: edit.dueAt?.toISOString() ?? null,
  });
}

/** 할 일을 지운다 — 권한은 고치기와 같다(108). 이미 지워졌으면 성공으로 끝난다 */
export async function deleteCoupleTodo(todoId: string): Promise<void> {
  await callCoupleTodo('delete_couple_todo', todoId, {});
}

/** 108 서버 함수 부르기 + 실패 기록 */
async function callCoupleTodo(name: string, todoId: string, args: Record<string, unknown>): Promise<void> {
  const { error } = await supa.rpc(name, { p_todo: todoId, ...args }) as { error: Error | null };
  if (!error) return;
  void logError({ context: `todo.${name}`, error, details: { todoId, supabaseError: serializePgError(error) } });
  throw error;
}

/**
 * Batch update sort_order for a list of todos.
 * Used for drag-to-reorder functionality.
 *
 * @param ids - Ordered array of todo IDs (index = new sort_order)
 */
export async function reorderTodos(ids: string[]): Promise<void> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('로그인이 필요합니다.');

  // Build batch upsert: each entry sets sort_order = index position
  const updates = ids.map((id, index) => ({
    id,
    sort_order: index,
  }));

  // Supabase upsert with onConflict: update sort_order only
  const { error } = await supa
    .from('todos')
    .upsert(updates, { onConflict: 'id', ignoreDuplicates: false })
    .eq('user_id', userId) as { error: Error | null };

  if (error) throw error;
}

// ─── Public API — Notes (content_type = 'note' convenience wrappers) ─────────

/**
 * Fetch all notes for the current user.
 *
 * @param filter - Optional filter (only spaceId is supported)
 * @returns Array of Todo with contentType='note', sorted by updatedAt DESC
 */
export async function getNotes(filter?: NoteFilter): Promise<Todo[]> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('로그인이 필요합니다.');

  let query = supa
    .from('todos')
    .select('*')
    .eq('user_id', userId)
    .eq('content_type', 'note');

  if (filter?.spaceId !== undefined) {
    query = query.eq('space_id', filter.spaceId);
  }

  const { data, error } = await query
    .order('updated_at', { ascending: false }) as {
      data: TodoRow[] | null;
      error: Error | null;
    };

  if (error) throw error;
  return (data ?? []).map(toTodo);
}

/**
 * Create a new note.
 *
 * @param input - Note creation payload (title + content)
 * @returns Newly created Todo with contentType='note'
 */
export async function createNote(input: CreateNoteInput): Promise<Todo> {
  return createTodo({
    title:       input.title,
    content:     input.content,
    contentType: 'note',
  });
}

/**
 * Update a note's title or content.
 *
 * @param noteId  - UUID of the note
 * @param updates - Fields to change
 * @returns Updated Todo (contentType='note')
 */
export async function updateNote(noteId: string, updates: UpdateNoteInput): Promise<Todo> {
  // Build patch omitting undefined fields (required by exactOptionalPropertyTypes)
  return updateTodo(noteId, {
    ...(updates.title   !== undefined ? { title:   updates.title   } : {}),
    ...(updates.content !== undefined ? { content: updates.content } : {}),
  });
}

/**
 * Delete a note permanently.
 *
 * @param noteId - UUID of the note
 */
export async function deleteNote(noteId: string): Promise<void> {
  return deleteTodo(noteId);
}

// ─── Legacy Note adapter (backward compat) ───────────────────────────────────

/**
 * @deprecated Use getNotes() which returns Todo[] directly.
 * Wraps getNotes() and converts to the legacy Note shape.
 */
export async function getNotesLegacy(): Promise<Note[]> {
  const todos = await getNotes();
  return todos.map(todoToNote);
}

// Re-export filter types for callers that import from this module
export type { TodoFilter, NoteFilter };

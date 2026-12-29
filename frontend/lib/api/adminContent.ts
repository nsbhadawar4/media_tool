import { api } from './client';
import type { Course } from './content';

/** Admin content management (requireAuth + requireAdmin on every route). */

export type ContentType = 'section' | 'class' | 'subject' | 'class_subject' | 'kid_game' | 'game' | 'dashboard_widget' | 'nav_item';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type ContentStatus = 'live' | 'active' | 'disabled' | 'hidden' | 'archived' | 'all';
export type ContentSort = 'order' | 'title' | 'updated' | 'created';

export interface AdminContentItem {
  id: string;
  type: ContentType;
  key: string;
  title: string;
  description: string;
  classLevel: number | null;
  subject: string | null;
  thumbnailUrl: string | null;
  glyph: string | null;
  difficulty: Difficulty | null;
  gameType: string | null;
  courseId: string | null;
  order: number;
  isEnabled: boolean;
  isVisible: boolean;
  /** Feature sections, games and Kid Games: part of the public home page block. */
  showOnLanding: boolean;
  /** Games and Kid Games: listed first, marked "Featured". */
  featured: boolean;
  /** 'code': seeded from the app's own catalog; 'admin': added in the admin panel. */
  source: 'code' | 'admin';
  /** Classes: still a draft in Manage Courses, shown nowhere whatever its switches say. */
  draft: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** The administrator who last changed it; null for entries never changed since the app added them. */
  updatedBy: { id: string; name: string | null; email: string | null } | null;
}

export interface TypeStats {
  total: number;
  active: number;
  disabled: number;
  hidden: number;
  archived: number;
  custom: number;
}

export type ContentStats = Record<ContentType, TypeStats> & { course: { total: number; active: number; archived: number } };

export interface ListContentParams {
  type: ContentType;
  search?: string;
  status?: ContentStatus;
  classLevel?: number;
  subject?: string;
  landing?: 'on' | 'off';
  featured?: 'yes' | 'no';
  sort?: ContentSort;
  page?: number;
  limit?: number;
}

/** The switches a bulk change can set. */
export type BulkPatch = Partial<Pick<AdminContentItem, 'isEnabled' | 'isVisible' | 'showOnLanding' | 'featured'>>;
/** Picked entries, or every live one of a type in a class and/or subject. */
export type BulkTarget = { ids: string[] } | { scope: { type: 'game' | 'kid_game'; classLevel?: number; subject?: string } };

export interface CreateContentInput {
  type: ContentType;
  /** Not needed for classes and class subjects (the server derives it). */
  key?: string;
  title: string;
  description?: string;
  classLevel?: number;
  subject?: string;
  thumbnailUrl?: string | null;
  glyph?: string | null;
  difficulty?: Difficulty;
  gameType?: string;
  courseId?: string | null;
  isEnabled?: boolean;
  isVisible?: boolean;
}

export type UpdateContentInput = Partial<
  Pick<AdminContentItem, 'title' | 'description' | 'isEnabled' | 'isVisible' | 'showOnLanding' | 'featured' | 'thumbnailUrl' | 'glyph' | 'courseId' | 'classLevel' | 'subject' | 'gameType'> & {
    difficulty: Difficulty;
  }
>;

/** The game mechanics the Kid Games player implements. */
export const GAME_TYPES = [
  'multiple-choice',
  'image-choice',
  'fill-blank',
  'matching',
  'ordering',
  'memory',
  'word-builder',
  'drag-drop',
  'number-pad',
  'timed-quiz',
] as const;

export interface CourseInput {
  title: string;
  slug?: string;
  summary?: string;
  classLevel: number;
  subject: string;
  /** Left out = unchanged on an edit; null = not scheduled. A month needs its year. */
  academicYear?: string | null;
  month?: number | null;
  thumbnailUrl?: string | null;
  difficulty?: Difficulty | null;
  ageGroup?: string | null;
  learningObjective?: string;
  lessons?: Array<{ title: string; body?: string; url?: string | null }>;
  isEnabled?: boolean;
  isVisible?: boolean;
}

export interface ListCoursesParams {
  search?: string;
  status?: ContentStatus;
  classLevel?: number;
  subject?: string;
  academicYear?: string;
  month?: number;
  schedule?: 'scheduled' | 'unscheduled';
  sort?: ContentSort;
  page?: number;
  limit?: number;
}

export const adminContentApi = {
  stats: () => api.get<ContentStats>('/api/admin/content/stats'),
  list: (params: ListContentParams) => api.get<AdminContentItem[]>('/api/admin/content/items', { ...params }),
  create: (input: CreateContentInput) => api.post<AdminContentItem>('/api/admin/content/items', input),
  update: (id: string, input: UpdateContentInput) => api.patch<AdminContentItem>(`/api/admin/content/items/${id}`, input),
  move: (id: string, direction: 'up' | 'down') => api.post<AdminContentItem>(`/api/admin/content/items/${id}/move`, { direction }),
  /** Straight to a position among its siblings (1 = first). */
  moveTo: (id: string, position: number) => api.post<AdminContentItem>(`/api/admin/content/items/${id}/move`, { position }),
  archive: (id: string) => api.delete<AdminContentItem>(`/api/admin/content/items/${id}`),
  restore: (id: string) => api.post<AdminContentItem>(`/api/admin/content/items/${id}/restore`),
  bulk: (target: BulkTarget, patch: BulkPatch) => api.post<{ matched: number; changed: number }>('/api/admin/content/items/bulk', { ...target, patch }),

  courses: (params: ListCoursesParams = {}) => api.get<Course[]>('/api/admin/content/courses', { ...params }),
  course: (id: string) => api.get<Course>(`/api/admin/content/courses/${id}`),
  createCourse: (input: CourseInput) => api.post<Course>('/api/admin/content/courses', input),
  updateCourse: (id: string, input: Partial<CourseInput>) => api.patch<Course>(`/api/admin/content/courses/${id}`, input),
  moveCourse: (id: string, direction: 'up' | 'down') => api.post<Course>(`/api/admin/content/courses/${id}/move`, { direction }),
  archiveCourse: (id: string) => api.delete<Course>(`/api/admin/content/courses/${id}`),
  restoreCourse: (id: string) => api.post<Course>(`/api/admin/content/courses/${id}/restore`),
  /** Puts courses in an academic year and month (or clears it): how existing, unscheduled courses get mapped. */
  scheduleCourses: (ids: string[], academicYear: string | null, month: number | null) => api.post<{ changed: number }>('/api/admin/content/courses/schedule', { ids, academicYear, month }),
  /** Learners per course, for a year, month, class and subject, and how many courses still need a schedule. */
  courseStats: (params: CourseStatsParams = {}) => api.get<CourseStats>('/api/admin/content/courses/stats', { ...params }),
};

export interface CourseStatsParams {
  classLevel?: number;
  subject?: string;
  academicYear?: string;
  month?: number;
  schedule?: 'scheduled' | 'unscheduled';
}
export interface CourseStat {
  id: string;
  title: string;
  slug: string;
  classLevel: number | null;
  subject: string | null;
  academicYear: string | null;
  month: number | null;
  lessons: number;
  started: number;
  inProgress: number;
  completed: number;
  averageProgress: number;
  averageScore: number | null;
}
export interface CourseStats {
  unscheduled: number;
  totals: { courses: number; started: number; inProgress: number; completed: number; averageProgress: number; averageScore: number | null };
  courses: CourseStat[];
}

// Types shared between the server and the client. Keep this file free of runtime imports.

export type ProjectStatus = 'idea' | 'planned' | 'active' | 'on_hold' | 'done';
export type ProjectPriority = 'low' | 'normal' | 'high';
export type TaskStatus = 'open' | 'done';
export type TaskPriority = 'low' | 'normal' | 'high' | 'urgent';
export type ShoppingPriority = TaskPriority;
export type RecurrenceFreq = 'daily' | 'weekly' | 'monthly' | 'yearly';
/** A soft due date: sometime this week, next month, ... without a hard day. */
export type DueWindow = 'week' | 'month';

export interface Recurrence {
  freq: RecurrenceFreq;
  interval: number; // every N units, default 1
  weekdays?: number[]; // 0 = Sunday .. 6 = Saturday, for weekly
}

export interface Member {
  id: number;
  name: string;
  color: string;
  initials: string;
  sort_order: number;
  archived: boolean;
  email: string | null;
  is_kid: boolean;
  /** Optional image stored locally as a small data URL or a public image URL. */
  avatar_url: string;
  /** True when this person set a profile password. Devices must unlock them once. */
  has_password: boolean;
}

export interface Group {
  id: number;
  name: string;
  color: string;
  sort_order: number;
  member_ids: number[];
}

export interface Settings {
  household_name: string;
  app_name: string;
  app_tagline: string;
  currency: string;
  week_starts_on: 'monday' | 'sunday';
  /** Let the server fetch calendars on private network addresses (e.g. a local Nextcloud). */
  allow_private_calendar_urls: boolean;
  /** True when Cloudflare Access sign-in is configured on the server. */
  access_sign_in: boolean;
  /** Kept for compatibility with older Lar backups; recipes are now always available. */
  recipes_enabled: boolean;
  /** Opt-in: lets AI agents (MCP at /mcp) and scripts that identify as agents use Lar. */
  agent_access: boolean;
  /** What kid profiles may change beyond their own things. Adults set these. */
  kid_permissions: KidPermissions;
}

/** Kids can always add to-dos and shopping items, check things off, and edit what they created. These widen that. */
export interface KidPermissions {
  /** Edit and delete anyone's to-dos. */
  todos: boolean;
  /** Edit and delete anyone's shopping items, and manage lists. */
  shopping: boolean;
  /** Change projects they did not start: details, milestones, budget, links, and notes. */
  projects: boolean;
  /** Change recipes they did not add, and plan the weekly menu. */
  recipes: boolean;
}

export type KidPermission = keyof KidPermissions;

export interface Household {
  settings: Settings;
  members: Member[];
  groups: Group[];
}

/** Who something is for. Empty member_ids and group_ids means everyone. */
export interface Assignees {
  member_ids: number[];
  group_ids: number[];
}

export interface Task {
  id: number;
  title: string;
  notes: string;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
  due_time: string | null;
  /** Set instead of due_date for "this week", "next month", ... */
  due_window: DueWindow | null;
  /** First day of that week or month (YYYY-MM-DD). */
  due_window_start: string | null;
  recurrence: Recurrence | null;
  project_id: number | null;
  milestone_id: number | null;
  sort_order: number;
  created_by: number | null;
  completed_by: number | null;
  completed_at: string | null;
  /** The occurrence that completing this repeating to-do created. */
  next_task_id: number | null;
  created_at: string;
  updated_at: string;
  assignees: Assignees;
}

export interface ShoppingList {
  id: number;
  name: string;
  project_id: number | null;
  sort_order: number;
  open_count?: number;
}

export interface ShoppingItem {
  id: number;
  list_id: number;
  name: string;
  quantity: number | null;
  unit: string;
  category: string;
  notes: string;
  price: number | null;
  priority: ShoppingPriority;
  checked_at: string | null;
  checked_by: number | null;
  sort_order: number;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  assignees: Assignees;
}

export interface Milestone {
  id: number;
  project_id: number;
  title: string;
  description: string;
  due_date: string | null;
  done_at: string | null;
  sort_order: number;
}

export interface Expense {
  id: number;
  project_id: number;
  title: string;
  amount: number;
  date: string;
  category: string;
  notes: string;
  shopping_item_id: number | null;
  created_by: number | null;
  created_at: string;
}

export interface ProjectLink {
  id: number;
  project_id: number;
  label: string;
  url: string;
  sort_order: number;
}

export interface ProjectNote {
  id: number;
  project_id: number;
  title: string;
  body: string;
  color: string;
  pinned: boolean;
  /** Show on the project's overview tab. */
  show_on_overview: boolean;
  /** Show on the Today dashboard of the people who can see it. */
  show_on_today: boolean;
  /** Who can see it. Empty means everyone. The author always can. */
  member_ids: number[];
  sort_order: number;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

/** A note pinned to the Today dashboard, with its project for context. */
export interface TodayNote extends ProjectNote {
  project_name: string;
  project_color: string;
}

export interface Project {
  id: number;
  name: string;
  description: string;
  status: ProjectStatus;
  priority: ProjectPriority;
  color: string;
  icon: string;
  owner_id: number | null;
  start_date: string | null;
  target_date: string | null;
  completed_at: string | null;
  budget: number | null;
  /** Legacy single note. Project notes now live in ProjectDetail.project_notes. */
  notes: string;
  sort_order: number;
  archived: boolean;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  member_ids: number[];
  // Derived summary
  task_count: number;
  task_done_count: number;
  milestone_count: number;
  milestone_done_count: number;
  spent: number;
  shopping_open_count: number;
  next_milestone: { id: number; title: string; due_date: string | null } | null;
}

export interface ProjectDetail extends Project {
  milestones: Milestone[];
  tasks: Task[];
  shopping_list: ShoppingList;
  shopping_items: ShoppingItem[];
  expenses: Expense[];
  links: ProjectLink[];
  project_notes: ProjectNote[];
}

export interface Activity {
  id: number;
  actor_type: 'member' | 'agent' | 'system';
  actor_id: number | null;
  actor_name: string;
  action: string;
  entity_type: string;
  entity_id: number | null;
  summary: string;
  data: unknown;
  created_at: string;
}

export interface Summary {
  tasks_open: number;
  tasks_due_today: number;
  tasks_overdue: number;
  shopping_open: number;
  projects_active: number;
}

/** Server-sent event payload. */
export interface ChangeEvent {
  entity: 'household' | 'task' | 'shopping' | 'project' | 'recipe' | 'menu' | 'activity';
  id?: number;
  action: 'created' | 'updated' | 'deleted' | 'reordered';
  actor?: string;
  actor_type?: 'member' | 'agent' | 'system';
  actor_id?: number | null;
  /** The same human sentence the activity log records, e.g. 'Added to-do "Call plumber"'. */
  summary?: string;
}

export interface Recipe {
  id: number;
  name: string;
  description: string;
  ingredients: string;
  instructions: string;
  prep_minutes: number | null;
  servings: number | null;
  source: string;
  image_url: string;
  /** Structured ingredient rows. The legacy ingredients field is kept for imports/backward compatibility. */
  ingredient_rows: RecipeIngredient[];
  tags: string;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface RecipeIngredient {
  quantity: string;
  unit: string;
  ingredient: string;
}

export type MealType = 'breakfast' | 'lunch' | 'dinner';

export interface MenuEntry {
  id: number;
  meal_date: string;
  meal_type: MealType;
  recipe_id: number | null;
  recipe_name: string | null;
  custom_title: string;
  notes: string;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  rule_id?: number | null;
  from_rule?: boolean;
}

export interface MenuRule {
  id: number;
  recipe_id: number;
  meal_type: MealType;
  start_date: string;
  recurrence: Recurrence;
  created_by: number | null;
  created_at: string;
}

export interface Calendar {
  id: number;
  name: string;
  url: string;
  color: string;
  enabled: boolean;
  last_fetched_at: string | null;
  last_error: string | null;
}

/** Everything with a date in a range: for the calendar page. */
export interface Agenda {
  from: string;
  to: string;
  tasks: Task[];
  milestones: { id: number; project_id: number; project_name: string; color: string; title: string; due_date: string; done: boolean }[];
  projects: { id: number; name: string; color: string; target_date: string; status: ProjectStatus }[];
  events: CalendarEvent[];
}

export interface CalendarEvent {
  calendar_id: number;
  calendar: string;
  color: string;
  title: string;
  start: string; // YYYY-MM-DD for all-day events, ISO datetime otherwise
  end: string;
  all_day: boolean;
  location?: string;
}

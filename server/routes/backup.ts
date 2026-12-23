import { Router, json } from 'express';
import { db } from '../db.js';
import { handler, badRequest } from '../http.js';
import { actorFrom, logChange } from '../context.js';
import { todayIso } from '../repo.js';
import { requireHousehold } from '../auth.js';
import { adoptLegacyNotes } from './projects.js';

export const backup = Router();

// A backup contains every password hash and private calendar link in the
// household, and a restore replaces the whole database — including
// everyone's passwords. Both need an adult who has picked themselves on
// this device (or the agent key), not just anyone who can reach the server.
const requireAdult = requireHousehold({ allowKid: false });

/** Tables in dependency order, so a restore can insert top to bottom and delete bottom to top. */
const TABLES = [
  'settings',
  'members',
  'recipes',
  'weekly_menu',
  'menu_rules',
  'groups',
  'group_members',
  'projects',
  'project_members',
  'milestones',
  'shopping_lists',
  'shopping_items',
  'tasks',
  'assignments',
  'expenses',
  'project_links',
  'project_notes',
  'project_note_members',
  'activity',
  'shopping_history',
  'calendars',
  'unlocks',
] as const;

export function exportAll() {
  const tables: Record<string, unknown[]> = {};
  // Unlock tokens authorize individual devices. They should never be portable
  // to another installation or copied into an archive.
  for (const t of TABLES) tables[t] = t === 'unlocks' ? [] : db.prepare(`SELECT * FROM ${t}`).all();
  return { app: 'lar', version: 1, exported_at: new Date().toISOString(), tables };
}

backup.get(
  '/backup',
  requireAdult,
  handler((_req, res) => {
    res.setHeader('Content-Disposition', `attachment; filename="lar-backup-${todayIso()}.json"`);
    return exportAll();
  }),
);

backup.post(
  '/restore',
  requireAdult,
  json({ limit: '50mb' }),
  handler((req) => {
    const data = req.body as { app?: string; version?: number; tables?: Record<string, unknown[]> };
    if (!data || data.app !== 'lar' || !data.tables) throw badRequest('That file is not a Lar backup.');
    if (data.version !== 1) throw badRequest(`Unsupported backup version ${data.version}.`);
    const counts: Record<string, number> = {};
    db.transaction(() => {
      // Rows may point at rows inserted later (a to-do at its next occurrence), so
      // references are checked at the end. (Turning foreign_keys off has no effect
      // inside a transaction.)
      db.pragma('defer_foreign_keys = ON');
      for (const t of [...TABLES].reverse()) db.prepare(`DELETE FROM ${t}`).run();
      for (const t of TABLES) {
        const rows = (t === 'unlocks' ? [] : data.tables![t] ?? []) as Record<string, unknown>[];
        const allowed = new Set((db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((c) => c.name));
        let n = 0;
        for (const row of rows) {
          const cols = Object.keys(row).filter((c) => allowed.has(c));
          if (!cols.length) continue;
          db.prepare(`INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map((c) => `@${c}`).join(', ')})`).run(Object.fromEntries(cols.map((c) => [c, row[c] ?? null])));
          n++;
        }
        counts[t] = n;
      }
      // Backups from before multiple notes keep a single notes field per project.
      adoptLegacyNotes();
      const problems = db.pragma('foreign_key_check') as unknown[];
      if (problems.length) throw badRequest('The backup has broken references and was not restored.');
    })();
    logChange(actorFrom(req), 'updated', 'household', null, 'Restored Lar from a backup');
    return { restored: counts };
  }),
);

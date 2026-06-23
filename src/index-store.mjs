import { DatabaseSync } from "node:sqlite";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ensureDir, readJson } from "./utils.mjs";

export class IndexStore {
  constructor(stateDir) {
    this.path = join(stateDir, "index", "ur-foundry.db");
    ensureDir(join(stateDir, "index"));
    this.db = new DatabaseSync(this.path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        request TEXT NOT NULL,
        status TEXT NOT NULL,
        risk TEXT NOT NULL,
        host TEXT NOT NULL,
        impact_areas TEXT NOT NULL,
        practice_packs TEXT NOT NULL,
        links TEXT NOT NULL,
        task_path TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        search_text TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
      CREATE INDEX IF NOT EXISTS idx_tasks_updated ON tasks(updated_at);
      CREATE TABLE IF NOT EXISTS practice_activations (
        task_id TEXT NOT NULL,
        practice_id TEXT NOT NULL,
        activated_at TEXT NOT NULL,
        PRIMARY KEY (task_id, practice_id)
      );
    `);
  }

  close() {
    this.db.close();
  }

  upsert(task, taskPath) {
    const stmt = this.db.prepare(`
      INSERT INTO tasks (
        id, title, request, status, risk, host, impact_areas,
        practice_packs, links, task_path, created_at, updated_at, search_text
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title=excluded.title,
        request=excluded.request,
        status=excluded.status,
        risk=excluded.risk,
        host=excluded.host,
        impact_areas=excluded.impact_areas,
        practice_packs=excluded.practice_packs,
        links=excluded.links,
        task_path=excluded.task_path,
        updated_at=excluded.updated_at,
        search_text=excluded.search_text
    `);
    const areas = JSON.stringify(task.impact_areas || []);
    const packs = JSON.stringify(task.practice_packs || []);
    const links = JSON.stringify(task.links || []);
    const searchText = [
      task.id,
      task.title,
      task.request,
      ...(task.impact_areas || []),
      ...(task.practice_packs || []),
      ...(task.links || []).map((link) => `${link.type} ${link.url}`),
    ].join(" ").toLowerCase();
    stmt.run(
      task.id,
      task.title,
      task.request,
      task.status,
      task.risk,
      task.host,
      areas,
      packs,
      links,
      taskPath,
      task.created_at,
      task.updated_at,
      searchText,
    );
    const activation = this.db.prepare(`
      INSERT OR IGNORE INTO practice_activations(task_id, practice_id, activated_at)
      VALUES (?, ?, ?)
    `);
    for (const practiceId of task.practice_packs || []) {
      activation.run(task.id, practiceId, task.updated_at);
    }
  }

  search(query, limit = 20) {
    const terms = query
      .toLowerCase()
      .split(/\s+/)
      .map((term) => term.trim())
      .filter(Boolean);
    const where = terms.length ? terms.map(() => "search_text LIKE ?").join(" AND ") : "1 = 1";
    return this.db
      .prepare(`
        SELECT id, title, status, risk, host, impact_areas, practice_packs,
               links, task_path, created_at, updated_at
        FROM tasks
        WHERE ${where}
        ORDER BY updated_at DESC
        LIMIT ?
      `)
      .all(...terms.map((term) => `%${term}%`), limit)
      .map((row) => ({
        ...row,
        impact_areas: JSON.parse(row.impact_areas),
        practice_packs: JSON.parse(row.practice_packs),
        links: JSON.parse(row.links),
      }));
  }

  rebuild(stateDir) {
    this.db.exec("DELETE FROM practice_activations; DELETE FROM tasks;");
    const taskFiles = [];
    const collect = (dir) => {
      if (!existsSync(dir)) return;
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) collect(path);
        if (entry.isFile() && entry.name === "task.json") taskFiles.push(path);
      }
    };
    collect(join(stateDir, "active"));
    collect(join(stateDir, "tasks"));
    for (const taskFile of taskFiles) {
      this.upsert(readJson(taskFile), taskFile.slice(0, -"/task.json".length));
    }
    return taskFiles.length;
  }
}

use std::{fs, path::PathBuf, sync::Mutex};

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::{
    menu::{Menu, PredefinedMenuItem, Submenu},
    Manager, State,
};

struct Db(Mutex<Connection>);

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ListRow {
    id: String,
    name: String,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TaskRow {
    id: String,
    list_id: String,
    parent_id: Option<String>,
    position: i64,
    text: String,
    status: String,
    folded: bool,
}

#[derive(Serialize, Deserialize)]
struct Snapshot {
    lists: Vec<ListRow>,
    tasks: Vec<TaskRow>,
}

fn data_dir() -> PathBuf {
    dirs::home_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join(".hantudoo")
}

fn db_path() -> PathBuf {
    data_dir().join("hantudoo.db")
}

fn open_db() -> Result<Connection, String> {
    let dir = data_dir();
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let conn = Connection::open(db_path()).map_err(|e| e.to_string())?;
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA foreign_keys = ON;
         CREATE TABLE IF NOT EXISTS lists (
           id TEXT PRIMARY KEY,
           name TEXT NOT NULL,
           position INTEGER NOT NULL
         );
         CREATE TABLE IF NOT EXISTS tasks (
           id TEXT PRIMARY KEY,
           list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
           parent_id TEXT,
           position INTEGER NOT NULL,
           text TEXT NOT NULL,
           status TEXT NOT NULL,
           folded INTEGER NOT NULL DEFAULT 0
         );
         CREATE INDEX IF NOT EXISTS tasks_by_list ON tasks(list_id);",
    )
    .map_err(|e| e.to_string())?;
    backup_daily(&conn);
    Ok(conn)
}

/// Writes one consistent copy of the database per day to ~/.hantudoo/backups
/// and keeps the newest 30.
fn backup_daily(conn: &Connection) {
    let has_data: i64 = conn
        .query_row("SELECT COUNT(*) FROM lists", [], |r| r.get(0))
        .unwrap_or(0);
    if has_data == 0 {
        return;
    }
    let dir = data_dir().join("backups");
    if fs::create_dir_all(&dir).is_err() {
        return;
    }
    let today = chrono::Local::now().format("%Y-%m-%d").to_string();
    let target = dir.join(format!("hantudoo-{today}.db"));
    if target.exists() {
        return;
    }
    let _ = conn.execute("VACUUM INTO ?1", params![target.to_string_lossy()]);

    if let Ok(entries) = fs::read_dir(&dir) {
        let mut files: Vec<PathBuf> = entries
            .filter_map(|e| e.ok().map(|e| e.path()))
            .filter(|p| p.extension().map(|x| x == "db").unwrap_or(false))
            .collect();
        files.sort();
        while files.len() > 30 {
            let _ = fs::remove_file(files.remove(0));
        }
    }
}

#[tauri::command]
fn load_snapshot(db: State<Db>) -> Result<Snapshot, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT id, name FROM lists ORDER BY position")
        .map_err(|e| e.to_string())?;
    let lists = stmt
        .query_map([], |r| {
            Ok(ListRow {
                id: r.get(0)?,
                name: r.get(1)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT id, list_id, parent_id, position, text, status, folded
             FROM tasks ORDER BY list_id, parent_id, position",
        )
        .map_err(|e| e.to_string())?;
    let tasks = stmt
        .query_map([], |r| {
            Ok(TaskRow {
                id: r.get(0)?,
                list_id: r.get(1)?,
                parent_id: r.get(2)?,
                position: r.get(3)?,
                text: r.get(4)?,
                status: r.get(5)?,
                folded: r.get::<_, i64>(6)? != 0,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(Snapshot { lists, tasks })
}

#[tauri::command]
fn save_snapshot(db: State<Db>, snapshot: Snapshot) -> Result<(), String> {
    let mut conn = db.0.lock().map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    tx.execute("DELETE FROM tasks", []).map_err(|e| e.to_string())?;
    tx.execute("DELETE FROM lists", []).map_err(|e| e.to_string())?;
    {
        let mut ins = tx
            .prepare("INSERT INTO lists (id, name, position) VALUES (?1, ?2, ?3)")
            .map_err(|e| e.to_string())?;
        for (i, l) in snapshot.lists.iter().enumerate() {
            ins.execute(params![l.id, l.name, i as i64])
                .map_err(|e| e.to_string())?;
        }
        let mut ins = tx
            .prepare(
                "INSERT INTO tasks (id, list_id, parent_id, position, text, status, folded)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            )
            .map_err(|e| e.to_string())?;
        for t in &snapshot.tasks {
            ins.execute(params![
                t.id,
                t.list_id,
                t.parent_id,
                t.position,
                t.text,
                t.status,
                t.folded as i64
            ])
            .map_err(|e| e.to_string())?;
        }
    }
    tx.commit().map_err(|e| e.to_string())
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    fs::read_to_string(path).map_err(|e| e.to_string())
}

#[tauri::command]
fn write_text_file(path: String, contents: String) -> Result<(), String> {
    fs::write(path, contents).map_err(|e| e.to_string())
}

#[tauri::command]
fn data_location() -> String {
    db_path().to_string_lossy().to_string()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let conn = open_db()?;
            app.manage(Db(Mutex::new(conn)));

            // A small menu: Undo/Redo are left out on purpose so the app's own
            // history handles ⌘Z / ⇧⌘Z instead of the text field's.
            let h = app.handle();
            let app_menu = Submenu::with_items(
                h,
                "Hantudoo",
                true,
                &[
                    &PredefinedMenuItem::about(h, Some("About Hantudoo"), None)?,
                    &PredefinedMenuItem::separator(h)?,
                    &PredefinedMenuItem::hide(h, None)?,
                    &PredefinedMenuItem::hide_others(h, None)?,
                    &PredefinedMenuItem::show_all(h, None)?,
                    &PredefinedMenuItem::separator(h)?,
                    &PredefinedMenuItem::quit(h, None)?,
                ],
            )?;
            let edit_menu = Submenu::with_items(
                h,
                "Edit",
                true,
                &[
                    &PredefinedMenuItem::cut(h, None)?,
                    &PredefinedMenuItem::copy(h, None)?,
                    &PredefinedMenuItem::paste(h, None)?,
                    &PredefinedMenuItem::select_all(h, None)?,
                ],
            )?;
            let window_menu = Submenu::with_items(
                h,
                "Window",
                true,
                &[
                    &PredefinedMenuItem::minimize(h, None)?,
                    &PredefinedMenuItem::fullscreen(h, None)?,
                    &PredefinedMenuItem::close_window(h, None)?,
                ],
            )?;
            let menu = Menu::with_items(h, &[&app_menu, &edit_menu, &window_menu])?;
            app.set_menu(menu)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_snapshot,
            save_snapshot,
            read_text_file,
            write_text_file,
            data_location
        ])
        .run(tauri::generate_context!())
        .expect("error while running Hantudoo");
}

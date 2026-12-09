use std::{fs, path::PathBuf, sync::Mutex};

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
#[cfg_attr(not(target_os = "macos"), allow(unused_imports))]
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem, Submenu},
    AppHandle, Emitter, Manager, State, Wry,
};
use tauri_plugin_opener::OpenerExt;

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

/// Where lists live: ~/.hantudoo, unless HANTUDOO_DATA_DIR points somewhere else
/// (used by `npm run dev:fresh` to try the app with an empty, throwaway database).
fn data_dir() -> PathBuf {
    if let Some(dir) = std::env::var_os("HANTUDOO_DATA_DIR").filter(|d| !d.is_empty()) {
        return PathBuf::from(dir);
    }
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

/// Opens the folder with the daily backups in Finder, Explorer or the file manager.
#[tauri::command]
fn reveal_backups(app: AppHandle) {
    let dir = data_dir().join("backups");
    let _ = fs::create_dir_all(&dir);
    let _ = app.opener().reveal_item_in_dir(&dir);
}

fn item(h: &AppHandle, id: &str, text: &str, accel: Option<&str>) -> tauri::Result<MenuItem<Wry>> {
    MenuItem::with_id(h, id, text, true, accel)
}

fn sep(h: &AppHandle) -> tauri::Result<PredefinedMenuItem<Wry>> {
    PredefinedMenuItem::separator(h)
}

/// The native menu bar. Each custom item's id is sent to the page as a "menu"
/// event. Shortcuts here match the page's own: the page handles a key first and
/// the menu only runs it when the page lets the key through (or on a click).
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn build_menu(h: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let app_menu = Submenu::with_items(
        h,
        "Hantudoo",
        true,
        &[
            &item(h, "about", "About Hantudoo", None)?,
            &item(h, "check_updates", "Check for Updates…", None)?,
            &sep(h)?,
            &item(h, "settings", "Settings…", Some("CmdOrCtrl+,"))?,
            &sep(h)?,
            &PredefinedMenuItem::quit(h, Some("Quit Hantudoo"))?,
        ],
    )?;
    let file_menu = Submenu::with_items(
        h,
        "File",
        true,
        &[
            &item(h, "new_list", "New List…", Some("CmdOrCtrl+N"))?,
            &item(h, "rename_list", "Rename List…", None)?,
            &item(h, "delete_list", "Delete List", None)?,
            &sep(h)?,
            &item(h, "import", "Import…", Some("CmdOrCtrl+O"))?,
            &item(h, "export", "Export List…", Some("Shift+CmdOrCtrl+E"))?,
            &sep(h)?,
            &item(h, "reveal_backups", "Reveal Backups", None)?,
        ],
    )?;
    let edit_menu = Submenu::with_items(
        h,
        "Edit",
        true,
        &[
            &item(h, "undo", "Undo", Some("CmdOrCtrl+Z"))?,
            &item(h, "redo", "Redo", Some("Shift+CmdOrCtrl+Z"))?,
            &sep(h)?,
            &PredefinedMenuItem::cut(h, None)?,
            &PredefinedMenuItem::copy(h, None)?,
            &PredefinedMenuItem::paste(h, None)?,
            &sep(h)?,
            &item(h, "select_all_rows", "Select All Rows", Some("CmdOrCtrl+A"))?,
            &item(h, "find", "Find…", Some("CmdOrCtrl+F"))?,
            &item(h, "find_all", "Find in Every List…", Some("Shift+CmdOrCtrl+F"))?,
        ],
    )?;
    let task_menu = Submenu::with_items(
        h,
        "Task",
        true,
        &[
            &item(h, "new_task", "New Task Below", None)?,
            &item(h, "new_child", "New Child Task", None)?,
            &sep(h)?,
            &item(h, "done", "Done", None)?,
            &item(h, "canceled", "Canceled", None)?,
            &sep(h)?,
            &item(h, "indent", "Indent", None)?,
            &item(h, "outdent", "Outdent", None)?,
            &item(h, "move_up", "Move Up", None)?,
            &item(h, "move_down", "Move Down", None)?,
            &sep(h)?,
            &item(h, "fold", "Fold or Unfold", Some("CmdOrCtrl+."))?,
            &item(h, "duplicate", "Duplicate", Some("CmdOrCtrl+D"))?,
            &item(h, "delete", "Delete", None)?,
        ],
    )?;
    let view_menu = Submenu::with_items(
        h,
        "View",
        true,
        &[
            &item(h, "center", "Center Current Task", Some("CmdOrCtrl+J"))?,
            &sep(h)?,
            &item(h, "layout_zoom", "Zoom Layout", None)?,
            &item(h, "layout_tabs", "Tabs Layout", None)?,
            &item(h, "layout_next", "Next Layout", Some("Shift+CmdOrCtrl+L"))?,
            &sep(h)?,
            &item(h, "toggle_sidebar", "Sidebar", Some("CmdOrCtrl+B"))?,
            &item(h, "toggle_status", "Status Bar", None)?,
            &item(h, "toggle_scrollbar", "Scroll Bar", None)?,
            &item(h, "distraction", "Distraction-Free Mode", Some("Shift+CmdOrCtrl+D"))?,
            &item(h, "compact", "Compact Rows", None)?,
            &sep(h)?,
            &item(h, "text_larger", "Larger List Text", Some("Shift+CmdOrCtrl+="))?,
            &item(h, "text_smaller", "Smaller List Text", Some("Shift+CmdOrCtrl+-"))?,
            &item(h, "text_actual", "Actual Size", Some("CmdOrCtrl+0"))?,
            &sep(h)?,
            &item(h, "filter_all", "All Tasks", Some("CmdOrCtrl+1"))?,
            &item(h, "filter_open", "Open Tasks", Some("CmdOrCtrl+2"))?,
            &item(h, "filter_done", "Done Tasks", Some("CmdOrCtrl+3"))?,
            &item(h, "filter_canceled", "Canceled Tasks", Some("CmdOrCtrl+4"))?,
            &sep(h)?,
            &item(h, "list_prev", "Previous List", None)?,
            &item(h, "list_next", "Next List", None)?,
            &item(h, "go_to_list", "Go to List…", Some("CmdOrCtrl+P"))?,
            &PredefinedMenuItem::fullscreen(h, None)?,
        ],
    )?;
    let help_menu = Submenu::with_items(
        h,
        "Help",
        true,
        &[
            &item(h, "welcome", "Welcome Guide", None)?,
            &item(h, "shortcuts", "Keyboard Shortcuts", Some("CmdOrCtrl+K"))?,
        ],
    )?;
    #[cfg(target_os = "macos")]
    help_menu.set_as_help_menu_for_nsapp()?;

    Menu::with_items(h, &[&app_menu, &file_menu, &edit_menu, &task_menu, &view_menu, &help_menu])
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            let conn = open_db()?;
            app.manage(Db(Mutex::new(conn)));

            // The menu bar is Mac-only. On Windows and Linux it would sit inside the
            // window and repeat what the keyboard shortcuts and Settings already do.
            #[cfg(target_os = "macos")]
            {
                let menu = build_menu(app.handle())?;
                app.set_menu(menu)?;
            }
            Ok(())
        })
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();
            if id == "reveal_backups" {
                reveal_backups(app.clone());
            } else {
                // Everything else is an app action; the page runs it.
                let _ = app.emit("menu", id);
            }
        })
        .invoke_handler(tauri::generate_handler![
            load_snapshot,
            save_snapshot,
            read_text_file,
            write_text_file,
            data_location,
            reveal_backups
        ])
        .run(tauri::generate_context!())
        .expect("error while running Hantudoo");
}

use crate::{api, store};
use anyhow::{Result, ensure};
use rusqlite::{Connection, MAIN_DB};
use wasm_bindgen::prelude::*;

fn js_error(error: impl std::fmt::Display) -> JsValue {
    JsError::new(&format!("{error:#}")).into()
}

#[wasm_bindgen]
pub struct BrowserLedger {
    db: Connection,
    upgraded: bool,
}

impl BrowserLedger {
    fn open(snapshot: &[u8], seed: &str, imported: bool) -> Result<Self> {
        let mut db = Connection::open_in_memory()?;
        if imported {
            ensure!(
                snapshot.starts_with(b"SQLite format 3\0"),
                "SQLite 帳簿を選んでください。"
            );
        }
        let mut upgraded = false;
        if !snapshot.is_empty() {
            db.deserialize_read_exact(MAIN_DB, snapshot, snapshot.len(), false)?;
            db.pragma_update(None, "trusted_schema", false)?;
            let app: i64 = db.pragma_query_value(None, "application_id", |r| r.get(0))?;
            ensure!(app == store::APP_ID, "ERP Lab の帳簿を選んでください。");
            let version: i64 = db.pragma_query_value(None, "user_version", |r| r.get(0))?;
            upgraded = version < store::SCHEMA_VERSION;
        }
        let mut db = store::configure(db, true)?;
        if imported {
            let status: String = db.pragma_query_value(None, "integrity_check", |r| r.get(0))?;
            ensure!(status == "ok", "SQLite integrity check: {status}");
            ensure!(
                !db.prepare("PRAGMA foreign_key_check")?.exists([])?,
                "帳簿の参照整合性を確認できません。"
            );
        } else if snapshot.is_empty() {
            store::replay(&mut db, seed, "starter")?;
        }
        Ok(Self { db, upgraded })
    }
}

#[wasm_bindgen]
impl BrowserLedger {
    #[wasm_bindgen(constructor)]
    pub fn new(snapshot: &[u8], seed: &str) -> Result<Self, JsValue> {
        Self::open(snapshot, seed, false).map_err(js_error)
    }

    pub fn from_file(snapshot: &[u8]) -> Result<Self, JsValue> {
        Self::open(snapshot, "", true).map_err(js_error)
    }

    pub fn upgraded(&self) -> bool {
        self.upgraded
    }

    pub fn replay(&mut self, events: &str) -> Result<String, JsValue> {
        let (posted, existing) = store::replay(&mut self.db, events, "events").map_err(js_error)?;
        Ok(format!("posted {posted}, already posted {existing}"))
    }

    pub fn query(&mut self, route: &str, query: &str) -> Result<String, JsValue> {
        let tx = self.db.transaction().map_err(js_error)?;
        api::read(&tx, route, query)
            .map(|v| v.to_string())
            .map_err(js_error)
    }

    pub fn change(&mut self, route: &str, body: &str) -> Result<String, JsValue> {
        api::write(&mut self.db, route, body.as_bytes())
            .map(|v| v.to_string())
            .map_err(js_error)
    }

    pub fn snapshot(&mut self) -> Result<Vec<u8>, JsValue> {
        self.db
            .serialize(MAIN_DB)
            .map(|data| data.to_vec())
            .map_err(js_error)
    }
}

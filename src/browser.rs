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

    pub fn qas_buffer(user: &str) -> Result<String, JsValue> {
        let buffer = crate::authorization::buffer(user).map_err(js_error)?;
        serde_json::to_string(buffer).map_err(js_error)
    }

    pub fn qas_check(user: &str, transaction: &str, company: &str) -> Result<String, JsValue> {
        let checks = crate::authorization::check(user, transaction, company).map_err(js_error)?;
        serde_json::to_string(&checks).map_err(js_error)
    }

    pub fn for_company(code: &str, seed: &str) -> Result<Self, JsValue> {
        let mut ledger = Self::open(&[], "", false).map_err(js_error)?;
        store::initialize_company(&ledger.db, code).map_err(js_error)?;
        store::replay(&mut ledger.db, seed, "starter").map_err(js_error)?;
        Ok(ledger)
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

    pub fn pool_plan(
        &self,
        header: &BrowserLedger,
        day: &str,
        direction: &str,
        target: &str,
        minimum: &str,
        maximum: &str,
    ) -> Result<String, JsValue> {
        crate::concentration(
            &self.db, &header.db, day, direction, target, minimum, maximum,
        )
        .map(|v| v.to_string())
        .map_err(js_error)
    }

    pub fn change(&mut self, route: &str, body: &str) -> Result<String, JsValue> {
        api::write(&mut self.db, route, body.as_bytes())
            .map(|v| v.to_string())
            .map_err(js_error)
    }

    /// Create read-only teaching projections on this in-memory connection.
    pub fn training_tables(&mut self) -> Result<(), JsValue> {
        self.db
            .execute_batch(include_str!("training.sql"))
            .map_err(js_error)
    }

    /// Execute a single bounded SELECT against the learner's own ledger.
    pub fn select(&mut self, sql: &str) -> Result<String, JsValue> {
        use rusqlite::{limits::Limit, types::ValueRef};
        use serde_json::{Value, json};
        let run = |db: &Connection| -> Result<String> {
            let text = sql.trim().trim_end_matches(';').trim();
            ensure!(
                text.len() <= 8192 && !text.contains(';'),
                "一度に一つの SELECT を入力してください"
            );
            let first = text.split_whitespace().next().unwrap_or("");
            ensure!(
                first.eq_ignore_ascii_case("select") || first.eq_ignore_ascii_case("with"),
                "SELECT または WITH を使用してください"
            );
            let mut statement = db.prepare(text)?;
            ensure!(statement.readonly(), "この照会端末は読取専用です");
            let columns: Vec<String> = statement.column_names().map(str::to_owned).collect();
            let mut cursor = statement.query([])?;
            let mut rows = Vec::new();
            while let Some(row) = cursor.next()? {
                ensure!(
                    rows.len() < 500,
                    "結果が500件を超えました。条件を絞ってください"
                );
                let mut values = Vec::new();
                for i in 0..columns.len() {
                    values.push(match row.get_ref(i)? {
                        ValueRef::Null => Value::Null,
                        ValueRef::Integer(n) => json!(n),
                        ValueRef::Real(n) => json!(n),
                        ValueRef::Text(t) => json!(std::str::from_utf8(t)?),
                        ValueRef::Blob(_) => json!("[binary]"),
                    });
                }
                rows.push(values);
            }
            Ok(json!({"columns":columns,"rows":rows}).to_string())
        };
        let limit = Limit::SQLITE_LIMIT_LENGTH;
        let old = self.db.set_limit(limit, 131072).map_err(js_error)?;
        let mut steps = 0;
        self.db
            .progress_handler(
                1000,
                Some(move || {
                    steps += 1;
                    steps > 2000
                }),
            )
            .map_err(js_error)?;
        let result = run(&self.db);
        self.db
            .progress_handler(0, None::<fn() -> bool>)
            .map_err(js_error)?;
        self.db.set_limit(limit, old).map_err(js_error)?;
        result.map_err(js_error)
    }

    pub fn snapshot(&mut self) -> Result<Vec<u8>, JsValue> {
        self.db
            .serialize(MAIN_DB)
            .map(|data| data.to_vec())
            .map_err(js_error)
    }
}

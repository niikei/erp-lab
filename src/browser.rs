use crate::{api, store};
use anyhow::Result;
use rusqlite::{Connection, MAIN_DB};
use wasm_bindgen::prelude::*;

fn js_error(error: impl std::fmt::Display) -> JsValue {
    JsError::new(&format!("{error:#}")).into()
}

#[wasm_bindgen]
pub struct BrowserLedger {
    db: Connection,
}

#[wasm_bindgen]
impl BrowserLedger {
    #[wasm_bindgen(constructor)]
    pub fn new(snapshot: &[u8], seed: &str) -> Result<BrowserLedger, JsValue> {
        let open = || -> Result<Connection> {
            let mut db = Connection::open_in_memory()?;
            if !snapshot.is_empty() {
                db.deserialize_read_exact(MAIN_DB, snapshot, snapshot.len(), false)?;
            }
            let mut db = store::configure(db, true)?;
            if snapshot.is_empty() {
                store::replay(&mut db, seed, "starter")?;
            }
            Ok(db)
        };
        Ok(Self {
            db: open().map_err(js_error)?,
        })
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

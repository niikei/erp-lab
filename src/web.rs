use crate::{report, store};
use anyhow::{Result, anyhow, bail, ensure};
use rusqlite::{Connection, params};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    fs,
    io::{Read, Write},
    path::Path,
};
use tiny_http::{Header, Method, Request, Response, Server, StatusCode};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct BankFileRequest {
    day: String,
    xml: String,
    commit: bool,
}

fn grid(text: &str) -> Value {
    let mut lines = text.lines();
    let columns: Vec<_> = lines.next().unwrap_or_default().split('\t').collect();
    let rows: Vec<Vec<_>> = lines.map(|line| line.split('\t').collect()).collect();
    json!({ "columns": columns, "rows": rows })
}

fn read_api(db: &Connection, route: &str, query: &str) -> Result<Value> {
    let q: HashMap<_, _> = form_urlencoded::parse(query.as_bytes()).collect();
    let field = |k: &str| {
        q.get(k)
            .map(|v| v.as_ref())
            .ok_or_else(|| anyhow!("missing {k}"))
    };
    if route == "/api/context" {
        let (latest, closed): (Option<String>, Option<String>) = db.query_row(
            "SELECT max(day), (SELECT max(last_day) FROM periods) FROM documents",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        let mut stmt = db.prepare("SELECT last_day FROM periods ORDER BY last_day DESC")?;
        let periods = stmt
            .query_map([], |r| r.get::<_, String>(0))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let next = match (latest.as_deref(), closed.as_deref()) {
            (Some(d), Some(c)) if d == c => store::date(d)?
                .succ_opt()
                .map(|day| day.to_string())
                .filter(|s| s.len() == 10),
            _ => latest.clone(),
        };
        return Ok(
            json!({"latest":latest,"periods":periods,"next":next,"company":"L001","currency":"JPY"}),
        );
    }
    let day = field("day")?;
    store::date(day)?;
    let ledger = crate::ledger::Ledger::parse(q.get("ledger").map(|s| s.as_ref()).unwrap_or("0L"))?;
    match route {
        "/api/overview" => Ok(
            json!({"trial":grid(&report::run(db, day, "trial")?), "income":grid(&report::run(db, day, "income")?), "review":grid(&report::run(db, day, "close-review")?)}),
        ),
        "/api/report" => {
            let name = field("name")?;
            ensure!(name != "all", "select one report");
            Ok(grid(&report::run_in(db, day, name, ledger)?))
        }
        "/api/account" => Ok(grid(&report::account(db, day, field("code")?, ledger)?)),
        "/api/trace" => {
            let tables = report::trace_tables(db, field("id")?, day)?;
            Ok(
                json!({"header":grid(&tables[0]),"entries":grid(&tables[1]),"sources":grid(&tables[2]),"subsequent":grid(&tables[3]),"centers":grid(&tables[4])}),
            )
        }
        "/api/documents" => {
            let search = q.get("q").map(|s| s.as_ref()).unwrap_or("");
            let page = q
                .get("page")
                .map(|s| s.parse::<u32>())
                .transpose()?
                .unwrap_or(0);
            let filter = "FROM documents WHERE day<=?1 AND (instr(lower(id),lower(?2))>0 OR instr(lower(kind),lower(?2))>0 OR instr(lower(arguments),lower(?2))>0)";
            let count: i64 =
                db.query_row(&format!("SELECT count(*) {filter}"), [day, search], |r| {
                    r.get(0)
                })?;
            let sql = format!(
                "SELECT day,id,kind,arguments {filter} ORDER BY seq DESC LIMIT 50 OFFSET ?3"
            );
            let mut result = grid(&report::table(
                db,
                &sql,
                params![day, search, i64::from(page) * 50],
            )?);
            result["count"] = json!(count);
            Ok(result)
        }
        _ => bail!("unknown endpoint"),
    }
}

struct Reply(u16, &'static str, Vec<u8>);
impl Reply {
    fn json(code: u16, value: Value) -> Self {
        Self(
            code,
            "application/json; charset=utf-8",
            value.to_string().into_bytes(),
        )
    }
}
fn header<'a>(r: &'a Request, name: &'static str) -> Option<&'a str> {
    r.headers()
        .iter()
        .find(|h| h.field.equiv(name))
        .map(|h| h.value.as_str())
}
fn dispatch(req: &mut Request, path: &Path, address: &str) -> Result<Reply> {
    if header(req, "Host") != Some(address) {
        return Ok(Reply::json(
            403,
            json!({"error":"open the displayed loopback address"}),
        ));
    }
    let (route, query) = req.url().split_once('?').unwrap_or((req.url(), ""));
    if req.method() == &Method::Get {
        let static_file: Option<(&str, &[u8])> = match route {
            "/" => Some((
                "text/html; charset=utf-8",
                include_bytes!("../ui/index.html"),
            )),
            "/ui.js" => Some((
                "text/javascript; charset=utf-8",
                include_bytes!("../ui/ui.js"),
            )),
            "/style.css" => Some(("text/css; charset=utf-8", include_bytes!("../ui/style.css"))),
            _ => None,
        };
        if let Some((mime, bytes)) = static_file {
            return Ok(Reply(200, mime, bytes.to_vec()));
        }
        if let Some((file, mime)) = match route {
            "/reference.html" => Some(("output/reference.html", "text/html; charset=utf-8")),
            "/pdf/erp-lab.pdf" => Some(("output/pdf/erp-lab.pdf", "application/pdf")),
            _ => None,
        } {
            return Ok(
                match fs::read(Path::new(env!("CARGO_MANIFEST_DIR")).join(file)) {
                    Ok(data) => Reply(200, mime, data),
                    Err(_) => Reply::json(
                        404,
                        json!({"error":"book assets unavailable in this checkout"}),
                    ),
                },
            );
        }
        if matches!(
            route,
            "/api/context"
                | "/api/overview"
                | "/api/report"
                | "/api/account"
                | "/api/trace"
                | "/api/documents"
        ) {
            let mut db = store::database(path, false, true)?;
            let snapshot = db.transaction()?;
            return Ok(Reply::json(200, read_api(&snapshot, route, query)?));
        }
    }
    if req.method() == &Method::Post
        && matches!(route, "/api/post" | "/api/simulate" | "/api/bank-file")
    {
        let simulation = route == "/api/simulate";
        let bank_file = route == "/api/bank-file";
        if header(req, "Origin") != Some(format!("http://{address}").as_str()) {
            return Ok(Reply::json(
                403,
                json!({"error":"posting requires the local workbench origin"}),
            ));
        }
        ensure!(
            header(req, "Content-Type").and_then(|v| v.split(';').next())
                == Some("application/json"),
            "expected application/json"
        );
        let mut data = Vec::new();
        let limit = if bank_file { 2 * 1024 * 1024 } else { 16384 };
        req.as_reader().take(limit + 1).read_to_end(&mut data)?;
        ensure!(data.len() as u64 <= limit, "request exceeds {limit} bytes");
        let mut db = store::database(path, false, false)?;
        if bank_file {
            let input: BankFileRequest = serde_json::from_slice(&data)?;
            let result = crate::bank_file::import(&mut db, &input.day, &input.xml, input.commit)?;
            return Ok(Reply::json(
                200,
                json!({"status":result.status,"document":result.document,"entries":grid(&result.detail)}),
            ));
        }
        let tokens: Vec<String> = serde_json::from_slice(&data)?;
        let input: Vec<_> = tokens.iter().map(String::as_str).collect();
        if simulation {
            let preview = store::simulate(&mut db, &input)?;
            return Ok(Reply::json(
                200,
                json!({"existing":preview.existing,
              "entries":grid(&preview.entries),"movements":grid(&preview.movements),
              "clearing":grid(&preview.clearing),"controls":grid(&preview.controls),"dunning":grid(&preview.dunning),"payments":grid(&preview.payments),"centers":grid(&preview.centers)}),
            ));
        }
        let created = store::post(&mut db, &input)?;
        return Ok(Reply::json(200, json!({"posted":created})));
    }
    Ok(Reply::json(404, json!({"error":"unknown route"})))
}

pub fn serve(path: &Path, port: u16) -> Result<()> {
    store::database(path, false, true)?;
    let server = Server::http(("127.0.0.1", port)).map_err(|e| anyhow!("{e}"))?;
    let address = server.server_addr().to_string();
    println!("ERP Lab   http://{address}");
    std::io::stdout().flush()?;
    for mut request in server.incoming_requests() {
        let Reply(status, mime, body) = dispatch(&mut request, path, &address)
            .unwrap_or_else(|e| Reply::json(400, json!({"error":format!("{e:#}")})));
        let response = Response::from_data(body)
            .with_status_code(StatusCode(status))
            .with_header(Header::from_bytes("Content-Type", mime).unwrap())
            .with_header(Header::from_bytes("Cache-Control", "no-store").unwrap())
            .with_header(Header::from_bytes("X-Content-Type-Options", "nosniff").unwrap());
        // Navigation may cancel a request while SQLite finishes a report.
        let _ = request.respond(response);
    }
    Ok(())
}

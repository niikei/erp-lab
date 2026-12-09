use crate::{api, store};
use anyhow::{Result, anyhow, ensure};
use serde_json::{Value, json};
use std::{
    fs,
    io::{Read, Write},
    path::Path,
};
use tiny_http::{Header, Method, Request, Response, Server, StatusCode};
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
    let url = req.url().to_owned();
    let (route, query) = url.split_once('?').unwrap_or((&url, ""));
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
            "/transport.js" => Some((
                "text/javascript; charset=utf-8",
                include_bytes!("../ui/transport.js"),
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
                | "/api/gl-items"
                | "/api/account-periods"
                | "/api/statement-comparison"
                | "/api/posting-period"
                | "/api/pool-interest"
                | "/api/bank-balances"
                | "/api/cash-position"
                | "/api/cash-forecast"
                | "/api/journal-entry"
                | "/api/trace"
                | "/api/documents"
        ) {
            let mut db = store::database(path, false, true)?;
            let snapshot = db.transaction()?;
            return Ok(Reply::json(200, api::read(&snapshot, route, query)?));
        }
    }
    if req.method() == &Method::Post
        && matches!(route, "/api/post" | "/api/simulate" | "/api/bank-file")
    {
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
        return Ok(Reply::json(200, api::write(&mut db, route, &data)?));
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

"""Read, post, retry and reopen a student's ledger through the loopback workbench."""

import json
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


def exercise(executable, path):
    def cli(*args):
        return subprocess.check_output([executable, *args], text=True)

    cli("init", path)
    cli("run", path, "cases/month-one.erp")
    cli("run", path, "cases/month-two.erp")
    server = subprocess.Popen(
        [executable, "serve", path, "0"], stdout=subprocess.PIPE, text=True
    )
    try:
        address = server.stdout.readline().split()[-1]

        def read(route, **query):
            with urlopen(
                address + route + "?" + urlencode(query), timeout=10
            ) as response:
                return json.load(response)

        def post(tokens, origin=address, route="/api/post"):
            req = Request(
                address + route,
                data=json.dumps(tokens).encode(),
                headers={"Content-Type": "application/json", "Origin": origin},
            )
            try:
                with urlopen(req, timeout=10) as response:
                    return response.status, json.load(response)
            except HTTPError as exc:
                return exc.code, json.load(exc)

        apr, may, june = "2026-04-30", "2026-05-31", "2026-06-01"
        assert read("/api/context")["next"] == june
        closed = read("/api/posting-period", day=may, posting=apr)
        assert closed["coveringClose"] == {"through": apr, "id": "APR"}
        assert closed["closedThrough"] == may
        assert closed["history"]["rows"][0] == [may, apr, "MAY"]
        assert (
            read("/api/posting-period", day=apr, posting=may)["coveringClose"] is None
        )
        books = read("/api/overview", day=apr)
        assert ["1000", "Bank", "340000", "30000", "310000", "0"] in books["trial"][
            "rows"
        ]
        assert books["income"]["rows"][-1][-1] == "50000"
        assert read("/api/bank-balances", day=apr, through=apr)["balance"] is None
        assert read("/api/cash-position", day=apr)["raw"] is None
        assert (
            read("/api/cash-forecast", day=apr, until=apr, reserve="0")["actual"]
            == "310000"
        )
        account = read("/api/account", day=apr, code="1210")
        assert [r[1] for r in account["rows"]] == ["MAT", "WAGE", "FG"]
        assert sum(int(r[-1]) for r in account["rows"]) == 40000
        trace = read("/api/trace", day=apr, id="GRK")
        assert "PK" in [r[1] for r in trace["sources"]["rows"]]
        assert not trace["subsequent"]["rows"]
        assert "PAY-K" in [
            r[1] for r in read("/api/trace", day=may, id="GRK")["subsequent"]["rows"]
        ]
        try:
            read("/api/trace", day=apr, id="PAY-K")
        except HTTPError as err:
            assert err.code == 400
        else:
            raise AssertionError("future document was visible")
        assert read("/api/documents", day=apr, q="aster")["count"] == 2
        tokens = [
            june,
            "J-01",
            "journal",
            "RENT-01",
            june,
            "5100",
            "D",
            "500",
            "1000",
            "C",
            "500",
        ]
        assert post(tokens, origin="null")[0] == 403
        status, simulated = post(tokens, route="/api/simulate")
        assert status == 200 and not simulated["existing"]
        assert [r[-1] for r in simulated["entries"]["rows"]] == ["500", "-500"]
        assert read("/api/documents", day=june, q="J-01")["count"] == 0
        assert post(tokens[:-1] + ["499"])[0] == 400
        assert read("/api/documents", day=june, q="J-01")["count"] == 0
        assert post(tokens) == (200, {"posted": True})
        assert post(tokens) == (200, {"posted": False})
        assert post(tokens, route="/api/simulate")[1]["existing"]
        assert post(tokens[:-1] + ["600"])[0] == 400
        assert read("/api/overview", day=apr) == books
        assert "5100\tOperating expenses\t500" in cli("trace", path, "J-01", june)
        assert read("/api/report", day=june, name="income")["rows"][-1][-1] == "-500"
        print(
            "Workbench: historical drill-down, month cutoff, posting, retry and CLI reopen verified"
        )
    finally:
        server.terminate()
        server.wait(timeout=10)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as directory:
        exercise(str(Path(sys.argv[1]).resolve()), str(Path(directory) / "training.db"))

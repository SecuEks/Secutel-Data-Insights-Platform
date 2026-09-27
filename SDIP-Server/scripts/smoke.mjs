// scripts/smoke.mjs v2 — file-independent
const B = "http://127.0.0.1:4000";
const T = "sdip-local-dev-token";
const DS = "5d2d2a48-76db-43e5-a413-e2368351aba5";
let pass = 0, fail = 0;
const ok = (n, d) => { pass++; console.log("OK   " + n + (d !== undefined ? " :: " + d : "")); };
const no = (n, d) => { fail++; console.log("FAIL " + n + " :: " + d); };

async function req(method, path, opts) {
  opts = opts || {};
  const headers = {};
  if (!opts.noAuth) headers.Authorization = "Bearer " + T;
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  try {
    const res = await fetch(B + path, {
      method, headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const ct = res.headers.get("content-type") || "";
    if (opts.raw || /pdf|spreadsheetml|csv/.test(ct)) {
      const size = (await res.arrayBuffer()).byteLength;
      return { status: res.status, size: size, headers: res.headers };
    }
    let data = null;
    try { data = await res.json(); } catch (e) {}
    return { status: res.status, data: data, headers: res.headers };
  } catch (e) {
    return { status: 0, err: String(e), headers: new Headers() };
  }
}

let r = await req("GET", "/api/auth/me");
if (r.status !== 200) { no("server", r.err || r.status); process.exit(1); }
ok("server reachable");
ok("/auth/me", r.data.data.email);
let r2 = await req("GET", "/api/auth/me", { noAuth: true });
r2.status === 401 ? ok("no-token -> 401") : no("no-token", r2.status);

let ds = await req("GET", "/api/datasets");
ok("/datasets", ((ds.data.data) || []).length + " datasets");

let op = await req("GET", "/api/reports/options?datasetId=" + DS);
let files = (op.data.data && op.data.data.files) || [];
ok("/reports/options", files.length + " files");

let vv = files.find(function(f) { return f.filename.indexOf("VV Maintenance") === 0 && f.status === "PROCESSED"; });
let ic = files.find(function(f) { return f.filename.indexOf("Inactive Cameras") === 0 && f.record_count > 900; });
vv ? ok("VV file", vv.record_count + " records, " + vv.filename) : no("VV file", "not found");
ic ? ok("IC file", ic.record_count + " records, " + ic.filename) : no("IC file", "not found");

if (vv) {
  let x = await req("GET", "/api/reports/VV_MAINTENANCE?datasetId=" + DS + "&fileId=" + vv.id);
  let d = x.data && x.data.data;
  if (x.status !== 200 || !d) no("VV CLEAN", x.status);
  else {
    let rows = (d.analyses[0] && d.analyses[0].rows) || [];
    (rows.length >= 14 && rows.length <= 22)
      ? ok("VV categories collapsed to range", rows.length)
      : no("VV categories", rows.length + " (expected 14-22)");

    let top = rows[0];
    (top && top.dimension === "Streaming" && top.value > 2000)
      ? ok("VV top category = Streaming", top.value)
      : no("VV top category", top ? top.dimension + "=" + top.value : "empty");

    let total = d.sourceRecords;
    let sum = rows.reduce(function(a,b) { return a + b.value; }, 0);
    (sum > 0 && sum <= total)
      ? ok("VV row sum <= sourceRecords", sum + " <= " + total)
      : no("VV row sum", sum + " vs " + total);

    d.periodStart ? ok("VV period computed", d.periodStart.slice(0,10) + " -> " + d.periodEnd.slice(0,10))
                  : no("VV period", "missing");

    let n = d.analyses[0].normalization;
    (n && n.applied && n.collapsed > 100)
      ? ok("VV normalization active", n.collapsed + " collapsed")
      : no("VV normalization", n ? n.applied : "n/a");

    let raw = await req("GET", "/api/reports/VV_MAINTENANCE?datasetId=" + DS + "&fileId=" + vv.id + "&cleaningMode=RAW");
    let dr = raw.data && raw.data.data;
    let rawRows = (dr && dr.analyses[0] && dr.analyses[0].rows) || [];
    rawRows.length > rows.length
      ? ok("VV RAW > CLEAN categories", rawRows.length + " > " + rows.length)
      : no("VV RAW", rawRows.length + " vs " + rows.length);
  }
}

if (ic) {
  let x = await req("GET", "/api/reports/INACTIVE_CAMERAS?datasetId=" + DS + "&fileId=" + ic.id);
  let d = x.data && x.data.data;
  if (x.status !== 200 || !d) no("IC generate", x.status);
  else {
    let owners = (d.analyses[0] && d.analyses[0].rows) || [];
    let sites = (d.analyses[1] && d.analyses[1].rows) || [];

    (owners.length >= 15 && owners.length <= 25)
      ? ok("IC owner count in range", owners.length)
      : no("IC owner count", owners.length);

    let ot = owners.reduce(function(a,b) { return a + b.value; }, 0);
    (ot > 0) ? ok("IC owner total > 0", ot) : no("IC owner total", ot);

    sites.length === 15
      ? ok("IC top sites = 15")
      : no("IC top sites", sites.length);

    let st = sites.reduce(function(a,b) { return a + b.value; }, 0);
    (st > 0 && st <= ot)
      ? ok("IC top-site sum <= owner total", st + " <= " + ot)
      : no("IC top-site sum", st + " vs " + ot);

    let topSite = sites[0];
    (topSite && topSite.value >= 5)
      ? ok("IC top site has real count", topSite.dimension + "=" + topSite.value)
      : no("IC top site", topSite ? topSite.value : "empty");

    let topOwner = owners[0];
    (topOwner && topOwner.value > 0)
      ? ok("IC top owner has real count", topOwner.dimension + "=" + topOwner.value)
      : no("IC top owner", "empty");
  }
}

let savedId = null;
if (ic) {
  let x = await req("POST", "/api/reports/generate", {
    body: { title: "SMOKE TEST", report_type: "INACTIVE_CAMERAS", dataset_id: DS, file_id: ic.id }
  });
  let d = x.data && x.data.data;
  if (x.status === 201 && d && d.report && d.report.id) {
    savedId = d.report.id;
    ok("POST /generate", savedId.slice(0,8));
  } else no("POST /generate", x.status);
}

if (savedId) {
  let m = await req("GET", "/api/reports/" + savedId + "/model");
  let model = m.data && m.data.data && m.data.data.model;
  (m.status === 200 && model && model.analyses && model.analyses.length === 2)
    ? ok("GET /model", "2 analyses") : no("GET /model", m.status);

  let formats = ["pdf", "xlsx", "csv"];
  for (let i = 0; i < formats.length; i++) {
    let fmt = formats[i];
    let e = await req("GET", "/api/reports/" + savedId + "/export/" + fmt, { raw: true });
    if (e.status !== 200) no("export " + fmt, "status " + e.status);
    else if (e.size < 500) no("export " + fmt, "too small " + e.size);
    else ok("export " + fmt, (e.size / 1024).toFixed(1) + " KB");
  }
}

let errCases = [
  ["bad type",   "GET", "/api/reports/NOPE?datasetId=" + DS + "&fileId=x", 400],
  ["no dsId",    "GET", "/api/reports/VV_MAINTENANCE?fileId=x", 400],
  ["no fId",     "GET", "/api/reports/VV_MAINTENANCE?datasetId=" + DS, 400],
  ["unk id",     "GET", "/api/reports/00000000-0000-0000-0000-000000000000/model", 404],
  ["unk export", "GET", "/api/reports/00000000-0000-0000-0000-000000000000/export/pdf", 404],
  ["bad fmt",    "GET", "/api/reports/" + savedId + "/export/docx", 400]
];
for (let i = 0; i < errCases.length; i++) {
  let c = errCases[i];
  let x = await req(c[1], c[2]);
  x.status === c[3] ? ok(c[0], x.status) : no(c[0], "expected " + c[3] + ", got " + x.status);
}
let na = await req("POST", "/api/reports/generate", { noAuth: true, body: {} });
na.status === 401 ? ok("no auth", 401) : no("no auth", na.status);
let nt = await req("POST", "/api/reports/generate", { body: { report_type: "VV_MAINTENANCE" } });
nt.status === 400 ? ok("no title", 400) : no("no title", nt.status);
let nb = await req("POST", "/api/reports/generate", { body: { title: "x", report_type: "NOPE", dataset_id: "d", file_id: "f" } });
nb.status === 400 ? ok("bad type post", 400) : no("bad type post", nb.status);

if (vv) {
  let before = ((await req("GET", "/api/reports")).data || {}).data || [];
  await req("POST", "/api/reports/generate", {
    body: { title: "PREVIEW", report_type: "VV_MAINTENANCE", dataset_id: DS, file_id: vv.id, preview_only: true }
  });
  let after = ((await req("GET", "/api/reports")).data || {}).data || [];
  after.length === before.length
    ? ok("preview not persisted", before.length + " -> " + after.length)
    : no("preview persisted", before.length + " -> " + after.length);
}

if (savedId) {
  let x = await req("DELETE", "/api/reports/" + savedId);
  x.status === 204 ? ok("DELETE") : no("DELETE", x.status);
}

console.log("");
console.log("========================================");
console.log("  " + pass + " passed, " + fail + " failed");
console.log("========================================");
process.exit(fail > 0 ? 1 : 0);

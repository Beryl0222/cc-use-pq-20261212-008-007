import assert from "node:assert/strict";
import test from "node:test";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { command } from "../src/main.js";
import { archive } from "../src/observations/archive.js";
import { readLog } from "../src/xml/ledger-reader.js";
import { full, logs } from "../examples/fixtures.js";
import { sharingProject, scaleProject, seededShuffle } from "../examples/sharing-fixture.js";
import {
  resolveWaitlist,
  resolveWaitlistPair,
  seatUsageBasis,
  allocateSharedWaitlist,
  WAITLIST_EVENT_LIMIT,
  type SharedWaitlistReport,
} from "../src/lesson/waitlist.js";
import { resolveSharing } from "../src/lesson/sharing.js";
import { resolveWaitlist as resolveWaitlistTop } from "../src/waitlist.js";
import { resolveSharedPair as resolveSharedPairShim } from "../src/lesson/shared-roster.js";
import { sharedSeatAssignments as sharedSeatAssignmentsRosterShim } from "../src/roster/waitlist.js";
import { sharedSeatAssignments } from "../src/lesson/roster.js";

const AT = 200;
const GROUP = "share-dawn-dusk";

function resolve(sources: Parameters<typeof logs>[0], n = 17, at = AT) {
  return resolveWaitlist(logs(sources, n), at, GROUP) as SharedWaitlistReport;
}

test("shared pair resolves qualifications, cross confirmation and shared quota into three buckets", () => {
  const f = sharingProject();
  const r = resolve(f.sources);
  assert.equal(r.status, "ok");
  assert.equal(r.group.adjacent, true);
  assert.deepEqual([r.group.first, r.group.second, r.group.quota, r.group.deadline], ["dawn", "dusk", 2, 160]);

  const byId = new Map(r.decisions.map(row => [row.id, row]));
  const outcome = (id: string) => [byId.get(id)!.outcome, byId.get(id)!.grant, byId.get(id)!.code] as const;

  // Effective handling: ordinary capacity first, then the two shared quota seats.
  assert.deepEqual(outcome("dawn-app-1"), ["accepted", "direct", "direct-seat"]);
  assert.deepEqual(outcome("dawn-app-2"), ["accepted", "direct", "direct-seat"]);
  assert.deepEqual(outcome("dawn-app-3"), ["accepted", "direct", "direct-seat"]);
  assert.deepEqual(outcome("dusk-app-1"), ["accepted", "direct", "direct-seat"]);
  assert.deepEqual(outcome("dusk-app-cross"), ["accepted", "direct", "direct-seat"]);
  assert.deepEqual(outcome("dusk-app-2"), ["accepted", "direct", "direct-seat"]);
  assert.deepEqual(outcome("dawn-app-w1"), ["accepted", "shared", "shared-waitlist-promoted"]);
  assert.deepEqual(outcome("dawn-app-w2"), ["accepted", "shared", "shared-waitlist-promoted"]);

  // Still waiting with stable queue positions.
  assert.deepEqual(r.waiting.map(row => [row.id, row.queuePosition, row.code]), [
    ["dawn-app-w3", 1, "shared-quota-exhausted"],
    ["dusk-app-w1", 2, "shared-quota-exhausted"],
  ]);

  // Failure reasons: revocation, timely confirmation of the other class, duplicate.
  assert.deepEqual(r.failed.map(row => [row.id, row.code, row.reason]), [
    ["dawn-app-cross", "confirmed-elsewhere", "confirmed another class before deadline"],
    ["dawn-app-dup", "duplicate-learner", "another reservation for learner"],
    ["dawn-app-revoked", "qualification-revoked", "qualification revoked"],
  ]);

  assert.deepEqual(r.totals, {
    events: 14,
    reservations: 13,
    confirmations: 1,
    revocations: 1,
    applications: 13,
    accepted: 8,
    acceptedSeats: 10,
    directAccepted: 6,
    sharedAccepted: 2,
    waiting: 2,
    waitingSeats: 2,
    failed: 3,
    available: { dawn: 0, dusk: 0 },
    availableSeats: 0,
    directEnrolled: { dawn: 4, dusk: 4 },
    effectiveEnrolled: { dawn: 6, dusk: 4 },
    waitlistTotal: 2,
    waitlistSeats: 2,
    shared: { quota: 2, used: 2, remaining: 0, applications: 2 },
  });
  assert.match(r.receipt.digest, /^[0-9a-f]{64}$/);
  assert.equal(r.receipt.digest, "a0c42fe97886393b7185685ff3068d86bc7efa742c4ee960f68ea1f7cb518e6e");
});

test("seat-use basis is returned verbatim with real byte ranges and the independent plans survive", () => {
  const f = sharingProject();
  const r = resolve(f.sources, 1);
  const w1 = r.decisions.find(row => row.id === "dawn-app-w1")!;
  assert.equal(w1.basis.length, 1);
  const ref = w1.basis[0]!;
  assert.equal(ref.origin, "bookings");
  assert.equal(ref.ordinal, 6);
  const raw = full(f.sources.bookings);
  assert.ok(raw.subarray(ref.from, ref.to).toString("utf8").includes('id="dawn-app-w1"'));
  assert.equal(ref.canonical, w1.basis[0]!.canonical);
  // The shared grant also cites the sharing arrangement's own original range.
  assert.ok(w1.evidence.some(item => item.origin === "schedule" && item.ordinal === 3));
  assert.deepEqual(seatUsageBasis(r, "dawn-app-w1").map(row => row.id), ["dawn-app-w1"]);
  assert.throws(() => seatUsageBasis(r, "missing"), /unknown waitlist application/);

  // Each class keeps the plan its own reservation records independently support.
  assert.deepEqual(r.plans.dawn.accepted.map(row => row.id), ["dawn-app-1", "dawn-app-2", "dawn-app-3"]);
  assert.equal(r.plans.dawn.enrolled, 4);
  assert.deepEqual(r.plans.dusk.accepted.map(row => row.id),
    ["dusk-app-1", "dusk-app-cross", "dusk-app-2"]);
  assert.equal(r.plans.dusk.enrolled, 4);
  assert.deepEqual(r.plans.dawn.waiting.map(row => [row.id, row.reason]), [
    ["dawn-app-revoked", "not enough seats"],
    ["dawn-app-cross", "not enough seats"],
    ["dawn-app-w1", "not enough seats"],
    ["dawn-app-w2", "not enough seats"],
    ["dawn-app-dup", "another reservation for learner"],
    ["dawn-app-w3", "not enough seats"],
  ]);
});

test("arbitrary byte partitions keep the whole report identical", () => {
  const f = sharingProject();
  const expected = resolve(f.sources, 17);
  for (const n of [1, 2, 3, 7, 13, 64, 121, 1024, 16_384]) {
    const actual = resolve(f.sources, n);
    assert.deepEqual(actual, expected, "chunk size " + n);
  }
});

test("reordered events and duplicated delivery keep available seats, waitlist total and receipt stable", () => {
  const f = sharingProject();
  const base = resolve(f.sources);
  const business = (r: SharedWaitlistReport) => r.decisions.map(row =>
    [row.id, row.outcome, row.grant, row.code, row.queuePosition] as const);

  const shuffled = { schedule: f.sources.schedule, bookings: seededShuffle(f.sources.bookings, 20261212) };
  for (const n of [1, 17, 4096]) {
    const r = resolve(shuffled, n);
    assert.equal(r.receipt.digest, base.receipt.digest);
    assert.equal(r.totals.availableSeats, base.totals.availableSeats);
    assert.equal(r.totals.waitlistTotal, base.totals.waitlistTotal);
    assert.deepEqual(business(r), business(base));
  }

  // The same application and confirmation delivered again from a mirror source
  // merge into one canonical decision: no second seat, only extra witnesses.
  const duplicated = { ...shuffled, mirror: [f.records.dawnW1, f.records.confirmCross] };
  const r = resolve(duplicated, 1);
  assert.equal(r.receipt.digest, base.receipt.digest);
  assert.equal(r.totals.availableSeats, 0);
  assert.equal(r.totals.waitlistTotal, 2);
  assert.equal(r.totals.acceptedSeats, 10);
  const w1 = r.decisions.find(row => row.id === "dawn-app-w1")!;
  assert.equal(w1.outcome, "accepted");
  assert.equal(w1.grant, "shared");
  assert.equal(w1.basis.length, 2);
  assert.deepEqual(w1.basis.map(ref => ref.origin).sort(), ["bookings", "mirror"]);
  assert.equal(r.decisions.filter(row => row.learner === "pupil-w1").length, 2);
  assert.equal(r.decisions.filter(row => row.learner === "pupil-w1" && row.outcome === "accepted").length, 1);
});

test("confirmation boundary is half-open and review cutoff hides later events", () => {
  const f = sharingProject();
  const base = resolve(f.sources);
  // Confirmation exactly at the deadline is not timely ("before the final time").
  const atDeadline = {
    ...f.sources,
    bookings: f.sources.bookings.map(row => row.id === "confirm-cross-dusk" ? { ...row, at: 160 } : row),
  };
  const boundary = resolve(atDeadline, 17);
  const cross = boundary.decisions.find(row => row.id === "dawn-app-cross")!;
  assert.equal(cross.outcome, "accepted");
  assert.equal(cross.grant, "shared");
  assert.equal(cross.code, "shared-waitlist-promoted");
  assert.notEqual(boundary.receipt.digest, base.receipt.digest);

  // Before the confirmation exists at the review cutoff it cannot bind the learner.
  const early = resolve(f.sources, 17, 150);
  const earlyCross = early.decisions.find(row => row.id === "dawn-app-cross")!;
  assert.equal(earlyCross.outcome, "accepted");
  assert.equal(earlyCross.grant, "shared");

  // Before the revocation minute the qualification is still valid and the
  // revoked application enters the shared queue instead of failing.
  const beforeRevocation = resolve(f.sources, 17, 119);
  const revoked = beforeRevocation.decisions.find(row => row.id === "dawn-app-revoked")!;
  assert.notEqual(revoked.code, "qualification-revoked");
  assert.equal(revoked.outcome, "accepted");
});

test("tag and attribute aliases for the new event kinds parse through the byte stream", () => {
  const xml = Buffer.from([
    "<log>",
    "<session id=\"a1\" class=\"ca\" telescope=\"t1\" starts=\"100\" until=\"160\" region=\"n\" limit=\"2\"/>",
    "<session id=\"a2\" class=\"cb\" telescope=\"t1\" starts=\"160\" until=\"220\" region=\"n\" limit=\"2\"/>",
    "<pool id=\"pool-1\" first=\"a1\" second=\"a2\" slots=\"1\" confirm-by=\"160\"/>",
    "<reservation id=\"r1\" class=\"ca\" session=\"a1\" learner=\"l1\" created=\"80\" seats=\"1\"/>",
    "<reservation id=\"r2\" class=\"cb\" session=\"a2\" learner=\"l1\" created=\"81\" seats=\"1\"/>",
    "<confirm id=\"c1\" session=\"a2\" learner=\"l1\" time=\"150\"/>",
    "<cancel id=\"x1\" at=\"120\" learner=\"l2\"/>",
    "<reservation id=\"r3\" class=\"ca\" session=\"a1\" learner=\"l2\" created=\"82\" seats=\"1\"/>",
    "</log>",
  ].join("\n"));
  const doc = readLog("alias", [xml.subarray(0, 37), Buffer.alloc(0), xml.subarray(37)]);
  assert.equal(doc.rejected, 0);
  const data = archive([doc]);
  const r = resolveWaitlist(data, 200, "pool-1") as SharedWaitlistReport;
  assert.equal(r.status, "ok");
  assert.equal(r.group.quota, 1);
  assert.equal(r.group.deadline, 160);
  assert.deepEqual(r.decisions.map(row => [row.id, row.outcome, row.code]), [
    ["r1", "failed", "confirmed-elsewhere"],
    ["r2", "accepted", "direct-seat"],
    ["r3", "failed", "qualification-revoked"],
  ]);
  // Every one-byte partition of the alias document yields the same receipt.
  const oneByte = readLog("alias", (() => {
    const parts: Uint8Array[] = [];
    for (let i = 0; i < xml.length; i++) parts.push(xml.subarray(i, i + 1));
    return parts;
  })());
  const r1b = resolveWaitlist(archive([oneByte]), 200, "pool-1") as SharedWaitlistReport;
  assert.equal(r1b.receipt.digest, r.receipt.digest);
});

test("the 6000-event budget is handled deterministically and the boundary is enforced", () => {
  const s = scaleProject(WAITLIST_EVENT_LIMIT);
  const started = Date.now();
  const r = resolveWaitlist(s.data, s.at, "share-scale") as SharedWaitlistReport;
  assert.ok(Date.now() - started < 10_000);
  assert.equal(r.totals.events, 6000);
  assert.equal(r.decisions.length, 5980);
  assert.equal(r.totals.accepted + r.totals.waiting + r.totals.failed, 5980);

  const shuffled = { schedule: s.sources.schedule, bookings: seededShuffle(s.sources.bookings, 7) };
  const reordered = resolveWaitlist(logs(shuffled, 1), s.at, "share-scale") as SharedWaitlistReport;
  assert.equal(reordered.receipt.digest, r.receipt.digest);
  assert.deepEqual(reordered.totals, r.totals);

  const over = scaleProject(WAITLIST_EVENT_LIMIT + 1);
  assert.throws(
    () => resolveWaitlistPair(over.data, "scale-dawn", "scale-dusk", over.at, { quota: 50, deadline: 2000 }),
    /waitlist event limit exceeded: 6001 > 6000/,
  );
});

test("unknown pairs and arrangements stay reportable instead of crashing", () => {
  const f = sharingProject();
  const unknown = resolveWaitlistPair(f.data, "dawn", "ghost", AT);
  assert.equal(unknown.status, "unknown");
  if (unknown.status === "unknown") {
    assert.deepEqual(unknown.missing, ["ghost"]);
  }
  assert.throws(() => resolveWaitlist(f.data, AT, "missing-group"), /unknown sharing arrangement/);
});

test("compatibility entry points and the CLI expose the same resolution", async t => {
  const f = sharingProject();
  const viaShim = resolveSharing(f.data, AT, GROUP) as SharedWaitlistReport;
  const viaTop = resolveWaitlistTop(f.data, AT, GROUP) as SharedWaitlistReport;
  const viaRoster = sharedSeatAssignments(f.data, "dawn", "dusk", AT) as SharedWaitlistReport;
  const expected = resolve(f.sources);
  assert.equal(viaShim.receipt.digest, expected.receipt.digest);
  assert.equal(viaTop.receipt.digest, expected.receipt.digest);
  assert.equal(viaRoster.receipt.digest, expected.receipt.digest);

  const directory = await mkdtemp(join(tmpdir(), "shared-waitlist-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const schedule = join(directory, "schedule.log");
  const bookings = join(directory, "bookings.log");
  await writeFile(schedule, full(f.sources.schedule));
  await writeFile(bookings, full(f.sources.bookings));

  const cli = await command(["waitlist", "17", String(AT), GROUP, `schedule=${schedule}`, `bookings=${bookings}`]);
  assert.equal((cli as unknown as SharedWaitlistReport).receipt.digest, expected.receipt.digest);
  const batch = await command(["sharing", "1", String(AT), "all", `schedule=${schedule}`, `bookings=${bookings}`]);
  assert.equal((batch as unknown as { groups: SharedWaitlistReport[] }).groups[0]!.receipt.digest, expected.receipt.digest);
  const adhoc = await command(["waitlist", "1", String(AT), "dawn:dusk:2:160", `schedule=${schedule}`, `bookings=${bookings}`]);
  assert.equal((adhoc as unknown as SharedWaitlistReport).receipt.digest, expected.receipt.digest);
  const help = await command(["--help"]);
  assert.ok(typeof help === "string" && help.includes("waitlist CHUNK AT GROUP"));
  assert.equal(typeof resolveSharedPairShim, "function");
  assert.equal(typeof sharedSeatAssignmentsRosterShim, "function");
  const viaExtraShims = resolveSharedPairShim(f.data, "dawn", "dusk", AT) as SharedWaitlistReport;
  const viaRosterPath = sharedSeatAssignmentsRosterShim(f.data, "dawn", "dusk", AT) as SharedWaitlistReport;
  assert.equal(viaExtraShims.receipt.digest, expected.receipt.digest);
  assert.equal(viaRosterPath.receipt.digest, expected.receipt.digest);
});

test("default all selector batches arrangements and session-declared shared quota is honored", () => {
  const f = sharingProject();
  const batch = resolveWaitlist(f.data, AT);
  assert.equal(batch.type, "shared-waitlist-batch/1");
  if (batch.type !== "shared-waitlist-batch/1") {
    throw new Error("expected batch");
  }
  assert.equal(batch.groups.length, 1);
  assert.equal(batch.groups[0]!.status, "ok");

  // Shared quota carried as a session attribute when no sharing record exists.
  const xml = Buffer.from([
    "<log>",
    '<session id="s1" class="c1" telescope="t" starts="100" until="200" region="n" limit="1" shared="1"/>',
    '<session id="s2" class="c2" telescope="t" starts="200" until="300" region="n" limit="1"/>',
    '<reservation id="b1" class="c1" session="s1" learner="p1" created="10" seats="1"/>',
    '<reservation id="b2" class="c1" session="s1" learner="p2" created="20" seats="1"/>',
    '<reservation id="b3" class="c2" session="s2" learner="p3" created="30" seats="1"/>',
    "</log>",
  ].join("\n"));
  const data = archive([readLog("sessions", [xml])]);
  const r = resolveWaitlistPair(data, "s1", "s2", 200) as SharedWaitlistReport;
  assert.equal(r.status, "ok");
  assert.equal(r.group.quota, 1);
  assert.deepEqual(r.decisions.map(row => [row.id, row.outcome, row.grant]), [
    ["b1", "accepted", "direct"],
    ["b2", "accepted", "shared"],
    ["b3", "accepted", "direct"],
  ]);
});

test("pure allocator works on normalized events without a Collection", () => {
  const result = allocateSharedWaitlist({
    sessions: [
      { id: "a", classId: "ca", starts: 10, until: 20, limit: 1 },
      { id: "b", classId: "cb", starts: 20, until: 30, limit: 1 },
    ],
    applications: [
      { id: "e1", classId: "ca", session: "a", learner: "l", created: 1, seats: 1, witnesses: [] },
      { id: "e2", classId: "cb", session: "b", learner: "l", created: 2, seats: 1, witnesses: [] },
    ],
    confirmations: [
      { id: "c1", session: "b", learner: "l", at: 15, witnesses: [] },
    ],
    revocations: [],
  }, { id: null, first: "a", second: "b", quota: 0, deadline: 20 }, 100);
  const byId = new Map(result.decisions.map(row => [row.id, row]));
  assert.equal(byId.get("e1")!.outcome, "failed");
  assert.equal(byId.get("e1")!.code, "confirmed-elsewhere");
  assert.equal(byId.get("e2")!.outcome, "accepted");
  assert.equal(result.totals.availableSeats, 1);
});

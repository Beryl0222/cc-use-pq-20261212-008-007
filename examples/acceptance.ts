import assert from "node:assert/strict";
import { assess } from "../src/lesson/review.js";
import { issue, verify } from "../src/custody/snapshot.js";
import { certifyPacket, studyPacket } from "../src/custody/transcript.js";
import { logs, project } from "./fixtures.js";
import { sharingProject, seededShuffle } from "./sharing-fixture.js";
import { resolveWaitlistPair } from "../src/lesson/waitlist.js";

const sample = project();
const coarse = logs(sample.sources, 16384);
const fine = logs(sample.sources, 1);
assert.deepEqual(assess(coarse, "training", 180), assess(fine, "training", 180));
const receipt = issue(coarse, "training", 180);
assert.ok(receipt);
assert.deepEqual(verify(fine, receipt), { valid: true });
const output = studyPacket(coarse, receipt, 16_000);
assert.equal(output.ready, true);
assert.equal(certifyPacket(Buffer.from(output.xml), receipt).valid, true);
assert.equal(studyPacket(fine, receipt, output.bytes - 1).ready, false);
const missing = logs({ ...sample.sources, field: [sample.capture, { ...sample.sky, from: 111 }] }, 2);
const next = assess(missing, "training", 180);
assert.equal(next.status, "pending");
assert.equal(issue(missing, "training", 180), null);
console.log(JSON.stringify({ coarseEqualsFine: true, accepted: receipt.material.length, receipt: receipt.digest, bytes: output.bytes, partial: next.status }));

// Cross-class shared waitlist: the narrative scenario resolves identically
// under arbitrary byte splits, shuffled order and duplicate delivery.
const sharing = sharingProject();
const waitBase = resolveWaitlistPair(sharing.data, "dawn", "dusk", sharing.at);
assert.equal(waitBase.status, "ok");
if (waitBase.status !== "ok") {
  throw new Error("shared waitlist scenario must resolve");
}
assert.equal(waitBase.totals.availableSeats, 0);
assert.equal(waitBase.totals.waitlistTotal, 2);
assert.equal(waitBase.totals.acceptedSeats, 10);
for (const n of [1, 2, 13, 17, 1024]) {
  assert.deepEqual(resolveWaitlistPair(logs(sharing.sources, n), "dawn", "dusk", sharing.at), waitBase);
}
const shuffledSources = {
  schedule: sharing.sources.schedule,
  bookings: seededShuffle(sharing.sources.bookings, 20261212),
};
const shuffled = resolveWaitlistPair(logs(shuffledSources, 1), "dawn", "dusk", sharing.at);
assert.equal(shuffled.status, "ok");
if (shuffled.status === "ok") {
  assert.equal(shuffled.receipt.digest, waitBase.receipt.digest);
  assert.deepEqual(shuffled.totals, waitBase.totals);
}
const duplicated = resolveWaitlistPair(
  logs({ ...shuffledSources, mirror: [sharing.records.dawnW1, sharing.records.confirmCross] }, 1),
  "dawn", "dusk", sharing.at,
);
assert.equal(duplicated.status, "ok");
if (duplicated.status === "ok") {
  assert.equal(duplicated.receipt.digest, waitBase.receipt.digest);
  assert.equal(duplicated.totals.acceptedSeats, 10);
}
console.log(JSON.stringify({ waitlist: {
  receipt: waitBase.receipt.digest, availableSeats: waitBase.totals.availableSeats,
  waitlistTotal: waitBase.totals.waitlistTotal, accepted: waitBase.totals.accepted,
  failed: waitBase.totals.failed, chunkAndOrderStable: true,
} }));

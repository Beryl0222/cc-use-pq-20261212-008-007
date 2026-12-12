import { WAITLIST_EVENT_LIMIT } from "../src/lesson/waitlist.js";
import type { Confirmation, Reservation, Revocation, Session, Sharing } from "../src/observations/schema.js";
import { logs } from "./fixtures.js";

/**
 * The task scenario: two adjacent classes (dawn 100-160 / dusk 160-220) share
 * two waitlist seats. One qualification is revoked and one learner confirms
 * the other class before the shared deadline (160). The same application is
 * also delivered twice through a mirror source.
 */
export function sharingProject() {
  const dawn: Session = { kind: "session", id: "dawn", classId: "class-a", telescope: "sky-one",
    starts: 100, until: 160, region: "north", limit: 4 };
  const dusk: Session = { kind: "session", id: "dusk", classId: "class-b", telescope: "sky-one",
    starts: 160, until: 220, region: "north", limit: 4 };
  const share: Sharing = { kind: "sharing", id: "share-dawn-dusk", first: "dawn", second: "dusk",
    quota: 2, deadline: 160 };

  const dawnApp1: Reservation = { kind: "reservation", id: "dawn-app-1", classId: "class-a",
    session: "dawn", learner: "pupil-a1", created: 60, seats: 2 };
  const dawnApp2: Reservation = { kind: "reservation", id: "dawn-app-2", classId: "class-a",
    session: "dawn", learner: "pupil-a2", created: 65, seats: 1 };
  const dawnApp3: Reservation = { kind: "reservation", id: "dawn-app-3", classId: "class-a",
    session: "dawn", learner: "pupil-a3", created: 70, seats: 1 };
  const dawnRevoked: Reservation = { kind: "reservation", id: "dawn-app-revoked", classId: "class-a",
    session: "dawn", learner: "pupil-revoked", created: 72, seats: 1 };
  const dawnCross: Reservation = { kind: "reservation", id: "dawn-app-cross", classId: "class-a",
    session: "dawn", learner: "pupil-cross", created: 75, seats: 1 };
  const dawnW1: Reservation = { kind: "reservation", id: "dawn-app-w1", classId: "class-a",
    session: "dawn", learner: "pupil-w1", created: 80, seats: 1 };
  const dawnW2: Reservation = { kind: "reservation", id: "dawn-app-w2", classId: "class-a",
    session: "dawn", learner: "pupil-w2", created: 85, seats: 1 };
  const dawnDup: Reservation = { kind: "reservation", id: "dawn-app-dup", classId: "class-a",
    session: "dawn", learner: "pupil-w1", created: 86, seats: 1 };
  const dawnW3: Reservation = { kind: "reservation", id: "dawn-app-w3", classId: "class-a",
    session: "dawn", learner: "pupil-w3", created: 88, seats: 1 };

  const duskApp1: Reservation = { kind: "reservation", id: "dusk-app-1", classId: "class-b",
    session: "dusk", learner: "pupil-b1", created: 90, seats: 2 };
  const duskCross: Reservation = { kind: "reservation", id: "dusk-app-cross", classId: "class-b",
    session: "dusk", learner: "pupil-cross", created: 92, seats: 1 };
  const duskApp2: Reservation = { kind: "reservation", id: "dusk-app-2", classId: "class-b",
    session: "dusk", learner: "pupil-b2", created: 95, seats: 1 };
  const duskW1: Reservation = { kind: "reservation", id: "dusk-app-w1", classId: "class-b",
    session: "dusk", learner: "pupil-bw1", created: 96, seats: 1 };

  const confirmCross: Confirmation = { kind: "confirmation", id: "confirm-cross-dusk",
    session: "dusk", learner: "pupil-cross", at: 155, classId: "class-b" };
  const revokeQual: Revocation = { kind: "revocation", id: "revoke-qual-1", at: 120,
    learner: "pupil-revoked", reason: "qualification withdrawn" };

  const bookings: Array<Reservation | Confirmation | Revocation> = [
    dawnApp1, dawnApp2, dawnApp3, dawnRevoked, dawnCross, dawnW1, dawnW2, dawnDup, dawnW3,
    duskApp1, duskCross, duskApp2, duskW1, confirmCross, revokeQual,
  ];
  const sources = { schedule: [dawn, dusk, share], bookings };

  return {
    at: 200,
    dawn, dusk, share,
    records: {
      dawnApp1, dawnApp2, dawnApp3, dawnRevoked, dawnCross, dawnW1, dawnW2, dawnDup, dawnW3,
      duskApp1, duskCross, duskApp2, duskW1, confirmCross, revokeQual,
    },
    sources,
    data: logs(sources, 17),
  };
}

/** Deterministic pseudo-random permutation so shuffle tests are reproducible. */
export function seededShuffle<T>(rows: T[], seed: number): T[] {
  const out = rows.slice();
  let state = seed >>> 0;
  const next = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * Build a large pair with exactly `total` reservation+confirmation events
 * (default 6000). Ids and learners are unique; times stay inside the
 * half-open teaching window rules.
 */
export function scaleProject(total: number = WAITLIST_EVENT_LIMIT) {
  if (!Number.isInteger(total) || total < 1 || total > WAITLIST_EVENT_LIMIT + 1) {
    throw new RangeError("scale event count out of range");
  }
  const dawn: Session = { kind: "session", id: "scale-dawn", classId: "scale-a", telescope: "sky-one",
    starts: 1000, until: 2000, region: "north", limit: 100 };
  const dusk: Session = { kind: "session", id: "scale-dusk", classId: "scale-b", telescope: "sky-one",
    starts: 2000, until: 3000, region: "north", limit: 100 };
  const share: Sharing = { kind: "sharing", id: "share-scale", first: "scale-dawn", second: "scale-dusk",
    quota: 50, deadline: 2000 };
  const confirmationCount = Math.min(20, total);
  const reservationCount = total - confirmationCount;
  const bookings: Array<Reservation | Confirmation> = [];
  for (let i = 0; i < reservationCount; i++) {
    const session = i % 2 === 0 ? "scale-dawn" : "scale-dusk";
    const classId = session === "scale-dawn" ? "scale-a" : "scale-b";
    bookings.push({ kind: "reservation", id: `scale-app-${String(i).padStart(5, "0")}`, classId,
      session, learner: `scale-learner-${String(i).padStart(5, "0")}`, created: (i * 7) % 900, seats: 1 });
  }
  for (let i = 0; i < confirmationCount; i++) {
    const session = i % 2 === 0 ? "scale-dawn" : "scale-dusk";
    bookings.push({ kind: "confirmation", id: `scale-confirm-${String(i).padStart(3, "0")}`,
      session, learner: `scale-learner-${String(i * 2).padStart(5, "0")}`, at: 1990 });
  }
  const sources = { schedule: [dawn, dusk, share], bookings };
  return { at: 2500, dawn, dusk, share, sources, data: logs(sources, 4096), total };
}

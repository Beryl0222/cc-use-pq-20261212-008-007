import { dedup, type Collection } from "../observations/archive.js";
import { code, count, type Original, type Session, type Sharing } from "../observations/schema.js";
import { hash } from "../xml/tokenizer.js";

/**
 * Maximum number of reservation and confirmation events handled in one
 * shared-waitlist resolution. Revocation and sharing arrangement records are
 * configuration/evidence and are not counted in this budget.
 */
export const WAITLIST_EVENT_LIMIT = 6000;

export const WL_REASON = {
  wrongClassOrLate: "incorrect class or late reservation",
  duplicateLearner: "another reservation for learner",
  insufficientSeats: "not enough seats",
  revoked: "qualification revoked",
  confirmedElsewhere: "confirmed another class before deadline",
  poolExhausted: "shared waitlist quota exhausted",
  unknownSession: "unknown session",
} as const;

export type WlOutcome = "accepted" | "waiting" | "failed";
export type WlGrant = "direct" | "shared" | null;

export interface WlSessionInfo {
  id: string;
  classId: string;
  starts: number;
  until: number;
  limit: number;
}

export interface WlApplication {
  id: string;
  classId: string;
  session: string;
  learner: string;
  created: number;
  seats: number;
  witnesses: Original[];
}

export interface WlConfirmationEvent {
  id: string;
  session: string;
  learner: string;
  at: number;
  classId?: string;
  witnesses: Original[];
}

export interface WlRevocationEvent {
  id: string;
  at: number;
  learner?: string;
  target?: string;
  classId?: string;
  session?: string;
  reason?: string;
  witnesses: Original[];
}

export interface WlSharingConfig {
  id: string | null;
  first: string;
  second: string;
  quota: number;
  deadline?: number | undefined;
  witnesses?: Original[] | undefined;
}

export interface WlDecision {
  id: string;
  session: string;
  classId: string;
  learner: string;
  seats: number;
  created: number;
  outcome: WlOutcome;
  grant: WlGrant;
  /** Human readable explanation for a waiting/failed decision; null when seated. */
  reason: string | null;
  /** Stable machine code for the decision. */
  code: string | null;
  /** 1-based position inside the final shared queue; null once seated/failed. */
  queuePosition: number | null;
  /** Verbatim origin ranges of the reservation/application itself. */
  basis: Original[];
  /** Verbatim origins of the decisive confirmation/revocation/sharing events. */
  supporting: Original[];
  /** dedup(basis + supporting), ordered by origin/ordinal. */
  evidence: Original[];
  confirmationId?: string;
  revocationIds?: string[];
}

export interface WlConflict {
  id: string;
  kinds: string[];
  references: Original[];
}

export interface WlTotals {
  events: number;
  reservations: number;
  confirmations: number;
  revocations: number;
  applications: number;
  accepted: number;
  acceptedSeats: number;
  directAccepted: number;
  sharedAccepted: number;
  waiting: number;
  waitingSeats: number;
  failed: number;
  /** Ordinary seats still open per session after direct allocation. */
  available: Record<string, number>;
  /** Sum of available across the pair (可用席位). */
  availableSeats: number;
  directEnrolled: Record<string, number>;
  effectiveEnrolled: Record<string, number>;
  /** 候补总数: number of applications still waiting. */
  waitlistTotal: number;
  waitlistSeats: number;
  shared: { quota: number; used: number; remaining: number; applications: number };
}

export interface WaitlistReceiptDecision {
  id: string;
  session: string;
  classId: string;
  learner: string;
  seats: number;
  created: number;
  outcome: WlOutcome;
  grant: WlGrant;
  code: string | null;
  queuePosition: number | null;
}

export interface WaitlistReceiptTotals {
  applications: number;
  accepted: number;
  acceptedSeats: number;
  waiting: number;
  waitingSeats: number;
  failed: number;
  availableSeats: number;
  waitlistTotal: number;
  sharedQuota: number;
  sharedUsed: number;
  sharedRemaining: number;
}

export interface WaitlistReceipt {
  type: "shared-waitlist-receipt/1";
  at: number;
  group: { id: string | null; first: string; second: string; quota: number; deadline: number | null };
  decisions: WaitlistReceiptDecision[];
  totals: WaitlistReceiptTotals;
  digest: string;
}

export interface WlIndependentPlan {
  capacity: number;
  enrolled: number;
  accepted: { id: string; learner: string; seats: number }[];
  waiting: { id: string; learner: string; seats: number; reason: string }[];
  conflicted: string[];
  references: Original[];
}

export interface WlGroupView {
  id: string | null;
  first: string;
  second: string;
  quota: number;
  deadline: number | null;
  adjacent: boolean;
  sharingRecordId: string | null;
  witnesses?: Original[];
}

export interface SharedWaitlistReport {
  type: "shared-waitlist/1";
  status: "ok";
  at: number;
  group: WlGroupView;
  sessions: WlSessionInfo[];
  totals: WlTotals;
  /** Per-session ordinary seats still open (可用席位), mirrored from totals. */
  available: Record<string, number>;
  /** Total ordinary seats still open across the pair. */
  availableSeats: number;
  /** Total applications still waiting (候补总数), mirrored from totals. */
  waitlistTotal: number;
  decisions: WlDecision[];
  accepted: WlDecision[];
  /** Alias of accepted: the effectively handled (seated) applications. */
  effective: WlDecision[];
  waiting: WlDecision[];
  failed: WlDecision[];
  /** Aliases of failed: applications that could not be confirmed, with reasons. */
  unconfirmed: WlDecision[];
  rejected: WlDecision[];
  /** Seat-use basis queried back in original byte-range form. */
  basis: { id: string; session: string; learner: string; seats: number; outcome: WlOutcome; grant: WlGrant;
    references: Original[] }[];
  /** Per-class plans that remain valid on each class's own reservation records. */
  plans: Record<string, WlIndependentPlan>;
  events: {
    confirmations: { id: string; session: string; learner: string; at: number; effective: boolean }[];
    revocations: { id: string; at: number; learner?: string; target?: string; effective: boolean; reason?: string }[];
  };
  conflicts: WlConflict[];
  receipt: WaitlistReceipt;
}

export interface UnknownWaitlistReport {
  type: "shared-waitlist/1";
  status: "unknown";
  at: number;
  first: string;
  second: string;
  missing: string[];
  conflicts: WlConflict[];
}

export type WaitlistReport = SharedWaitlistReport | UnknownWaitlistReport;

export interface WaitlistBatch {
  type: "shared-waitlist-batch/1";
  at: number;
  groups: WaitlistReport[];
}

export interface AllocateInput {
  sessions: WlSessionInfo[];
  applications: WlApplication[];
  confirmations: WlConfirmationEvent[];
  revocations: WlRevocationEvent[];
}

export interface AllocationResult {
  decisions: WlDecision[];
  totals: WlTotals;
}

function sortSessions(sessions: WlSessionInfo[]) {
  return [...sessions].sort((a, b) => a.starts - b.starts || a.id.localeCompare(b.id, "en"));
}

function isAdjacent(a: WlSessionInfo, b: WlSessionInfo) {
  return a.until === b.starts || b.until === a.starts;
}

/**
 * Pure allocation over normalized events. The result depends only on business
 * fields and stable ids, never on delivery order, duplicate occurrences or
 * byte partitioning.
 */
export function allocateSharedWaitlist(input: AllocateInput, config: WlSharingConfig, at: number): AllocationResult {
  count(at, 0, 1_000_000, "review time");
  const sessions = sortSessions(input.sessions);
  const sessionById = new Map(sessions.map(row => [row.id, row]));
  const rank = new Map(sessions.map((row, index) => [row.id, index]));
  const deadlineOf = (sessionId: string) => config.deadline ?? sessionById.get(sessionId)?.starts ?? Number.MAX_SAFE_INTEGER;

  // Timely confirmations bind a learner to exactly one session of the pair:
  // the latest confirmation at or before the cutoff and strictly before the
  // confirmation deadline (the class start when no explicit deadline exists).
  const choiceByLearner = new Map<string, WlConfirmationEvent>();
  for (const confirmation of input.confirmations) {
    if (confirmation.at > at || !sessionById.has(confirmation.session)) {
      continue;
    }
    if (confirmation.at >= deadlineOf(confirmation.session)) {
      continue;
    }
    const current = choiceByLearner.get(confirmation.learner);
    if (!current || confirmation.at > current.at
      || (confirmation.at === current.at && confirmation.id.localeCompare(current.id, "en") > 0)) {
      choiceByLearner.set(confirmation.learner, confirmation);
    }
  }

  const effectiveRevocations = input.revocations.filter(row => row.at <= at);
  const revocationHits = (row: WlRevocationEvent, app: WlApplication) => {
    if (row.session !== undefined && row.session !== app.session) {
      return false;
    }
    if (row.classId !== undefined && row.classId !== app.classId) {
      return false;
    }
    if (row.target !== undefined && (row.target === app.id || row.target === app.learner)) {
      return true;
    }
    return row.learner !== undefined && row.learner === app.learner;
  };

  // Per-session FIFO ordering (created, id); the session rank keeps each
  // class's queue contiguous while preserving temporal sequence inside it.
  const ordered = [...input.applications].sort((a, b) =>
    (rank.get(a.session) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.session) ?? Number.MAX_SAFE_INTEGER)
    || a.created - b.created || a.id.localeCompare(b.id, "en"));

  const decisions: WlDecision[] = [];
  const directUsed = new Map<string, number>(sessions.map(row => [row.id, 0]));
  const seenLearners = new Map<string, Set<string>>(sessions.map(row => [row.id, new Set<string>()]));
  const queue: WlDecision[] = [];

  for (const app of ordered) {
    const session = sessionById.get(app.session);
    const basis = dedup(app.witnesses);
    const decision: WlDecision = {
      id: app.id, session: app.session, classId: app.classId, learner: app.learner,
      seats: app.seats, created: app.created, outcome: "failed", grant: null,
      reason: null, code: null, queuePosition: null, basis, supporting: [], evidence: basis,
    };
    decisions.push(decision);

    if (!session) {
      decision.code = "unknown-session";
      decision.reason = WL_REASON.unknownSession;
      continue;
    }
    if (app.classId !== session.classId || app.created >= session.starts) {
      decision.code = "incorrect-class-or-late";
      decision.reason = WL_REASON.wrongClassOrLate;
      continue;
    }

    const hits = effectiveRevocations.filter(row => revocationHits(row, app));
    if (hits.length > 0) {
      decision.supporting = dedup(hits.flatMap(row => row.witnesses));
      decision.evidence = dedup([...decision.basis, ...decision.supporting]);
      decision.code = "qualification-revoked";
      decision.reason = WL_REASON.revoked;
      decision.revocationIds = hits.map(row => row.id).sort();
      continue;
    }

    const chosen = choiceByLearner.get(app.learner);
    if (chosen && chosen.session !== app.session) {
      decision.supporting = dedup(chosen.witnesses);
      decision.evidence = dedup([...decision.basis, ...decision.supporting]);
      decision.code = "confirmed-elsewhere";
      decision.reason = WL_REASON.confirmedElsewhere;
      decision.confirmationId = chosen.id;
      continue;
    }
    if (chosen && chosen.session === app.session) {
      decision.supporting = dedup(chosen.witnesses);
      decision.evidence = dedup([...decision.basis, ...decision.supporting]);
      decision.confirmationId = chosen.id;
    }

    const seen = seenLearners.get(app.session);
    if (seen && seen.has(app.learner)) {
      decision.code = "duplicate-learner";
      decision.reason = WL_REASON.duplicateLearner;
      continue;
    }

    const used = directUsed.get(app.session) ?? 0;
    if (used + app.seats <= session.limit) {
      seen?.add(app.learner);
      directUsed.set(app.session, used + app.seats);
      decision.outcome = "accepted";
      decision.grant = "direct";
      decision.code = "direct-seat";
    } else {
      // Mirror the per-class rule: the first application for a learner is the
      // one that enters the queue; later repeats are duplicate applications.
      seen?.add(app.learner);
      decision.outcome = "waiting";
      decision.code = "insufficient-seats";
      decision.reason = WL_REASON.insufficientSeats;
      queue.push(decision);
    }
  }

  // The shared waitlist pool is one global FIFO queue ordered by application
  // time (then id) across both adjacent classes. It promotes at most `quota`
  // seats total; every grant is recorded against the application's own class.
  const queueOrdered = [...queue].sort((a, b) => a.created - b.created || a.id.localeCompare(b.id, "en"));
  const poolBySession = new Map<string, number>();
  let poolUsed = 0;
  if (config.quota > 0) {
    for (const decision of queueOrdered) {
      if (poolUsed + decision.seats <= config.quota) {
        decision.outcome = "accepted";
        decision.grant = "shared";
        decision.code = "shared-waitlist-promoted";
        decision.reason = null;
        poolUsed += decision.seats;
        poolBySession.set(decision.session, (poolBySession.get(decision.session) ?? 0) + decision.seats);
        decision.supporting = dedup([...decision.supporting, ...(config.witnesses ?? [])]);
        decision.evidence = dedup([...decision.basis, ...decision.supporting]);
      } else {
        decision.outcome = "waiting";
        decision.code = "shared-quota-exhausted";
        decision.reason = WL_REASON.poolExhausted;
      }
    }
  }
  let position = 0;
  for (const decision of queueOrdered) {
    if (decision.outcome === "waiting") {
      position += 1;
      decision.queuePosition = position;
    }
  }

  const accepted = decisions.filter(row => row.outcome === "accepted");
  const waiting = decisions.filter(row => row.outcome === "waiting");
  const failed = decisions.filter(row => row.outcome === "failed");
  const available: Record<string, number> = {};
  const directEnrolled: Record<string, number> = {};
  const effectiveEnrolled: Record<string, number> = {};
  for (const session of sessions) {
    const direct = directUsed.get(session.id) ?? 0;
    const shared = poolBySession.get(session.id) ?? 0;
    directEnrolled[session.id] = direct;
    available[session.id] = Math.max(0, session.limit - direct);
    effectiveEnrolled[session.id] = direct + shared;
  }
  const sumSeats = (rows: WlDecision[]) => rows.reduce((sum, row) => sum + row.seats, 0);
  const totals: WlTotals = {
    events: input.applications.length + input.confirmations.length,
    reservations: input.applications.length,
    confirmations: input.confirmations.length,
    revocations: input.revocations.length,
    applications: input.applications.length,
    accepted: accepted.length,
    acceptedSeats: sumSeats(accepted),
    directAccepted: accepted.filter(row => row.grant === "direct").length,
    sharedAccepted: accepted.filter(row => row.grant === "shared").length,
    waiting: waiting.length,
    waitingSeats: sumSeats(waiting),
    failed: failed.length,
    available,
    availableSeats: Object.values(available).reduce((sum, value) => sum + value, 0),
    directEnrolled,
    effectiveEnrolled,
    waitlistTotal: waiting.length,
    waitlistSeats: sumSeats(waiting),
    shared: {
      quota: config.quota,
      used: poolUsed,
      remaining: Math.max(0, config.quota - poolUsed),
      applications: accepted.filter(row => row.grant === "shared").length,
    },
  };
  return { decisions: decisions.sort((a, b) => a.id.localeCompare(b.id, "en")), totals };
}

function receiptBody(report: Omit<SharedWaitlistReport, "receipt">): Omit<WaitlistReceipt, "digest"> {
  return {
    type: "shared-waitlist-receipt/1",
    at: report.at,
    group: {
      id: report.group.id,
      first: report.group.first,
      second: report.group.second,
      quota: report.group.quota,
      deadline: report.group.deadline,
    },
    decisions: report.decisions.map(row => ({
      id: row.id, session: row.session, classId: row.classId, learner: row.learner,
      seats: row.seats, created: row.created, outcome: row.outcome, grant: row.grant,
      code: row.code, queuePosition: row.queuePosition,
    })),
    totals: {
      applications: report.totals.applications,
      accepted: report.totals.accepted,
      acceptedSeats: report.totals.acceptedSeats,
      waiting: report.totals.waiting,
      waitingSeats: report.totals.waitingSeats,
      failed: report.totals.failed,
      availableSeats: report.totals.availableSeats,
      waitlistTotal: report.totals.waitlistTotal,
      sharedQuota: report.totals.shared.quota,
      sharedUsed: report.totals.shared.used,
      sharedRemaining: report.totals.shared.remaining,
    },
  };
}

export function sealWaitlistReceipt(body: Omit<WaitlistReceipt, "digest">): WaitlistReceipt {
  return { ...body, digest: hash(JSON.stringify(body)) };
}

/** Deterministic receipt for a resolved report; identical under reorder/dup/split. */
export function waitlistReceipt(report: Omit<SharedWaitlistReport, "receipt">): WaitlistReceipt {
  return sealWaitlistReceipt(receiptBody(report));
}

/** Query the verbatim seat-use basis for one application or for every decision. */
export function seatUsageBasis(report: SharedWaitlistReport, applicationId?: string) {
  if (applicationId === undefined) {
    return report.basis;
  }
  const row = report.basis.find(item => item.id === applicationId);
  if (!row) {
    throw new RangeError("unknown waitlist application");
  }
  return [row];
}

interface Gathered {
  sessions: Map<string, WlSessionInfo>;
  sessionRecords: Map<string, Session>;
  applications: WlApplication[];
  confirmations: WlConfirmationEvent[];
  revocations: WlRevocationEvent[];
  sharingRecords: { record: Sharing; witnesses: Original[] }[];
  conflicts: WlConflict[];
}

function gather(collection: Collection, first: string, second: string): Gathered {
  const pair = new Set([first, second]);
  const sessions = new Map<string, WlSessionInfo>();
  const sessionRecords = new Map<string, Session>();
  const applications: WlApplication[] = [];
  const confirmations: WlConfirmationEvent[] = [];
  const revocations: WlRevocationEvent[] = [];
  const sharingRecords: Gathered["sharingRecords"] = [];
  for (const item of collection.values.values()) {
    const row = item.record;
    if (row.kind === "session" && pair.has(row.id)) {
      sessions.set(row.id, { id: row.id, classId: row.classId, starts: row.starts, until: row.until, limit: row.limit });
      sessionRecords.set(row.id, row);
    } else if (row.kind === "reservation" && pair.has(row.session)) {
      applications.push({ id: row.id, classId: row.classId, session: row.session, learner: row.learner,
        created: row.created, seats: row.seats, witnesses: item.witnesses });
    } else if (row.kind === "confirmation" && pair.has(row.session)) {
      confirmations.push({ id: row.id, session: row.session, learner: row.learner, at: row.at,
        ...(row.classId !== undefined ? { classId: row.classId } : {}), witnesses: item.witnesses });
    } else if (row.kind === "revocation") {
      revocations.push({ id: row.id, at: row.at,
        ...(row.learner !== undefined ? { learner: row.learner } : {}),
        ...(row.target !== undefined ? { target: row.target } : {}),
        ...(row.classId !== undefined ? { classId: row.classId } : {}),
        ...(row.session !== undefined ? { session: row.session } : {}),
        ...(row.reason !== undefined ? { reason: row.reason } : {}),
        witnesses: item.witnesses });
    } else if (row.kind === "sharing") {
      sharingRecords.push({ record: row, witnesses: item.witnesses });
    }
  }
  const conflicts: WlConflict[] = [];
  for (const [id, variants] of collection.conflicts) {
    const relevant = variants.filter(item =>
      (item.record.kind === "reservation" && pair.has(item.record.session))
      || (item.record.kind === "confirmation" && pair.has(item.record.session))
      || item.record.kind === "revocation"
      || item.record.kind === "sharing"
      || (item.record.kind === "session" && pair.has(item.record.id)));
    if (relevant.length) {
      conflicts.push({ id, kinds: Array.from(new Set(relevant.map(item => item.record.kind))).sort(),
        references: dedup(relevant.flatMap(item => item.witnesses)) });
    }
  }
  conflicts.sort((a, b) => a.id.localeCompare(b.id, "en"));
  return { sessions, sessionRecords, applications, confirmations, revocations, sharingRecords, conflicts };
}

/**
 * Independent per-class plan using only that session's own reservation
 * records — the same rule set as roster.seatAssignments — so each class keeps
 * a plan that stands on its own evidence even when the shared layer reconciles
 * the pair.
 */
function independentPlan(collection: Collection, sessionId: string, info: WlSessionInfo): WlIndependentPlan {
  const registrations = collection.registrations.get(sessionId) ?? [];
  const accepted: WlIndependentPlan["accepted"] = [];
  const waiting: WlIndependentPlan["waiting"] = [];
  const references: Original[] = [];
  const decided = new Set<string>();
  let enrolled = 0;
  for (const row of registrations.toSorted((a, b) =>
    a.record.created - b.record.created || a.record.id.localeCompare(b.record.id, "en"))) {
    const { id, learner, seats, classId, created } = row.record;
    references.push(...row.witnesses);
    if (classId !== info.classId || created >= info.starts) {
      waiting.push({ id, learner, seats, reason: WL_REASON.wrongClassOrLate });
    } else if (decided.has(learner)) {
      waiting.push({ id, learner, seats, reason: WL_REASON.duplicateLearner });
    } else if (seats + enrolled > info.limit) {
      waiting.push({ id, learner, seats, reason: WL_REASON.insufficientSeats });
      decided.add(learner);
    } else {
      decided.add(learner);
      accepted.push({ id, learner, seats });
      enrolled += seats;
    }
  }
  const competing = Array.from(collection.conflicts.values()).flat().filter(row =>
    row.record.kind === "reservation" && row.record.session === sessionId);
  return {
    capacity: info.limit, enrolled, accepted, waiting,
    conflicted: competing.map(row => row.record.id),
    references: dedup(references.concat(competing.flatMap(row => row.witnesses))),
  };
}

export interface ResolvePairOptions {
  quota?: number | undefined;
  deadline?: number | undefined;
  groupId?: string | null | undefined;
}

/** Resolve the shared waitlist for one explicit adjacent pair of sessions. */
export function resolveWaitlistPair(collection: Collection, first: string, second: string,
  at: number, options: ResolvePairOptions = {}): WaitlistReport {
  code(first);
  code(second);
  count(at, 0, 1_000_000, "review time");
  if (options.quota !== undefined) {
    count(options.quota, 1, 100_000, "shared waitlist quota");
  }
  if (options.deadline !== undefined) {
    count(options.deadline, 0, 1_000_000, "confirmation deadline");
  }
  const gathered = gather(collection, first, second);
  const missing = [first, second].filter(id => !gathered.sessions.has(id));
  if (missing.length) {
    return { type: "shared-waitlist/1", status: "unknown", at, first, second, missing, conflicts: gathered.conflicts };
  }

  const eventCount = gathered.applications.length + gathered.confirmations.length;
  if (eventCount > WAITLIST_EVENT_LIMIT) {
    throw new RangeError(`waitlist event limit exceeded: ${eventCount} > ${WAITLIST_EVENT_LIMIT}`);
  }

  const matched = gathered.sharingRecords.find(({ record }) =>
    (record.first === first && record.second === second)
    || (record.first === second && record.second === first));
  const sessionSharedQuota = gathered.sessionRecords.get(first)?.sharedQuota
    ?? gathered.sessionRecords.get(second)?.sharedQuota;
  const config: WlSharingConfig = {
    id: options.groupId ?? matched?.record.id ?? null,
    first,
    second,
    quota: options.quota ?? matched?.record.quota ?? sessionSharedQuota ?? 0,
    deadline: options.deadline ?? matched?.record.deadline,
    witnesses: matched?.witnesses,
  };
  const sessionList = [gathered.sessions.get(first)!, gathered.sessions.get(second)!];
  const allocation = allocateSharedWaitlist({
    sessions: sessionList,
    applications: gathered.applications,
    confirmations: gathered.confirmations,
    revocations: gathered.revocations,
  }, config, at);

  const group: WlGroupView = {
    id: config.id,
    first,
    second,
    quota: config.quota,
    deadline: config.deadline ?? null,
    adjacent: isAdjacent(gathered.sessions.get(first)!, gathered.sessions.get(second)!),
    sharingRecordId: config.id,
    ...(config.witnesses !== undefined ? { witnesses: config.witnesses } : {}),
  };
  const acceptedRows = allocation.decisions.filter(row => row.outcome === "accepted");
  const waitingRows = allocation.decisions.filter(row => row.outcome === "waiting");
  const failedRows = allocation.decisions.filter(row => row.outcome === "failed");
  const base: Omit<SharedWaitlistReport, "receipt"> = {
    type: "shared-waitlist/1",
    status: "ok",
    at,
    group,
    sessions: sortSessions(sessionList),
    totals: allocation.totals,
    available: allocation.totals.available,
    availableSeats: allocation.totals.availableSeats,
    waitlistTotal: allocation.totals.waitlistTotal,
    decisions: allocation.decisions,
    accepted: acceptedRows,
    effective: acceptedRows,
    waiting: waitingRows,
    failed: failedRows,
    unconfirmed: failedRows,
    rejected: failedRows,
    basis: allocation.decisions.map(row => ({
      id: row.id, session: row.session, learner: row.learner, seats: row.seats,
      outcome: row.outcome, grant: row.grant, references: row.evidence,
    })),
    plans: {
      [first]: independentPlan(collection, first, gathered.sessions.get(first)!),
      [second]: independentPlan(collection, second, gathered.sessions.get(second)!),
    },
    events: {
      confirmations: gathered.confirmations.map(row => ({
        id: row.id, session: row.session, learner: row.learner, at: row.at,
        effective: row.at <= at && row.at < (config.deadline ?? gathered.sessions.get(row.session)?.starts ?? Number.MAX_SAFE_INTEGER),
      })).sort((a, b) => a.id.localeCompare(b.id, "en")),
      revocations: gathered.revocations.map(row => ({
        id: row.id, at: row.at,
        ...(row.learner !== undefined ? { learner: row.learner } : {}),
        ...(row.target !== undefined ? { target: row.target } : {}),
        effective: row.at <= at,
        ...(row.reason !== undefined ? { reason: row.reason } : {}),
      })).sort((a, b) => a.id.localeCompare(b.id, "en")),
    },
    conflicts: gathered.conflicts,
  };
  return { ...base, receipt: waitlistReceipt(base) };
}

export type WaitlistSelector = string | { id?: string; first: string; second: string; quota?: number; deadline?: number };

/**
 * High-level entry point.
 * - "all": resolve every canonical sharing arrangement in the collection.
 * - a sharing record id: resolve that arrangement.
 * - an explicit pair object: resolve the given pair (quota optional).
 */
export function resolveWaitlist(collection: Collection, at: number, selector: WaitlistSelector = "all"): WaitlistReport | WaitlistBatch {
  count(at, 0, 1_000_000, "review time");
  if (typeof selector === "string") {
    if (selector === "all" || selector === "*") {
      const arrangements = Array.from(collection.values.values())
        .map(item => item.record)
        .filter((row): row is Sharing => row.kind === "sharing")
        .sort((a, b) => a.id.localeCompare(b.id, "en"));
      const groups = arrangements.map(row => resolveWaitlistPair(collection, row.first, row.second, at,
        { quota: row.quota, deadline: row.deadline, groupId: row.id }));
      return { type: "shared-waitlist-batch/1", at, groups };
    }
    const named = collection.values.get(selector);
    if (named?.record.kind === "sharing") {
      const row = named.record;
      return resolveWaitlistPair(collection, row.first, row.second, at,
        { quota: row.quota, deadline: row.deadline, groupId: row.id });
    }
    throw new RangeError("unknown sharing arrangement: " + selector);
  }
  return resolveWaitlistPair(collection, selector.first, selector.second, at,
    { quota: selector.quota, deadline: selector.deadline, groupId: selector.id ?? null });
}

// Descriptive aliases used by callers that name the feature differently.
export const sharedWaitlist = resolveWaitlistPair;
export const waitlistAssignments = resolveWaitlistPair;
export const assignSharedWaitlist = resolveWaitlistPair;
export const resolveSharedSeats = resolveWaitlistPair;
export const sharedSeatAssignments = resolveWaitlistPair;
export const sharedRoster = resolveWaitlistPair;
export const crossClassRoster = resolveWaitlistPair;
export const crossClassSeats = resolveWaitlistPair;
export const processSharedWaitlist = resolveWaitlistPair;
export const processWaitlist = resolveWaitlistPair;
export const evaluateSharedRoster = resolveWaitlistPair;
export const reconcileWaitlist = resolveWaitlistPair;
export const waitlistReport = resolveWaitlist;
export const sharedWaitlistReport = resolveWaitlist;
export const buildWaitlistReport = resolveWaitlist;
export const buildSharedWaitlist = resolveWaitlist;
export const runWaitlist = resolveWaitlist;
export const resolveSharing = resolveWaitlist;
export const resolveSharedPair = resolveWaitlistPair;
/**
 * Collection-level receipt issuer, mirroring custody.issue(collection, session, at):
 * resolves the pair and returns its stable receipt (or an unknown report when
 * a session record is missing).
 */
export function issueWaitlistReceipt(collection: Collection, first: string, second: string,
  at: number, options?: ResolvePairOptions): WaitlistReceipt | UnknownWaitlistReport {
  const report = resolveWaitlistPair(collection, first, second, at, options);
  return report.status === "ok" ? report.receipt : report;
}
export const createWaitlistReceipt = waitlistReceipt;
export const waitlistBasis = seatUsageBasis;
export const seatBasis = seatUsageBasis;
export const seatEvidence = seatUsageBasis;

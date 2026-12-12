import { hash } from "../xml/tokenizer.js";

export type TableName = "session" | "capture" | "weather" | "audit" | "lecturer" | "reservation"
  | "confirmation" | "revocation" | "sharing";

export interface Session {
  kind: "session";
  id: string;
  classId: string;
  telescope: string;
  starts: number;
  until: number;
  region: string;
  limit: number;
  /** Optional shared waitlist quota declared directly on an adjacent pair. */
  sharedQuota?: number | undefined;
}

export interface Capture {
  kind: "capture";
  id: string;
  session: string;
  from: number;
  to: number;
  label: string;
  signal: number;
  imageDigest: string;
}

export interface Weather {
  kind: "weather";
  id: string;
  telescope: string;
  from: number;
  to: number;
  clarity: number;
  calibrator: string;
}

export interface Audit {
  kind: "audit";
  id: string;
  target: string;
  observer: string;
  at: number;
  outcome: "accepted" | "rejected";
  snapshot: string;
}

export interface Lecturer {
  kind: "lecturer";
  id: string;
  educator: string;
  classId: string;
  scope: "capture" | "session";
  from: number;
  to: number;
}

export interface Reservation {
  kind: "reservation";
  id: string;
  classId: string;
  learner: string;
  session: string;
  created: number;
  seats: number;
}

export interface Confirmation {
  kind: "confirmation";
  id: string;
  session: string;
  learner: string;
  at: number;
  classId?: string;
}

export interface Revocation {
  kind: "revocation";
  id: string;
  at: number;
  learner?: string;
  target?: string;
  classId?: string;
  session?: string;
  reason?: string;
}

export interface Sharing {
  kind: "sharing";
  id: string;
  first: string;
  second: string;
  quota: number;
  deadline?: number;
}

export type Evidence = Session | Capture | Weather | Audit | Lecturer | Reservation
  | Confirmation | Revocation | Sharing;
export type Original = { origin: string; ordinal: number; from: number; to: number; canonical: string };
export type SignedItem<T extends Evidence = Evidence> = { record: T; witnesses: Original[] };

export function code(value: unknown) {
  if (typeof value !== "string" || !/^[a-z][a-z0-9-]{0,35}$/.test(value)) {
    throw new RangeError("invalid record identifier");
  }
  return value;
}

export function count(value: unknown, lower: number, upper: number, label: string) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < lower || value > upper) {
    throw new RangeError("invalid " + label);
  }
  return value;
}

function numeric(value: unknown, label: string, lower: number, upper: number) {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]{0,8})$/.test(value)) {
    throw new RangeError("invalid " + label);
  }
  return count(Number(value), lower, upper, label);
}

export function digest(value: unknown) {
  if (typeof value !== "string" || !/^[0-9a-f]{64}$/.test(value)) {
    throw new RangeError("invalid evidence digest");
  }
  return value;
}

function exact(row: Record<string, string>, keys: string[]) {
  if (Object.keys(row).length !== keys.length || !keys.every(k => Object.hasOwn(row, k))) {
    throw new RangeError("unknown fields for record");
  }
}

function attribute(attrs: Record<string, string>, names: string[]) {
  for (const name of names) {
    const value = attrs[name];
    if (value !== undefined && value.trim().length > 0) {
      return value;
    }
  }
  return undefined;
}

function codeAttribute(attrs: Record<string, string>, names: string[], label: string) {
  const raw = attribute(attrs, names);
  if (raw === undefined) {
    throw new RangeError("missing " + label);
  }
  return code(raw);
}

function optionalCodeAttribute(attrs: Record<string, string>, names: string[]) {
  const raw = attribute(attrs, names);
  return raw === undefined ? undefined : code(raw);
}

function numericAttribute(attrs: Record<string, string>, names: string[], label: string, lower: number, upper: number) {
  const raw = attribute(attrs, names);
  if (raw === undefined || !/^(0|[1-9][0-9]{0,8})$/.test(raw)) {
    throw new RangeError("invalid " + label);
  }
  return count(Number(raw), lower, upper, label);
}

const tagAliases: Record<string, string> = {
  confirm: "confirmation",
  confirmed: "confirmation",
  "booking-confirmation": "confirmation",
  "confirmation-event": "confirmation",
  revoke: "revocation",
  revoked: "revocation",
  cancellation: "revocation",
  cancel: "revocation",
  cancelled: "revocation",
  canceled: "revocation",
  withdrawal: "revocation",
  withdraw: "revocation",
  deregistration: "revocation",
  pool: "sharing",
  share: "sharing",
  shared: "sharing",
  arrangement: "sharing",
  waitlist: "sharing",
  "waitlist-pool": "sharing",
  "waitlist-sharing": "sharing",
  "shared-pool": "sharing",
  "shared-waitlist": "sharing",
  "shared-arrangement": "sharing",
  pair: "sharing",
  quota: "sharing",
};

export function parseEvidence(kind: string, attrs: Record<string, string>, text: string): Evidence {
  const canonicalKind = tagAliases[kind] ?? kind;
  const id = code(attrs.id);
  if (canonicalKind !== "capture" && text.trim().length) {
    throw new RangeError("unexpected record contents");
  }
  if (canonicalKind === "session") {
    const requiredSessionKeys = ["id", "class", "telescope", "starts", "until", "region", "limit"];
    const sessionExtraKeys = new Set(["shared", "shared-quota", "quota", "waitlist-quota", "shared-waitlist-quota"]);
    if (Object.keys(attrs).some(key => !requiredSessionKeys.includes(key) && !sessionExtraKeys.has(key))
      || !requiredSessionKeys.every(key => Object.hasOwn(attrs, key))) {
      throw new RangeError("unknown fields for record");
    }
    const starts = numeric(attrs.starts, "start time", 0, 1_000_000);
    const sharedRaw = attribute(attrs, ["shared", "shared-quota", "quota", "waitlist-quota", "shared-waitlist-quota"]);
    const sharedQuota = sharedRaw === undefined ? undefined
      : /^(0|[1-9][0-9]{0,8})$/.test(sharedRaw)
        ? count(Number(sharedRaw), 1, 1_000, "shared waitlist quota")
        : (() => { throw new RangeError("invalid shared waitlist quota"); })();
    return { kind: "session", id, classId: code(attrs.class), telescope: code(attrs.telescope), starts,
      until: numeric(attrs.until, "end time", starts + 1, 1_000_000), region: code(attrs.region),
      limit: numeric(attrs.limit, "seat limit", 1, 100),
      ...(sharedQuota !== undefined ? { sharedQuota } : {}) };
  }
  if (canonicalKind === "capture") {
    exact(attrs, ["id", "session", "from", "to", "signal", "image"]);
    const from = numeric(attrs.from, "capture start", 0, 1_000_000);
    const label = text.trim().normalize("NFC");
    if (!label || Buffer.byteLength(label) > 160 || /[\n\r\t]/u.test(label)) {
      throw new RangeError("invalid capture label");
    }
    return { kind: "capture", id, session: code(attrs.session), from, to: numeric(attrs.to, "capture end", from + 1, 1_000_000),
      signal: numeric(attrs.signal, "signal score", 0, 100), imageDigest: digest(attrs.image), label };
  }
  if (canonicalKind === "weather") {
    exact(attrs, ["id", "telescope", "from", "to", "clarity", "calibrator"]);
    const from = numeric(attrs.from, "weather start", 0, 1_000_000);
    return { kind: "weather", id, telescope: code(attrs.telescope), from,
      to: numeric(attrs.to, "weather end", from + 1, 1_000_000),
      clarity: numeric(attrs.clarity, "clarity score", 0, 100), calibrator: code(attrs.calibrator) };
  }
  if (canonicalKind === "audit") {
    exact(attrs, ["id", "target", "observer", "at", "outcome", "snapshot"]);
    const outcome = attrs.outcome;
    if (outcome !== "accepted" && outcome !== "rejected") {
      throw new RangeError("unknown observation approval");
    }
    return { kind: "audit", id, target: code(attrs.target), observer: code(attrs.observer),
      at: numeric(attrs.at, "audit minute", 0, 1_000_000), outcome, snapshot: digest(attrs.snapshot) };
  }
  if (canonicalKind === "lecturer") {
    exact(attrs, ["id", "educator", "class", "scope", "from", "to"]);
    const from = numeric(attrs.from, "credential start", 0, 1_000_000);
    if (attrs.scope !== "capture" && attrs.scope !== "session") {
      throw new RangeError("unknown teaching authority");
    }
    return { kind: "lecturer", id, educator: code(attrs.educator), classId: code(attrs.class), scope: attrs.scope, from,
      to: numeric(attrs.to, "credential end", from + 1, 1_000_000) };
  }
  if (canonicalKind === "reservation") {
    exact(attrs, ["id", "class", "session", "learner", "created", "seats"]);
    return { kind: "reservation", id, classId: code(attrs.class), session: code(attrs.session), learner: code(attrs.learner),
      created: numeric(attrs.created, "reservation minute", 0, 1_000_000), seats: numeric(attrs.seats, "reserved seats", 1, 12) };
  }
  if (canonicalKind === "confirmation") {
    const session = codeAttribute(attrs, ["session", "session-id", "sessionId", "class-session"], "confirmation session");
    const learner = codeAttribute(attrs, ["learner", "learner-id", "student", "pupil"], "confirmation learner");
    const at = numericAttribute(attrs, ["at", "time", "confirmed-at", "confirmedAt", "confirm-time"],
      "confirmation minute", 0, 1_000_000);
    const classId = optionalCodeAttribute(attrs, ["class", "class-id", "classId"]);
    return { kind: "confirmation", id, session, learner, at, ...(classId ? { classId } : {}) };
  }
  if (canonicalKind === "revocation") {
    const at = numericAttribute(attrs, ["at", "time", "revoked-at", "revocation-time"],
      "revocation minute", 0, 1_000_000);
    const learner = optionalCodeAttribute(attrs, ["learner", "learner-id", "student", "pupil"]);
    const target = optionalCodeAttribute(attrs, ["target", "target-id", "reservation", "application", "application-id"]);
    if (!learner && !target) {
      throw new RangeError("revocation needs a learner or target");
    }
    const classId = optionalCodeAttribute(attrs, ["class", "class-id", "classId"]);
    const session = optionalCodeAttribute(attrs, ["session", "session-id", "sessionId"]);
    const reasonRaw = attribute(attrs, ["reason", "note", "detail"]);
    const reason = reasonRaw === undefined ? undefined : reasonRaw.trim().slice(0, 160) || undefined;
    return { kind: "revocation", id, at,
      ...(learner ? { learner } : {}), ...(target ? { target } : {}),
      ...(classId ? { classId } : {}), ...(session ? { session } : {}),
      ...(reason ? { reason } : {}) };
  }
  if (canonicalKind === "sharing") {
    const first = codeAttribute(attrs, ["first", "first-session", "session-a", "a", "left", "primary"],
      "first shared session");
    const second = codeAttribute(attrs, ["second", "second-session", "session-b", "b", "right", "secondary"],
      "second shared session");
    if (first === second) {
      throw new RangeError("sharing needs two distinct sessions");
    }
    const quota = numericAttribute(attrs,
      ["quota", "shared", "shared-quota", "sharedQuota", "waitlist-quota", "waitlistQuota", "slots", "shared-seats"],
      "shared waitlist quota", 1, 100_000);
    const deadlineRaw = attribute(attrs, ["deadline", "confirm-by", "confirmBy", "cutoff", "final-time"]);
    const deadline = deadlineRaw === undefined ? undefined
      : /^(0|[1-9][0-9]{0,8})$/.test(deadlineRaw) ? count(Number(deadlineRaw), 0, 1_000_000, "sharing deadline")
        : (() => { throw new RangeError("invalid sharing deadline"); })();
    return { kind: "sharing", id, first, second, quota, ...(deadline === undefined ? {} : { deadline }) };
  }
  throw new RangeError("unknown observation record");
}

const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;");
export function fingerprint(value: Evidence) {
  return hash(serializeEvidence(value));
}

export function serializeEvidence(row: Evidence): string {
  const values: Record<string, string | number> = { id: row.id };
  let body = "";
  if (row.kind === "session") {
    Object.assign(values, { class: row.classId, telescope: row.telescope, starts: row.starts, until: row.until,
      region: row.region, limit: row.limit });
    if (row.sharedQuota !== undefined) {
      values.shared = row.sharedQuota;
    }
  } else if (row.kind === "capture") {
    Object.assign(values, { session: row.session, from: row.from, to: row.to, signal: row.signal, image: row.imageDigest });
    body = escape(row.label.normalize("NFC"));
  } else if (row.kind === "weather") {
    Object.assign(values, { telescope: row.telescope, from: row.from, to: row.to,
      clarity: row.clarity, calibrator: row.calibrator });
  } else if (row.kind === "audit") {
    Object.assign(values, { target: row.target, observer: row.observer, at: row.at,
      outcome: row.outcome, snapshot: row.snapshot });
  } else if (row.kind === "lecturer") {
    Object.assign(values, { educator: row.educator, class: row.classId, scope: row.scope, from: row.from, to: row.to });
  } else if (row.kind === "reservation") {
    Object.assign(values, { class: row.classId, session: row.session, learner: row.learner, created: row.created, seats: row.seats });
  } else if (row.kind === "confirmation") {
    Object.assign(values, { session: row.session, learner: row.learner, at: row.at });
    if (row.classId !== undefined) {
      values.class = row.classId;
    }
  } else if (row.kind === "revocation") {
    Object.assign(values, { at: row.at });
    if (row.learner !== undefined) {
      values.learner = row.learner;
    }
    if (row.target !== undefined) {
      values.target = row.target;
    }
    if (row.classId !== undefined) {
      values.class = row.classId;
    }
    if (row.session !== undefined) {
      values.session = row.session;
    }
    if (row.reason !== undefined) {
      values.reason = row.reason;
    }
  } else {
    Object.assign(values, { first: row.first, second: row.second, quota: row.quota });
    if (row.deadline !== undefined) {
      values.deadline = row.deadline;
    }
  }
  const attrs = Object.keys(values).sort().map(key => " " + key + '="' + escape(String(values[key])) + '"').join("");
  return body ? "<" + row.kind + attrs + ">" + body + "</" + row.kind + ">" : "<" + row.kind + attrs + "/>";
}

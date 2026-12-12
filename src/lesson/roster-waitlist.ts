// Compatibility entry point for shared roster handling alongside roster.ts.
export * from "../lesson/waitlist.js";
export {
  resolveWaitlist as resolveSharing,
  resolveWaitlistPair as sharedSeatAssignments,
  resolveWaitlistPair as sharedRoster,
  resolveWaitlistPair as crossClassRoster,
  allocateSharedWaitlist as allocateWaitlist,
  waitlistReceipt as issueWaitlistReceipt,
  seatUsageBasis as seatBasis,
} from "../lesson/waitlist.js";

// Compatibility entry point for callers that group roster modules by domain.
export * from "../lesson/waitlist.js";
export {
  resolveWaitlist as resolveSharing,
  resolveWaitlistPair as resolveSharedPair,
  resolveWaitlistPair as sharedWaitlist,
  resolveWaitlistPair as sharedSeatAssignments,
  resolveWaitlistPair as sharedRoster,
  resolveWaitlistPair as crossClassRoster,
  allocateSharedWaitlist as allocateWaitlist,
  waitlistReceipt as issueWaitlistReceipt,
  seatUsageBasis as seatBasis,
} from "../lesson/waitlist.js";

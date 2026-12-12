// Top-level compatibility entry point for the shared waitlist feature.
export * from "./lesson/waitlist.js";
export {
  resolveWaitlist as resolveSharing,
  resolveWaitlistPair as resolveSharedPair,
  resolveWaitlistPair as sharedWaitlist,
  resolveWaitlistPair as sharedRoster,
  resolveWaitlistPair as crossClassRoster,
  resolveWaitlistPair as sharedSeatAssignments,
  allocateSharedWaitlist as allocateWaitlist,
  waitlistReceipt as issueWaitlistReceipt,
  seatUsageBasis as seatBasis,
} from "./lesson/waitlist.js";

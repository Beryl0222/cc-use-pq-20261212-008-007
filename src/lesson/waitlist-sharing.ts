// Compatibility entry point for waitlist sharing between adjacent classes.
export * from "./waitlist.js";
export {
  resolveWaitlist as resolveSharing,
  resolveWaitlistPair as resolveSharedPair,
  resolveWaitlistPair as sharedWaitlist,
  resolveWaitlistPair as sharedSeatAssignments,
  resolveWaitlistPair as crossClassRoster,
  allocateSharedWaitlist as allocateWaitlist,
  waitlistReceipt as issueWaitlistReceipt,
  seatUsageBasis as seatBasis,
} from "./waitlist.js";

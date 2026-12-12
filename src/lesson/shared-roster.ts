// Compatibility entry point for the cross-class shared roster resolution.
export * from "./waitlist.js";
export {
  resolveWaitlist as resolveSharing,
  resolveWaitlist as sharedWaitlistReport,
  resolveWaitlistPair as resolveSharedPair,
  resolveWaitlistPair as sharedWaitlist,
  resolveWaitlistPair as sharedSeatAssignments,
  resolveWaitlistPair as sharedRoster,
  resolveWaitlistPair as crossClassRoster,
  resolveWaitlistPair as crossClassSeats,
  allocateSharedWaitlist as allocateWaitlist,
  waitlistReceipt as issueWaitlistReceipt,
  seatUsageBasis as seatBasis,
} from "./waitlist.js";

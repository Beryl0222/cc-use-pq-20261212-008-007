// Compatibility entry point for the cross-class shared waitlist resolution.
// The canonical implementation lives in ./waitlist.js.
export * from "./waitlist.js";
export {
  resolveWaitlist as resolveSharing,
  resolveWaitlist as waitlistReport,
  resolveWaitlistPair as resolveSharedPair,
  resolveWaitlistPair as sharedWaitlist,
  resolveWaitlistPair as sharedRoster,
  resolveWaitlistPair as crossClassRoster,
  resolveWaitlistPair as sharedSeatAssignments,
  resolveWaitlistPair as processWaitlist,
  allocateSharedWaitlist as allocateWaitlist,
  waitlistReceipt as issueWaitlistReceipt,
  seatUsageBasis as seatBasis,
} from "./waitlist.js";

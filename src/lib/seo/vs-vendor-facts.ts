/**
 * Verified vendor facts for the VenueSprocket comparison hub table and the Tripleseat deep dive.
 *
 * Every competitor cell below was read from the vendor's own public website on VENDOR_FACTS_CHECKED_ON
 * (sources listed per vendor). Rules:
 * - Only write what the vendor's own site says. If we couldn't confirm a capability there, the cell
 *   says "Not verified"; if no price is published, it says "Contact vendor". Never guess.
 * - Prices are copied with their exact units (per venue / per location, billing basis).
 * - Recheck every vendor before changing a cell, and update VENDOR_FACTS_CHECKED_ON when you do.
 * - VenueSprocket cells must match src/lib/entitlements/vs.ts and src/lib/content-engine/facts.ts.
 */

export const VENDOR_FACTS_CHECKED_ON = "December 17, 2026";
export const VENDOR_FACTS_CHECKED_ISO = "2026-12-17";

export type VendorRow = {
  key: string;
  name: string;
  /** Existing comparison page, or null for VenueSprocket itself. */
  compareSlug: string | null;
  bestFor: string;
  freePlan: string;
  startingPrice: string;
  inquiryForms: string;
  proposals: string;
  contracts: string;
  deposits: string;
  beos: string;
  sources: { label: string; url: string }[];
};

export const VENDOR_TABLE_FIELDS: { key: keyof VendorRow; label: string }[] = [
  { key: "bestFor", label: "Best suited for" },
  { key: "freePlan", label: "Free plan" },
  { key: "startingPrice", label: "Published starting price" },
  { key: "inquiryForms", label: "Inquiry forms" },
  { key: "proposals", label: "Proposals" },
  { key: "contracts", label: "Electronic contracts / signatures" },
  { key: "deposits", label: "Deposits" },
  { key: "beos", label: "BEOs" },
];

export const VENDOR_ROWS: VendorRow[] = [
  {
    key: "venuesprocket",
    name: "VenueSprocket",
    compareSlug: null,
    bestFor: "Independent restaurants, bars, breweries and taprooms where one person runs private events",
    freePlan: "Yes: inquiry page and lead inbox, no card required",
    startingPrice: "Free; Starter $29 a month; Pro $79 a month",
    inquiryForms: "Yes, every plan",
    proposals: "Yes, Starter and up",
    contracts: "Yes, typed e-signature on Pro",
    deposits: "Yes, through Stripe on Pro",
    beos: "Yes, on Pro",
    sources: [{ label: "VenueSprocket pricing", url: "https://venuesprocket.com/pricing" }],
  },
  {
    key: "tripleseat",
    name: "Tripleseat",
    compareSlug: "tripleseat",
    bestFor: "Restaurants, hotels and venue groups with event sales staff",
    freePlan: "None advertised",
    startingPrice: "$375 per venue per month",
    inquiryForms: "Yes (unlimited inquiry forms)",
    proposals: "Yes, in every package",
    contracts: "Yes, contracts in every package",
    deposits: "Yes, Payments in every package",
    beos: "Yes, in every package",
    sources: [
      { label: "Tripleseat packages", url: "https://tripleseat.com/packages/" },
      { label: "Tripleseat features", url: "https://tripleseat.com/features/" },
    ],
  },
  {
    key: "event-temple",
    name: "Event Temple",
    compareSlug: "event-temple",
    bestFor: "Hotels and event venues, including hotel groups",
    freePlan: "No (free trial offered)",
    startingPrice: "From $249 a month, billed annually, 1-year minimum term",
    inquiryForms: "Not verified",
    proposals: "Yes",
    contracts: "Yes, clients sign the proposal online",
    deposits: "Yes, paid when the proposal is accepted",
    beos: "Yes",
    sources: [
      { label: "Event Temple pricing", url: "https://www.eventtemple.com/pricing" },
      { label: "Event Temple proposals", url: "https://www.eventtemple.com/proposals" },
    ],
  },
  {
    key: "planning-pod",
    name: "Planning Pod",
    compareSlug: "planning-pod",
    bestFor: "Venues and planners who also want floor plans, seating charts, registration and budgeting",
    freePlan: "None advertised",
    startingPrice: "Contact vendor (no public pricing page)",
    inquiryForms: "Yes (lead capture forms)",
    proposals: "Yes",
    contracts: "Yes, electronic signatures",
    deposits: "Yes, deposits and payment schedules",
    beos: "Yes",
    sources: [
      { label: "Planning Pod event CRM", url: "https://planningpod.com/event-crm" },
      { label: "Planning Pod contracts", url: "https://planningpod.com/contracts-and-e-signatures" },
      { label: "Planning Pod invoicing", url: "https://planningpod.com/invoicing-and-payments" },
    ],
  },
  {
    key: "perfect-venue",
    name: "Perfect Venue",
    compareSlug: "perfect-venue",
    bestFor: "Restaurants and bars with an active private dining program",
    freePlan: "Yes, per its pricing FAQ (higher card fees than paid plans)",
    startingPrice: "$199 per location per month billed annually ($239 billed monthly)",
    inquiryForms: "Yes (embedded contact form)",
    proposals: "Yes",
    contracts: "Yes, e-sign",
    deposits: "Yes, collected online",
    beos: "Yes",
    sources: [
      { label: "Perfect Venue pricing", url: "https://www.perfectvenue.com/pricing" },
      { label: "Perfect Venue features", url: "https://www.perfectvenue.com/features" },
    ],
  },
];

/** Tripleseat specifics for /compare/tripleseat, from tripleseat.com/features/* and /packages/. */
export const TRIPLESEAT_FACTS = {
  startingPrice: "$375",
  priceUnit: "per venue per month",
  pricingSource: "https://tripleseat.com/packages/",
  featuresSource: "https://tripleseat.com/features/",
  /** Built into every Tripleseat package (each feature page says "built into every Tripleseat package"). */
  builtIn: [
    {
      name: "Inquiry Inbox",
      body: "A communication hub that keeps client and internal conversations attached to the event record, with Discussion Groups for adding a whole team to a thread and AI Compose for drafting replies. Tripleseat's lead capture also offers unlimited inquiry forms with lead routing.",
    },
    {
      name: "Proposals, contracts and BEOs",
      body: "Branded proposals, contracts, invoices and BEOs generated from the event record and updated as details change. Guest-facing and staff-facing layouts are separate, and the billing logic handles food and beverage minimums, gratuity, taxes and fees.",
    },
    {
      name: "Payments",
      body: "Online payment requests through a branded guest portal, with payment schedules, deposits, minimums and add-ons tracked inside the event. Cards and ACH bank transfers are accepted.",
    },
    {
      name: "Guest Portal",
      body: "A branded portal where guests review documents and pay.",
    },
  ],
  /** Sold as package options or add-ons rather than included in the base Tripleseat package. */
  optional: [
    {
      name: "Direct Book",
      body: "Self-serve online booking for large parties, private dining and catering, 24 hours a day, with the venue approving each booking. Included in the Tripleseat + Direct Book package or added to another package.",
    },
    {
      name: "Floor Plans",
      body: "2D diagrams and 3D walkthroughs tied to the event record that clients can collaborate on. Included in the Tripleseat + Floor Plans package or added to another package.",
    },
    {
      name: "Venue Marketplace",
      body: "A listing where corporate, social and wedding planners search for event spaces, with leads delivered into Tripleseat. An optional add-on for any package.",
    },
  ],
} as const;

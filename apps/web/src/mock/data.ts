// Mock data for the clickable mockups. Shapes loosely follow @gym/db so swapping
// in real queries later is mostly a data-source change. All people are fictional.

export const gym = {
  name: "3 Lions Muay Thai",
  short: "3 Lions",
  location: "Main gym",
  announcement: "Holiday schedule: no classes Dec 25. Open mat Dec 26 at 10am.",
};

export type Rank = { name: string; color: string; text: string };

/** Placeholder armband ladder until 3 Lions confirms its grading (open question in the design doc). */
export const armbands: Rank[] = [
  { name: "White", color: "#f4f4f5", text: "#18181b" },
  { name: "Yellow", color: "#facc15", text: "#18181b" },
  { name: "Orange", color: "#fb923c", text: "#18181b" },
  { name: "Green", color: "#22c55e", text: "#052e16" },
  { name: "Blue", color: "#3b82f6", text: "#fff" },
  { name: "Purple", color: "#a855f7", text: "#fff" },
  { name: "Brown", color: "#92400e", text: "#fff" },
  { name: "Red", color: "#dc2626", text: "#fff" },
  { name: "Black", color: "#18181b", text: "#fff" },
];

export type Profile = {
  id: string;
  name: string;
  initials: string;
  age?: number;
  program: string;
  rankIndex: number;
  stripes: number;
  classesToward: number;
  classesNeeded: number;
  streakWeeks: number;
  totalClasses: number;
  history: { date: string; label: string }[];
  coachNote?: string;
};

export const household: { parentId: string; profiles: Profile[] } = {
  parentId: "maya",
  profiles: [
    {
      id: "maya",
      name: "Maya Torres",
      initials: "MT",
      program: "Adult Muay Thai",
      rankIndex: 2,
      stripes: 1,
      classesToward: 18,
      classesNeeded: 24,
      streakWeeks: 6,
      totalClasses: 142,
      history: [
        { date: "Sep 14, 2026", label: "Promoted to Orange" },
        { date: "Mar 2, 2026", label: "Promoted to Yellow" },
        { date: "Aug 19, 2025", label: "Joined 3 Lions" },
      ],
      coachNote: "Great teep. Keep your guard up on the way out of combos.",
    },
    {
      id: "leo",
      name: "Leo Torres",
      initials: "LT",
      age: 9,
      program: "Kids Muay Thai",
      rankIndex: 1,
      stripes: 3,
      classesToward: 22,
      classesNeeded: 24,
      streakWeeks: 11,
      totalClasses: 96,
      history: [
        { date: "Oct 30, 2026", label: "Earned stripe 3" },
        { date: "Aug 12, 2026", label: "Promoted to Yellow" },
      ],
      coachNote: "Leo is ready for his next stripe, 2 classes to go!",
    },
    {
      id: "ava",
      name: "Ava Torres",
      initials: "AT",
      age: 12,
      program: "Kids Muay Thai",
      rankIndex: 3,
      stripes: 0,
      classesToward: 7,
      classesNeeded: 24,
      streakWeeks: 3,
      totalClasses: 188,
      history: [{ date: "Nov 18, 2026", label: "Promoted to Green" }],
    },
  ],
};

export type ClassItem = {
  id: string;
  day: number; // 0 = today
  time: string;
  end: string;
  name: string;
  program: "Adults" | "Kids" | "Fight Team" | "Open";
  coach: string;
  booked: number;
  capacity: number;
  plan?: string[];
};

export const classes: ClassItem[] = [
  { id: "c1", day: 0, time: "6:00 AM", end: "7:00 AM", name: "Muay Thai Fundamentals", program: "Adults", coach: "Kru Dan", booked: 14, capacity: 20 },
  { id: "c2", day: 0, time: "4:30 PM", end: "5:15 PM", name: "Kids Muay Thai (7-12)", program: "Kids", coach: "Coach Priya", booked: 16, capacity: 18 },
  {
    id: "c3", day: 0, time: "6:00 PM", end: "7:00 PM", name: "Muay Thai All Levels", program: "Adults", coach: "Kru Dan", booked: 19, capacity: 24,
    plan: ["Jump rope + shadow, 10 min", "Teep, jab, rear kick drills", "Pad rounds 5 x 3 min", "Clinch entries", "Core finisher"],
  },
  { id: "c4", day: 0, time: "7:15 PM", end: "8:30 PM", name: "Fight Team Sparring", program: "Fight Team", coach: "Kru Sam", booked: 12, capacity: 12 },
  { id: "c5", day: 1, time: "6:00 AM", end: "7:00 AM", name: "Muay Thai Fundamentals", program: "Adults", coach: "Kru Sam", booked: 8, capacity: 20 },
  { id: "c6", day: 1, time: "4:30 PM", end: "5:15 PM", name: "Kids Muay Thai (7-12)", program: "Kids", coach: "Coach Priya", booked: 11, capacity: 18 },
  { id: "c7", day: 1, time: "6:00 PM", end: "7:00 PM", name: "Muay Thai All Levels", program: "Adults", coach: "Kru Dan", booked: 21, capacity: 24 },
  { id: "c8", day: 2, time: "12:00 PM", end: "1:00 PM", name: "Lunch Express", program: "Adults", coach: "Kru Sam", booked: 6, capacity: 16 },
  { id: "c9", day: 2, time: "4:30 PM", end: "5:15 PM", name: "Little Lions (4-6)", program: "Kids", coach: "Coach Priya", booked: 10, capacity: 12 },
  { id: "c10", day: 2, time: "6:00 PM", end: "7:00 PM", name: "Clinch & Knees", program: "Adults", coach: "Kru Dan", booked: 15, capacity: 20 },
  { id: "c11", day: 3, time: "6:00 PM", end: "7:00 PM", name: "Muay Thai All Levels", program: "Adults", coach: "Kru Sam", booked: 17, capacity: 24 },
  { id: "c12", day: 4, time: "4:30 PM", end: "5:15 PM", name: "Kids Muay Thai (7-12)", program: "Kids", coach: "Coach Priya", booked: 13, capacity: 18 },
  { id: "c13", day: 5, time: "10:00 AM", end: "11:30 AM", name: "Open Mat", program: "Open", coach: "Kru Dan", booked: 9, capacity: 30 },
];

export const memberAccount = {
  plan: "Family Unlimited (3 members)",
  price: "$389 / month",
  renews: "Dec 18, 2026",
  card: "Visa ending 4242",
  punchCredits: 0,
  invoices: [
    { date: "Nov 18, 2026", amount: "$389.00", status: "Paid" },
    { date: "Oct 18, 2026", amount: "$389.00", status: "Paid" },
    { date: "Sep 18, 2026", amount: "$389.00", status: "Paid" },
  ],
  shop: [
    { name: "3 Lions Gloves", detail: "10 / 12 / 14 / 16 oz", price: "$85" },
    { name: "Hand Wraps", detail: "180 in, 4 colours", price: "$12" },
    { name: "Shin Guards", detail: "S / M / L", price: "$95" },
    { name: "Gym Tee", detail: "Kids and adult sizes", price: "$28" },
  ],
};

// ---------- Owner dashboard ----------

export type Stage = "lead" | "trial" | "member" | "former";
export type MemberStatus = "active" | "on_hold" | "pending_cancel" | "failed_payment" | "cancelled" | "—";

export type Person = {
  id: string;
  name: string;
  stage: Stage;
  status: MemberStatus;
  plan: string;
  lastVisit: string;
  daysSinceVisit: number;
  rank?: string;
  phone: string;
  source?: string;
  tags?: string[];
};

export const people: Person[] = [
  { id: "p1", name: "Maya Torres", stage: "member", status: "active", plan: "Family Unlimited", lastVisit: "Today", daysSinceVisit: 0, rank: "Orange", phone: "(555) 201-3344" },
  { id: "p2", name: "Leo Torres", stage: "member", status: "active", plan: "Family Unlimited", lastVisit: "Yesterday", daysSinceVisit: 1, rank: "Yellow • 3", phone: "—", tags: ["Kid", "Stripe due"] },
  { id: "p3", name: "Ava Torres", stage: "member", status: "active", plan: "Family Unlimited", lastVisit: "Yesterday", daysSinceVisit: 1, rank: "Green", phone: "—", tags: ["Kid"] },
  { id: "p4", name: "Marcus Lee", stage: "member", status: "failed_payment", plan: "Unlimited Adult", lastVisit: "3 days ago", daysSinceVisit: 3, rank: "Blue", phone: "(555) 380-1290" },
  { id: "p5", name: "Sofia Ramirez", stage: "member", status: "on_hold", plan: "Unlimited Adult", lastVisit: "Oct 28", daysSinceVisit: 37, rank: "Yellow", phone: "(555) 412-9087", tags: ["Hold ends Dec 9"] },
  { id: "p6", name: "Jordan Kim", stage: "member", status: "active", plan: "10-Class Punch Card", lastVisit: "Nov 15", daysSinceVisit: 19, rank: "White", phone: "(555) 990-1123", tags: ["2 credits left"] },
  { id: "p7", name: "Ethan Brooks", stage: "member", status: "pending_cancel", plan: "Unlimited Adult", lastVisit: "Nov 20", daysSinceVisit: 14, rank: "Orange", phone: "(555) 223-4410", tags: ["Cancels Dec 31"] },
  { id: "p8", name: "Hannah Wu", stage: "trial", status: "—", plan: "Free trial", lastVisit: "Booked Thu", daysSinceVisit: 0, phone: "(555) 671-2298", source: "Website calendar" },
  { id: "p9", name: "Diego Alvarez", stage: "trial", status: "—", plan: "Free trial", lastVisit: "No-show Tue", daysSinceVisit: 2, phone: "(555) 309-7765", source: "Instagram", tags: ["No-show"] },
  { id: "p10", name: "Priya Nair", stage: "lead", status: "—", plan: "—", lastVisit: "—", daysSinceVisit: 0, phone: "(555) 845-0021", source: "Google" },
  { id: "p11", name: "Tom Becker", stage: "lead", status: "—", plan: "—", lastVisit: "—", daysSinceVisit: 0, phone: "(555) 118-5532", source: "Referral" },
  { id: "p12", name: "Chloe Martin", stage: "member", status: "active", plan: "Kids Program", lastVisit: "Today", daysSinceVisit: 0, rank: "Orange • 2", phone: "(555) 702-6634", tags: ["Kid", "Stripe due"] },
  { id: "p13", name: "Nate Ortiz", stage: "member", status: "failed_payment", plan: "Kids Program", lastVisit: "Nov 30", daysSinceVisit: 4, rank: "White • 1", phone: "(555) 554-0981", tags: ["Kid"] },
  { id: "p14", name: "Grace Park", stage: "member", status: "active", plan: "Unlimited Adult", lastVisit: "Nov 12", daysSinceVisit: 22, rank: "Green", phone: "(555) 640-3321" },
  { id: "p15", name: "Owen Fischer", stage: "former", status: "cancelled", plan: "Unlimited Adult", lastVisit: "Aug 2", daysSinceVisit: 124, rank: "Yellow", phone: "(555) 233-0090" },
];

export const kpis = {
  mrr: 28640,
  mrrLastMonth: 27310,
  activeMembers: 164,
  onHold: 6,
  pendingCancel: 3,
  punchCards: 11,
  failedPayments: 2,
  failedAmount: 328,
  newLeads: 9,
  trialsBooked: 5,
  checkInsToday: 41,
};

/** Monthly revenue, last 6 months (USD). */
export const revenueTrend = [
  { m: "Jul", v: 24180 },
  { m: "Aug", v: 25020 },
  { m: "Sep", v: 26140 },
  { m: "Oct", v: 26890 },
  { m: "Nov", v: 27310 },
  { m: "Dec", v: 28640 },
];

export const leadColumns: { key: string; title: string; cards: { name: string; source: string; when: string; program: string }[] }[] = [
  { key: "new", title: "New", cards: [
    { name: "Priya Nair", source: "Google", when: "2h ago", program: "Adults" },
    { name: "Tom Becker", source: "Referral", when: "Yesterday", program: "Adults" },
    { name: "Kara Singh (for son, 8)", source: "Website form", when: "Yesterday", program: "Kids" },
  ]},
  { key: "trial_booked", title: "Trial booked", cards: [
    { name: "Hannah Wu", source: "Website calendar", when: "Thu 6:00 PM", program: "Adults" },
    { name: "Ben Ito", source: "Instagram", when: "Fri 4:30 PM", program: "Kids" },
  ]},
  { key: "trial_attended", title: "Trial attended", cards: [
    { name: "Lucia Gomez", source: "Google", when: "Mon", program: "Adults" },
  ]},
  { key: "offer_sent", title: "Offer sent", cards: [
    { name: "Ryan Cole", source: "Walk-in", when: "Sun", program: "Adults" },
    { name: "Mia Chen (for daughter, 10)", source: "Referral", when: "Sat", program: "Kids" },
  ]},
  { key: "joined", title: "Joined", cards: [
    { name: "Sam Patel", source: "Website calendar", when: "Dec 2", program: "Adults" },
  ]},
  { key: "lost", title: "Lost", cards: [
    { name: "Diego Alvarez", source: "Instagram", when: "No-show x2", program: "Adults" },
  ]},
];

export const promotionQueue = [
  { name: "Leo Torres", track: "Kids Muay Thai", from: "Yellow • 3", to: "Orange", classes: "22 / 24", coach: "Coach Priya", ready: false },
  { name: "Chloe Martin", track: "Kids Muay Thai", from: "Orange • 2", to: "Orange • 3", classes: "24 / 24", coach: "Coach Priya", ready: true },
  { name: "Grace Park", track: "Adult Muay Thai", from: "Green", to: "Blue", classes: "48 / 40", coach: "Kru Dan", ready: true },
  { name: "Marcus Lee", track: "Adult Muay Thai", from: "Blue", to: "Purple", classes: "37 / 48", coach: "Kru Sam", ready: false },
];

export const payroll = [
  { coach: "Kru Dan", classes: 22, privates: 6, heads: 361, rate: "$45 / class + $60 / private", total: 1350 },
  { coach: "Kru Sam", classes: 16, privates: 3, heads: 214, rate: "$40 / class + $60 / private", total: 820 },
  { coach: "Coach Priya", classes: 14, privates: 0, heads: 198, rate: "$35 / class + $1 / head", total: 688 },
];

export const inventory = [
  { name: "3 Lions Gloves 12oz", sku: "GLV-12", onHand: 4, reorder: 5, price: 85 },
  { name: "3 Lions Gloves 16oz", sku: "GLV-16", onHand: 9, reorder: 5, price: 85 },
  { name: "Hand Wraps (black)", sku: "WRP-BK", onHand: 31, reorder: 10, price: 12 },
  { name: "Shin Guards M", sku: "SHN-M", onHand: 2, reorder: 3, price: 95 },
  { name: "Gym Tee Kids M", sku: "TEE-KM", onHand: 12, reorder: 6, price: 28 },
  { name: "Mouthguard", sku: "MTH-01", onHand: 18, reorder: 10, price: 15 },
];

/** Passes and plans the front desk sells from Checkout. Prices in dollars. */
export type QuickSale = { id: string; name: string; detail: string; price: number; kind: "trial" | "drop_in" | "punch_card" | "membership" | "private"; needsPerson: boolean };

export const quickSales: QuickSale[] = [
  { id: "qs-drop", name: "Day pass", detail: "One class or open mat, today", price: 25, kind: "drop_in", needsPerson: false },
  { id: "qs-trial", name: "Free trial", detail: "First class free, books them in", price: 0, kind: "trial", needsPerson: true },
  { id: "qs-p5", name: "5-class punch card", detail: "Expires in 3 months", price: 110, kind: "punch_card", needsPerson: true },
  { id: "qs-p10", name: "10-class punch card", detail: "Expires in 6 months", price: 200, kind: "punch_card", needsPerson: true },
  { id: "qs-unl", name: "Unlimited Adult", detail: "Monthly, first month today", price: 179, kind: "membership", needsPerson: true },
  { id: "qs-kids", name: "Kids Program", detail: "Monthly, first month today", price: 149, kind: "membership", needsPerson: true },
  { id: "qs-pvt", name: "Private lesson", detail: "60 min with any coach", price: 80, kind: "private", needsPerson: true },
];

/** Retail sales tax for shop items (placeholder; set per gym in Settings later). */
export const retailTaxRate = 0.0825;

export const automations = [
  { name: "Trial booked confirmation", trigger: "Trial booked", channel: "SMS + Email", on: true, sent: 42 },
  { name: "Trial no-show: want to rebook?", trigger: "No-show, next morning", channel: "SMS", on: true, sent: 9 },
  { name: "Post-trial offer", trigger: "Trial attended, same day", channel: "SMS", on: true, sent: 21 },
  { name: "Hold ending reminder", trigger: "3 days before hold ends", channel: "Email", on: true, sent: 6 },
  { name: "Win-back", trigger: "No visit in 21 days", channel: "SMS", on: false, sent: 0 },
  { name: "Failed payment nudge", trigger: "Payment failed", channel: "SMS + Email", on: true, sent: 4 },
];

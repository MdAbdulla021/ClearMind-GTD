export interface TriggerCategory {
  group: 'Work' | 'Personal';
  title: string;
  prompts: string[];
}

export const MIND_SWEEP_TRIGGERS: TriggerCategory[] = [
  {
    group: 'Work',
    title: 'Projects & Commitments',
    prompts: [
      'Projects started but not finished',
      'Projects that need to be started',
      'Commitments made to colleagues, clients, or managers',
      'Communications to make or get (calls, emails, replies)',
      'Meetings to schedule, prepare for, or follow up on',
    ],
  },
  {
    group: 'Work',
    title: 'Operations, Admin & Waiting For',
    prompts: [
      'Proposals, drafts, or reviews awaiting your feedback',
      'Expenses, invoices, or reimbursements to submit',
      'Items delegated to others that have gone quiet',
      'Files, desks, or digital folders that need organizing',
      'Upcoming deadlines, renewals, or quarterly planning',
    ],
  },
  {
    group: 'Personal',
    title: 'Home, Errands & Maintenance',
    prompts: [
      'Repairs, appliances, yard, or car maintenance (tires, service)',
      'Errands to run (hardware store, pharmacy, returns)',
      'Bills, banking, taxes, or insurance renewals',
      'Items loaned out or borrowed from friends/neighbors',
    ],
  },
  {
    group: 'Personal',
    title: 'Health, Family & Someday',
    prompts: [
      'Medical, dental, or checkup appointments to schedule',
      'Upcoming trips, birthdays, gifts, or events to plan',
      'Books to read, courses to take, or hobbies to explore',
      'Anything nagging at the back of your mind right now',
    ],
  },
];

export interface WeeklyReviewStepDef {
  id: string;
  phase: 'Get Clear' | 'Get Current' | 'Get Creative';
  title: string;
  description: string;
  targetTab?: 'inbox' | 'next' | 'projects' | 'more';
  targetMoreSection?: 'waiting' | 'someday' | 'tickler' | 'checklists';
}

export const WEEKLY_REVIEW_STEPS: WeeklyReviewStepDef[] = [
  {
    id: 'wr_loose',
    phase: 'Get Clear',
    title: 'Collect loose papers, notes, and open tabs',
    description: 'Gather receipts, business cards, desk notes, and browser tabs into your Inbox.',
    targetTab: 'inbox',
  },
  {
    id: 'wr_inbox',
    phase: 'Get Clear',
    title: 'Process Inbox to zero',
    description: 'Clarify every item top-to-bottom: trash, reference, someday, delegate, defer, or do in 2 minutes.',
    targetTab: 'inbox',
  },
  {
    id: 'wr_mind',
    phase: 'Get Clear',
    title: 'Empty your head (Mind Sweep)',
    description: 'Run through any lingering "incompletions" and capture new thoughts.',
    targetTab: 'inbox',
  },
  {
    id: 'wr_actions',
    phase: 'Get Current',
    title: 'Review Next Actions lists',
    description: 'Mark off completed items and delete or update stale context actions.',
    targetTab: 'next',
  },
  {
    id: 'wr_calendar',
    phase: 'Get Current',
    title: 'Review past & upcoming Calendar (Hard Landscape)',
    description: 'Check last 2 weeks for missed follow-ups and next 4 weeks for prep actions.',
  },
  {
    id: 'wr_waiting',
    phase: 'Get Current',
    title: 'Review Waiting For list',
    description: 'Check delegated items and trigger follow-ups where needed.',
    targetTab: 'more',
    targetMoreSection: 'waiting',
  },
  {
    id: 'wr_projects',
    phase: 'Get Current',
    title: 'Review Projects & ensure every Project has a Next Action',
    description: 'Confirm active outcomes still matter and zero projects are stalled without a next step.',
    targetTab: 'projects',
  },
  {
    id: 'wr_checklists',
    phase: 'Get Current',
    title: 'Review relevant Checklists & Tickler folders',
    description: 'Scan Areas of Focus or recurring checklists for triggered projects.',
    targetTab: 'more',
    targetMoreSection: 'checklists',
  },
  {
    id: 'wr_someday',
    phase: 'Get Creative',
    title: 'Review Someday/Maybe list',
    description: 'Promote any timely ideas to active Projects, or clear out ideas that no longer spark interest.',
    targetTab: 'more',
    targetMoreSection: 'someday',
  },
  {
    id: 'wr_creative',
    phase: 'Get Creative',
    title: 'Be creative and courageous',
    description: 'Add any bold, new, or playful ideas that surfaced once your mind felt clear.',
  },
];

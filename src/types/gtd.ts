export type TabId = 'today' | 'inbox' | 'next' | 'projects' | 'more';

export type MoreSectionId =
  | 'hub'
  | 'waiting'
  | 'someday'
  | 'tickler'
  | 'reference'
  | 'checklists'
  | 'horizons'
  | 'review'
  | 'settings';

export type GtdContext =
  | '@Calls'
  | '@At Computer'
  | '@Errands'
  | '@At Office'
  | '@At Home'
  | '@Agendas'
  | '@Read/Review'
  | '@Anywhere';

export type TimeEstimate = 5 | 15 | 30 | 60;
export type EnergyLevel = 'low' | 'medium' | 'high';
export type PriorityLevel = 'high' | 'medium' | 'low';

export interface VoiceNoteMeta {
  id: string;
  durationSec: number;
  mimeType: string;
  transcript?: string;
  createdAtISO: string;
}

export interface DriveLinkRef {
  id: string;
  title: string;
  url: string;
  kind: 'drive' | 'docs' | 'sheets' | 'slides' | 'link';
}

export interface InboxItem {
  id: string;
  text: string;
  notes?: string;
  voiceNote?: VoiceNoteMeta;
  createdAtISO: string;
  fromTickler?: boolean;
  ticklerDateISO?: string;
  source?: 'local' | 'google-tasks' | 'web-share' | 'post-meeting';
  googleTaskId?: string;
  googleTaskListId?: string;
  sharedUrl?: string;
  detectedLocation?: string;
}

export interface NextAction {
  id: string;
  title: string;
  context: GtdContext;
  timeMinutes: TimeEstimate;
  energy: EnergyLevel;
  priority: PriorityLevel;
  projectId?: string;
  phoneNumber?: string;
  errandLocation?: string;
  agendaPerson?: string;
  notes?: string;
  voiceNote?: VoiceNoteMeta;
  completed: boolean;
  completedAtISO?: string;
  createdAtISO: string;
  googleTaskId?: string;
  googleTaskListId?: string;
  googleUpdatedAtISO?: string;
}

export interface NaturalPlan {
  purpose: string;
  vision: string;
  brainstorm: string;
  organize: string;
  nextActionsDraft: string;
}

export interface Project {
  id: string;
  title: string;
  outcome: string;
  supportNotes: string;
  driveLinks?: DriveLinkRef[];
  voiceNotes?: VoiceNoteMeta[];
  status: 'active' | 'completed';
  areaId?: string;
  naturalPlan: NaturalPlan;
  createdAtISO: string;
}

export type CalendarItemKind = 'appointment' | 'day-action' | 'day-info';

export interface CalendarEvent {
  id: string;
  title: string;
  dateISO: string; // YYYY-MM-DD
  timeLabel?: string; // e.g., "09:30" or "14:00 - 15:00"
  kind: CalendarItemKind;
  location?: string;
  notes?: string;
  source?: 'local' | 'google-calendar';
  googleEventId?: string;
  googleCalendarId?: string;
  htmlLink?: string;
  hangoutLink?: string;
}

export interface WaitingForItem {
  id: string;
  title: string;
  person: string;
  delegatedAtISO: string;
  lastFollowedUpISO?: string;
  notes?: string;
  voiceNote?: VoiceNoteMeta;
  projectId?: string;
  completed: boolean;
}

export type SomedayCategory =
  | 'Trips'
  | 'Books'
  | 'Skills'
  | 'Ideas'
  | 'Home'
  | 'Career';

export interface SomedayItem {
  id: string;
  title: string;
  category: SomedayCategory;
  notes?: string;
  voiceNote?: VoiceNoteMeta;
  createdAtISO: string;
}

export interface TicklerItem {
  id: string;
  title: string;
  notes?: string;
  voiceNote?: VoiceNoteMeta;
  targetDateISO: string; // YYYY-MM-DD
  surfacedOnISO?: string;
  googleEventId?: string;
  googleCalendarId?: string;
}

export interface ReferenceNote {
  id: string;
  title: string;
  tag: string;
  content: string;
  driveLinks?: DriveLinkRef[];
  voiceNotes?: VoiceNoteMeta[];
  updatedAtISO: string;
}

export interface ChecklistItem {
  id: string;
  text: string;
  checked: boolean;
}

export interface Checklist {
  id: string;
  title: string;
  category: string;
  items: ChecklistItem[];
}

export interface HorizonArea {
  id: string;
  name: string;
  standard: string;
}

export interface HorizonGoal {
  id: string;
  title: string;
  timeframe: string;
  areaId?: string;
}

export interface HorizonsData {
  areas20k: HorizonArea[];
  goals30k: HorizonGoal[];
  vision40k: string;
  purpose50k: string;
}

export interface WeeklyReviewState {
  lastCompletedISO?: string;
  completedStepIds: string[];
  reflectionNote: string;
}

export interface GtdStore {
  version: number;
  inbox: InboxItem[];
  nextActions: NextAction[];
  projects: Project[];
  calendar: CalendarEvent[];
  waitingFor: WaitingForItem[];
  someday: SomedayItem[];
  tickler: TicklerItem[];
  reference: ReferenceNote[];
  checklists: Checklist[];
  horizons: HorizonsData;
  weeklyReview: WeeklyReviewState;
}

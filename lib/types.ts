export interface Member {
  id: string;
  name: string;
  role: 'adult' | 'child';
  avatar: string;
  birthday: string;
  mood: string;
  rewardGoal?: string;
}
export interface Task {
  id: string;
  title: string;
  memberId: string;
  kind: 'task' | 'promise' | 'rule';
  date: string;
  repeat: 'once' | 'daily' | 'weekdays';
  points: number;
  completions: string[];
  pairId?: string;
}
export interface Goal {
  id: string;
  title: string;
  memberId: string;
  target: number;
  current: number;
  unit: string;
  emoji: string;
  dueDate: string;
}
export interface FamilyEvent {
  id: string;
  title: string;
  date: string;
  time: string;
  endTime: string;
  memberId: string;
  note: string;
}
export interface Transaction {
  id: string;
  memberId: string;
  type: 'income' | 'expense' | 'saving' | 'withdraw';
  amount: number;
  note: string;
  date: string;
}
export interface Reward { id: string; title: string; cost: number; emoji: string; }
export interface Redemption {
  id: string;
  rewardId: string;
  title: string;
  cost: number;
  memberId: string;
  date: string;
  status: 'requested' | 'preparing' | 'given' | 'cancelled';
  giverId?: string;
  reply?: string;
  eventId?: string;
}
export interface AcornReturn {
  id: string;
  memberId: string;
  byId: string;
  amount: number;
  reason: string;
  date: string;
  undone?: { byId: string; date: string };
}
export interface Message {
  id: string;
  fromId: string;
  toId: string;
  text: string;
  kind: 'message' | 'love';
  createdAt: string;
}
export interface Wish {
  id: string;
  fromId: string;
  title: string;
  assigneeId: string;
  status: 'open' | 'accepted' | 'done';
  createdAt: string;
  proposedBy?: string;
  pendingReply?: boolean;
  proposalDate?: string;
  proposalTime?: string;
  dueDate?: string;
  time?: string;
}
export interface Photo { id: string; url: string; caption: string; date: string; memberId: string; }
export interface Investment { id: string; title: string; invested: number; current: number; date: string; note: string; }
export interface FamilyState {
  schemaVersion: 1;
  story?: import('./story-schema').StoryData;
  family: { name: string; motto: string };
  members: Member[];
  tasks: Task[];
  goals: Goal[];
  events: FamilyEvent[];
  transactions: Transaction[];
  rewards: Reward[];
  redemptions: Redemption[];
  acornReturns?: AcornReturn[];
  messages: Message[];
  wishes: Wish[];
  photos: Photo[];
  investments: Investment[];
}

import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = resolve(new URL('..', import.meta.url).pathname);
await mkdir(join(root, '.sites-runtime'), { recursive: true });
const temp = await mkdtemp(join(root, '.sites-runtime', 'wishes-tests-'));
after(() => rm(temp, { recursive: true, force: true }));
await writeFile(join(temp, 'package.json'), '{"type":"module"}');
for (const name of ['data', 'validation', 'wishes','story-schema']) {
  const source = await readFile(join(root, 'lib', `${name}.ts`), 'utf8');
  const result = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText.replace(/from ['"]\.\/data['"]/g, "from './data.js'").replace(/from ['"]\.\/story-schema['"]/g, "from './story-schema.js'");
  await writeFile(join(temp, `${name}.js`), result);
}
const { makeEmptyState, makeDemoState, todayTasks, pointsFor } = await import(pathToFileURL(join(temp, 'data.js')));
const { familyStateSchema, validateRelationships } = await import(pathToFileURL(join(temp, 'validation.js')));
const { wishDate, buildWishActivities, inboxFor, wishTurn, proposeTime, acceptProposal } = await import(pathToFileURL(join(temp, 'wishes.js')));
const today = '2026-11-19';
function wish(overrides = {}) { return { id: 'wish-one', fromId: 'mom', title: '우유 사다 주세요', assigneeId: 'dad', status: 'open', createdAt: '2026-11-19T15:30:00+09:00', ...overrides }; }
function stateWith(...wishes) { return { ...makeEmptyState(), wishes }; }
function checkValid(state) { const parsed = familyStateSchema.safeParse(state); assert.equal(parsed.success, true, parsed.success ? '' : parsed.error.message); assert.equal(validateRelationships(state), null); }
function freezeDeep(value) { Object.freeze(value); for (const item of Object.values(value)) if (item && typeof item === 'object' && !Object.isFrozen(item)) freezeDeep(item); return value; }

test('legacy wishes preserve source and use Korean creation day; midnight and naive timestamps are deterministic', () => {
  const legacy = wish(); const state = stateWith(legacy); const before = structuredClone(state);
  checkValid(state); assert.equal(wishDate(legacy), today);
  assert.equal(wishDate(wish({ createdAt: '2026-11-19T14:59:59Z' })), '2026-11-19');
  assert.equal(wishDate(wish({ createdAt: '2026-11-19T15:00:00Z' })), '2026-11-20');
  assert.equal(wishDate(wish({ createdAt: '2026-11-20T00:15:00+09:00' })), '2026-11-20');
  assert.equal(wishDate(wish({ createdAt: '2026-11-19T23:59:00' })), '2026-11-19');
  assert.equal(wishDate(wish({ createdAt: 'not-a-timestamp' })), '');
  const activities = buildWishActivities(state);
  assert.equal(activities.tasks[0].date, today); assert.equal(activities.events[0].date, today);
  assert.deepEqual(state, before); assert.equal(Object.hasOwn(state.wishes[0], 'dueDate'), false);
});

test('explicit due date overrides creation day; empty date opts out rather than falling back', () => {
  const scheduled = wish({ dueDate: '2026-12-24', time: '18:00' });
  const undated = wish({ id: 'undated', dueDate: '', time: '' });
  const state = stateWith(scheduled, undated); checkValid(state);
  assert.equal(wishDate(scheduled), '2026-12-24'); assert.equal(wishDate(undated), '');
  const activities = buildWishActivities(state);
  assert.equal(activities.tasks.length, 1); assert.equal(activities.events.length, 1);
  assert.equal(activities.events[0].date, '2026-12-24'); assert.equal(activities.events[0].time, '18:00');
  assert.equal(wishDate(wish({ dueDate: '2026-02-30' })), '');
});

test('Wish schema permits legacy/new fields and rejects bad dates, clocks, or time without an effective date', () => {
  for (const fields of [{}, { dueDate: '', time: '' }, { dueDate: today }, { dueDate: today, time: '00:00' }, { dueDate: today, time: '23:59' }, { time: '18:00' }]) checkValid(stateWith(wish(fields)));
  for (const fields of [{ dueDate: '', time: '18:00' }, { dueDate: '2026-02-29' }, { dueDate: today, time: '24:00' }, { dueDate: today, time: '17:60' }, { dueDate: today, time: '9:00' }, { dueDate: null }, { time: null }]) {
    assert.equal(familyStateSchema.safeParse(stateWith(wish(fields))).success, false, JSON.stringify(fields));
  }
});

test('future/today activities and individual/family filtering follow the same occurrence rules', () => {
  const state = stateWith(wish({ id: 'today-dad', dueDate: today }), wish({ id: 'tomorrow-dad', dueDate: '2026-11-20', time: '17:00' }), wish({ id: 'today-all', assigneeId: 'all', dueDate: today }), wish({ id: 'today-kid', assigneeId: 'kid1', dueDate: today }));
  const activities = buildWishActivities(state); const view = { ...state, tasks: activities.tasks };
  assert.deepEqual(todayTasks(view, today, 'dad').map(task => task.sourceWishId), ['today-dad', 'today-all']);
  assert.deepEqual(todayTasks(view, '2026-11-20', 'dad').map(task => task.sourceWishId), ['tomorrow-dad']);
  assert.deepEqual(todayTasks(view, today, 'kid1').map(task => task.sourceWishId), ['today-all', 'today-kid']);
  assert.equal(todayTasks(view, today, 'all').length, 3);
  assert.equal(activities.events.find(event => event.sourceWishId === 'tomorrow-dad').time, '17:00');
});

test('title/date/time/assignee edits replace projections immediately; deletion removes both rows', () => {
  const state = stateWith(wish({ dueDate: today, time: '18:00' }));
  const before = buildWishActivities(state);
  const changed = { ...state, wishes: [{ ...state.wishes[0], title: '빵도 함께 사다 주세요', dueDate: '2026-11-21', time: '12:30', assigneeId: 'kid1', status: 'accepted' }] };
  const afterEdit = buildWishActivities(changed);
  assert.equal(afterEdit.tasks.length, 1); assert.equal(afterEdit.events.length, 1);
  assert.equal(afterEdit.tasks[0].id, before.tasks[0].id); assert.equal(afterEdit.events[0].id, before.events[0].id);
  assert.equal(afterEdit.tasks[0].title, '빵도 함께 사다 주세요'); assert.equal(afterEdit.events[0].title, '빵도 함께 사다 주세요');
  assert.equal(afterEdit.tasks[0].date, '2026-11-21'); assert.equal(afterEdit.events[0].date, '2026-11-21'); assert.equal(afterEdit.events[0].time, '12:30');
  assert.equal(afterEdit.tasks[0].memberId, 'kid1'); assert.equal(afterEdit.events[0].memberId, 'kid1');
  assert.equal(todayTasks({ ...changed, tasks: afterEdit.tasks }, today, 'dad').length, 0);
  assert.equal(todayTasks({ ...changed, tasks: afterEdit.tasks }, '2026-11-21', 'kid1').length, 1);
  const afterDelete = buildWishActivities({ ...changed, wishes: [] });
  assert.deepEqual(afterDelete, { tasks: [], events: [] });
});

test('done/reopened state stays synchronized; completed events remain available to the calendar', () => {
  const state = stateWith(wish({ dueDate: today }));
  const doneState = { ...state, wishes: [{ ...state.wishes[0], status: 'done' }] };
  const done = buildWishActivities(doneState);
  assert.deepEqual(done.tasks[0].completions, [today]); assert.equal(done.events[0].wishCompleted, true);
  assert.equal(done.events.filter(event => event.date >= today && !event.wishCompleted).length, 0);
  assert.equal(done.events.filter(event => event.date === today).length, 1);
  const moved = buildWishActivities({ ...doneState, wishes: [{ ...doneState.wishes[0], dueDate: '2026-11-21' }] });
  assert.deepEqual(moved.tasks[0].completions, ['2026-11-21']); assert.equal(moved.events[0].date, '2026-11-21');
  const reopened = buildWishActivities({ ...doneState, wishes: [{ ...doneState.wishes[0], status: 'open' }] });
  assert.deepEqual(reopened.tasks[0].completions, []); assert.equal(reopened.events[0].wishCompleted, false);
  assert.equal(reopened.tasks[0].id, done.tasks[0].id);
});

test('synthetic IDs cannot collide with valid saved IDs; repeated builds never accumulate or mutate', () => {
  const state = stateWith(wish({ id: 'same-id', dueDate: today }));
  state.tasks.push({ id: 'same-id', title: '원래 할 일', memberId: 'dad', kind: 'task', date: today, repeat: 'once', points: 10, completions: [] });
  state.events.push({ id: 'same-id', title: '원래 일정', date: today, time: '08:00', endTime: '', memberId: 'all', note: '' });
  checkValid(state); const original = structuredClone(state); freezeDeep(state);
  const first = buildWishActivities(state), second = buildWishActivities(state);
  assert.deepEqual(first, second); assert.deepEqual(state, original);
  assert.equal(first.tasks.length, 2); assert.equal(first.events.length, 2);
  assert.equal(new Set(first.tasks.map(task => task.id)).size, 2); assert.equal(new Set(first.events.map(event => event.id)).size, 2);
  assert.equal(first.tasks[1].id, 'wish-task:same-id'); assert.equal(first.events[1].id, 'wish-event:same-id');
  assert.equal(first.tasks[1].sourceWishId, 'same-id'); assert.equal(first.events[1].sourceWishId, 'same-id');
  assert.equal(state.tasks.length, 1); assert.equal(state.events.length, 1);
  // A rendering projection is deliberately not a persistable FamilyState.
  assert.equal(familyStateSchema.safeParse({ ...state, tasks: first.tasks, events: first.events }).success, false);
});

test('wish completion adds no acorns and never changes the reward ledger', () => {
  const state = stateWith(wish({ dueDate: '2020-01-01' }));
  state.tasks.push({ id: 'earned', title: '약속 완료', memberId: 'dad', kind: 'task', date: '2020-01-01', repeat: 'once', points: 10, completions: ['2020-01-01'] });
  const initialPoints = pointsFor(state, 'dad'); assert.equal(initialPoints, 10);
  const finished = { ...state, wishes: [{ ...state.wishes[0], status: 'done' }] };
  const activities = buildWishActivities(finished);
  assert.equal(activities.tasks.find(task => task.sourceWishId).points, 0);
  assert.equal(pointsFor(finished, 'dad'), initialPoints);
  assert.equal(pointsFor({ ...finished, tasks: activities.tasks }, 'dad'), initialPoints);
  assert.deepEqual(finished.redemptions, state.redemptions); checkValid(finished);
});

test('demo scheduled and waiting requests are valid and distinct', () => {
  const demo = makeDemoState(); checkValid(demo);
  const activities = buildWishActivities(demo);
  const scheduled=demo.wishes.filter(w=>!w.pendingReply && w.dueDate);
  assert.equal(activities.tasks.filter(task => task.sourceWishId).length, scheduled.length);
  assert.equal(activities.events.filter(event => event.sourceWishId).length, scheduled.length);
  assert.ok(demo.wishes.some(w=>w.pendingReply && w.proposalDate && w.proposalTime));
  assert.equal(demo.tasks.some(task => task.id.startsWith('wish-task:')), false);
  assert.equal(demo.events.some(event => event.id.startsWith('wish-event:')), false);
});

test('a new request waits for its recipient, then reschedules and syncs on acceptance',()=>{
  const req=wish({fromId:'kid1',assigneeId:'dad',pendingReply:true,proposedBy:'kid1',dueDate:today,time:'16:00'});
  assert.equal(wishTurn(req,'dad'),true);
  assert.equal(wishTurn(req,'kid1'),false);
  assert.throws(()=>acceptProposal(req,'kid1'));
  assert.throws(()=>proposeTime(req,'dad',today,'99:00'));
  assert.deepEqual(buildWishActivities(stateWith(req)),{tasks:[],events:[]});
  const reply=proposeTime(req,'dad','2026-11-21','15:00');
  assert.equal(wishTurn(reply,'kid1'),true);
  assert.equal(wishTurn(reply,'dad'),false);
  checkValid(stateWith(reply));
  const other=proposeTime(reply,'kid1','2026-11-22','14:30');
  checkValid(stateWith(other));
  assert.deepEqual(buildWishActivities(stateWith(other)),{tasks:[],events:[]});
  const confirmed=acceptProposal(other,'dad');
  assert.equal(confirmed.status,'accepted');
  assert.equal(confirmed.pendingReply,undefined);
  assert.equal(confirmed.dueDate,'2026-11-22');
  assert.equal(confirmed.time,'14:30');
  checkValid(stateWith(confirmed));
  const {events,tasks}=buildWishActivities(stateWith(confirmed));
  assert.equal(tasks.length,1);assert.equal(events.length,1);
  assert.equal(tasks[0].points,0);
  assert.equal(events[0].time,'14:30');
  assert.equal(events[0].date,'2026-11-22');
  assert.equal(tasks[0].sourceWishId,req.id);
  assert.throws(()=>acceptProposal(confirmed,'kid1'));
});
test('family requests can be claimed and stay undated without a suggestion',()=>{
  const req=wish({assigneeId:'all',pendingReply:true,dueDate:''});
  const confirmed=acceptProposal(req,'dad');
  assert.equal(confirmed.assigneeId,'dad');
  assert.deepEqual(buildWishActivities(stateWith(confirmed)),{tasks:[],events:[]});
  assert.equal(wishTurn(req,'mom'),false);
});

test('parent reply preview opens the newest actionable request ahead of other mail', () => {
  const mail = [
    wish({id:'accepted', status:'accepted', createdAt:'2026-11-22T12:00:00+09:00'}),
    wish({id:'earlier'}),
    wish({id:'outgoing',fromId:'dad',assigneeId:'mom',createdAt:'2026-11-23T12:00:00+09:00'}),
    wish({id:'different',assigneeId:'kid2'}),
    wish({id:'next',assigneeId:'all',createdAt:'2026-11-20T12:00:00+09:00'}),
  ];
  freezeDeep(mail);
  assert.deepEqual(inboxFor(mail,'dad').map(w=>w.id),['next','earlier','outgoing','accepted']);
  assert.equal(inboxFor(mail,'all').length,mail.length);
});
test('a proposed change needs a reply from the original sender in sent mail', () => {
  const incoming = proposeTime(wish({id:'counter'}),'dad','2026-11-26','16:00');
  const list = inboxFor([wish({id:'accepted',status:'accepted'}),incoming],'mom');
  assert.equal(list[0].id,'counter');
  assert.equal(wishTurn(list[0],'mom'),true);
  assert.equal(wishTurn(list[0],'dad'),false);
  assert.equal(wishTurn(acceptProposal(incoming,'mom'),'mom'),false);
});

import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = resolve(new URL('..', import.meta.url).pathname);
await mkdir(join(root, '.sites-runtime'), { recursive: true });
const temp = await mkdtemp(join(root, '.sites-runtime', 'train-tests-'));
after(() => rm(temp, { recursive: true, force: true }));
await writeFile(join(temp, 'package.json'), '{"type":"module"}');
for (const name of ['data', 'validation', 'train', 'story-schema', 'acorn-returns']) {
  const source = await readFile(join(root, 'lib', `${name}.ts`), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText.replaceAll("'./story-schema'", "'./story-schema.js'").replace(/from ['"]\.\/data['"]/g, "from './data.js'");
  await writeFile(join(temp, `${name}.js`), js);
}
const { makeEmptyState, pointsFor } = await import(pathToFileURL(join(temp, 'data.js')));
const { familyStateSchema, validateRelationships } = await import(pathToFileURL(join(temp, 'validation.js')));
const { createTrainRequest, transitionTrain, canTransitionTrain, prepareTrain } = await import(pathToFileURL(join(temp, 'train.js')));
const { changeAcorns } = await import(pathToFileURL(join(temp, 'acorn-returns.js')));
const day = '2020-01-01';
function funded() {
  const state = makeEmptyState();
  state.tasks.push({ id: 'earned-100', title: '함께 해낸 약속', memberId: 'kid1', kind: 'task', date: day, repeat: 'once', points: 100, completions: [day] });
  return state;
}
const input = (id = 'train-1') => ({ id, date: day, rewardId: 'reward-1', memberId: 'kid1', giverId: 'dad' });
function succeed(result) { assert.equal(result.ok, true, result.error); return result; }
function checkValid(state) { assert.equal(familyStateSchema.safeParse(state).success, true); assert.equal(validateRelationships(state), null); }

test('legacy requested/given deliveries without giverId remain valid and spend their snapshots', () => {
  const state = funded();
  state.redemptions = [
    { id: 'old-request', rewardId: 'reward-1', title: '지난 요청', cost: 30, memberId: 'kid1', date: day, status: 'requested' },
    { id: 'old-given', rewardId: 'reward-1', title: '이미 받은 선물', cost: 20, memberId: 'kid1', date: day, status: 'given' },
  ];
  checkValid(state); assert.equal(pointsFor(state, 'kid1'), 50);
  const prepared = succeed(transitionTrain(state, 'old-request', 'preparing'));
  checkValid(prepared.state); assert.equal(prepared.redemption.giverId, undefined);
  assert.equal(pointsFor(prepared.state, 'kid1'), 50);
});

test('requested → preparing → given spends once and preserves cost after reward changes', () => {
  const original = funded(); const before = structuredClone(original);
  const request = succeed(createTrainRequest(original, input()));
  assert.deepEqual(original, before); assert.equal(request.redemption.cost, 30);
  assert.equal(pointsFor(request.state, 'kid1'), 70); checkValid(request.state);
  const editedReward = { ...request.state, rewards: request.state.rewards.map(reward => reward.id === 'reward-1' ? { ...reward, cost: 500, title: '이름과 가격이 바뀐 선물' } : reward) };
  const preparing = succeed(transitionTrain(editedReward, 'train-1', 'preparing'));
  assert.equal(pointsFor(preparing.state, 'kid1'), 70); checkValid(preparing.state);
  const given = succeed(transitionTrain(preparing.state, 'train-1', 'given'));
  assert.equal(pointsFor(given.state, 'kid1'), 70); assert.equal(given.redemption.cost, 30);
  assert.equal(given.redemption.title, request.redemption.title); assert.equal(given.redemption.giverId, 'dad');
  checkValid(given.state);
  assert.equal(transitionTrain(given.state, 'train-1', 'cancelled').ok, false);
});

test('cancellation refunds once, retains history, and cannot be reopened', () => {
  const request = succeed(createTrainRequest(funded(), input()));
  const prepared = succeed(transitionTrain(request.state, 'train-1', 'preparing'));
  const cancelled = succeed(transitionTrain(prepared.state, 'train-1', 'cancelled'));
  assert.equal(cancelled.state.redemptions.length, 1); assert.equal(cancelled.redemption.status, 'cancelled');
  assert.equal(pointsFor(cancelled.state, 'kid1'), 100); assert.equal(pointsFor(cancelled.state, 'all'), 100); checkValid(cancelled.state);
  const repeated = succeed(transitionTrain(cancelled.state, 'train-1', 'cancelled'));
  assert.equal(repeated.state, cancelled.state); assert.equal(pointsFor(repeated.state, 'kid1'), 100);
  assert.equal(transitionTrain(repeated.state, 'train-1', 'requested').ok, false);
  assert.equal(transitionTrain(repeated.state, 'train-1', 'given').ok, false);
  const immediate = succeed(transitionTrain(request.state, 'train-1', 'cancelled'));
  assert.equal(pointsFor(immediate.state, 'kid1'), 100);
});

test('insufficient acorns and duplicate train ids are rejected without negative balances', () => {
  let state = funded();
  for (let i = 1; i <= 3; i++) state = succeed(createTrainRequest(state, input(`train-${i}`))).state;
  assert.equal(pointsFor(state, 'kid1'), 10);
  assert.equal(createTrainRequest(state, input('train-4')).ok, false);
  assert.equal(createTrainRequest(state, input('train-1')).ok, false);
  assert.equal(pointsFor(state, 'kid1'), 10); checkValid(state);
  const cancelled = succeed(transitionTrain(state, 'train-2', 'cancelled'));
  assert.equal(pointsFor(cancelled.state, 'kid1'), 40);
  state = succeed(createTrainRequest(cancelled.state, input('train-4'))).state;
  assert.equal(pointsFor(state, 'kid1'), 10); checkValid(state);
  const forged = { ...state, redemptions: [...state.redemptions, { ...state.redemptions[0], id: 'overspent' }] };
  assert.match(validateRelationships(forged), /도토리/);
});

test('new giver must be an adult; existing role changes remain valid; missing giver references fail', () => {
  const state = funded();
  assert.equal(createTrainRequest(state, { ...input(), giverId: 'missing' }).ok, false);
  assert.equal(createTrainRequest(state, { ...input(), giverId: 'kid2' }).ok, false);
  assert.equal(createTrainRequest(state, { ...input(), memberId: 'all' }).ok, false);
  const request = succeed(createTrainRequest(state, input()));
  const changedRole = { ...request.state, members: request.state.members.map(member => member.id === 'dad' ? { ...member, role: 'child' } : member) };
  checkValid(changedRole); assert.equal(transitionTrain(changedRole, 'train-1', 'preparing').ok, true);
  const missing = { ...request.state, redemptions: request.state.redemptions.map(redemption => ({ ...redemption, giverId: 'missing' })) };
  assert.equal(familyStateSchema.safeParse(missing).success, true);
  assert.match(validateRelationships(missing), /준비해 줄 가족/);
  const all = { ...request.state, redemptions: request.state.redemptions.map(redemption => ({ ...redemption, giverId: 'all' })) };
  assert.match(validateRelationships(all), /준비해 줄 가족/);
});

test('transition graph rejects skips/backtracking, allows idempotent repeats, and validates request inputs', () => {
  assert.equal(canTransitionTrain('requested', 'preparing'), true);
  assert.equal(canTransitionTrain('requested', 'given'), false);
  assert.equal(canTransitionTrain('preparing', 'requested'), false);
  assert.equal(canTransitionTrain('given', 'cancelled'), false);
  assert.equal(canTransitionTrain('cancelled', 'preparing'), false);
  for (const status of ['requested', 'preparing', 'given', 'cancelled']) assert.equal(canTransitionTrain(status, status), true);
  assert.equal(canTransitionTrain('toString', 'requested'), false);
  assert.equal(transitionTrain(funded(), 'not-found', 'preparing').ok, false);
  assert.equal(createTrainRequest(funded(), { ...input(), date: '2020-02-31' }).ok, false);
  assert.equal(createTrainRequest(funded(), { ...input(), rewardId: 'not-found' }).ok, false);
});

test('giver reply and a single calendar entry survive edits, cancellation refunds and clears only that schedule', () => {
  const state = funded();
  state.events.push({id:'other', date:day, time:'15:00', endTime:'', title:'산책', note:'', memberId:'all'});
  const requested = succeed(createTrainRequest(state, input()));
  const details = {giverId:'dad',reply:'토요일에 같이 보자!',eventId:'movie',date:'2027-03-06',time:'14:00'};
  assert.equal(prepareTrain(requested.state,'train-1',{...details,giverId:'mom'}).ok,false);
  assert.equal(prepareTrain(requested.state,'train-1',{...details,giverId:'kid1'}).ok,false);
  assert.equal(prepareTrain(requested.state,'train-1',{...details,date:''}).ok,false);
  assert.equal(prepareTrain(requested.state,'train-1',{...details,eventId:'other'}).ok,false);
  const first = succeed(prepareTrain(requested.state,'train-1',details));
  checkValid(first.state); assert.equal(first.state.events.length,2);
  const next = succeed(prepareTrain(first.state,'train-1',{...details,eventId:'another', time:'19:30'}));
  checkValid(next.state); assert.equal(next.redemption.reply,details.reply);
  assert.equal(next.state.events.length,2);
  assert.equal(next.state.events[1].id,'movie'); assert.equal(next.state.events[1].time,'19:30');
  assert.equal(pointsFor(next.state,'kid1'),70);
  const cancelled=succeed(transitionTrain(next.state,'train-1','cancelled'));
  checkValid(cancelled.state); assert.deepEqual(cancelled.state.events,state.events);
  assert.equal(pointsFor(cancelled.state,'kid1'),100);
});

test('reply without schedule and completed trip preserve the family calendar',()=>{
  const state=succeed(createTrainRequest(funded(),input())).state;
  const reply={giverId:'dad',reply:'잠깐만 기다려 줘',eventId:'movie',date:'',time:''};
  const prep=succeed(prepareTrain(state,'train-1',reply));
  checkValid(prep.state); assert.equal(prep.state.events.length,0);
  const withDate=succeed(prepareTrain(prep.state,'train-1',{...reply,date:'2027-03-06'}));
  const given=succeed(transitionTrain(withDate.state,'train-1','given'));
  checkValid(given.state); assert.equal(given.state.events.length,1);
  assert.equal(prepareTrain(given.state,'train-1',reply).ok,false);
});

const take = { type: 'take', id: 'return-1', memberId: 'kid1', byId: 'dad', amount: 15, reason: '  잘못 지급한 도토리  ' };
const restore = { type: 'restore', id: 'return-1', byId: 'mom' };

test('an adult can reclaim available acorns and reverse the receipt once without editing a promise', () => {
  const before = funded();
  const { state, receipt } = succeed(changeAcorns(before, take));
  assert.equal(receipt.reason, take.reason.trim());
  assert.equal(pointsFor(state, 'kid1'), 85);
  assert.equal(pointsFor(state, 'all'), 85);
  assert.equal(pointsFor(state, 'dad'), 0);
  assert.equal(pointsFor(before, 'kid1'), 100);
  assert.deepEqual(state.tasks, before.tasks);
  checkValid(state);
  assert.equal(changeAcorns(state, take).ok, false);
  assert.equal(changeAcorns(state, { ...restore, byId: 'kid2' }).ok, false);
  const saved = familyStateSchema.parse(JSON.parse(JSON.stringify(state)));
  const after = succeed(changeAcorns(saved, restore)).state;
  checkValid(after);
  assert.equal(pointsFor(after, 'kid1'), 100);
  assert.equal(pointsFor(after, 'all'), 100);
  assert.equal(after.acornReturns.length, 1);
  assert.equal(after.acornReturns[0].undone.byId, 'mom');
  assert.equal(changeAcorns(after, restore).ok, false);
  assert.equal(changeAcorns(after, take).ok, false);
  assert.equal(pointsFor(saved, 'kid1'), 85);
});

test('returns cannot spend another member’s acorns or double-spend a train ticket', () => {
  const request = succeed(createTrainRequest(funded(), input())).state;
  assert.equal(changeAcorns(request, { ...take, amount: 71 }).ok, false);
  assert.equal(changeAcorns(request, { ...take, memberId: 'kid2' }).ok, false);
  const empty = succeed(changeAcorns(request, { ...take, amount: 70 })).state;
  checkValid(empty);
  assert.equal(pointsFor(empty, 'kid1'), 0);
  assert.equal(createTrainRequest(empty, input('train-2')).ok, false);
  const refunded = succeed(transitionTrain(empty, 'train-1', 'cancelled')).state;
  assert.equal(pointsFor(refunded, 'kid1'), 30);
  const complete = succeed(changeAcorns(refunded, restore)).state;
  assert.equal(pointsFor(complete, 'kid1'), 100);
  checkValid(complete);
});

test('bad return input, forged totals and orphaned receipts are rejected', () => {
  const original = funded();
  for (const overrides of [{ amount: 0 }, { amount: -1 }, { amount: 0.1 }, { amount: Infinity }, { byId: 'kid2' },
    { byId: 'gone' }, { memberId: 'all' }, { memberId: 'gone' }, { reason: '  ' }, { reason: 'a'.repeat(101) }]) {
    assert.equal(changeAcorns(original, { ...take, ...overrides }).ok, false);
  }
  const { state, receipt } = succeed(changeAcorns(original, take));
  const only = entry => ({ ...state, acornReturns: [entry] });
  assert.ok(validateRelationships({ ...state, acornReturns: [receipt, receipt] }));
  assert.ok(validateRelationships({ ...state, tasks: [] }));
  for (const overrides of [{ amount: -10 }, { amount: 1.5 }, { reason: ' ' }, { undone: { byId: 'mom' } }]) {
    assert.equal(familyStateSchema.safeParse(only({ ...receipt, ...overrides })).success, false);
  }
  for (const overrides of [{ amount: 101 }, { memberId: 'all' }, { byId: 'all' }, { date: '2999-01-01' },
    { undone: { byId: 'all', date: receipt.date } }, { undone: { byId: 'mom', date: '1999-01-01' } }]) {
    assert.match(validateRelationships(only({ ...receipt, ...overrides })), /도토리/);
  }
  checkValid({ ...state, members: state.members.map(m => m.id === 'dad' ? { ...m, role: 'child' } : m) });
});

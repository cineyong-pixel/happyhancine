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
for (const name of ['data', 'validation', 'train']) {
  const source = await readFile(join(root, 'lib', `${name}.ts`), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText.replace(/from ['"]\.\/data['"]/g, "from './data.js'");
  await writeFile(join(temp, `${name}.js`), js);
}
const { makeEmptyState, pointsFor } = await import(pathToFileURL(join(temp, 'data.js')));
const { familyStateSchema, validateRelationships } = await import(pathToFileURL(join(temp, 'validation.js')));
const { createTrainRequest, transitionTrain, canTransitionTrain } = await import(pathToFileURL(join(temp, 'train.js')));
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

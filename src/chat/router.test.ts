import assert from 'node:assert/strict';
import test from 'node:test';
import { routeMoonMessage } from './router';

const idle = { financePlanningActive: false, hasPendingFinanceProposal: false };

test('finance salary intent routes to finance', () => {
  assert.equal(routeMoonMessage('我发工资了，这个月到账 31800', idle), 'finance');
});

test('tennis session routes to tennis', () => {
  assert.equal(routeMoonMessage('今天打了2小时网球', idle), 'tennis');
});

test('ambiguous generic message does not enter a mutating domain', () => {
  assert.equal(routeMoonMessage('今天记录一下。', idle), 'unknown');
});

test('ambiguous generic message stays non-mutating during active finance state', () => {
  assert.equal(routeMoonMessage('今天记录一下。', { financePlanningActive: true, hasPendingFinanceProposal: true }), 'unknown');
});

test('finance message never routes to tennis clarification', () => {
  assert.notEqual(routeMoonMessage('工资到账 31800', idle), 'tennis');
});

test('finance correction phrase routes to finance', () => {
  assert.equal(routeMoonMessage('等等，工资不是31800，是32000。', idle), 'finance');
});

test('explicit tennis intent is not polluted by active finance context', () => {
  assert.equal(routeMoonMessage('今天打了2小时网球', { financePlanningActive: true, hasPendingFinanceProposal: false }), 'tennis');
});

test('conflicting explicit domains are not guessed', () => {
  assert.equal(routeMoonMessage('用工资付网球课', idle), 'unknown');
});

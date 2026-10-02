import assert from 'node:assert/strict';
import test from 'node:test';
import { isExplicitThreadCancellation, routeMoonMessage } from './router';

const idle = { activeDomain: null } as const;

test('finance salary intent routes to finance', () => {
  assert.equal(routeMoonMessage('我发工资了，这个月到账 31800', idle), 'finance');
});

test('tennis session routes to tennis', () => {
  assert.equal(routeMoonMessage('今天打了2小时网球', idle), 'tennis');
});

test('ambiguous generic message does not enter a mutating domain', () => {
  assert.equal(routeMoonMessage('今天记录一下。', idle), 'unknown');
});

test('salary clarification keeps numeric follow-up in finance', () => {
  assert.equal(routeMoonMessage('这个月工资发了', idle), 'finance');
  assert.equal(routeMoonMessage('你按21000算', { activeDomain: 'finance' }), 'finance');
});

test('explicit finance choice makes later short replies sticky', () => {
  assert.equal(routeMoonMessage('财务', idle), 'finance');
  for (const message of ['你按21000算', '生活费留8000', '车险4500', '确认', '嗯', '不是这个数字']) {
    assert.equal(routeMoonMessage(message, { activeDomain: 'finance' }), 'finance');
  }
});

test('finance message never routes to tennis clarification', () => {
  assert.notEqual(routeMoonMessage('工资到账 31800', idle), 'tennis');
});

test('finance correction phrase routes to finance', () => {
  assert.equal(routeMoonMessage('等等，工资不是31800，是32000。', idle), 'finance');
});

test('generic obligation language routes to finance without per-name routing', () => {
  for (const message of ['我还了本月车贷', '我交了今年宠物保险', '个人养老金已经买了', '物业费付掉了']) {
    assert.equal(routeMoonMessage(message, idle), 'finance');
  }
});

test('explicit tennis intent is not polluted by active finance context', () => {
  assert.equal(routeMoonMessage('今天打了2小时网球', { activeDomain: 'finance' }), 'tennis');
});

test('conflicting explicit domains are not guessed', () => {
  assert.equal(routeMoonMessage('用工资付网球课', idle), 'unknown');
});

test('tennis follow-up inherits an active tennis thread', () => {
  assert.equal(routeMoonMessage('2小时', { activeDomain: 'tennis' }), 'tennis');
});

test('completed or cancelled thread returns generic messages to clarification', () => {
  assert.equal(routeMoonMessage('今天记录一下。', { activeDomain: null }), 'unknown');
  assert.equal(isExplicitThreadCancellation('算了'), true);
  assert.equal(isExplicitThreadCancellation('取消这次'), true);
  assert.equal(isExplicitThreadCancellation('确认'), false);
});

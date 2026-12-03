import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { GroupCommand, ParallelGroupCommand } from '../src/GroupCommand.ts';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Builds a command that records start and end events in `log` and waits `ms` in do().
 * When `failWith` is set, do() throws after its delay.
 */
const timedCommand = (name, ms, log, failWith) => ({
  name,
  shouldDo: () => true,
  do: async () => {
    log.push(`${name}:start`);
    await delay(ms);
    if (failWith) {
      log.push(`${name}:fail`);
      throw new Error(failWith);
    }
    log.push(`${name}:end`);
  },
  undo: async () => {},
});

test('GroupCommand parallel: three branches overlap in time', async () => {
  const log = [];
  const group = new ParallelGroupCommand('Fork', [
    timedCommand('auth', 40, log),
    timedCommand('notification', 60, log),
    timedCommand('ticket', 80, log),
  ]);

  await group.do();

  const firstEnd = Math.min(...['auth', 'notification', 'ticket'].map((n) => log.indexOf(`${n}:end`)));
  for (const name of ['auth', 'notification', 'ticket']) {
    assert.ok(
      log.indexOf(`${name}:start`) < firstEnd,
      `${name} should start before the first branch finished. Log: ${log.join(', ')}`
    );
  }
  assert.ok(group.items.every((item) => item.doStatus === 'SUCCESS'));
});

test('GroupCommand parallel: branch chain runs its child commands strictly in order', async () => {
  const log = [];
  const chainA = new GroupCommand('auth chain', [
    { command: timedCommand('auth 4.1', 30, log), label: 'auth 4.1' },
    { command: timedCommand('auth 4.2', 5, log), label: 'auth 4.2' },
  ]);
  const chainB = new GroupCommand('notification chain', [
    { command: timedCommand('notification 4.1', 10, log) },
    { command: timedCommand('notification 4.2', 10, log) },
  ]);

  const fork = new ParallelGroupCommand('Fork', [chainA, chainB]);
  await fork.do();

  // Within each chain, the second child starts only after the first child ended.
  assert.ok(log.indexOf('auth 4.1:end') < log.indexOf('auth 4.2:start'), log.join(', '));
  assert.ok(log.indexOf('notification 4.1:end') < log.indexOf('notification 4.2:start'), log.join(', '));

  // The two chains still overlap with each other.
  assert.ok(log.indexOf('notification 4.1:start') < log.indexOf('auth 4.1:end'), log.join(', '));

  // Nested items keep their own status and label.
  assert.equal(chainA.items[0].label, 'auth 4.1');
  assert.equal(chainA.items[1].label, 'auth 4.2');
  assert.equal(chainA.items[0].doStatus, 'SUCCESS');
  assert.equal(chainA.items[1].doStatus, 'SUCCESS');
  assert.equal(chainB.items[1].doStatus, 'SUCCESS');
  assert.equal(fork.items[0].doStatus, 'SUCCESS');
  assert.equal(fork.items[1].doStatus, 'SUCCESS');
});

test('GroupCommand: stage after a fork starts only after the slowest branch succeeded', async () => {
  const log = [];
  const fork = new ParallelGroupCommand('Fork A', [
    new GroupCommand('auth chain', [timedCommand('auth 4.1', 10, log), timedCommand('auth 4.2', 10, log)]),
    new GroupCommand('ticket chain', [timedCommand('ticket 4.1', 60, log), timedCommand('ticket 4.2', 10, log)]),
  ]);
  const after = timedCommand('4.3 Ensure Magic Application', 1, log);

  const step4 = new GroupCommand('Step 4', [{ command: fork }, { command: after }]);
  await step4.do();

  assert.ok(
    log.indexOf('4.3 Ensure Magic Application:start') > log.indexOf('ticket 4.2:end'),
    `Stage after fork started before the slowest branch finished. Log: ${log.join(', ')}`
  );
  assert.equal(step4.items[0].doStatus, 'SUCCESS');
  assert.equal(step4.items[1].doStatus, 'SUCCESS');
});

test('GroupCommand parallel: a failed branch lets siblings settle before the aggregate error is thrown', async () => {
  const log = [];
  const fork = new ParallelGroupCommand('Fork', [
    timedCommand('auth', 5, log, 'auth database unreachable'),
    timedCommand('notification', 60, log),
    new GroupCommand('ticket chain', [timedCommand('ticket 4.1', 40, log), timedCommand('ticket 4.2', 10, log)]),
  ]);

  let caught;
  try {
    await fork.do();
  } catch (err) {
    caught = err;
  }

  assert.ok(caught, 'Expected the parallel group to throw');
  assert.match(caught.message, /Parallel execution failed in 1 task\(s\)/);
  assert.match(caught.message, /auth database unreachable/);

  // Siblings were not cancelled: they completed before do() rejected.
  assert.ok(log.includes('notification:end'), `notification was cancelled. Log: ${log.join(', ')}`);
  assert.ok(log.includes('ticket 4.1:end'), `ticket chain was cancelled. Log: ${log.join(', ')}`);
  assert.ok(log.includes('ticket 4.2:end'), `ticket chain did not finish its second child. Log: ${log.join(', ')}`);

  assert.equal(fork.items[0].doStatus, 'FAILED');
  assert.equal(fork.items[1].doStatus, 'SUCCESS');
  assert.equal(fork.items[2].doStatus, 'SUCCESS');
});

test('GroupCommand sequential: existing flat groups run in exact order and stop at first failure', async () => {
  const order = [];
  const record = (name) => ({
    name,
    shouldDo: () => true,
    do: async () => {
      order.push(name);
    },
    undo: async () => {},
  });

  const sequential = new GroupCommand('Sequential', [record('first'), record('second'), record('third')]);
  await sequential.do();
  assert.deepEqual(order, ['first', 'second', 'third']);
  assert.ok(sequential.items.every((item) => item.doStatus === 'SUCCESS'));

  const order2 = [];
  const failing = new GroupCommand('Sequential with failure', [
    {
      name: 'ok',
      shouldDo: () => true,
      do: async () => {
        order2.push('ok');
      },
      undo: async () => {},
    },
    {
      name: 'boom',
      shouldDo: () => true,
      do: async () => {
        order2.push('boom');
        throw new Error('boom failed');
      },
      undo: async () => {},
    },
    {
      name: 'never',
      shouldDo: () => true,
      do: async () => {
        order2.push('never');
      },
      undo: async () => {},
    },
  ]);

  await assert.rejects(failing.do(), /boom failed/);
  assert.deepEqual(order2, ['ok', 'boom']);
  assert.equal(failing.items[2].doStatus, 'PENDING');
});

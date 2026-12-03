import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { CiWorkFlow } from '../src/ci-workflow.ts';
import { GroupCommand, ParallelGroupCommand } from '../src/GroupCommand.ts';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Builds a command that records `<name>:do` and `<name>:undo` in `events`.
 * Options:
 * - ms: delay inside do()
 * - failOnDo: do() throws this message after recording its start
 * - failOnUndo: undo() throws this message after recording its start
 * - skip: shouldDo() returns false
 */
const recorder = (name, events, options = {}) => ({
  name,
  shouldDo: () => !options.skip,
  do: async () => {
    events.push(`${name}:do`);
    if (options.ms) {
      await delay(options.ms);
    }
    if (options.failOnDo) {
      throw new Error(options.failOnDo);
    }
  },
  undo: async () => {
    events.push(`${name}:undo`);
    if (options.failOnUndo) {
      throw new Error(options.failOnUndo);
    }
  },
});

const undoEventsOf = (events) => events.filter((event) => event.endsWith(':undo'));

test('group rollback: failed parallel branch triggers undo of earlier succeeded siblings in reverse order', async () => {
  const events = [];
  const fork = new ParallelGroupCommand('Fork', [
    recorder('s1', events, { ms: 5 }),
    recorder('s2', events, { ms: 10 }),
    recorder('failing', events, { ms: 20, failOnDo: 'failing branch broke' }),
  ]);

  await assert.rejects(fork.do(), /failing branch broke/);
  await fork.undo();

  // Every branch settled before compensation; the failed branch is compensated first (reverse item order).
  assert.deepEqual(undoEventsOf(events), ['failing:undo', 's2:undo', 's1:undo']);
  assert.equal(fork.items[0].undoStatus, 'REVERTED');
  assert.equal(fork.items[1].undoStatus, 'REVERTED');
  assert.equal(fork.items[2].undoStatus, 'REVERTED');
});

test('group rollback: failed chain child is compensated and earlier chain children are undone in reverse order', async () => {
  const events = [];
  const chain = new GroupCommand('Chain', [
    recorder('c1', events),
    recorder('c2 partial', events, { failOnDo: 'migration 3 failed' }),
    recorder('c3 never started', events),
  ]);

  await assert.rejects(chain.do(), /migration 3 failed/);
  await chain.undo();

  assert.deepEqual(undoEventsOf(events), ['c2 partial:undo', 'c1:undo']);
  assert.equal(chain.items[2].doStatus, 'PENDING');
  assert.equal(chain.items[2].undoStatus, '-');
});

test('group rollback: a skipped child (shouldDo false) is excluded from undo', async () => {
  const events = [];
  const chain = new GroupCommand('Chain with skip', [
    recorder('x', events),
    recorder('skipped', events, { skip: true }),
    recorder('y', events),
    recorder('z', events, { failOnDo: 'z failed' }),
  ]);

  await assert.rejects(chain.do(), /z failed/);
  await chain.undo();

  assert.deepEqual(events.filter((event) => event.startsWith('skipped:')), []);
  assert.deepEqual(undoEventsOf(events), ['z:undo', 'y:undo', 'x:undo']);
  assert.equal(chain.items[1].doStatus, 'SKIPPED');
  assert.equal(chain.items[1].undoStatus, 'N/A');
});

test('group rollback: an undo that throws is reported as FAILED, remaining undos still run, and one aggregate error is thrown', async () => {
  const events = [];
  const chain = new GroupCommand('Chain with undo failure', [
    recorder('u1', events),
    recorder('u2', events, { failOnUndo: 'drop database refused' }),
    recorder('u3', events),
  ]);

  await chain.do();

  await assert.rejects(chain.undo(), (err) => {
    assert.ok(err instanceof Error);
    assert.match(err.message, /Group rollback encountered 1 failure\(s\) in "Chain with undo failure"/);
    assert.match(err.message, /drop database refused/);
    return true;
  });

  assert.deepEqual(undoEventsOf(events), ['u3:undo', 'u2:undo', 'u1:undo']);
  assert.equal(chain.items[0].undoStatus, 'REVERTED');
  assert.equal(chain.items[1].undoStatus, 'FAILED');
  assert.equal(chain.items[1].error?.message, 'drop database refused');
  assert.equal(chain.items[2].undoStatus, 'REVERTED');
});

test('CiWorkFlow end to end: nested fork with one failed branch compensates all completed work and the failed child', async () => {
  const events = [];
  const workflow = new CiWorkFlow();

  workflow.register({
    name: 'Temporary Shield',
    shouldDo: () => true,
    do: () => {
      events.push('shield:do');
    },
    undo: () => {
      events.push('shield:undo');
    },
  });

  const authChain = new GroupCommand('auth chain', [
    { command: recorder('auth 4.1', events), label: 'auth 4.1' },
    { command: recorder('auth 4.2', events, { ms: 5 }), label: 'auth 4.2' },
  ]);
  const ticketChain = new GroupCommand('ticket chain', [
    { command: recorder('ticket 4.1', events), label: 'ticket 4.1' },
    { command: recorder('ticket 4.2', events, { ms: 10, failOnDo: 'ticket 4.2 failed' }), label: 'ticket 4.2' },
  ]);

  workflow.registerParallel('Fork', [authChain, ticketChain]);

  let caught;
  try {
    await workflow.run();
  } catch (err) {
    caught = err;
  }

  assert.ok(caught, 'Expected workflow.run to throw');
  assert.match(caught.message, /ticket 4\.2 failed/);
  assert.doesNotMatch(caught.message, /rollback failure/);

  // Completed children in the auth chain and the failed child in the ticket chain are compensated.
  const undo = undoEventsOf(events);
  assert.ok(undo.includes('auth 4.1:undo'), `auth 4.1 not undone. Events: ${events.join(', ')}`);
  assert.ok(undo.includes('auth 4.2:undo'), `auth 4.2 not undone. Events: ${events.join(', ')}`);
  assert.ok(undo.includes('ticket 4.1:undo'), `ticket 4.1 not undone. Events: ${events.join(', ')}`);
  assert.ok(undo.includes('ticket 4.2:undo'), `failed ticket 4.2 not undone. Events: ${events.join(', ')}`);
  assert.ok(undo.includes('shield:undo'), `shield not undone. Events: ${events.join(', ')}`);

  // Reverse order within each chain, and the shield is unwound last.
  assert.ok(undo.indexOf('auth 4.2:undo') < undo.indexOf('auth 4.1:undo'));
  assert.ok(undo.indexOf('ticket 4.2:undo') < undo.indexOf('ticket 4.1:undo'));
  assert.equal(undo.at(-1), 'shield:undo');

  assert.equal(ticketChain.items[1].doStatus, 'FAILED');
  assert.equal(ticketChain.items[1].undoStatus, 'REVERTED');
  assert.equal(authChain.items[0].undoStatus, 'REVERTED');
  assert.equal(authChain.items[1].undoStatus, 'REVERTED');
});

test('CiWorkFlow end to end: a failing undo inside a nested chain is reported as rollback failure', async () => {
  const events = [];
  const workflow = new CiWorkFlow();

  const authChain = new GroupCommand('auth chain', [
    { command: recorder('auth 4.1', events, { failOnUndo: 'cannot revert auth 4.1' }) },
    { command: recorder('auth 4.2', events) },
  ]);
  const ticketChain = new GroupCommand('ticket chain', [
    { command: recorder('ticket 4.1', events, { ms: 5 }) },
    { command: recorder('ticket 4.2', events, { ms: 10, failOnDo: 'ticket 4.2 failed' }) },
  ]);

  workflow.registerParallel('Fork', [authChain, ticketChain]);

  let caught;
  try {
    await workflow.run();
  } catch (err) {
    caught = err;
  }

  assert.ok(caught, 'Expected workflow.run to throw');
  assert.match(caught.message, /ticket 4\.2 failed/);
  assert.match(caught.message, /\(with 1 rollback failure\(s\)\)/);

  // The failing undo does not stop the remaining compensations.
  const undo = undoEventsOf(events);
  assert.ok(undo.includes('auth 4.2:undo'));
  assert.ok(undo.includes('auth 4.1:undo'));
  assert.ok(undo.includes('ticket 4.1:undo'));
  assert.ok(undo.includes('ticket 4.2:undo'));
  assert.equal(authChain.items[0].undoStatus, 'FAILED');
  assert.equal(authChain.items[1].undoStatus, 'REVERTED');
});

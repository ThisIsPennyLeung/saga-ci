import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { Command, DoStatus, UndoStatus } from '../src/ICommand.ts';
import { CiWorkFlow } from '../src/ci-workflow.ts';
import { GroupCommand, ParallelGroupCommand } from '../src/GroupCommand.ts';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class RecorderCommand extends Command {
  constructor(name, events, options = {}) {
    super();
    this.name = name;
    this.events = events;
    this.options = options;
  }

  takeSnapshot() {
    if (this.options.failOnSnapshot) {
      throw new Error(this.options.failOnSnapshot);
    }
    return { token: `${this.name}:snap` };
  }

  shouldDo() {
    return !this.options.skip;
  }

  async do(_context, snapshot) {
    this.events.push(`${this.name}:do`);
    assert.equal(snapshot.token, `${this.name}:snap`);
    if (this.options.ms) {
      await delay(this.options.ms);
    }
    if (this.options.failOnDo) {
      throw new Error(this.options.failOnDo);
    }
  }

  shouldUndo(_context, snapshot) {
    assert.equal(snapshot.token, `${this.name}:snap`);
    this.events.push(`${this.name}:shouldUndo`);
    if (this.options.failOnShouldUndo) {
      throw new Error(this.options.failOnShouldUndo);
    }
    return this.options.shouldUndo ?? true;
  }

  async undo(_context, snapshot) {
    assert.equal(snapshot.token, `${this.name}:snap`);
    this.events.push(`${this.name}:undo`);
    if (this.options.failOnUndo) {
      throw new Error(this.options.failOnUndo);
    }
  }
}

const recorder = (name, events, options = {}) => new RecorderCommand(name, events, options);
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
  assert.equal(fork.items[0].undoStatus, UndoStatus.REVERTED);
  assert.equal(fork.items[1].undoStatus, UndoStatus.REVERTED);
  assert.equal(fork.items[2].undoStatus, UndoStatus.REVERTED);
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
  assert.equal(chain.items[2].doStatus, DoStatus.PENDING);
  assert.equal(chain.items[2].undoStatus, UndoStatus.NONE);
});

test('group rollback: a skipped child (shouldDo false) is excluded from shouldUndo and undo', async () => {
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
  assert.equal(chain.items[1].doStatus, DoStatus.SKIPPED);
  assert.equal(chain.items[1].undoStatus, UndoStatus.NA);
});

test('group rollback: shouldUndo returning false marks item SKIPPED without calling undo()', async () => {
  const events = [];
  const chain = new GroupCommand('Chain with shouldUndo false', [
    recorder('keep', events),
    recorder('noop-failed', events, { failOnDo: 'failed before mutating', shouldUndo: false }),
  ]);

  await assert.rejects(chain.do(), /failed before mutating/);
  await chain.undo();

  assert.deepEqual(undoEventsOf(events), ['keep:undo']);
  assert.equal(chain.items[1].doStatus, DoStatus.FAILED);
  assert.equal(chain.items[1].undoStatus, UndoStatus.SKIPPED);
  assert.equal(chain.items[0].undoStatus, UndoStatus.REVERTED);
});

test('group rollback: snapshot-failed child does not invoke shouldUndo or undo', async () => {
  const events = [];
  const chain = new GroupCommand('Chain with snapshot failure', [
    recorder('before', events),
    recorder('bad-snap', events, { failOnSnapshot: 'cannot read snapshot' }),
  ]);

  await assert.rejects(chain.do(), /cannot read snapshot/);
  await chain.undo();

  assert.deepEqual(events.filter((e) => e.startsWith('bad-snap:')), []);
  assert.equal(chain.items[1].doStatus, DoStatus.FAILED);
  assert.equal(chain.items[1].hasSnapshot, false);
  assert.equal(chain.items[1].undoStatus, UndoStatus.NONE);
  assert.equal(chain.items[0].undoStatus, UndoStatus.REVERTED);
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
  assert.equal(chain.items[0].undoStatus, UndoStatus.REVERTED);
  assert.equal(chain.items[1].undoStatus, UndoStatus.FAILED);
  assert.equal(chain.items[1].error?.message, 'drop database refused');
  assert.equal(chain.items[2].undoStatus, UndoStatus.REVERTED);
});

test('CiWorkFlow end to end: nested fork with one failed branch compensates all completed work and the failed child', async () => {
  const events = [];
  const workflow = new CiWorkFlow();

  workflow.register(recorder('shield', events));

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

  assert.equal(ticketChain.items[1].doStatus, DoStatus.FAILED);
  assert.equal(ticketChain.items[1].undoStatus, UndoStatus.REVERTED);
  assert.equal(authChain.items[0].undoStatus, UndoStatus.REVERTED);
  assert.equal(authChain.items[1].undoStatus, UndoStatus.REVERTED);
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
  assert.equal(authChain.items[0].undoStatus, UndoStatus.FAILED);
  assert.equal(authChain.items[1].undoStatus, UndoStatus.REVERTED);
});

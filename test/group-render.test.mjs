import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { Command } from '../src/ICommand.ts';
import { CiWorkFlow } from '../src/ci-workflow.ts';
import { GroupCommand } from '../src/GroupCommand.ts';

class LogCommand extends Command {
  constructor(name, log, options = {}) {
    super();
    this.name = name;
    this.log = log;
    this.failWith = options.failWith;
    this.reversible = options.reversible ?? true;
  }

  takeSnapshot() {
    return { reversible: this.reversible };
  }

  shouldDo() {
    return true;
  }

  async do() {
    this.log.push(`${this.name}:do`);
    if (this.failWith) {
      throw new Error(this.failWith);
    }
  }

  shouldUndo(_context, snapshot) {
    return snapshot.reversible;
  }

  async undo() {
    this.log.push(`${this.name}:undo`);
  }
}

const command = (name, log, failWith, reversible = true) =>
  new LogCommand(name, log, { failWith, reversible });

/** Runs `fn` with console output suppressed so the test log stays readable. */
const quietly = async (fn) => {
  const originalLog = console.log;
  const originalError = console.error;
  console.log = () => {};
  console.error = () => {};
  try {
    return await fn();
  } finally {
    console.log = originalLog;
    console.error = originalError;
  }
};

/** Returns the table row whose Name column contains `name`, split into trimmed cells. */
const rowCells = (table, name) => {
  const line = table.split('\n').find((l) => l.startsWith('|') && l.includes(name));
  assert.ok(line, `No table row contains "${name}".\n${table}`);
  return line.split('|').slice(1, -1).map((cell) => cell.trim());
};

/**
 * Builds: Step 1 plain command, then a parallel Step 2 whose branches are nested
 * sequential chains with module labels. The ticket chain fails on its second child,
 * so rollback compensates the ticket chain and the auth chain.
 */
const buildFailingForkWorkflow = (log) => {
  const workflow = new CiWorkFlow();
  workflow.register(command('Step 1 - Preflight', log, undefined, false));
  workflow.registerParallel('Fork', [
    {
      command: new GroupCommand('auth chain', [
        { command: command('Database Provisioning (if not exist)', log), label: 'auth' },
        { command: command('Database Migrations Update', log), label: 'auth' },
      ]),
    },
    {
      command: new GroupCommand('ticket chain', [
        { command: command('Ticket Database Provisioning', log), label: 'ticket' },
        { command: command('Ticket Migrations', log, 'ticket migration failed'), label: 'ticket' },
      ]),
    },
  ]);
  return workflow;
};

test('CiWorkFlow render: nested branch chains render module-labelled rows with independent Do/Undo status', async () => {
  const log = [];
  const workflow = buildFailingForkWorkflow(log);

  await quietly(() => assert.rejects(workflow.run(), /ticket migration failed/));

  const table = workflow.renderMarkdownTable();

  // Nested children are rendered as rows, numbered <parent subStep>.<n>, with the module label prefix.
  assert.deepEqual(rowCells(table, '[auth] Database Provisioning (if not exist)').slice(0, 1), ['2.1.1']);
  assert.deepEqual(rowCells(table, '[auth] Database Migrations Update').slice(0, 1), ['2.1.2']);
  assert.deepEqual(rowCells(table, '[ticket] Ticket Database Provisioning').slice(0, 1), ['2.2.1']);
  assert.deepEqual(rowCells(table, '[ticket] Ticket Migrations').slice(0, 1), ['2.2.2']);

  // Do and Undo are tracked per child: the failed child is FAILED on Do and REVERTED on Undo.
  assert.deepEqual(rowCells(table, '[ticket] Ticket Migrations').slice(2), ['FAILED', 'REVERTED']);
  assert.deepEqual(rowCells(table, '[ticket] Ticket Database Provisioning').slice(2), ['SUCCESS', 'REVERTED']);
  assert.deepEqual(rowCells(table, '[auth] Database Migrations Update').slice(2), ['SUCCESS', 'REVERTED']);
  assert.deepEqual(rowCells(table, '[auth] Database Provisioning (if not exist)').slice(2), ['SUCCESS', 'REVERTED']);
  // Top-level step 1 evaluated shouldUndo() -> false -> SKIPPED.
  assert.deepEqual(rowCells(table, 'Step 1 - Preflight').slice(2), ['SUCCESS', 'SKIPPED']);

  // Branches run concurrently, so only per-chain ordering is asserted: forward order within
  // each chain, then reverse-order compensation of each chain after the fork settled.
  const before = (a, b) => assert.ok(log.indexOf(a) !== -1 && log.indexOf(a) < log.indexOf(b), `${a} should precede ${b}. Log: ${log.join(', ')}`);
  before('Database Provisioning (if not exist):do', 'Database Migrations Update:do');
  before('Ticket Database Provisioning:do', 'Ticket Migrations:do');
  before('Ticket Migrations:undo', 'Ticket Database Provisioning:undo');
  before('Database Migrations Update:undo', 'Database Provisioning (if not exist):undo');
  assert.ok(log.indexOf('Ticket Migrations:undo') > log.indexOf('Ticket Migrations:do'));
  assert.ok(log.indexOf('Database Provisioning (if not exist):undo') > log.indexOf('Ticket Migrations:do'), 'Sibling branch compensated before the fork settled');
});

test('CiWorkFlow render: a nested failed child error appears in failure callouts with its name and step label', async () => {
  const log = [];
  const workflow = buildFailingForkWorkflow(log);

  await quietly(() => assert.rejects(workflow.run(), /ticket migration failed/));

  const errors = workflow.renderErrorsMarkdown();

  assert.ok(
    errors.includes('> **Step 2.2.2 ([ticket] Ticket Migrations) - Execution Failed**'),
    `Missing callout for the nested failed child.\n${errors}`
  );
  assert.ok(errors.includes('ticket migration failed'), errors);
  // Only the failed leaf is reported; compensated siblings and container groups are not.
  assert.equal((errors.match(/\[!CAUTION\]/g) ?? []).length, 1, errors);
  assert.ok(!errors.includes('auth'), errors);
});

test('CiWorkFlow render: flat group and plain step keep the existing table format', async () => {
  const log = [];
  const workflow = new CiWorkFlow();
  workflow.register(command('Step 1 - Preflight', log, undefined, false));
  workflow.registerGroup('Flat', [command('Flat A', log), command('Flat B', log)]);

  await quietly(() => workflow.run());

  const table = workflow.renderMarkdownTable();
  const lines = table.split('\n');

  // Name column is at least 39 wide; Do at least 7; Undo at least 8; Step at least 4.
  const maxName = 39;
  const row = (step, name, doStatus, undoStatus) =>
    `| ${step.padEnd(4)} | ${name.padEnd(maxName)} | ${doStatus.padEnd(7)} | ${undoStatus.padEnd(8)} |`;

  assert.ok(table.startsWith('### Deployment Workflow Status Table\n\n| Step '), table);
  assert.equal(lines[2], `| ${'Step'.padEnd(4)} | ${'Name'.padEnd(maxName)} | ${'Do'.padEnd(7)} | ${'Undo'.padEnd(8)} |`);
  assert.equal(lines[3], `| :${'-'.repeat(3)} | :${'-'.repeat(maxName - 1)} | :${'-'.repeat(6)} | :${'-'.repeat(7)} |`);
  assert.equal(lines[4], row('1', 'Step 1 - Preflight', 'SUCCESS', '-'));
  assert.equal(lines[5], row('2.1', 'Flat A', 'SUCCESS', '-'));
  assert.equal(lines[6], row('2.2', 'Flat B', 'SUCCESS', '-'));

  // Flat children carry no label prefix.
  assert.ok(!table.includes('['), table);
});

test('CiWorkFlow render: explicit subStep labels override positional numbers in the table and failure callouts', async () => {
  const log = [];
  const workflow = new CiWorkFlow();
  workflow.register(command('Step 1 - Preflight', log, undefined, false));
  workflow.registerGroup('Slice', [
    {
      command: new GroupCommand('ticket chain', [
        { command: command('Ticket Provisioning', log), label: 'ticket', subStep: '4.1' },
        { command: command('Ticket Migrations', log, 'ticket migration failed'), label: 'ticket', subStep: '4.2' },
      ]),
    },
    { command: command('Ensure Magic Application', log), subStep: '4.3' },
  ]);

  await quietly(() => assert.rejects(workflow.run(), /ticket migration failed/));

  const table = workflow.renderMarkdownTable();

  // The explicit numbers replace the positional 2.1.1, 2.1.2 and 2.2 in the Step column.
  assert.equal(rowCells(table, '[ticket] Ticket Provisioning')[0], '4.1');
  assert.equal(rowCells(table, '[ticket] Ticket Migrations')[0], '4.2');
  assert.equal(rowCells(table, 'Ensure Magic Application')[0], '4.3');
  assert.ok(!table.includes('2.1.1'), table);

  const errors = workflow.renderErrorsMarkdown();
  assert.ok(
    errors.includes('> **Step 4.2 ([ticket] Ticket Migrations) - Execution Failed**'),
    `Failure callout must use the explicit step label.\n${errors}`
  );
});

test('CiWorkFlow render: descendants inherit the nearest ancestor explicit step number', async () => {
  const log = [];
  const workflow = new CiWorkFlow();
  workflow.registerGroup('Slice', [
    {
      command: new GroupCommand('fork', [
        {
          command: new GroupCommand('auth chain', [
            { command: command('Auth Provisioning', log) },
            { command: command('Auth Migrations', log) },
          ]),
        },
        {
          command: new GroupCommand('deep chain', [{ command: command('Deep Step', log) }]),
          subStep: '4.2',
        },
      ]),
      subStep: '4.1',
    },
  ]);

  await quietly(() => workflow.run());

  const table = workflow.renderMarkdownTable();

  // Unlabelled descendants of the explicitly numbered 'fork' item inherit 4.1 through the chain.
  assert.equal(rowCells(table, 'Auth Provisioning')[0], '4.1');
  assert.equal(rowCells(table, 'Auth Migrations')[0], '4.1');
  // A nearer explicit ancestor wins over the outer one.
  assert.equal(rowCells(table, 'Deep Step')[0], '4.2');
});

test('CiWorkFlow render: rows without explicit labels keep positional numbers', async () => {
  const log = [];
  const workflow = new CiWorkFlow();
  workflow.register(command('Step 1 - Preflight', log, undefined, false));
  workflow.registerParallel('Fork', [
    {
      command: new GroupCommand('auth chain', [
        { command: command('Auth Provisioning', log) },
        { command: command('Auth Migrations', log) },
      ]),
    },
    { command: command('Plain Branch', log) },
  ]);

  await quietly(() => workflow.run());

  const table = workflow.renderMarkdownTable();

  assert.equal(rowCells(table, 'Auth Provisioning')[0], '2.1.1');
  assert.equal(rowCells(table, 'Auth Migrations')[0], '2.1.2');
  assert.equal(rowCells(table, 'Plain Branch')[0], '2.2');
});

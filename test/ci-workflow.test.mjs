import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { CiWorkFlow } from '../src/index.ts';

test('CiWorkFlow: registers commands and initializes status', () => {
  const workflow = new CiWorkFlow();
  workflow.register({
    name: 'Step 1 - Preflight',
    shouldDo: () => true,
    do: async () => {},
    undo: async () => {},
  }, false);

  workflow.register({
    name: 'Step 2 - Database',
    parameters: { dbName: 'test-db' },
    shouldDo: () => true,
    do: async () => {},
    undo: async () => {},
  }, true);

  const steps = workflow.getSteps();
  assert.equal(steps.length, 2);
  assert.equal(steps[0].stepNumber, 1);
  assert.equal(steps[0].command.name, 'Step 1 - Preflight');
  assert.equal(steps[0].undoStatus, 'N/A');
  assert.equal(steps[1].stepNumber, 2);
  assert.equal(steps[1].undoStatus, '-');
});

test('CiWorkFlow: executes forward successfully and formats table output', async () => {
  const workflow = new CiWorkFlow();
  const executed = [];

  workflow.register({
    name: 'Step 1',
    shouldDo: () => true,
    do: () => executed.push('do1'),
    undo: () => {},
  }, false);

  workflow.register({
    name: 'Step 2',
    shouldDo: () => true,
    do: () => executed.push('do2'),
    undo: () => {},
  }, true);

  const logs = [];
  const origLog = console.log;
  console.log = (...args) => logs.push(args.join(' '));

  try {
    await workflow.run();
  } finally {
    console.log = origLog;
  }

  assert.deepEqual(executed, ['do1', 'do2']);
  const steps = workflow.getSteps();
  assert.equal(steps[0].doStatus, 'SUCCESS');
  assert.equal(steps[0].undoStatus, 'N/A');
  assert.equal(steps[1].doStatus, 'SUCCESS');
  assert.equal(steps[1].undoStatus, '-');

  const tableHeader = logs.find(l => l.includes('| Step') && l.includes('| Name') && l.includes('| Do') && l.includes('| Undo'));
  assert.ok(tableHeader, 'Expected table header in print output');
});

test('CiWorkFlow: reverse-order rollback on failure at step N', async () => {
  const workflow = new CiWorkFlow();
  const events = [];

  workflow.register({
    name: 'Step 1 - Preflight',
    shouldDo: () => true,
    do: () => events.push('do1'),
    undo: () => events.push('undo1'),
  }, false);

  workflow.register({
    name: 'Step 2 - Create DB',
    shouldDo: () => true,
    do: () => events.push('do2'),
    undo: () => events.push('undo2'),
  }, true);

  workflow.register({
    name: 'Step 3 - Deploy Container',
    shouldDo: () => true,
    do: () => {
      events.push('do3');
      throw new Error('Container API failed');
    },
    undo: () => events.push('undo3'),
  }, true);

  let error;
  try {
    await workflow.run();
  } catch (err) {
    error = err;
  }

  assert.ok(error, 'Expected workflow to throw on failure');
  assert.equal(error.message, 'Container API failed');

  assert.deepEqual(events, ['do1', 'do2', 'do3', 'undo2']);

  const steps = workflow.getSteps();
  assert.equal(steps[0].doStatus, 'SUCCESS');
  assert.equal(steps[0].undoStatus, 'N/A');

  assert.equal(steps[1].doStatus, 'SUCCESS');
  assert.equal(steps[1].undoStatus, 'REVERTED');

  assert.equal(steps[2].doStatus, 'FAILED');
});

test('CiWorkFlow: best-effort rollback continues if an undo action fails', async () => {
  const workflow = new CiWorkFlow();
  const events = [];

  workflow.register({
    name: 'Step 1',
    shouldDo: () => true,
    do: () => events.push('do1'),
    undo: () => events.push('undo1'),
  }, true);

  workflow.register({
    name: 'Step 2',
    shouldDo: () => true,
    do: () => events.push('do2'),
    undo: () => {
      events.push('undo2');
      throw new Error('Undo 2 failed');
    },
  }, true);

  workflow.register({
    name: 'Step 3',
    shouldDo: () => true,
    do: () => {
      events.push('do3');
      throw new Error('Step 3 failed');
    },
    undo: () => events.push('undo3'),
  }, true);

  let error;
  try {
    await workflow.run();
  } catch (err) {
    error = err;
  }

  assert.ok(error);
  assert.ok(error.message.includes('Step 3 failed'));
  assert.ok(error.message.includes('1 rollback failure'));

  assert.deepEqual(events, ['do1', 'do2', 'do3', 'undo2', 'undo1']);

  const steps = workflow.getSteps();
  assert.equal(steps[0].undoStatus, 'REVERTED');
  assert.equal(steps[1].undoStatus, 'FAILED');
  assert.equal(steps[2].doStatus, 'FAILED');
});

test('CiWorkFlow: renders space-padded Markdown status table and writes to GITHUB_STEP_SUMMARY', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'summary-test-'));
  const summaryFile = path.join(tempDir, 'summary.md');
  process.env.GITHUB_STEP_SUMMARY = summaryFile;

  try {
    const workflow = new CiWorkFlow();
    workflow.register({
      name: 'Preflight & Live Validation',
      shouldDo: () => true,
      do: async () => {},
      undo: async () => {},
    }, false);

    workflow.register({
      name: 'Database Provisioning',
      shouldDo: () => true,
      do: async () => {},
      undo: async () => {},
    }, true);

    await workflow.run();

    const md = workflow.renderMarkdownTable();
    assert.ok(md.includes('| Step'));
    assert.ok(md.includes('| Name'));
    assert.ok(md.includes('| Do'));
    assert.ok(md.includes('| Undo'));
    assert.ok(md.includes('Preflight & Live Validation'));
    assert.ok(md.includes('Database Provisioning'));
    assert.ok(md.includes('SUCCESS'));

    assert.ok(fs.existsSync(summaryFile));
    const content = fs.readFileSync(summaryFile, 'utf-8');
    assert.equal(content, md);
  } finally {
    delete process.env.GITHUB_STEP_SUMMARY;
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('CiWorkFlow: parallel execution with fail-closed all-or-nothing rollback', async () => {
  const workflow = new CiWorkFlow();
  const events = [];

  workflow.register({
    name: 'Temporary Shield (Edge Blackhole)',
    shouldDo: () => true,
    do: () => events.push('shield:do'),
    undo: () => events.push('shield:undo_preserved'),
  }, true);

  const parallelGroup = [
    {
      command: {
        name: '[auth] Pipeline',
        shouldDo: () => true,
        do: async () => {
          events.push('auth:do');
        },
        undo: async () => {
          events.push('auth:undo');
        },
      },
      hasUndo: true,
    },
    {
      command: {
        name: '[notification] Pipeline',
        shouldDo: () => true,
        do: async () => {
          events.push('notification:do');
        },
        undo: async () => {
          events.push('notification:undo');
        },
      },
      hasUndo: true,
    },
    {
      command: {
        name: '[ticket] Pipeline',
        shouldDo: () => true,
        do: async () => {
          events.push('ticket:do');
          throw new Error('Database connection failed for ticket service');
        },
        undo: async () => {
          events.push('ticket:undo');
        },
      },
      hasUndo: true,
    },
  ];

  workflow.registerParallel('Microservices Parallel Group', parallelGroup);

  let caughtError;
  try {
    await workflow.run();
  } catch (err) {
    caughtError = err;
  }

  assert.ok(caughtError);
  assert.ok(caughtError.message.includes('Database connection failed for ticket service'));

  assert.ok(events.includes('auth:do'));
  assert.ok(events.includes('notification:do'));
  assert.ok(events.includes('ticket:do'));

  assert.ok(events.includes('notification:undo'));
  assert.ok(events.includes('auth:undo'));

  assert.ok(events.includes('shield:undo_preserved'));
});

test('CiWorkFlow: appends failure callout block and stack trace to GITHUB_STEP_SUMMARY on error', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'summary-err-'));
  const summaryFile = path.join(tempDir, 'summary.md');
  process.env.GITHUB_STEP_SUMMARY = summaryFile;

  try {
    const workflow = new CiWorkFlow();
    workflow.register({
      name: 'Passing Step',
      shouldDo: () => true,
      do: async () => {},
      undo: async () => {},
    }, false);

    workflow.register({
      name: 'Failing Step',
      shouldDo: () => true,
      do: async () => {
        throw new Error('Connection refused on port 8080');
      },
      undo: async () => {},
    }, true);

    try {
      await workflow.run();
    } catch {
      // Expected
    }

    assert.ok(fs.existsSync(summaryFile));
    const content = fs.readFileSync(summaryFile, 'utf-8');

    assert.ok(content.includes('### ❌ Deployment Failure Details'));
    assert.ok(content.includes('> [!CAUTION]'));
    assert.ok(content.includes('Step 2 (Failing Step) - Execution Failed'));
    assert.ok(content.includes('Connection refused on port 8080'));
  } finally {
    delete process.env.GITHUB_STEP_SUMMARY;
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('CiWorkFlow: registerGroup executes sequentially by default with reverse-order rollback', async () => {
  const workflow = new CiWorkFlow();
  const sequence = [];

  const subCommands = [
    {
      command: {
        name: 'DB Provisioning',
        shouldDo: () => true,
        do: async () => {
          sequence.push('db:start');
          await new Promise((r) => setTimeout(r, 10));
          sequence.push('db:done');
        },
        undo: async () => {
          sequence.push('db:undo');
        },
      },
      hasUndo: true,
    },
    {
      command: {
        name: 'DB Migrations',
        shouldDo: () => true,
        do: async () => {
          sequence.push('migrations:start');
          assert.ok(sequence.includes('db:done'));
          sequence.push('migrations:done');
        },
        undo: async () => {
          sequence.push('migrations:undo');
        },
      },
      hasUndo: true,
    },
    {
      command: {
        name: 'Container Deploy',
        shouldDo: () => true,
        do: async () => {
          sequence.push('container:fail');
          throw new Error('Container deployment failed');
        },
        undo: async () => {
          sequence.push('container:undo');
        },
      },
      hasUndo: true,
    },
  ];

  workflow.registerGroup('Microservices Sequential Slice', subCommands, false);

  let error;
  try {
    await workflow.run();
  } catch (err) {
    error = err;
  }

  assert.ok(error);
  assert.equal(error.message, 'Container deployment failed');

  assert.deepEqual(sequence, [
    'db:start',
    'db:done',
    'migrations:start',
    'migrations:done',
    'container:fail',
    'container:undo',
    'migrations:undo',
    'db:undo',
  ]);

  const steps = workflow.getSteps();
  const group = steps[0].command;
  assert.equal(group.items[0].doStatus, 'SUCCESS');
  assert.equal(group.items[0].undoStatus, 'REVERTED');
  assert.equal(group.items[1].doStatus, 'SUCCESS');
  assert.equal(group.items[1].undoStatus, 'REVERTED');
  assert.equal(group.items[2].doStatus, 'FAILED');
});

test('CiWorkFlow: parallel execution with maxConcurrency limits active concurrency', async () => {
  const workflow = new CiWorkFlow();
  let activeCount = 0;
  let peakConcurrency = 0;
  const completed = [];

  const tasks = Array.from({ length: 5 }, (_, i) => ({
    name: `Task ${i + 1}`,
    shouldDo: () => true,
    do: async () => {
      activeCount++;
      if (activeCount > peakConcurrency) {
        peakConcurrency = activeCount;
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
      activeCount--;
      completed.push(i + 1);
    },
    undo: async () => {},
  }));

  workflow.registerParallel('Bounded Concurrency Group', tasks, 2);

  await workflow.run();

  assert.equal(completed.length, 5);
  assert.ok(peakConcurrency <= 2, `Peak concurrency was ${peakConcurrency}, expected <= 2`);
  assert.equal(peakConcurrency, 2, `Expected peak concurrency to be 2, got ${peakConcurrency}`);

  const steps = workflow.getSteps();
  const group = steps[0].command;
  assert.equal(group.items.length, 5);
  for (const item of group.items) {
    assert.equal(item.doStatus, 'SUCCESS');
  }
});

test('CiWorkFlow: reverse-order rollback unwinds succeeded tasks when a task fails under maxConcurrency limiting', async () => {
  const workflow = new CiWorkFlow();
  const undoEvents = [];

  const tasks = [
    {
      command: {
        name: 'Task 1',
        shouldDo: () => true,
        do: async () => {
          await new Promise((r) => setTimeout(r, 10));
        },
        undo: async () => {
          undoEvents.push('undo:1');
        },
      },
      hasUndo: true,
    },
    {
      command: {
        name: 'Task 2',
        shouldDo: () => true,
        do: async () => {
          await new Promise((r) => setTimeout(r, 10));
        },
        undo: async () => {
          undoEvents.push('undo:2');
        },
      },
      hasUndo: true,
    },
    {
      command: {
        name: 'Task 3',
        shouldDo: () => true,
        do: async () => {
          await new Promise((r) => setTimeout(r, 10));
          throw new Error('Task 3 intentional failure');
        },
        undo: async () => {
          undoEvents.push('undo:3');
        },
      },
      hasUndo: true,
    },
    {
      command: {
        name: 'Task 4',
        shouldDo: () => true,
        do: async () => {
          await new Promise((r) => setTimeout(r, 10));
        },
        undo: async () => {
          undoEvents.push('undo:4');
        },
      },
      hasUndo: true,
    },
  ];

  workflow.registerParallel('Concurrency Limited Failure Group', tasks, 2);

  let error;
  try {
    await workflow.run();
  } catch (err) {
    error = err;
  }

  assert.ok(error, 'Expected workflow.run to throw');
  assert.ok(error.message.includes('Task 3 intentional failure'));

  assert.deepEqual(undoEvents, ['undo:4', 'undo:3', 'undo:2', 'undo:1']);

  const steps = workflow.getSteps();
  const group = steps[0].command;
  assert.equal(group.items[0].undoStatus, 'REVERTED');
  assert.equal(group.items[1].undoStatus, 'REVERTED');
  assert.equal(group.items[2].doStatus, 'FAILED');
  assert.equal(group.items[2].undoStatus, 'REVERTED');
  assert.equal(group.items[3].undoStatus, 'REVERTED');
});

test('CiWorkFlow: continueOnError executes all steps without rollback on failure', async () => {
  const workflow = new CiWorkFlow({ continueOnError: true });
  const executed = [];
  const rolledBack = [];

  workflow.register({
    name: 'Step 1 - Preflight',
    shouldDo: () => true,
    do: () => executed.push('do1'),
    undo: () => rolledBack.push('undo1'),
  }, true);

  workflow.register({
    name: 'Step 2 - Failing Action',
    shouldDo: () => true,
    do: () => {
      executed.push('do2');
      throw new Error('Action failed on purpose');
    },
    undo: () => rolledBack.push('undo2'),
  }, true);

  workflow.register({
    name: 'Step 3 - Subsequent Action',
    shouldDo: () => true,
    do: () => executed.push('do3'),
    undo: () => rolledBack.push('undo3'),
  }, true);

  let error;
  try {
    await workflow.run();
  } catch (err) {
    error = err;
  }

  assert.ok(error, 'Expected workflow to throw composite error');
  assert.ok(error.message.includes('Workflow completed with 1 failure(s)'));
  assert.ok(error.message.includes('Action failed on purpose'));

  assert.deepEqual(executed, ['do1', 'do2', 'do3']);
  assert.deepEqual(rolledBack, []);

  const steps = workflow.getSteps();
  assert.equal(steps[0].doStatus, 'SUCCESS');
  assert.equal(steps[0].undoStatus, '-');
  assert.equal(steps[1].doStatus, 'FAILED');
  assert.equal(steps[1].undoStatus, '-');
  assert.equal(steps[2].doStatus, 'SUCCESS');
  assert.equal(steps[2].undoStatus, '-');

  const table = workflow.renderMarkdownTable();
  assert.ok(table.includes('Step 1 - Preflight'));
  assert.ok(table.includes('Step 2 - Failing Action'));
  assert.ok(table.includes('Step 3 - Subsequent Action'));
  assert.ok(table.includes('FAILED'));
  assert.ok(table.includes('SUCCESS'));
});

test('CiWorkFlow: registerGroup with sequential sub-steps continues subsequent sub-steps under continueOnError: true', async () => {
  const workflow = new CiWorkFlow({ continueOnError: true });
  const sequence = [];
  const undos = [];

  const subCommands = [
    {
      command: {
        name: 'Sub-step 1',
        shouldDo: () => true,
        do: async () => sequence.push('sub1:do'),
        undo: async () => undos.push('sub1:undo'),
      },
      hasUndo: true,
    },
    {
      command: {
        name: 'Sub-step 2',
        shouldDo: () => true,
        do: async () => {
          sequence.push('sub2:do');
          throw new Error('Sub-step 2 intentional failure');
        },
        undo: async () => undos.push('sub2:undo'),
      },
      hasUndo: true,
    },
    {
      command: {
        name: 'Sub-step 3',
        shouldDo: () => true,
        do: async () => sequence.push('sub3:do'),
        undo: async () => undos.push('sub3:undo'),
      },
      hasUndo: true,
    },
  ];

  workflow.registerGroup('Sequential Group', subCommands, false);

  workflow.register({
    name: 'Top-level Step 2',
    shouldDo: () => true,
    do: async () => sequence.push('step2:do'),
    undo: async () => undos.push('step2:undo'),
  }, true);

  let error;
  try {
    await workflow.run();
  } catch (err) {
    error = err;
  }

  assert.ok(error, 'Expected workflow to reject with composite failure');
  assert.ok(error.message.includes('Workflow completed with 1 failure(s)'));
  assert.ok(error.message.includes('Sub-step 2 intentional failure'));

  assert.deepEqual(sequence, ['sub1:do', 'sub2:do', 'sub3:do', 'step2:do']);
  assert.deepEqual(undos, []);

  const steps = workflow.getSteps();
  const group = steps[0].command;
  assert.equal(group.items[0].doStatus, 'SUCCESS');
  assert.equal(group.items[1].doStatus, 'FAILED');
  assert.equal(group.items[1].error?.message, 'Sub-step 2 intentional failure');
  assert.equal(group.items[2].doStatus, 'SUCCESS');
  assert.equal(steps[1].doStatus, 'SUCCESS');

  const table = workflow.renderMarkdownTable();
  assert.ok(table.includes('1.1'));
  assert.ok(table.includes('1.2'));
  assert.ok(table.includes('1.3'));
  assert.ok(table.includes('2'));
});

test('CiWorkFlow: shouldDo() === false skips execution and prevents rollback on subsequent failure', async () => {
  const workflow = new CiWorkFlow();
  const forwardEvents = [];
  const rollbackEvents = [];

  workflow.register({
    name: 'Step 1 - Passing Step',
    shouldDo: async () => {
      forwardEvents.push('step1:shouldDo');
      return true;
    },
    do: async () => {
      forwardEvents.push('step1:do');
    },
    undo: async () => {
      rollbackEvents.push('step1:undo');
    },
  }, true);

  workflow.register({
    name: 'Step 2 - Skipped Resource Step',
    shouldDo: async () => {
      forwardEvents.push('step2:shouldDo');
      return false;
    },
    do: async () => {
      forwardEvents.push('step2:do');
      throw new Error('Step 2 do should never be called when shouldDo returns false');
    },
    undo: async () => {
      rollbackEvents.push('step2:undo');
      throw new Error('Step 2 undo should never be called for skipped step');
    },
  }, true);

  workflow.register({
    name: 'Step 3 - Subsequent Failing Step',
    shouldDo: async () => {
      forwardEvents.push('step3:shouldDo');
      return true;
    },
    do: async () => {
      forwardEvents.push('step3:do');
      throw new Error('Step 3 deployment failure');
    },
    undo: async () => {
      rollbackEvents.push('step3:undo');
    },
  }, true);

  let error;
  try {
    await workflow.run();
  } catch (err) {
    error = err;
  }

  assert.ok(error, 'Expected workflow to fail at step 3');
  assert.equal(error.message, 'Step 3 deployment failure');

  assert.deepEqual(forwardEvents, [
    'step1:shouldDo',
    'step1:do',
    'step2:shouldDo',
    'step3:shouldDo',
    'step3:do',
  ]);

  assert.deepEqual(rollbackEvents, ['step1:undo']);

  const steps = workflow.getSteps();
  assert.equal(steps[0].doStatus, 'SUCCESS');
  assert.equal(steps[0].undoStatus, 'REVERTED');

  assert.equal(steps[1].doStatus, 'SKIPPED');
  assert.equal(steps[1].undoStatus, 'N/A');

  assert.equal(steps[2].doStatus, 'FAILED');
});

test('CiWorkFlow: GroupCommand skips sub-step when shouldDo() === false and excludes from group rollback', async () => {
  const workflow = new CiWorkFlow();
  const subForward = [];
  const subUndo = [];

  const subCommands = [
    {
      command: {
        name: 'Sub-step 1',
        shouldDo: async () => {
          subForward.push('sub1:shouldDo');
          return true;
        },
        do: async () => {
          subForward.push('sub1:do');
        },
        undo: async () => {
          subUndo.push('sub1:undo');
        },
      },
      hasUndo: true,
    },
    {
      command: {
        name: 'Sub-step 2 (Pre-existing)',
        shouldDo: async () => {
          subForward.push('sub2:shouldDo');
          return false;
        },
        do: async () => {
          subForward.push('sub2:do');
        },
        undo: async () => {
          subUndo.push('sub2:undo');
        },
      },
      hasUndo: true,
    },
    {
      command: {
        name: 'Sub-step 3 (Fails)',
        shouldDo: async () => {
          subForward.push('sub3:shouldDo');
          return true;
        },
        do: async () => {
          subForward.push('sub3:do');
          throw new Error('Sub-step 3 intentional failure');
        },
        undo: async () => {
          subUndo.push('sub3:undo');
        },
      },
      hasUndo: true,
    },
  ];

  workflow.registerGroup('Group with Skipped Item', subCommands, false);

  let error;
  try {
    await workflow.run();
  } catch (err) {
    error = err;
  }

  assert.ok(error);
  assert.equal(error.message, 'Sub-step 3 intentional failure');

  assert.deepEqual(subForward, [
    'sub1:shouldDo',
    'sub1:do',
    'sub2:shouldDo',
    'sub3:shouldDo',
    'sub3:do',
  ]);

  assert.deepEqual(subUndo, ['sub3:undo', 'sub1:undo']);

  const steps = workflow.getSteps();
  const group = steps[0].command;
  assert.equal(group.items[0].doStatus, 'SUCCESS');
  assert.equal(group.items[0].undoStatus, 'REVERTED');

  assert.equal(group.items[1].doStatus, 'SKIPPED');
  assert.equal(group.items[1].undoStatus, 'N/A');

  assert.equal(group.items[2].doStatus, 'FAILED');
});

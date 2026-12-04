import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { CiWorkFlow, Command, DoStatus, UndoStatus } from '../src/index.ts';

class TestCommand extends Command {
  constructor(name, handlers = {}) {
    super();
    this.name = name;
    this.handlers = handlers;
  }

  takeSnapshot(context) {
    return this.handlers.takeSnapshot ? this.handlers.takeSnapshot(context) : undefined;
  }

  shouldDo(context, snapshot) {
    return this.handlers.shouldDo ? this.handlers.shouldDo(context, snapshot) : true;
  }

  do(context, snapshot) {
    return this.handlers.do ? this.handlers.do(context, snapshot) : undefined;
  }

  shouldUndo(context, snapshot) {
    return this.handlers.shouldUndo ? this.handlers.shouldUndo(context, snapshot) : true;
  }

  undo(context, snapshot) {
    return this.handlers.undo ? this.handlers.undo(context, snapshot) : undefined;
  }
}

test('CiWorkFlow: rejects plain object literals that do not extend Command', () => {
  const workflow = new CiWorkFlow();
  assert.throws(
    () =>
      workflow.register({
        name: 'Plain Object',
        takeSnapshot: () => undefined,
        shouldDo: () => true,
        do: () => {},
        shouldUndo: () => false,
        undo: () => {},
      }),
    TypeError
  );
});

test('CiWorkFlow: registers commands and initializes status without hasUndo', () => {
  const workflow = new CiWorkFlow();
  workflow.register(new TestCommand('Step 1 - Preflight', { shouldUndo: () => false }));
  workflow.register(new TestCommand('Step 2 - Database'));

  assert.equal(workflow.getCurrentPosition(), -1);
  const steps = workflow.getSteps();
  assert.equal(steps.length, 2);
  assert.equal(steps[0].stepNumber, 1);
  assert.equal(steps[0].command.name, 'Step 1 - Preflight');
  assert.equal(steps[0].doStatus, DoStatus.PENDING);
  assert.equal(steps[0].undoStatus, UndoStatus.NONE);
  assert.equal(steps[0].hasSnapshot, false);
  assert.equal(steps[1].stepNumber, 2);
  assert.equal(steps[1].undoStatus, UndoStatus.NONE);
});

test('CiWorkFlow: executes forward successfully and formats table output', async () => {
  const workflow = new CiWorkFlow();
  const executed = [];

  workflow.register(
    new TestCommand('Step 1', {
      do: () => executed.push('do1'),
      shouldUndo: () => false,
    })
  );

  workflow.register(
    new TestCommand('Step 2', {
      do: () => executed.push('do2'),
    })
  );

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
  assert.equal(steps[0].doStatus, DoStatus.SUCCESS);
  assert.equal(steps[0].undoStatus, UndoStatus.NONE);
  assert.equal(steps[1].doStatus, DoStatus.SUCCESS);
  assert.equal(steps[1].undoStatus, UndoStatus.NONE);

  const tableHeader = logs.find(
    (l) => l.includes('| Step') && l.includes('| Name') && l.includes('| Do') && l.includes('| Undo')
  );
  assert.ok(tableHeader, 'Expected table header in print output');
});

test('CiWorkFlow: reverse-order rollback evaluates shouldUndo across SUCCESS and FAILED steps', async () => {
  const workflow = new CiWorkFlow();
  const events = [];

  workflow.register(
    new TestCommand('Step 1 - Preflight', {
      do: () => events.push('do1'),
      shouldUndo: () => false,
      undo: () => events.push('undo1'),
    })
  );

  workflow.register(
    new TestCommand('Step 2 - Create DB', {
      do: () => events.push('do2'),
      shouldUndo: () => true,
      undo: () => events.push('undo2'),
    })
  );

  workflow.register(
    new TestCommand('Step 3 - Deploy Container', {
      do: () => {
        events.push('do3');
        throw new Error('Container API failed');
      },
      shouldUndo: () => false,
      undo: () => events.push('undo3'),
    })
  );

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
  assert.equal(steps[0].doStatus, DoStatus.SUCCESS);
  assert.equal(steps[0].undoStatus, UndoStatus.SKIPPED);

  assert.equal(steps[1].doStatus, DoStatus.SUCCESS);
  assert.equal(steps[1].undoStatus, UndoStatus.REVERTED);

  assert.equal(steps[2].doStatus, DoStatus.FAILED);
  assert.equal(steps[2].undoStatus, UndoStatus.SKIPPED);
});

test('CiWorkFlow: failed plain step with shouldUndo returning true executes undo()', async () => {
  const workflow = new CiWorkFlow();
  const events = [];

  workflow.register(
    new TestCommand('Step 1 - Setup', {
      do: () => events.push('do1'),
      undo: () => events.push('undo1'),
    })
  );

  workflow.register(
    new TestCommand('Step 2 - Partial Write', {
      takeSnapshot: () => ({ createdTempFile: false }),
      do: (_ctx, snapshot) => {
        snapshot.createdTempFile = true;
        events.push('do2');
        throw new Error('Partial write failed');
      },
      shouldUndo: (_ctx, snapshot) => snapshot.createdTempFile,
      undo: () => events.push('undo2'),
    })
  );

  await assert.rejects(workflow.run(), /Partial write failed/);
  assert.deepEqual(events, ['do1', 'do2', 'undo2', 'undo1']);
  assert.equal(workflow.getSteps()[1].doStatus, DoStatus.FAILED);
  assert.equal(workflow.getSteps()[1].undoStatus, UndoStatus.REVERTED);
  assert.equal(workflow.getSteps()[0].undoStatus, UndoStatus.REVERTED);
});

test('CiWorkFlow: takeSnapshot failure marks step FAILED and excludes it from shouldUndo and undo', async () => {
  const workflow = new CiWorkFlow();
  const events = [];

  workflow.register(
    new TestCommand('Step 1 - Ok', {
      do: () => events.push('do1'),
      undo: () => events.push('undo1'),
    })
  );

  workflow.register(
    new TestCommand('Step 2 - Snapshot Error', {
      takeSnapshot: () => {
        events.push('snap2');
        throw new Error('Disk unreadable');
      },
      shouldDo: () => {
        events.push('shouldDo2');
        return true;
      },
      do: () => events.push('do2'),
      shouldUndo: () => {
        events.push('shouldUndo2');
        return true;
      },
      undo: () => events.push('undo2'),
    })
  );

  await assert.rejects(workflow.run(), /Disk unreadable/);
  assert.deepEqual(events, ['do1', 'snap2', 'undo1']);
  assert.equal(workflow.getSteps()[1].doStatus, DoStatus.FAILED);
  assert.equal(workflow.getSteps()[1].hasSnapshot, false);
  assert.equal(workflow.getSteps()[1].undoStatus, UndoStatus.NONE);
  assert.equal(workflow.getSteps()[0].undoStatus, UndoStatus.REVERTED);
});

test('CiWorkFlow: best-effort rollback continues if an undo or shouldUndo action fails', async () => {
  const workflow = new CiWorkFlow();
  const events = [];

  workflow.register(
    new TestCommand('Step 1', {
      do: () => events.push('do1'),
      undo: () => events.push('undo1'),
    })
  );

  workflow.register(
    new TestCommand('Step 2', {
      do: () => events.push('do2'),
      undo: () => {
        events.push('undo2');
        throw new Error('Undo 2 failed');
      },
    })
  );

  workflow.register(
    new TestCommand('Step 3', {
      do: () => {
        events.push('do3');
        throw new Error('Step 3 failed');
      },
      shouldUndo: () => false,
      undo: () => events.push('undo3'),
    })
  );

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
  assert.equal(steps[0].undoStatus, UndoStatus.REVERTED);
  assert.equal(steps[1].undoStatus, UndoStatus.FAILED);
  assert.equal(steps[2].doStatus, DoStatus.FAILED);
  assert.equal(steps[2].undoStatus, UndoStatus.SKIPPED);
});

test('CiWorkFlow: WorkflowContext exposes scoped read-only workflow state and shared mutable data', async () => {
  const workflow = new CiWorkFlow({ data: { targetVersion: '2.0.0', currentVersion: '1.0.0' } });
  const observed = [];

  workflow.register(
    new TestCommand('Update Version', {
      takeSnapshot: (ctx) => ({ previousVersion: ctx.data.currentVersion }),
      shouldDo: (ctx, snap) => snap.previousVersion !== ctx.data.targetVersion,
      do: (ctx) => {
        // Scoped workflow view does not expose Command methods or CiWorkFlow.run
        assert.equal(typeof ctx.workflow.run, 'undefined');
        assert.equal(typeof ctx.workflow.currentStep.do, 'undefined');
        assert.equal(ctx.workflow.currentPosition, 0);
        assert.equal(ctx.workflow.isRollingBack, false);
        assert.equal(ctx.workflow.currentStep.name, 'Update Version');
        assert.equal(ctx.workflow.steps.length, 2);
        ctx.data.currentVersion = ctx.data.targetVersion;
        ctx.data.artifact = 'bundle.tgz';
      },
      shouldUndo: (ctx, snap) => ctx.data.currentVersion !== snap.previousVersion,
      undo: (ctx, snap) => {
        observed.push({
          isRollingBack: ctx.workflow.isRollingBack,
          failureMsg: ctx.workflow.failure?.message,
          step1Do: ctx.workflow.steps[0].doStatus,
          step2Do: ctx.workflow.steps[1].doStatus,
        });
        ctx.data.currentVersion = snap.previousVersion;
      },
    })
  );

  workflow.register(
    new TestCommand('Publish Artifact', {
      do: (ctx) => {
        assert.equal(ctx.data.artifact, 'bundle.tgz');
        assert.equal(ctx.workflow.steps[0].doStatus, DoStatus.SUCCESS);
        throw new Error('Registry timeout');
      },
      shouldUndo: () => false,
    })
  );

  await assert.rejects(workflow.run(), /Registry timeout/);
  assert.equal(workflow.getSteps()[0].undoStatus, UndoStatus.REVERTED);
  assert.equal(observed.length, 1);
  assert.deepEqual(observed[0], {
    isRollingBack: true,
    failureMsg: 'Registry timeout',
    step1Do: DoStatus.SUCCESS,
    step2Do: DoStatus.FAILED,
  });
});

test('CiWorkFlow: Shielded step is excluded from shouldUndo and undo', async () => {
  const workflow = new CiWorkFlow();
  const events = [];

  workflow.register(
    new TestCommand('Step 1 - Shielded', {
      do: () => {
        events.push('do1');
        workflow.getSteps()[0].undoStatus = UndoStatus.SHIELDED;
      },
      shouldUndo: () => {
        events.push('shouldUndo1');
        return true;
      },
      undo: () => events.push('undo1'),
    })
  );

  workflow.register(
    new TestCommand('Step 2 - Fails', {
      do: () => {
        events.push('do2');
        throw new Error('boom');
      },
      shouldUndo: () => false,
    })
  );

  await assert.rejects(workflow.run(), /boom/);
  assert.deepEqual(events, ['do1', 'do2']);
  assert.equal(workflow.getSteps()[0].undoStatus, UndoStatus.SHIELDED);
});

test('CiWorkFlow: command marking itself SKIPPED during do() preserves SKIPPED status', async () => {
  const workflow = new CiWorkFlow();
  workflow.register(
    new TestCommand('Self Skipping', {
      do: () => {
        workflow.getSteps()[0].doStatus = DoStatus.SKIPPED;
      },
    })
  );

  await workflow.run();
  assert.equal(workflow.getSteps()[0].doStatus, DoStatus.SKIPPED);
});

test('CiWorkFlow: renders space-padded Markdown status table and writes to GITHUB_STEP_SUMMARY', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'summary-test-'));
  const summaryFile = path.join(tempDir, 'summary.md');
  process.env.GITHUB_STEP_SUMMARY = summaryFile;

  try {
    const workflow = new CiWorkFlow();
    workflow.register(new TestCommand('Preflight & Live Validation', { shouldUndo: () => false }));
    workflow.register(new TestCommand('Database Provisioning'));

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

  workflow.register(
    new TestCommand('Temporary Shield (Edge Blackhole)', {
      do: () => events.push('shield:do'),
      undo: () => events.push('shield:undo_preserved'),
    })
  );

  const parallelGroup = [
    new TestCommand('[auth] Pipeline', {
      do: async () => events.push('auth:do'),
      undo: async () => events.push('auth:undo'),
    }),
    new TestCommand('[notification] Pipeline', {
      do: async () => events.push('notification:do'),
      undo: async () => events.push('notification:undo'),
    }),
    new TestCommand('[ticket] Pipeline', {
      do: async () => {
        events.push('ticket:do');
        throw new Error('Database connection failed for ticket service');
      },
      undo: async () => events.push('ticket:undo'),
    }),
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
    workflow.register(new TestCommand('Passing Step', { shouldUndo: () => false }));
    workflow.register(
      new TestCommand('Failing Step', {
        do: async () => {
          throw new Error('Connection refused on port 8080');
        },
        shouldUndo: () => false,
      })
    );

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
    new TestCommand('DB Provisioning', {
      do: async () => {
        sequence.push('db:start');
        await new Promise((r) => setTimeout(r, 10));
        sequence.push('db:done');
      },
      undo: async () => sequence.push('db:undo'),
    }),
    new TestCommand('DB Migrations', {
      do: async () => {
        sequence.push('migrations:start');
        assert.ok(sequence.includes('db:done'));
        sequence.push('migrations:done');
      },
      undo: async () => sequence.push('migrations:undo'),
    }),
    new TestCommand('Container Deploy', {
      do: async () => {
        sequence.push('container:fail');
        throw new Error('Container deployment failed');
      },
      undo: async () => sequence.push('container:undo'),
    }),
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
  assert.equal(group.items[0].doStatus, DoStatus.SUCCESS);
  assert.equal(group.items[0].undoStatus, UndoStatus.REVERTED);
  assert.equal(group.items[1].doStatus, DoStatus.SUCCESS);
  assert.equal(group.items[1].undoStatus, UndoStatus.REVERTED);
  assert.equal(group.items[2].doStatus, DoStatus.FAILED);
  assert.equal(group.items[2].undoStatus, UndoStatus.REVERTED);
});

test('CiWorkFlow: parallel execution with maxConcurrency limits active concurrency', async () => {
  const workflow = new CiWorkFlow();
  let activeCount = 0;
  let peakConcurrency = 0;
  const completed = [];

  const tasks = Array.from({ length: 5 }, (_, i) =>
    new TestCommand(`Task ${i + 1}`, {
      do: async () => {
        activeCount++;
        if (activeCount > peakConcurrency) {
          peakConcurrency = activeCount;
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
        activeCount--;
        completed.push(i + 1);
      },
    })
  );

  workflow.registerParallel('Bounded Concurrency Group', tasks, 2);
  await workflow.run();

  assert.equal(completed.length, 5);
  assert.ok(peakConcurrency <= 2, `Peak concurrency was ${peakConcurrency}, expected <= 2`);
  assert.equal(peakConcurrency, 2, `Expected peak concurrency to be 2, got ${peakConcurrency}`);

  const group = workflow.getSteps()[0].command;
  assert.equal(group.items.length, 5);
  for (const item of group.items) {
    assert.equal(item.doStatus, DoStatus.SUCCESS);
  }
});

test('CiWorkFlow: reverse-order rollback unwinds succeeded tasks when a task fails under maxConcurrency limiting', async () => {
  const workflow = new CiWorkFlow();
  const undoEvents = [];

  const tasks = [
    new TestCommand('Task 1', {
      do: async () => new Promise((r) => setTimeout(r, 10)),
      undo: async () => undoEvents.push('undo:1'),
    }),
    new TestCommand('Task 2', {
      do: async () => new Promise((r) => setTimeout(r, 10)),
      undo: async () => undoEvents.push('undo:2'),
    }),
    new TestCommand('Task 3', {
      do: async () => {
        await new Promise((r) => setTimeout(r, 10));
        throw new Error('Task 3 intentional failure');
      },
      undo: async () => undoEvents.push('undo:3'),
    }),
    new TestCommand('Task 4', {
      do: async () => new Promise((r) => setTimeout(r, 10)),
      undo: async () => undoEvents.push('undo:4'),
    }),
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

  const group = workflow.getSteps()[0].command;
  assert.equal(group.items[0].undoStatus, UndoStatus.REVERTED);
  assert.equal(group.items[1].undoStatus, UndoStatus.REVERTED);
  assert.equal(group.items[2].doStatus, DoStatus.FAILED);
  assert.equal(group.items[2].undoStatus, UndoStatus.REVERTED);
  assert.equal(group.items[3].undoStatus, UndoStatus.REVERTED);
});

test('CiWorkFlow: continueOnError executes all steps without rollback on failure', async () => {
  const workflow = new CiWorkFlow({ continueOnError: true });
  const executed = [];
  const rolledBack = [];

  workflow.register(
    new TestCommand('Step 1 - Preflight', {
      do: () => executed.push('do1'),
      undo: () => rolledBack.push('undo1'),
    })
  );

  workflow.register(
    new TestCommand('Step 2 - Failing Action', {
      do: () => {
        executed.push('do2');
        throw new Error('Action failed on purpose');
      },
      undo: () => rolledBack.push('undo2'),
    })
  );

  workflow.register(
    new TestCommand('Step 3 - Subsequent Action', {
      do: () => executed.push('do3'),
      undo: () => rolledBack.push('undo3'),
    })
  );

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
  assert.equal(steps[0].doStatus, DoStatus.SUCCESS);
  assert.equal(steps[0].undoStatus, UndoStatus.NONE);
  assert.equal(steps[1].doStatus, DoStatus.FAILED);
  assert.equal(steps[1].undoStatus, UndoStatus.NONE);
  assert.equal(steps[2].doStatus, DoStatus.SUCCESS);
  assert.equal(steps[2].undoStatus, UndoStatus.NONE);
});

test('CiWorkFlow: registerGroup with sequential sub-steps continues subsequent sub-steps under continueOnError: true', async () => {
  const workflow = new CiWorkFlow({ continueOnError: true });
  const sequence = [];
  const undos = [];

  const subCommands = [
    new TestCommand('Sub-step 1', {
      do: async () => sequence.push('sub1:do'),
      undo: async () => undos.push('sub1:undo'),
    }),
    new TestCommand('Sub-step 2', {
      do: async () => {
        sequence.push('sub2:do');
        throw new Error('Sub-step 2 intentional failure');
      },
      undo: async () => undos.push('sub2:undo'),
    }),
    new TestCommand('Sub-step 3', {
      do: async () => sequence.push('sub3:do'),
      undo: async () => undos.push('sub3:undo'),
    }),
  ];

  workflow.registerGroup('Sequential Group', subCommands, false);
  workflow.register(
    new TestCommand('Top-level Step 2', {
      do: async () => sequence.push('step2:do'),
      undo: async () => undos.push('step2:undo'),
    })
  );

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
  assert.equal(group.items[0].doStatus, DoStatus.SUCCESS);
  assert.equal(group.items[1].doStatus, DoStatus.FAILED);
  assert.equal(group.items[1].error?.message, 'Sub-step 2 intentional failure');
  assert.equal(group.items[2].doStatus, DoStatus.SUCCESS);
  assert.equal(steps[1].doStatus, DoStatus.SUCCESS);
});

test('CiWorkFlow: shouldDo() === false skips execution and prevents shouldUndo/undo on subsequent failure', async () => {
  const workflow = new CiWorkFlow();
  const forwardEvents = [];
  const rollbackEvents = [];

  workflow.register(
    new TestCommand('Step 1 - Passing Step', {
      shouldDo: async () => {
        forwardEvents.push('step1:shouldDo');
        return true;
      },
      do: async () => forwardEvents.push('step1:do'),
      undo: async () => rollbackEvents.push('step1:undo'),
    })
  );

  workflow.register(
    new TestCommand('Step 2 - Skipped Resource Step', {
      shouldDo: async () => {
        forwardEvents.push('step2:shouldDo');
        return false;
      },
      do: async () => {
        forwardEvents.push('step2:do');
        throw new Error('Step 2 do should never be called when shouldDo returns false');
      },
      shouldUndo: async () => {
        rollbackEvents.push('step2:shouldUndo');
        return true;
      },
      undo: async () => {
        rollbackEvents.push('step2:undo');
        throw new Error('Step 2 undo should never be called for skipped step');
      },
    })
  );

  workflow.register(
    new TestCommand('Step 3 - Subsequent Failing Step', {
      shouldDo: async () => {
        forwardEvents.push('step3:shouldDo');
        return true;
      },
      do: async () => {
        forwardEvents.push('step3:do');
        throw new Error('Step 3 deployment failure');
      },
      shouldUndo: () => false,
      undo: async () => rollbackEvents.push('step3:undo'),
    })
  );

  await assert.rejects(workflow.run(), /Step 3 deployment failure/);

  assert.deepEqual(forwardEvents, [
    'step1:shouldDo',
    'step1:do',
    'step2:shouldDo',
    'step3:shouldDo',
    'step3:do',
  ]);
  assert.deepEqual(rollbackEvents, ['step1:undo']);

  const steps = workflow.getSteps();
  assert.equal(steps[0].doStatus, DoStatus.SUCCESS);
  assert.equal(steps[0].undoStatus, UndoStatus.REVERTED);
  assert.equal(steps[1].doStatus, DoStatus.SKIPPED);
  assert.equal(steps[1].undoStatus, UndoStatus.NA);
  assert.equal(steps[2].doStatus, DoStatus.FAILED);
  assert.equal(steps[2].undoStatus, UndoStatus.SKIPPED);
});

test('CiWorkFlow: GroupCommand skips sub-step when shouldDo() === false and excludes from group rollback', async () => {
  const workflow = new CiWorkFlow();
  const subForward = [];
  const subUndo = [];

  const subCommands = [
    new TestCommand('Sub-step 1', {
      shouldDo: async () => {
        subForward.push('sub1:shouldDo');
        return true;
      },
      do: async () => subForward.push('sub1:do'),
      undo: async () => subUndo.push('sub1:undo'),
    }),
    new TestCommand('Sub-step 2 (Pre-existing)', {
      shouldDo: async () => {
        subForward.push('sub2:shouldDo');
        return false;
      },
      do: async () => subForward.push('sub2:do'),
      shouldUndo: async () => {
        subUndo.push('sub2:shouldUndo');
        return true;
      },
      undo: async () => subUndo.push('sub2:undo'),
    }),
    new TestCommand('Sub-step 3 (Fails)', {
      shouldDo: async () => {
        subForward.push('sub3:shouldDo');
        return true;
      },
      do: async () => {
        subForward.push('sub3:do');
        throw new Error('Sub-step 3 intentional failure');
      },
      undo: async () => subUndo.push('sub3:undo'),
    }),
  ];

  workflow.registerGroup('Group with Skipped Item', subCommands, false);

  await assert.rejects(workflow.run(), /Sub-step 3 intentional failure/);

  assert.deepEqual(subForward, [
    'sub1:shouldDo',
    'sub1:do',
    'sub2:shouldDo',
    'sub3:shouldDo',
    'sub3:do',
  ]);
  assert.deepEqual(subUndo, ['sub3:undo', 'sub1:undo']);

  const group = workflow.getSteps()[0].command;
  assert.equal(group.items[0].doStatus, DoStatus.SUCCESS);
  assert.equal(group.items[0].undoStatus, UndoStatus.REVERTED);
  assert.equal(group.items[1].doStatus, DoStatus.SKIPPED);
  assert.equal(group.items[1].undoStatus, UndoStatus.NA);
  assert.equal(group.items[2].doStatus, DoStatus.FAILED);
  assert.equal(group.items[2].undoStatus, UndoStatus.REVERTED);
});

import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { CiWorkFlow, Command, GroupCommand, UndoStatus } from '../src/index.ts';
import {
  buildCiWorkflow,
  CHECK_RELEASE_TAG_STEP_NAME,
  CheckReleaseTagCommand,
  STAGE_PAGES_STEP_NAME,
  writeDeployOutput,
  writeWorkflowOutputs,
} from '../scripts/ci-runner.ts';

class StubStageCommand extends Command {
  constructor(shouldStage) {
    super();
    this.name = STAGE_PAGES_STEP_NAME;
    this.shouldStage = shouldStage;
  }

  takeSnapshot() {
    return undefined;
  }

  shouldDo() {
    return this.shouldStage;
  }

  do() {}

  shouldUndo() {
    return false;
  }

  undo() {}
}

test('buildCiWorkflow configures dogfooded sequential, parallel, Pages staging, and release-tag gate steps', () => {
  const workflow = buildCiWorkflow();
  const steps = workflow.getSteps();

  assert.equal(steps.length, 6);
  assert.equal(steps[0].command.name, 'Typecheck (tsc)');
  assert.equal(steps[0].undoStatus, UndoStatus.NONE);

  assert.equal(steps[1].command.name, 'Build Package (dist)');
  assert.equal(steps[1].undoStatus, UndoStatus.NONE);

  assert.ok(steps[2].command instanceof GroupCommand);
  assert.equal(steps[2].command.parallel, true);
  assert.equal(steps[2].command.maxConcurrency, 4);
  assert.deepEqual(
    steps[2].command.items.map((item) => ({
      label: item.label,
      name: item.command.name,
    })),
    [
      { label: 'test', name: 'Unit Tests' },
      { label: 'exports', name: 'Verify Dist Exports' },
      { label: 'examples', name: 'Smoke-Test Examples' },
      { label: 'docs', name: 'Verify Wiki Docs' },
    ]
  );

  assert.equal(steps[3].command.name, 'Verify npm Pack Contents');
  assert.equal(steps[3].undoStatus, UndoStatus.NONE);

  assert.equal(steps[4].command.name, 'Stage Pages Site (docs -> _site)');
  assert.equal(steps[4].undoStatus, UndoStatus.NONE);

  assert.equal(steps[5].command.name, CHECK_RELEASE_TAG_STEP_NAME);
  assert.equal(steps[5].undoStatus, UndoStatus.NONE);
});

test('Stage Pages Site step gates on refs/heads/main and cleans _site on undo', async () => {
  const workflow = buildCiWorkflow();
  const stageStep = workflow.getSteps()[4];
  const prevRef = process.env.GITHUB_REF;

  const dummyCtx = {
    data: undefined,
    workflow: {
      currentStep: { step: '5', name: STAGE_PAGES_STEP_NAME, doStatus: 'RUNNING', undoStatus: '-' },
      steps: [],
      currentPosition: 4,
      continueOnError: false,
      isRollingBack: false,
    },
  };

  try {
    process.env.GITHUB_REF = 'refs/heads/main';
    const snapMain = await stageStep.command.takeSnapshot(dummyCtx);
    assert.equal(await stageStep.command.shouldDo(dummyCtx, snapMain), true);

    process.env.GITHUB_REF = 'refs/heads/feature';
    assert.equal(await stageStep.command.shouldDo(dummyCtx, snapMain), false);

    delete process.env.GITHUB_REF;
    assert.equal(await stageStep.command.shouldDo(dummyCtx, snapMain), false);
  } finally {
    if (prevRef === undefined) {
      delete process.env.GITHUB_REF;
    } else {
      process.env.GITHUB_REF = prevRef;
    }
  }

  const origCwd = process.cwd();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'saga-ci-pages-test-'));
  try {
    fs.mkdirSync(path.join(tmpDir, '_site'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, '_site', 'index.html'), '<html></html>');
    process.chdir(tmpDir);

    const snap = await stageStep.command.takeSnapshot(dummyCtx);
    assert.equal(await stageStep.command.shouldUndo(dummyCtx, snap), true);
    await stageStep.command.undo(dummyCtx, snap);
    assert.equal(fs.existsSync(path.join(tmpDir, '_site')), false);
    assert.equal(await stageStep.command.shouldUndo(dummyCtx, snap), false);
  } finally {
    process.chdir(origCwd);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('writeDeployOutput writes deploy_pages flag to GITHUB_OUTPUT based on staging outcome', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'saga-ci-output-test-'));
  const outputPath = path.join(tmpDir, 'github-output.txt');

  try {
    const createStageWorkflow = async (shouldStage) => {
      const wf = new CiWorkFlow();
      wf.register(new StubStageCommand(shouldStage));
      await wf.run();
      return wf;
    };

    const mainWf = await createStageWorkflow(true);
    assert.equal(writeDeployOutput(mainWf, outputPath, true), true);
    assert.equal(fs.readFileSync(outputPath, 'utf-8'), 'deploy_pages=true\n');

    fs.writeFileSync(outputPath, '', 'utf-8');
    const skippedWf = await createStageWorkflow(false);
    assert.equal(writeDeployOutput(skippedWf, outputPath, true), false);
    assert.equal(fs.readFileSync(outputPath, 'utf-8'), 'deploy_pages=false\n');

    fs.writeFileSync(outputPath, '', 'utf-8');
    assert.equal(writeDeployOutput(mainWf, outputPath, false), false);
    assert.equal(fs.readFileSync(outputPath, 'utf-8'), 'deploy_pages=false\n');

    assert.equal(writeDeployOutput(mainWf, undefined, true), true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('CheckReleaseTagCommand gates on refs/tags/v*, validates semver, and skips branches', async () => {
  const prevRef = process.env.GITHUB_REF;

  const runTagCheck = async (ref) => {
    if (ref === undefined) {
      delete process.env.GITHUB_REF;
    } else {
      process.env.GITHUB_REF = ref;
    }
    const wf = new CiWorkFlow();
    const cmd = new CheckReleaseTagCommand();
    wf.register(cmd);
    await wf.run();
    return { wf, cmd };
  };

  try {
    const stable = await runTagCheck('refs/tags/v1.0.3');
    assert.equal(stable.cmd.releaseTag, 'v1.0.3');
    assert.equal(stable.wf.getSteps()[0].doStatus, 'SUCCESS');

    const prerelease = await runTagCheck('refs/tags/v1.0.3-beta.1');
    assert.equal(prerelease.cmd.releaseTag, 'v1.0.3-beta.1');
    assert.equal(prerelease.wf.getSteps()[0].doStatus, 'SUCCESS');

    const branch = await runTagCheck('refs/heads/main');
    assert.equal(branch.cmd.releaseTag, undefined);
    assert.equal(branch.wf.getSteps()[0].doStatus, 'SKIPPED');

    await assert.rejects(() => runTagCheck('refs/tags/v1.0.3-bad!'), /Invalid semver version/);
  } finally {
    if (prevRef === undefined) {
      delete process.env.GITHUB_REF;
    } else {
      process.env.GITHUB_REF = prevRef;
    }
  }
});

test('writeWorkflowOutputs emits deploy_pages, publish_npm, and release_tag to GITHUB_OUTPUT', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'saga-ci-workflow-outputs-'));
  const outputPath = path.join(tmpDir, 'github-output.txt');
  const prevRef = process.env.GITHUB_REF;

  try {
    process.env.GITHUB_REF = 'refs/tags/v1.2.0-beta.1';
    const tagWf = new CiWorkFlow();
    tagWf.register(new StubStageCommand(false));
    tagWf.register(new CheckReleaseTagCommand());
    await tagWf.run();

    const tagResult = writeWorkflowOutputs(tagWf, outputPath, true);
    assert.deepEqual(tagResult, {
      deployPages: false,
      publishNpm: true,
      releaseTag: 'v1.2.0-beta.1',
    });
    assert.equal(
      fs.readFileSync(outputPath, 'utf-8'),
      'deploy_pages=false\npublish_npm=true\nrelease_tag=v1.2.0-beta.1\n'
    );

    fs.writeFileSync(outputPath, '', 'utf-8');
    const failedResult = writeWorkflowOutputs(tagWf, outputPath, false);
    assert.deepEqual(failedResult, {
      deployPages: false,
      publishNpm: false,
      releaseTag: '',
    });
    assert.equal(
      fs.readFileSync(outputPath, 'utf-8'),
      'deploy_pages=false\npublish_npm=false\nrelease_tag=\n'
    );

    process.env.GITHUB_REF = 'refs/heads/main';
    const mainWf = new CiWorkFlow();
    mainWf.register(new StubStageCommand(true));
    mainWf.register(new CheckReleaseTagCommand());
    await mainWf.run();

    fs.writeFileSync(outputPath, '', 'utf-8');
    const mainResult = writeWorkflowOutputs(mainWf, outputPath, true);
    assert.deepEqual(mainResult, {
      deployPages: true,
      publishNpm: false,
      releaseTag: '',
    });
    assert.equal(
      fs.readFileSync(outputPath, 'utf-8'),
      'deploy_pages=true\npublish_npm=false\nrelease_tag=\n'
    );
  } finally {
    if (prevRef === undefined) {
      delete process.env.GITHUB_REF;
    } else {
      process.env.GITHUB_REF = prevRef;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

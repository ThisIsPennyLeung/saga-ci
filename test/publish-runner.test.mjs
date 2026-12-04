import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { GroupCommand } from '../src/index.ts';
import { PublishWorkflowBuilder, resolveNpmDistTag } from '../scripts/publish-runner.ts';

function createTempWorkspace(initialVersion = '1.0.1') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'saga-ci-publish-test-'));
  const pkgPath = path.join(dir, 'package.json');
  const lockPath = path.join(dir, 'package-lock.json');

  fs.writeFileSync(
    pkgPath,
    JSON.stringify({ name: 'saga-ci', version: initialVersion }, null, 2) + '\n',
    'utf-8'
  );
  fs.writeFileSync(
    lockPath,
    JSON.stringify(
      {
        name: 'saga-ci',
        version: initialVersion,
        lockfileVersion: 3,
        packages: { '': { name: 'saga-ci', version: initialVersion } },
      },
      null,
      2
    ) + '\n',
    'utf-8'
  );

  return { dir, pkgPath, lockPath };
}

test('PublishWorkflowBuilder configures 3 workflow groups and nested parallel verification', () => {
  const workflow = new PublishWorkflowBuilder().build({ tag: 'v1.0.3' });
  const steps = workflow.getSteps();

  assert.equal(steps.length, 3);
  assert.ok(steps[0].command instanceof GroupCommand);
  assert.equal(steps[0].command.name, 'Release Preparation');
  assert.ok(steps[1].command instanceof GroupCommand);
  assert.equal(steps[1].command.name, 'Build & Verification');
  assert.ok(steps[2].command instanceof GroupCommand);
  assert.equal(steps[2].command.name, 'npm Release');

  const parallelGroup = steps[1].command.items[2].command;
  assert.ok(parallelGroup instanceof GroupCommand);
  assert.equal(parallelGroup.parallel, true);
  assert.equal(parallelGroup.maxConcurrency, 3);
  assert.deepEqual(
    parallelGroup.items.map((item) => ({ label: item.label, name: item.command.name })),
    [
      { label: 'test', name: 'Unit Tests' },
      { label: 'exports', name: 'Verify Dist Exports' },
      { label: 'examples', name: 'Smoke-Test Examples' },
    ]
  );

  const table = workflow.renderMarkdownTable();
  for (const stepNum of ['1.1', '1.2', '2.1', '2.2', '2.3.1', '2.3.2', '2.3.3', '2.4', '3.1', '3.2', '3.3']) {
    assert.match(table, new RegExp(`\\|\\s*${stepNum.replaceAll('.', '\\.')}\\s*\\|`));
  }
});

test('PublishWorkflowBuilder skips version sync when matching and publishes via OIDC', async () => {
  const { dir } = createTempWorkspace('1.0.3');
  const calls = [];
  const tarballName = 'saga-ci-1.0.3.tgz';

  try {
    const workflow = new PublishWorkflowBuilder().build({
      tag: 'v1.0.3',
      cwd: dir,
      npmrcPath: path.join(dir, '.npmrc'),
      runner: async ({ label, command, args }) => {
        calls.push({ label, command, args });
        if (args[0] === 'pack') {
          fs.writeFileSync(path.join(dir, tarballName), 'tarball-bytes');
          return JSON.stringify([{ filename: tarballName }]);
        }
        return '';
      },
    });

    await workflow.run();

    assert.equal(
      calls.some((c) => c.args[0] === 'version'),
      false,
      'npm version should be skipped when manifests already match'
    );

    const publishCalls = calls.filter((c) => c.args[0] === 'publish');
    assert.equal(publishCalls.length, 1);
    assert.deepEqual(publishCalls[0].args, [
      'publish',
      path.join(dir, tarballName),
      '--access',
      'public',
      '--ignore-scripts',
    ]);

    const table = workflow.renderMarkdownTable();
    assert.match(table, /\|\s*1\.2\s*\|\s*\[prep\] Sync Package Version from Tag\s*\|\s*SKIPPED\s*\|\s*N\/A\s*\|/);
    assert.match(table, /\|\s*3\.1\s*\|\s*\[auth\] Configure npm Token Auth\s*\|\s*SKIPPED\s*\|\s*N\/A\s*\|/);
    assert.match(table, /\|\s*3\.2\s*\|\s*\[publish\] Publish to npm \(Token \+ Provenance\)\s*\|\s*SKIPPED\s*\|\s*N\/A\s*\|/);
    assert.match(table, /\|\s*3\.3\s*\|\s*\[publish\] Publish to npm \(OIDC Trusted Publishing\)\s*\|\s*SUCCESS\s*\|\s*-\s*\|/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('PublishWorkflowBuilder configures token auth, restores prior npmrc on success, and runs provenance publish', async () => {
  const { dir, pkgPath, lockPath } = createTempWorkspace('1.0.1');
  const npmrcPath = path.join(dir, '.npmrc');
  fs.writeFileSync(npmrcPath, '//example.org/:_authToken=keep-me\n', 'utf-8');

  const calls = [];
  let observedNpmrcDuringPublish = '';
  const tarballName = 'saga-ci-1.0.3.tgz';

  try {
    const workflow = new PublishWorkflowBuilder().build({
      tag: 'v1.0.3',
      npmToken: 'super-secret-token',
      cwd: dir,
      npmrcPath,
      runner: async ({ label, command, args }) => {
        calls.push({ label, command, args });
        if (args[0] === 'version') {
          const next = args[1];
          fs.writeFileSync(pkgPath, JSON.stringify({ name: 'saga-ci', version: next }, null, 2) + '\n');
          fs.writeFileSync(
            lockPath,
            JSON.stringify({ name: 'saga-ci', version: next, packages: { '': { version: next } } }, null, 2) + '\n'
          );
        } else if (args[0] === 'pack') {
          fs.writeFileSync(path.join(dir, tarballName), 'tarball-bytes');
          return JSON.stringify([{ filename: tarballName }]);
        } else if (args[0] === 'publish') {
          observedNpmrcDuringPublish = fs.readFileSync(npmrcPath, 'utf-8');
        }
        return '';
      },
    });

    await workflow.run();

    assert.equal(observedNpmrcDuringPublish, '//registry.npmjs.org/:_authToken=super-secret-token\n');
    assert.equal(fs.readFileSync(npmrcPath, 'utf-8'), '//example.org/:_authToken=keep-me\n');

    const publishCalls = calls.filter((c) => c.args[0] === 'publish');
    assert.equal(publishCalls.length, 1);
    assert.deepEqual(publishCalls[0].args, [
      'publish',
      path.join(dir, tarballName),
      '--provenance',
      '--access',
      'public',
      '--ignore-scripts',
    ]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('PublishWorkflowBuilder rejects invalid semver tags before running commands', async () => {
  const { dir } = createTempWorkspace('1.0.1');
  let invoked = false;

  try {
    const workflow = new PublishWorkflowBuilder().build({
      tag: 'v1.0.3-bad!',
      cwd: dir,
      runner: async () => {
        invoked = true;
        return '';
      },
    });

    await assert.rejects(() => workflow.run(), /Invalid semver version/);
    assert.equal(invoked, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('PublishWorkflowBuilder reverts version manifests, dist, tarball, and npmrc on publish failure', async () => {
  const { dir, pkgPath, lockPath } = createTempWorkspace('1.0.1');
  const origPkg = fs.readFileSync(pkgPath, 'utf-8');
  const origLock = fs.readFileSync(lockPath, 'utf-8');
  const npmrcPath = path.join(dir, '.npmrc');
  const tarballName = 'saga-ci-1.0.3.tgz';

  try {
    const workflow = new PublishWorkflowBuilder().build({
      tag: 'v1.0.3',
      npmToken: 'super-secret-token',
      cwd: dir,
      npmrcPath,
      runner: async ({ args }) => {
        if (args[0] === 'version') {
          fs.writeFileSync(pkgPath, JSON.stringify({ name: 'saga-ci', version: args[1] }, null, 2) + '\n');
          fs.writeFileSync(lockPath, JSON.stringify({ name: 'saga-ci', version: args[1] }, null, 2) + '\n');
        } else if (args[0] === 'run' && args[1] === 'build') {
          fs.mkdirSync(path.join(dir, 'dist'), { recursive: true });
          fs.writeFileSync(path.join(dir, 'dist', 'index.js'), 'export {};');
        } else if (args[0] === 'pack') {
          fs.writeFileSync(path.join(dir, tarballName), 'tarball-bytes');
          return JSON.stringify([{ filename: tarballName }]);
        } else if (args[0] === 'publish') {
          throw new Error('E403 Forbidden from registry');
        }
        return '';
      },
    });

    await assert.rejects(() => workflow.run(), /E403 Forbidden from registry/);

    assert.equal(fs.readFileSync(pkgPath, 'utf-8'), origPkg);
    assert.equal(fs.readFileSync(lockPath, 'utf-8'), origLock);
    assert.equal(fs.existsSync(path.join(dir, 'dist')), false);
    assert.equal(fs.existsSync(path.join(dir, tarballName)), false);
    assert.equal(fs.existsSync(npmrcPath), false);

    const table = workflow.renderMarkdownTable();
    assert.equal(table.includes('super-secret-token'), false, 'token must never appear in Step Summary');
    assert.match(table, /\|\s*1\.2\s*\|\s*\[prep\] Sync Package Version from Tag\s*\|\s*SUCCESS\s*\|\s*REVERTED\s*\|/);
    assert.match(table, /\|\s*2\.2\s*\|\s*\[build\] Build Package \(dist\)\s*\|\s*SUCCESS\s*\|\s*REVERTED\s*\|/);
    assert.match(table, /\|\s*2\.4\s*\|\s*\[pack\] Pack Package Tarball\s*\|\s*SUCCESS\s*\|\s*REVERTED\s*\|/);
    assert.match(table, /\|\s*3\.1\s*\|\s*\[auth\] Configure npm Token Auth\s*\|\s*SUCCESS\s*\|\s*REVERTED\s*\|/);
    assert.match(table, /\|\s*3\.2\s*\|\s*\[publish\] Publish to npm \(Token \+ Provenance\)\s*\|\s*FAILED\s*\|\s*SKIPPED\s*\|/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('PublishWorkflowBuilder skips auth and publish steps in dryRun mode', async () => {
  const { dir } = createTempWorkspace('1.0.1');
  const calls = [];
  const tarballName = 'saga-ci-1.0.1.tgz';

  try {
    const workflow = new PublishWorkflowBuilder().build({
      tag: 'v1.0.1',
      npmToken: 'super-secret-token',
      dryRun: true,
      cwd: dir,
      npmrcPath: path.join(dir, '.npmrc'),
      runner: async ({ args }) => {
        calls.push(args);
        if (args[0] === 'pack') {
          fs.writeFileSync(path.join(dir, tarballName), 'tarball-bytes');
          return JSON.stringify([{ filename: tarballName }]);
        }
        return '';
      },
    });

    await workflow.run();

    assert.equal(
      calls.some((args) => args[0] === 'publish'),
      false
    );
    assert.equal(fs.existsSync(path.join(dir, '.npmrc')), false);

    const table = workflow.renderMarkdownTable();
    assert.match(table, /\|\s*3\.1\s*\|\s*\[auth\] Configure npm Token Auth\s*\|\s*SKIPPED\s*\|\s*N\/A\s*\|/);
    assert.match(table, /\|\s*3\.2\s*\|\s*\[publish\] Publish to npm \(Token \+ Provenance\)\s*\|\s*SKIPPED\s*\|\s*N\/A\s*\|/);
    assert.match(table, /\|\s*3\.3\s*\|\s*\[publish\] Publish to npm \(OIDC Trusted Publishing\)\s*\|\s*SKIPPED\s*\|\s*N\/A\s*\|/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('resolveNpmDistTag resolves stable, named prerelease, numeric prerelease, and explicit overrides', () => {
  assert.equal(resolveNpmDistTag('1.0.3'), undefined);
  assert.equal(resolveNpmDistTag('1.0.3+build.1'), undefined);
  assert.equal(resolveNpmDistTag('1.2.0-beta.1'), 'beta');
  assert.equal(resolveNpmDistTag('1.2.0-ALPHA.0+exp.1'), 'alpha');
  assert.equal(resolveNpmDistTag('1.2.0-rc-1'), 'rc-1');
  assert.equal(resolveNpmDistTag('1.2.0-0'), 'next');
  assert.equal(resolveNpmDistTag('1.2.0-12.alpha'), 'next');
  assert.equal(resolveNpmDistTag('1.0.3', 'canary'), 'canary');
  assert.equal(resolveNpmDistTag('1.2.0-beta.1', 'preview'), 'preview');
});

test('PublishWorkflowBuilder appends --tag for prereleases in OIDC and token modes', async () => {
  for (const scenario of [
    { tag: 'v1.2.0-beta.1', expectedTag: 'beta', npmToken: undefined },
    { tag: 'v1.2.0-0', expectedTag: 'next', npmToken: 'token-value' },
    { tag: 'v1.2.0-rc.2', distTag: 'preview', expectedTag: 'preview', npmToken: undefined },
  ]) {
    const version = scenario.tag.slice(1);
    const { dir } = createTempWorkspace(version);
    const npmrcPath = path.join(dir, '.npmrc');
    const calls = [];
    const tarballName = `saga-ci-${version}.tgz`;

    try {
      const workflow = new PublishWorkflowBuilder().build({
        tag: scenario.tag,
        distTag: scenario.distTag,
        npmToken: scenario.npmToken,
        cwd: dir,
        npmrcPath,
        runner: async ({ args }) => {
          calls.push(args);
          if (args[0] === 'pack') {
            fs.writeFileSync(path.join(dir, tarballName), 'tarball-bytes');
            return JSON.stringify([{ filename: tarballName }]);
          }
          return '';
        },
      });

      await workflow.run();

      const publishCalls = calls.filter((args) => args[0] === 'publish');
      assert.equal(publishCalls.length, 1);
      const expectedArgs = scenario.npmToken
        ? [
            'publish',
            path.join(dir, tarballName),
            '--provenance',
            '--access',
            'public',
            '--ignore-scripts',
            '--tag',
            scenario.expectedTag,
          ]
        : [
            'publish',
            path.join(dir, tarballName),
            '--access',
            'public',
            '--ignore-scripts',
            '--tag',
            scenario.expectedTag,
          ];
      assert.deepEqual(publishCalls[0], expectedArgs);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

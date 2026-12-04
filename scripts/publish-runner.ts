import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CiWorkFlow, Command, ParallelGroupCommand } from '../src/index.ts';
import type { IWorkflowBuilder, WorkflowContext } from '../src/index.ts';
import {
  createBuildDistCommand,
  createCommandStep,
  createVerificationParallelEntries,
  runChildCommand,
} from './workflow-steps.ts';
import type { CommandRunner } from './workflow-steps.ts';

const SEMVER_REGEX = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

export interface PublishContext {
  tag: string;
  distTag?: string;
  npmToken?: string;
  dryRun?: boolean;
  cwd?: string;
  npmrcPath?: string;
  runner?: CommandRunner;
}

export interface PublishRuntimeData {
  tarballPath?: string;
}

interface ManifestSnapshot {
  pkgJson: string;
  lockJson?: string;
  hasLockfile: boolean;
  needsSync: boolean;
}

interface NpmrcSnapshot {
  hadPrevious: boolean;
  previousContent?: string;
}

export function normalizeTagVersion(tag: string): string {
  if (!tag.startsWith('v')) {
    throw new Error(`Invalid release tag "${tag}": expected leading "v" prefix`);
  }
  const version = tag.slice(1);
  if (!SEMVER_REGEX.test(version)) {
    throw new Error(`Invalid semver version "${version}" derived from tag "${tag}"`);
  }
  return version;
}

/**
 * Resolves the npm dist-tag for a release version.
 * Returns undefined for stable releases unless explicitly overridden,
 * or derives a dist-tag from the prerelease identifier (falling back to 'next').
 */
export function resolveNpmDistTag(version: string, explicitDistTag?: string): string | undefined {
  const override = explicitDistTag?.trim();
  if (override) {
    return override;
  }

  const coreAndPre = version.split('+', 1)[0];
  const dashIndex = coreAndPre.indexOf('-');
  if (dashIndex === -1) {
    return undefined;
  }

  const prerelease = coreAndPre.slice(dashIndex + 1);
  const firstIdentifier = prerelease.split('.', 1)[0] ?? '';
  if (/^[A-Za-z][0-9A-Za-z-]*$/.test(firstIdentifier)) {
    return firstIdentifier.toLowerCase();
  }
  return 'next';
}

function readJsonFile(filePath: string): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Record<string, unknown>;
}

function isLockfileSynced(lockContent: string | undefined, targetVersion: string): boolean {
  if (lockContent === undefined) {
    return true;
  }
  const lock = JSON.parse(lockContent) as Record<string, unknown>;
  if (lock.version !== targetVersion) {
    return false;
  }
  const packages = lock.packages as Record<string, { version?: string }> | undefined;
  if (packages && packages[''] && packages[''].version !== targetVersion) {
    return false;
  }
  return true;
}

export class SyncPackageVersionCommand extends Command<PublishRuntimeData, ManifestSnapshot> {
  public readonly name = 'Sync Package Version from Tag';
  public readonly parameters: { version: string; cwd: string };
  private readonly runner: CommandRunner;

  constructor(version: string, cwd: string, runner: CommandRunner = runChildCommand) {
    super();
    this.parameters = { version, cwd };
    this.runner = runner;
  }

  public takeSnapshot(_context: WorkflowContext<PublishRuntimeData>): ManifestSnapshot {
    const pkgPath = path.join(this.parameters.cwd, 'package.json');
    const lockPath = path.join(this.parameters.cwd, 'package-lock.json');

    const pkgJson = fs.readFileSync(pkgPath, 'utf-8');
    const hasLockfile = fs.existsSync(lockPath);
    const lockJson = hasLockfile ? fs.readFileSync(lockPath, 'utf-8') : undefined;

    const pkg = readJsonFile(pkgPath);
    const needsSync =
      pkg.version !== this.parameters.version || !isLockfileSynced(lockJson, this.parameters.version);

    return { pkgJson, lockJson, hasLockfile, needsSync };
  }

  public shouldDo(_context: WorkflowContext<PublishRuntimeData>, snapshot: ManifestSnapshot): boolean {
    return snapshot.needsSync;
  }

  public async do(_context: WorkflowContext<PublishRuntimeData>, _snapshot: ManifestSnapshot): Promise<void> {
    await this.runner({
      label: this.name,
      command: 'npm',
      args: ['version', this.parameters.version, '--no-git-tag-version', '--allow-same-version'],
      cwd: this.parameters.cwd,
    });
  }

  public shouldUndo(_context: WorkflowContext<PublishRuntimeData>, snapshot: ManifestSnapshot): boolean {
    const pkgPath = path.join(this.parameters.cwd, 'package.json');
    const lockPath = path.join(this.parameters.cwd, 'package-lock.json');
    const currentPkg = fs.existsSync(pkgPath) ? fs.readFileSync(pkgPath, 'utf-8') : undefined;
    const currentLock = fs.existsSync(lockPath) ? fs.readFileSync(lockPath, 'utf-8') : undefined;
    return currentPkg !== snapshot.pkgJson || (snapshot.hasLockfile && currentLock !== snapshot.lockJson);
  }

  public undo(_context: WorkflowContext<PublishRuntimeData>, snapshot: ManifestSnapshot): void {
    const pkgPath = path.join(this.parameters.cwd, 'package.json');
    const lockPath = path.join(this.parameters.cwd, 'package-lock.json');

    fs.writeFileSync(pkgPath, snapshot.pkgJson, 'utf-8');
    if (snapshot.hasLockfile && snapshot.lockJson !== undefined) {
      fs.writeFileSync(lockPath, snapshot.lockJson, 'utf-8');
    }
    console.log('[Rollback] Restored package manifests');
  }
}

function parsePackedFilename(stdout: string): string {
  const trimmed = stdout.trim();
  const start = trimmed.indexOf('[');
  const end = trimmed.lastIndexOf(']');
  if (start !== -1 && end > start) {
    const parsed = JSON.parse(trimmed.slice(start, end + 1)) as Array<{ filename?: string }>;
    const filename = parsed[0]?.filename;
    if (filename) {
      return filename;
    }
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const lastLine = lines[lines.length - 1];
  if (!lastLine) {
    throw new Error('npm pack did not output a tarball filename');
  }
  return lastLine;
}

export class PackTarballCommand extends Command<PublishRuntimeData, void> {
  public readonly name = 'Pack Package Tarball';
  public readonly parameters: { cwd: string };
  private readonly runner: CommandRunner;

  constructor(cwd: string, runner: CommandRunner = runChildCommand) {
    super();
    this.parameters = { cwd };
    this.runner = runner;
  }

  public takeSnapshot(_context: WorkflowContext<PublishRuntimeData>): void {
    return undefined;
  }

  public shouldDo(_context: WorkflowContext<PublishRuntimeData>, _snapshot: void): boolean {
    return true;
  }

  public async do(context: WorkflowContext<PublishRuntimeData>, _snapshot: void): Promise<void> {
    const stdout = await this.runner({
      label: this.name,
      command: 'npm',
      args: ['pack', '--json'],
      cwd: this.parameters.cwd,
      silentStdout: true,
    });

    const filename = parsePackedFilename(stdout);
    const resolvedPath = path.resolve(this.parameters.cwd, filename);
    if (!fs.existsSync(resolvedPath)) {
      throw new Error(`Packed tarball not found at ${resolvedPath}`);
    }

    context.data.tarballPath = resolvedPath;
    console.log(`Packed verified tarball: ${filename}`);
  }

  public shouldUndo(context: WorkflowContext<PublishRuntimeData>, _snapshot: void): boolean {
    return Boolean(context.data.tarballPath && fs.existsSync(context.data.tarballPath));
  }

  public undo(context: WorkflowContext<PublishRuntimeData>, _snapshot: void): void {
    const tarballPath = context.data.tarballPath;
    if (tarballPath && fs.existsSync(tarballPath)) {
      fs.rmSync(tarballPath, { force: true });
      console.log(`[Rollback] Removed packed tarball ${path.basename(tarballPath)}`);
    }
  }
}

function captureNpmrcSnapshot(npmrcPath: string): NpmrcSnapshot {
  if (fs.existsSync(npmrcPath)) {
    return {
      hadPrevious: true,
      previousContent: fs.readFileSync(npmrcPath, 'utf-8'),
    };
  }
  return { hadPrevious: false };
}

function isNpmrcDifferentFromSnapshot(npmrcPath: string, snapshot: NpmrcSnapshot): boolean {
  const existsNow = fs.existsSync(npmrcPath);
  if (!snapshot.hadPrevious) {
    return existsNow;
  }
  if (!existsNow) {
    return true;
  }
  return fs.readFileSync(npmrcPath, 'utf-8') !== snapshot.previousContent;
}

function restoreNpmrcFromSnapshot(npmrcPath: string, snapshot: NpmrcSnapshot): void {
  if (snapshot.hadPrevious && snapshot.previousContent !== undefined) {
    fs.writeFileSync(npmrcPath, snapshot.previousContent, 'utf-8');
  } else {
    fs.rmSync(npmrcPath, { force: true });
  }
}

class ValidateSemverTagCommand extends Command<PublishRuntimeData, void> {
  public readonly name = 'Validate Semver Tag';
  private readonly tag: string;

  constructor(tag: string) {
    super();
    this.tag = tag;
  }

  public takeSnapshot(_context: WorkflowContext<PublishRuntimeData>): void {
    return undefined;
  }

  public shouldDo(_context: WorkflowContext<PublishRuntimeData>, _snapshot: void): boolean {
    return true;
  }

  public do(_context: WorkflowContext<PublishRuntimeData>, _snapshot: void): void {
    normalizeTagVersion(this.tag);
  }

  public shouldUndo(_context: WorkflowContext<PublishRuntimeData>, _snapshot: void): boolean {
    return false;
  }

  public undo(_context: WorkflowContext<PublishRuntimeData>, _snapshot: void): void {}
}

class ConfigureNpmTokenAuthCommand extends Command<PublishRuntimeData, NpmrcSnapshot> {
  public readonly name = 'Configure npm Token Auth';
  private readonly npmrcPath: string;
  private readonly dryRun: boolean;
  private readonly npmToken?: string;
  private readonly onSnapshotCaptured: (snapshot: NpmrcSnapshot) => void;

  constructor(
    npmrcPath: string,
    dryRun: boolean,
    npmToken: string | undefined,
    onSnapshotCaptured: (snapshot: NpmrcSnapshot) => void
  ) {
    super();
    this.npmrcPath = npmrcPath;
    this.dryRun = dryRun;
    this.npmToken = npmToken;
    this.onSnapshotCaptured = onSnapshotCaptured;
  }

  public takeSnapshot(_context: WorkflowContext<PublishRuntimeData>): NpmrcSnapshot {
    const snapshot = captureNpmrcSnapshot(this.npmrcPath);
    this.onSnapshotCaptured(snapshot);
    return snapshot;
  }

  public shouldDo(_context: WorkflowContext<PublishRuntimeData>, _snapshot: NpmrcSnapshot): boolean {
    return !this.dryRun && Boolean(this.npmToken);
  }

  public do(_context: WorkflowContext<PublishRuntimeData>, _snapshot: NpmrcSnapshot): void {
    if (!this.npmToken) {
      throw new Error('NPM_TOKEN is required for token auth configuration');
    }
    fs.mkdirSync(path.dirname(this.npmrcPath), { recursive: true });
    fs.writeFileSync(this.npmrcPath, `//registry.npmjs.org/:_authToken=${this.npmToken}\n`, {
      encoding: 'utf-8',
      mode: 0o600,
    });
  }

  public shouldUndo(_context: WorkflowContext<PublishRuntimeData>, snapshot: NpmrcSnapshot): boolean {
    return isNpmrcDifferentFromSnapshot(this.npmrcPath, snapshot);
  }

  public undo(_context: WorkflowContext<PublishRuntimeData>, snapshot: NpmrcSnapshot): void {
    restoreNpmrcFromSnapshot(this.npmrcPath, snapshot);
    console.log('[Rollback] Reverted temporary ~/.npmrc auth configuration');
  }
}

class PublishToNpmCommand extends Command<PublishRuntimeData, void> {
  public readonly name: string;
  private readonly runner: CommandRunner;
  private readonly cwd: string;
  private readonly argsForTarball: (tarballPath: string) => string[];
  private readonly gate: () => boolean;
  private readonly onSuccess?: () => void;

  constructor(options: {
    name: string;
    runner: CommandRunner;
    cwd: string;
    argsForTarball: (tarballPath: string) => string[];
    gate: () => boolean;
    onSuccess?: () => void;
  }) {
    super();
    this.name = options.name;
    this.runner = options.runner;
    this.cwd = options.cwd;
    this.argsForTarball = options.argsForTarball;
    this.gate = options.gate;
    this.onSuccess = options.onSuccess;
  }

  public takeSnapshot(_context: WorkflowContext<PublishRuntimeData>): void {
    return undefined;
  }

  public shouldDo(_context: WorkflowContext<PublishRuntimeData>, _snapshot: void): boolean {
    return this.gate();
  }

  public async do(context: WorkflowContext<PublishRuntimeData>, _snapshot: void): Promise<void> {
    const tarballPath = context.data.tarballPath;
    if (!tarballPath) {
      throw new Error('Missing packed tarball path from Pack Package Tarball step');
    }
    await this.runner({
      label: this.name,
      command: 'npm',
      args: this.argsForTarball(tarballPath),
      cwd: this.cwd,
    });
    this.onSuccess?.();
  }

  public shouldUndo(_context: WorkflowContext<PublishRuntimeData>, _snapshot: void): boolean {
    return false;
  }

  public undo(_context: WorkflowContext<PublishRuntimeData>, _snapshot: void): void {}
}

export class PublishWorkflowBuilder implements IWorkflowBuilder<PublishContext> {
  public build(ctx: PublishContext): CiWorkFlow<PublishContext> {
    const cwd = ctx.cwd ?? process.cwd();
    const runner = ctx.runner ?? runChildCommand;
    const npmrcPath = ctx.npmrcPath ?? path.join(os.homedir(), '.npmrc');
    const dryRun = ctx.dryRun ?? false;
    const npmToken = ctx.npmToken?.trim() ? ctx.npmToken.trim() : undefined;

    const workflow = new CiWorkFlow<PublishRuntimeData>({ data: {} });
    const version = ctx.tag.startsWith('v') ? ctx.tag.slice(1) : ctx.tag;
    const distTag = resolveNpmDistTag(version, ctx.distTag);
    const distTagArgs = distTag ? ['--tag', distTag] : [];
    let capturedNpmrcSnapshot: NpmrcSnapshot | undefined;

    workflow.registerGroup('Release Preparation', [
      {
        label: 'prep',
        command: new ValidateSemverTagCommand(ctx.tag),
      },
      {
        label: 'prep',
        command: new SyncPackageVersionCommand(version, cwd, runner),
      },
    ]);

    workflow.registerGroup('Build & Verification', [
      {
        label: 'build',
        command: createCommandStep<PublishRuntimeData>(
          'Typecheck (tsc)',
          'npm',
          ['run', 'typecheck'],
          undefined,
          { runner, cwd }
        ),
      },
      {
        label: 'build',
        command: createBuildDistCommand<PublishRuntimeData>({ runner, cwd }),
      },
      new ParallelGroupCommand<PublishRuntimeData>(
        'Parallel Verification Suite',
        createVerificationParallelEntries<PublishRuntimeData>({ runner, cwd }),
        '',
        3
      ),
      {
        label: 'pack',
        command: new PackTarballCommand(cwd, runner),
      },
    ]);

    workflow.registerGroup('npm Release', [
      {
        label: 'auth',
        command: new ConfigureNpmTokenAuthCommand(npmrcPath, dryRun, npmToken, (snap) => {
          capturedNpmrcSnapshot = snap;
        }),
      },
      {
        label: 'publish',
        command: new PublishToNpmCommand({
          name: 'Publish to npm (Token + Provenance)',
          runner,
          cwd,
          gate: () => !dryRun && Boolean(npmToken),
          argsForTarball: (tarballPath) => [
            'publish',
            tarballPath,
            '--provenance',
            '--access',
            'public',
            '--ignore-scripts',
            ...distTagArgs,
          ],
          onSuccess: () => {
            if (capturedNpmrcSnapshot) {
              restoreNpmrcFromSnapshot(npmrcPath, capturedNpmrcSnapshot);
            }
          },
        }),
      },
      {
        label: 'publish',
        command: new PublishToNpmCommand({
          name: 'Publish to npm (OIDC Trusted Publishing)',
          runner,
          cwd,
          gate: () => !dryRun && !npmToken,
          argsForTarball: (tarballPath) => [
            'publish',
            tarballPath,
            '--access',
            'public',
            '--ignore-scripts',
            ...distTagArgs,
          ],
        }),
      },
    ]);

    return workflow as unknown as CiWorkFlow<PublishContext>;
  }
}

function parseCliArgs(argv: string[]): { tag: string; distTag?: string; dryRun: boolean } {
  let tag = process.env.GITHUB_REF_NAME ?? '';
  let distTag = process.env.NPM_DIST_TAG?.trim() || undefined;
  let dryRun = process.env.DRY_RUN === 'true';

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--tag' && argv[i + 1]) {
      tag = argv[++i];
    } else if (arg === '--dist-tag' && argv[i + 1]) {
      distTag = argv[++i];
    }
  }

  return { tag, distTag, dryRun };
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  const { tag, distTag, dryRun } = parseCliArgs(process.argv.slice(2));
  const workflow = new PublishWorkflowBuilder().build({
    tag,
    distTag,
    npmToken: process.env.NODE_AUTH_TOKEN,
    dryRun,
  });
  await workflow.run();
}

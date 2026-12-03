import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CiWorkFlow, ParallelGroupCommand } from '../src/index.ts';
import type { ICommand, IWorkflowBuilder } from '../src/index.ts';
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
  npmToken?: string;
  dryRun?: boolean;
  cwd?: string;
  npmrcPath?: string;
  runner?: CommandRunner;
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

function readJsonFile(filePath: string): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Record<string, unknown>;
}

function isLockfileSynced(lockPath: string, targetVersion: string): boolean {
  if (!fs.existsSync(lockPath)) {
    return true;
  }
  const lock = readJsonFile(lockPath);
  if (lock.version !== targetVersion) {
    return false;
  }
  const packages = lock.packages as Record<string, { version?: string }> | undefined;
  if (packages && packages[''] && packages[''].version !== targetVersion) {
    return false;
  }
  return true;
}

export class SyncPackageVersionCommand
  implements
    ICommand<
      { version: string; cwd: string },
      { pkgJson?: string; lockJson?: string; hasLockfile?: boolean }
    >
{
  public readonly name = 'Sync Package Version from Tag';
  public readonly parameters: { version: string; cwd: string };
  public state: { pkgJson?: string; lockJson?: string; hasLockfile?: boolean } = {};
  private readonly runner: CommandRunner;

  constructor(version: string, cwd: string, runner: CommandRunner = runChildCommand) {
    this.parameters = { version, cwd };
    this.runner = runner;
  }

  public shouldDo(): boolean {
    const pkgPath = path.join(this.parameters.cwd, 'package.json');
    const lockPath = path.join(this.parameters.cwd, 'package-lock.json');
    const pkg = readJsonFile(pkgPath);
    return pkg.version !== this.parameters.version || !isLockfileSynced(lockPath, this.parameters.version);
  }

  public async do(): Promise<void> {
    const pkgPath = path.join(this.parameters.cwd, 'package.json');
    const lockPath = path.join(this.parameters.cwd, 'package-lock.json');

    this.state.pkgJson = fs.readFileSync(pkgPath, 'utf-8');
    this.state.hasLockfile = fs.existsSync(lockPath);
    this.state.lockJson = this.state.hasLockfile ? fs.readFileSync(lockPath, 'utf-8') : undefined;

    await this.runner({
      label: this.name,
      command: 'npm',
      args: ['version', this.parameters.version, '--no-git-tag-version', '--allow-same-version'],
      cwd: this.parameters.cwd,
    });
  }

  public undo(): void {
    const pkgPath = path.join(this.parameters.cwd, 'package.json');
    const lockPath = path.join(this.parameters.cwd, 'package-lock.json');

    if (this.state.pkgJson !== undefined) {
      fs.writeFileSync(pkgPath, this.state.pkgJson, 'utf-8');
    }
    if (this.state.hasLockfile && this.state.lockJson !== undefined) {
      fs.writeFileSync(lockPath, this.state.lockJson, 'utf-8');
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

export class PackTarballCommand implements ICommand<{ cwd: string }, { tarballPath?: string }> {
  public readonly name = 'Pack Package Tarball';
  public readonly parameters: { cwd: string };
  public state: { tarballPath?: string } = {};
  private readonly runner: CommandRunner;

  constructor(cwd: string, runner: CommandRunner = runChildCommand) {
    this.parameters = { cwd };
    this.runner = runner;
  }

  public shouldDo(): boolean {
    return true;
  }

  public async do(): Promise<void> {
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

    this.state.tarballPath = resolvedPath;
    console.log(`Packed verified tarball: ${filename}`);
  }

  public undo(): void {
    if (this.state.tarballPath && fs.existsSync(this.state.tarballPath)) {
      fs.rmSync(this.state.tarballPath, { force: true });
      console.log(`[Rollback] Removed packed tarball ${path.basename(this.state.tarballPath)}`);
    }
  }
}

interface NpmrcBackupState {
  configured: boolean;
  hadPrevious: boolean;
  previousContent?: string;
}

function restoreNpmrc(npmrcPath: string, state: NpmrcBackupState): void {
  if (!state.configured) {
    return;
  }
  if (state.hadPrevious && state.previousContent !== undefined) {
    fs.writeFileSync(npmrcPath, state.previousContent, 'utf-8');
  } else {
    fs.rmSync(npmrcPath, { force: true });
  }
  state.configured = false;
  state.hadPrevious = false;
  state.previousContent = undefined;
}

export class PublishWorkflowBuilder implements IWorkflowBuilder<PublishContext> {
  public build(ctx: PublishContext): CiWorkFlow {
    const cwd = ctx.cwd ?? process.cwd();
    const runner = ctx.runner ?? runChildCommand;
    const npmrcPath = ctx.npmrcPath ?? path.join(os.homedir(), '.npmrc');
    const dryRun = ctx.dryRun ?? false;
    const npmToken = ctx.npmToken?.trim() ? ctx.npmToken.trim() : undefined;

    const workflow = new CiWorkFlow();
    const version = ctx.tag.startsWith('v') ? ctx.tag.slice(1) : ctx.tag;
    const packCmd = new PackTarballCommand(cwd, runner);
    const authState: NpmrcBackupState = { configured: false, hadPrevious: false };

    workflow.registerGroup('Release Preparation', [
      {
        label: 'prep',
        hasUndo: false,
        command: {
          name: 'Validate Semver Tag',
          shouldDo: () => true,
          do: () => {
            normalizeTagVersion(ctx.tag);
          },
          undo: () => {},
        },
      },
      {
        label: 'prep',
        hasUndo: true,
        command: new SyncPackageVersionCommand(version, cwd, runner),
      },
    ]);

    workflow.registerGroup('Build & Verification', [
      {
        label: 'build',
        hasUndo: false,
        command: createCommandStep('Typecheck (tsc)', 'npm', ['run', 'typecheck'], undefined, {
          runner,
          cwd,
        }),
      },
      {
        label: 'build',
        hasUndo: true,
        command: createBuildDistCommand({ runner, cwd }),
      },
      new ParallelGroupCommand(
        'Parallel Verification Suite',
        createVerificationParallelEntries({ runner, cwd }),
        '',
        3
      ),
      {
        label: 'pack',
        hasUndo: true,
        command: packCmd,
      },
    ]);

    workflow.registerGroup('npm Release', [
      {
        label: 'auth',
        hasUndo: true,
        command: {
          name: 'Configure npm Token Auth',
          shouldDo: () => !dryRun && Boolean(npmToken),
          do: () => {
            if (!npmToken) {
              throw new Error('NPM_TOKEN is required for token auth configuration');
            }
            fs.mkdirSync(path.dirname(npmrcPath), { recursive: true });
            if (fs.existsSync(npmrcPath)) {
              authState.hadPrevious = true;
              authState.previousContent = fs.readFileSync(npmrcPath, 'utf-8');
            } else {
              authState.hadPrevious = false;
              authState.previousContent = undefined;
            }
            fs.writeFileSync(npmrcPath, `//registry.npmjs.org/:_authToken=${npmToken}\n`, {
              encoding: 'utf-8',
              mode: 0o600,
            });
            authState.configured = true;
          },
          undo: () => {
            restoreNpmrc(npmrcPath, authState);
            console.log('[Rollback] Reverted temporary ~/.npmrc auth configuration');
          },
        },
      },
      {
        label: 'publish',
        hasUndo: false,
        command: {
          name: 'Publish to npm (Token + Provenance)',
          shouldDo: () => !dryRun && Boolean(npmToken),
          do: async () => {
            const tarballPath = packCmd.state.tarballPath;
            if (!tarballPath) {
              throw new Error('Missing packed tarball path from Pack Package Tarball step');
            }
            await runner({
              label: 'Publish to npm (Token + Provenance)',
              command: 'npm',
              args: ['publish', tarballPath, '--provenance', '--access', 'public', '--ignore-scripts'],
              cwd,
            });
            restoreNpmrc(npmrcPath, authState);
          },
          undo: () => {},
        },
      },
      {
        label: 'publish',
        hasUndo: false,
        command: {
          name: 'Publish to npm (OIDC Trusted Publishing)',
          shouldDo: () => !dryRun && !npmToken,
          do: async () => {
            const tarballPath = packCmd.state.tarballPath;
            if (!tarballPath) {
              throw new Error('Missing packed tarball path from Pack Package Tarball step');
            }
            await runner({
              label: 'Publish to npm (OIDC Trusted Publishing)',
              command: 'npm',
              args: ['publish', tarballPath, '--access', 'public', '--ignore-scripts'],
              cwd,
            });
          },
          undo: () => {},
        },
      },
    ]);

    return workflow;
  }
}

function parseCliArgs(argv: string[]): { tag: string; dryRun: boolean } {
  let tag = process.env.GITHUB_REF_NAME ?? '';
  let dryRun = process.env.DRY_RUN === 'true';

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--tag' && argv[i + 1]) {
      tag = argv[++i];
    }
  }

  return { tag, dryRun };
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  const { tag, dryRun } = parseCliArgs(process.argv.slice(2));
  const workflow = new PublishWorkflowBuilder().build({
    tag,
    npmToken: process.env.NODE_AUTH_TOKEN,
    dryRun,
  });
  await workflow.run();
}

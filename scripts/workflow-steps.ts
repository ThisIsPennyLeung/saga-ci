import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Command } from '../src/index.ts';
import type { GroupEntry, WorkflowContext } from '../src/index.ts';

export interface RunCommandOptions {
  label: string;
  command: string;
  args: string[];
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  silentStdout?: boolean;
}

export type CommandRunner = (options: RunCommandOptions) => Promise<string>;

/**
 * Runs a child CLI command without leaking GITHUB_STEP_SUMMARY into child processes,
 * streaming output, returning captured stdout, and rejecting with tail output on non-zero exit.
 */
export async function runChildCommand({
  label,
  command,
  args,
  cwd,
  env,
  silentStdout = false,
}: RunCommandOptions): Promise<string> {
  const childEnv: NodeJS.ProcessEnv = { ...process.env, ...env };
  delete childEnv.GITHUB_STEP_SUMMARY;

  return new Promise<string>((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: childEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
    });

    const stdoutChunks: string[] = [];
    const outputTail: string[] = [];

    const appendOutput = (chunk: Buffer, stream: NodeJS.WriteStream, captureStdout: boolean) => {
      const text = chunk.toString('utf-8');
      if (captureStdout) {
        stdoutChunks.push(text);
      }
      if (!captureStdout || !silentStdout) {
        stream.write(text);
      }
      for (const line of text.split(/\r?\n/)) {
        if (line.trim().length > 0) {
          outputTail.push(line);
          if (outputTail.length > 30) {
            outputTail.shift();
          }
        }
      }
    };

    child.stdout.on('data', (chunk: Buffer) => appendOutput(chunk, process.stdout, true));
    child.stderr.on('data', (chunk: Buffer) => appendOutput(chunk, process.stderr, false));

    child.on('error', (err) => {
      reject(new Error(`${label} failed to launch: ${err.message}`));
    });

    child.on('close', (code, signal) => {
      if (code === 0) {
        resolve(stdoutChunks.join(''));
        return;
      }
      const tailSummary = outputTail.length > 0 ? `\n${outputTail.join('\n')}` : '';
      reject(
        new Error(
          `${label} exited with ${code !== null ? `code ${code}` : `signal ${signal}`}${tailSummary}`
        )
      );
    });
  });
}

export class ShellCommand<TData = unknown> extends Command<TData, void> {
  public readonly name: string;
  private readonly command: string;
  private readonly args: string[];
  private readonly runner: CommandRunner;
  private readonly cwd?: string;
  private readonly undoAction?: (context: WorkflowContext<TData>) => Promise<void> | void;
  private readonly canUndoCheck?: (context: WorkflowContext<TData>) => Promise<boolean> | boolean;

  constructor(
    name: string,
    command: string,
    args: string[],
    undoAction?: (context: WorkflowContext<TData>) => Promise<void> | void,
    options: {
      runner?: CommandRunner;
      cwd?: string;
      shouldUndo?: (context: WorkflowContext<TData>) => Promise<boolean> | boolean;
    } = {}
  ) {
    super();
    this.name = name;
    this.command = command;
    this.args = args;
    this.runner = options.runner ?? runChildCommand;
    this.cwd = options.cwd;
    this.undoAction = undoAction;
    this.canUndoCheck = options.shouldUndo;
  }

  public takeSnapshot(_context: WorkflowContext<TData>): void {
    return undefined;
  }

  public shouldDo(_context: WorkflowContext<TData>, _snapshot: void): boolean {
    return true;
  }

  public async do(_context: WorkflowContext<TData>, _snapshot: void): Promise<void> {
    await this.runner({
      label: this.name,
      command: this.command,
      args: this.args,
      cwd: this.cwd,
    });
  }

  public shouldUndo(context: WorkflowContext<TData>, _snapshot: void): Promise<boolean> | boolean {
    if (!this.undoAction) {
      return false;
    }
    return this.canUndoCheck ? this.canUndoCheck(context) : true;
  }

  public async undo(context: WorkflowContext<TData>, _snapshot: void): Promise<void> {
    if (this.undoAction) {
      await this.undoAction(context);
    }
  }
}

export function createCommandStep<TData = unknown>(
  name: string,
  command: string,
  args: string[],
  undoAction?: (context: WorkflowContext<TData>) => Promise<void> | void,
  options: {
    runner?: CommandRunner;
    cwd?: string;
    shouldUndo?: (context: WorkflowContext<TData>) => Promise<boolean> | boolean;
  } = {}
): Command<TData, void> {
  return new ShellCommand<TData>(name, command, args, undoAction, options);
}

export function createBuildDistCommand<TData = unknown>(
  options: { runner?: CommandRunner; cwd?: string } = {}
): Command<TData, void> {
  const distPath = options.cwd ? path.join(options.cwd, 'dist') : 'dist';
  return createCommandStep<TData>(
    'Build Package (dist)',
    'npm',
    ['run', 'build'],
    () => {
      fs.rmSync(distPath, { recursive: true, force: true });
      console.log('[Rollback] Cleaned partial dist/ output');
    },
    {
      ...options,
      shouldUndo: () => fs.existsSync(distPath),
    }
  );
}

export class VerifyDistExportsCommand<TData = unknown> extends Command<TData, void> {
  public readonly name = 'Verify Dist Exports';
  private readonly runner: CommandRunner;
  private readonly cwd?: string;

  constructor(options: { runner?: CommandRunner; cwd?: string } = {}) {
    super();
    this.runner = options.runner ?? runChildCommand;
    this.cwd = options.cwd;
  }

  public takeSnapshot(_context: WorkflowContext<TData>): void {
    return undefined;
  }

  public shouldDo(_context: WorkflowContext<TData>, _snapshot: void): boolean {
    return true;
  }

  public async do(_context: WorkflowContext<TData>, _snapshot: void): Promise<void> {
    const checkScript = `
      const root = await import('saga-ci');
      const workflow = await import('saga-ci/ci-workflow');
      const command = await import('saga-ci/command');
      const group = await import('saga-ci/group-command');
      const builder = await import('saga-ci/workflow-builder');
      if (typeof root.CiWorkFlow !== 'function' || typeof root.GroupCommand !== 'function' || typeof root.Command !== 'function') {
        throw new Error('Missing expected exports on saga-ci root entrypoint');
      }
      if (typeof workflow.CiWorkFlow !== 'function' || typeof group.GroupCommand !== 'function' || typeof command.Command !== 'function') {
        throw new Error('Missing expected exports on subpath entrypoints');
      }
      void builder;
      console.log('Verified all 5 compiled ESM package exports.');
    `;

    await this.runner({
      label: this.name,
      command: process.execPath,
      args: ['--input-type=module', '-e', checkScript],
      cwd: this.cwd,
    });
  }

  public shouldUndo(_context: WorkflowContext<TData>, _snapshot: void): boolean {
    return false;
  }

  public undo(_context: WorkflowContext<TData>, _snapshot: void): void {}
}

export function createVerifyDistExportsCommand<TData = unknown>(
  options: { runner?: CommandRunner; cwd?: string } = {}
): Command<TData, void> {
  return new VerifyDistExportsCommand<TData>(options);
}

export class SmokeTestExamplesCommand<TData = unknown> extends Command<TData, void> {
  public readonly name = 'Smoke-Test Examples';
  private readonly runner: CommandRunner;
  private readonly cwd?: string;

  constructor(options: { runner?: CommandRunner; cwd?: string } = {}) {
    super();
    this.runner = options.runner ?? runChildCommand;
    this.cwd = options.cwd;
  }

  public takeSnapshot(_context: WorkflowContext<TData>): void {
    return undefined;
  }

  public shouldDo(_context: WorkflowContext<TData>, _snapshot: void): boolean {
    return true;
  }

  public async do(_context: WorkflowContext<TData>, _snapshot: void): Promise<void> {
    await this.runner({
      label: 'example:basic',
      command: 'npm',
      args: ['run', 'example:basic'],
      cwd: this.cwd,
    });
    await this.runner({
      label: 'example:rollback',
      command: 'npm',
      args: ['run', 'example:rollback'],
      cwd: this.cwd,
    });
    await this.runner({
      label: 'example:continue',
      command: 'npm',
      args: ['run', 'example:continue'],
      cwd: this.cwd,
    });
  }

  public shouldUndo(_context: WorkflowContext<TData>, _snapshot: void): boolean {
    return false;
  }

  public undo(_context: WorkflowContext<TData>, _snapshot: void): void {}
}

export function createSmokeTestExamplesCommand<TData = unknown>(
  options: { runner?: CommandRunner; cwd?: string } = {}
): Command<TData, void> {
  return new SmokeTestExamplesCommand<TData>(options);
}

export function createVerificationParallelEntries<TData = unknown>(
  options: { runner?: CommandRunner; cwd?: string } = {}
): GroupEntry<TData>[] {
  return [
    {
      command: createCommandStep<TData>('Unit Tests', 'npm', ['test'], undefined, options),
      label: 'test',
    },
    {
      command: createVerifyDistExportsCommand<TData>(options),
      label: 'exports',
    },
    {
      command: createSmokeTestExamplesCommand<TData>(options),
      label: 'examples',
    },
  ];
}

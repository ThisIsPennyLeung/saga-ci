import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { GroupEntry, ICommand } from '../src/index.ts';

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

export function createCommandStep(
  name: string,
  command: string,
  args: string[],
  undoAction?: () => Promise<void> | void,
  options: { runner?: CommandRunner; cwd?: string } = {}
): ICommand {
  const runner = options.runner ?? runChildCommand;
  return {
    name,
    shouldDo: () => true,
    do: async () => {
      await runner({ label: name, command, args, cwd: options.cwd });
    },
    undo: undoAction ?? (() => {}),
  };
}

export function createBuildDistCommand(
  options: { runner?: CommandRunner; cwd?: string } = {}
): ICommand {
  const distPath = options.cwd ? path.join(options.cwd, 'dist') : 'dist';
  return createCommandStep(
    'Build Package (dist)',
    'npm',
    ['run', 'build'],
    () => {
      fs.rmSync(distPath, { recursive: true, force: true });
      console.log('[Rollback] Cleaned partial dist/ output');
    },
    options
  );
}

export function createVerifyDistExportsCommand(
  options: { runner?: CommandRunner; cwd?: string } = {}
): ICommand {
  const runner = options.runner ?? runChildCommand;
  const checkScript = `
    const root = await import('saga-ci');
    const workflow = await import('saga-ci/ci-workflow');
    const command = await import('saga-ci/command');
    const group = await import('saga-ci/group-command');
    const builder = await import('saga-ci/workflow-builder');
    if (typeof root.CiWorkFlow !== 'function' || typeof root.GroupCommand !== 'function') {
      throw new Error('Missing expected exports on saga-ci root entrypoint');
    }
    if (typeof workflow.CiWorkFlow !== 'function' || typeof group.GroupCommand !== 'function') {
      throw new Error('Missing expected exports on subpath entrypoints');
    }
    void command;
    void builder;
    console.log('Verified all 5 compiled ESM package exports.');
  `;

  return {
    name: 'Verify Dist Exports',
    shouldDo: () => true,
    do: async () => {
      await runner({
        label: 'Verify Dist Exports',
        command: process.execPath,
        args: ['--input-type=module', '-e', checkScript],
        cwd: options.cwd,
      });
    },
    undo: () => {},
  };
}

export function createSmokeTestExamplesCommand(
  options: { runner?: CommandRunner; cwd?: string } = {}
): ICommand {
  const runner = options.runner ?? runChildCommand;
  return {
    name: 'Smoke-Test Examples',
    shouldDo: () => true,
    do: async () => {
      await runner({
        label: 'example:basic',
        command: 'npm',
        args: ['run', 'example:basic'],
        cwd: options.cwd,
      });
      await runner({
        label: 'example:rollback',
        command: 'npm',
        args: ['run', 'example:rollback'],
        cwd: options.cwd,
      });
      await runner({
        label: 'example:continue',
        command: 'npm',
        args: ['run', 'example:continue'],
        cwd: options.cwd,
      });
    },
    undo: () => {},
  };
}

export function createVerificationParallelEntries(
  options: { runner?: CommandRunner; cwd?: string } = {}
): GroupEntry[] {
  return [
    {
      command: createCommandStep('Unit Tests', 'npm', ['test'], undefined, options),
      label: 'test',
      hasUndo: false,
    },
    {
      command: createVerifyDistExportsCommand(options),
      label: 'exports',
      hasUndo: false,
    },
    {
      command: createSmokeTestExamplesCommand(options),
      label: 'examples',
      hasUndo: false,
    },
  ];
}

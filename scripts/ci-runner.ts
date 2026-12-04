import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CiWorkFlow, Command, DoStatus } from '../src/index.ts';
import type { WorkflowContext } from '../src/index.ts';
import { normalizeTagVersion } from './publish-runner.ts';
import {
  createBuildDistCommand,
  createCommandStep,
  createVerificationParallelEntries,
} from './workflow-steps.ts';

function verifyWikiDocs(): void {
  const indexHtmlPath = path.join('docs', 'index.html');
  const noJekyllPath = path.join('docs', '.nojekyll');

  if (!fs.existsSync(indexHtmlPath)) {
    throw new Error('Missing docs/index.html');
  }
  if (!fs.existsSync(noJekyllPath)) {
    throw new Error('Missing docs/.nojekyll');
  }

  const html = fs.readFileSync(indexHtmlPath, 'utf-8');
  if (html.trim().length === 0 || !html.includes('<html') || !html.includes('</html>')) {
    throw new Error('docs/index.html is empty or malformed');
  }
  console.log('Verified wiki docs (docs/index.html & docs/.nojekyll).');
}

export const STAGE_PAGES_STEP_NAME = 'Stage Pages Site (docs -> _site)';
export const CHECK_RELEASE_TAG_STEP_NAME = 'Check npm Release Tag';

export interface WorkflowOutputResult {
  deployPages: boolean;
  publishNpm: boolean;
  releaseTag: string;
}

class VerifyWikiDocsCommand extends Command<unknown, void> {
  public readonly name = 'Verify Wiki Docs';

  public takeSnapshot(_context: WorkflowContext<unknown>): void {
    return undefined;
  }

  public shouldDo(_context: WorkflowContext<unknown>, _snapshot: void): boolean {
    return true;
  }

  public do(_context: WorkflowContext<unknown>, _snapshot: void): void {
    verifyWikiDocs();
  }

  public shouldUndo(_context: WorkflowContext<unknown>, _snapshot: void): boolean {
    return false;
  }

  public undo(_context: WorkflowContext<unknown>, _snapshot: void): void {}
}

class StagePagesSiteCommand extends Command<unknown, { hadSiteBefore: boolean }> {
  public readonly name = STAGE_PAGES_STEP_NAME;

  public takeSnapshot(_context: WorkflowContext<unknown>): { hadSiteBefore: boolean } {
    return { hadSiteBefore: fs.existsSync('_site') };
  }

  public shouldDo(
    _context: WorkflowContext<unknown>,
    _snapshot: { hadSiteBefore: boolean }
  ): boolean {
    return process.env.GITHUB_REF === 'refs/heads/main';
  }

  public do(_context: WorkflowContext<unknown>, _snapshot: { hadSiteBefore: boolean }): void {
    fs.rmSync('_site', { recursive: true, force: true });
    fs.cpSync('docs', '_site', { recursive: true });
    console.log('Staged docs/ to _site/');
  }

  public shouldUndo(
    _context: WorkflowContext<unknown>,
    _snapshot: { hadSiteBefore: boolean }
  ): boolean {
    return fs.existsSync('_site');
  }

  public undo(_context: WorkflowContext<unknown>, _snapshot: { hadSiteBefore: boolean }): void {
    fs.rmSync('_site', { recursive: true, force: true });
    console.log('[Rollback] Cleaned _site/ output');
  }
}

export class CheckReleaseTagCommand extends Command<unknown, { ref: string }> {
  public readonly name = CHECK_RELEASE_TAG_STEP_NAME;
  public releaseTag?: string;

  public takeSnapshot(_context: WorkflowContext<unknown>): { ref: string } {
    this.releaseTag = undefined;
    return { ref: process.env.GITHUB_REF ?? '' };
  }

  public shouldDo(_context: WorkflowContext<unknown>, snapshot: { ref: string }): boolean {
    return snapshot.ref.startsWith('refs/tags/v');
  }

  public do(_context: WorkflowContext<unknown>, snapshot: { ref: string }): void {
    const tag = snapshot.ref.slice('refs/tags/'.length);
    normalizeTagVersion(tag);
    this.releaseTag = tag;
    console.log(`Verified release tag ${tag}; enabling downstream publish-npm job.`);
  }

  public shouldUndo(_context: WorkflowContext<unknown>, _snapshot: { ref: string }): boolean {
    return false;
  }

  public undo(_context: WorkflowContext<unknown>, _snapshot: { ref: string }): void {}
}

export function buildCiWorkflow(): CiWorkFlow {
  const workflow = new CiWorkFlow();

  workflow.register(createCommandStep('Typecheck (tsc)', 'npm', ['run', 'typecheck']));

  workflow.register(createBuildDistCommand());

  workflow.registerParallel(
    'Parallel Verification Suite',
    [
      ...createVerificationParallelEntries(),
      {
        command: new VerifyWikiDocsCommand(),
        label: 'docs',
      },
    ],
    4
  );

  workflow.register(createCommandStep('Verify npm Pack Contents', 'npm', ['pack', '--dry-run']));

  workflow.register(new StagePagesSiteCommand());

  workflow.register(new CheckReleaseTagCommand());

  return workflow;
}

export function writeDeployOutput(
  workflow: CiWorkFlow,
  outputPath: string | undefined = process.env.GITHUB_OUTPUT,
  succeeded: boolean = true
): boolean {
  const stageStep = workflow
    .getSteps()
    .find((step) => step.command.name === STAGE_PAGES_STEP_NAME);
  const shouldDeploy = succeeded && stageStep?.doStatus === DoStatus.SUCCESS;
  if (outputPath) {
    fs.appendFileSync(outputPath, `deploy_pages=${shouldDeploy ? 'true' : 'false'}\n`, 'utf-8');
  }
  return shouldDeploy;
}

export function writeWorkflowOutputs(
  workflow: CiWorkFlow,
  outputPath: string | undefined = process.env.GITHUB_OUTPUT,
  succeeded: boolean = true
): WorkflowOutputResult {
  const steps = workflow.getSteps();
  const stageStep = steps.find((step) => step.command.name === STAGE_PAGES_STEP_NAME);
  const releaseTagStep = steps.find((step) => step.command.name === CHECK_RELEASE_TAG_STEP_NAME);

  const deployPages = succeeded && stageStep?.doStatus === DoStatus.SUCCESS;
  const publishNpm = succeeded && releaseTagStep?.doStatus === DoStatus.SUCCESS;
  const releaseTag = publishNpm
    ? ((releaseTagStep?.command as { releaseTag?: string } | undefined)?.releaseTag ?? '')
    : '';

  if (outputPath) {
    fs.appendFileSync(
      outputPath,
      [
        `deploy_pages=${deployPages ? 'true' : 'false'}`,
        `publish_npm=${publishNpm ? 'true' : 'false'}`,
        `release_tag=${releaseTag}`,
      ].join('\n') + '\n',
      'utf-8'
    );
  }

  return { deployPages, publishNpm, releaseTag };
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  const workflow = buildCiWorkflow();
  try {
    await workflow.run();
    writeWorkflowOutputs(workflow, process.env.GITHUB_OUTPUT, true);
  } catch (err) {
    writeWorkflowOutputs(workflow, process.env.GITHUB_OUTPUT, false);
    throw err;
  }
}

import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CiWorkFlow } from '../src/index.ts';
import type { ICommand } from '../src/index.ts';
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

function createStagePagesSiteCommand(): ICommand {
  return {
    name: STAGE_PAGES_STEP_NAME,
    shouldDo: () => process.env.GITHUB_REF === 'refs/heads/main',
    do: () => {
      fs.rmSync('_site', { recursive: true, force: true });
      fs.cpSync('docs', '_site', { recursive: true });
      console.log('Staged docs/ to _site/');
    },
    undo: () => {
      fs.rmSync('_site', { recursive: true, force: true });
      console.log('[Rollback] Cleaned _site/ output');
    },
  };
}

export function buildCiWorkflow(): CiWorkFlow {
  const workflow = new CiWorkFlow();

  workflow.register(
    createCommandStep('Typecheck (tsc)', 'npm', ['run', 'typecheck']),
    false
  );

  workflow.register(createBuildDistCommand(), true);

  workflow.registerParallel(
    'Parallel Verification Suite',
    [
      ...createVerificationParallelEntries(),
      {
        command: {
          name: 'Verify Wiki Docs',
          shouldDo: () => true,
          do: verifyWikiDocs,
          undo: () => {},
        },
        label: 'docs',
      },
    ],
    4
  );

  workflow.register(
    createCommandStep('Verify npm Pack Contents', 'npm', ['pack', '--dry-run']),
    false
  );

  workflow.register(createStagePagesSiteCommand(), true);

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
  const shouldDeploy = succeeded && stageStep?.doStatus === 'SUCCESS';
  if (outputPath) {
    fs.appendFileSync(outputPath, `deploy_pages=${shouldDeploy ? 'true' : 'false'}\n`, 'utf-8');
  }
  return shouldDeploy;
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  const workflow = buildCiWorkflow();
  try {
    await workflow.run();
    writeDeployOutput(workflow, process.env.GITHUB_OUTPUT, true);
  } catch (err) {
    writeDeployOutput(workflow, process.env.GITHUB_OUTPUT, false);
    throw err;
  }
}

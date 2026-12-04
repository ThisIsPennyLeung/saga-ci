import * as fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import * as path from 'node:path';
import { CiWorkFlow, Command, GroupCommand } from '../src/index.ts';
import type { WorkflowContext } from '../src/index.ts';

export type WikiExampleId =
  | 'happy'
  | 'rollback'
  | 'fanout'
  | 'fanout-rollback'
  | 'continue-on-error'
  | 'rollback-fail';

export type DemoSelection = WikiExampleId | 'all';

interface DemoDefinition {
  id: WikiExampleId;
  title: string;
  description: string;
  createWorkflow: (delayMs: number) => CiWorkFlow;
}

const delay = (ms: number) =>
  ms > 0 ? new Promise<void>((resolve) => setTimeout(resolve, ms)) : Promise.resolve();

interface DemoStepSnapshot {
  hadSideEffect: boolean;
}

class DemoStepCommand extends Command<unknown, DemoStepSnapshot> {
  public readonly name: string;
  private readonly delayMs: number;
  private readonly shouldDoValue: boolean;
  private readonly reversible: boolean;
  private readonly failDo?: string;
  private readonly failUndo?: string;

  constructor(
    name: string,
    options: {
      delayMs: number;
      shouldDo?: boolean;
      reversible?: boolean;
      failDo?: string;
      failUndo?: string;
    }
  ) {
    super();
    this.name = name;
    this.delayMs = options.delayMs;
    this.shouldDoValue = options.shouldDo ?? true;
    this.reversible = options.reversible ?? true;
    this.failDo = options.failDo;
    this.failUndo = options.failUndo;
  }

  public takeSnapshot(_context: WorkflowContext<unknown>): DemoStepSnapshot {
    return { hadSideEffect: false };
  }

  public shouldDo(_context: WorkflowContext<unknown>, _snapshot: DemoStepSnapshot): boolean {
    return this.shouldDoValue;
  }

  public async do(
    _context: WorkflowContext<unknown>,
    snapshot: DemoStepSnapshot
  ): Promise<void> {
    await delay(this.delayMs);
    if (this.failDo) {
      throw new Error(this.failDo);
    }
    snapshot.hadSideEffect = true;
    console.log(`[Do] Completed: ${this.name}`);
  }

  public shouldUndo(
    _context: WorkflowContext<unknown>,
    snapshot: DemoStepSnapshot
  ): boolean {
    return this.reversible && snapshot.hadSideEffect;
  }

  public async undo(
    _context: WorkflowContext<unknown>,
    _snapshot: DemoStepSnapshot
  ): Promise<void> {
    await delay(Math.max(20, Math.floor(this.delayMs / 2)));
    if (this.failUndo) {
      throw new Error(this.failUndo);
    }
    console.log(`[Undo] Reverted: ${this.name}`);
  }
}

function makeStep(
  name: string,
  options: {
    delayMs: number;
    shouldDo?: boolean;
    reversible?: boolean;
    failDo?: string;
    failUndo?: string;
  }
): DemoStepCommand {
  return new DemoStepCommand(name, options);
}

export const WIKI_DEMOS: Record<WikiExampleId, DemoDefinition> = {
  happy: {
    id: 'happy',
    title: '1. Happy Example',
    description: 'Sequential steps with shouldDo() skipping and non-reversible steps completing cleanly.',
    createWorkflow: (delayMs) => {
      const workflow = new CiWorkFlow();
      workflow.register(makeStep('Preflight Environment Check', { delayMs, reversible: false }));
      workflow.register(makeStep('Warm Dependency Cache', { delayMs, shouldDo: false }));
      workflow.register(makeStep('Build Service Bundle', { delayMs }));
      workflow.register(makeStep('Promote Release v1.4.0', { delayMs }));
      return workflow;
    },
  },
  rollback: {
    id: 'rollback',
    title: '2. Rollback Example',
    description: 'Sequential failure at Step 4 triggers reverse-order shouldUndo()/undo() for completed Steps 3 and 2.',
    createWorkflow: (delayMs) => {
      const workflow = new CiWorkFlow();
      workflow.register(makeStep('Preflight Check', { delayMs, reversible: false }));
      workflow.register(makeStep('Enable Maintenance Shield', { delayMs }));
      workflow.register(makeStep('Provision Preview Environment', { delayMs }));
      workflow.register(
        makeStep('Run Smoke Tests', {
          delayMs,
          reversible: false,
          failDo: 'Healthcheck returned HTTP 503',
        })
      );
      return workflow;
    },
  },
  fanout: {
    id: 'fanout',
    title: '3. Fan-out Example',
    description: 'Concurrent 1 -> (2.1->2.2, 2.1->2.2) -> 3 fork waiting for both branches before Step 3.',
    createWorkflow: (delayMs) => {
      const workflow = new CiWorkFlow();
      workflow.register(makeStep('Enable Maintenance Shield', { delayMs }));

      const authChain = new GroupCommand('auth-chain', [
        { command: makeStep('Provision Database', { delayMs }), label: 'auth', subStep: '2.1' },
        { command: makeStep('Run Migrations', { delayMs }), label: 'auth', subStep: '2.2' },
      ]);

      const billingChain = new GroupCommand('billing-chain', [
        { command: makeStep('Provision Database', { delayMs }), label: 'billing', subStep: '2.1' },
        { command: makeStep('Run Migrations', { delayMs }), label: 'billing', subStep: '2.2' },
      ]);

      workflow.registerParallel('Microservice Rollout Fork', [authChain, billingChain]);
      workflow.register(makeStep('Switch Traffic & Finalize', { delayMs }));
      return workflow;
    },
  },
  'fanout-rollback': {
    id: 'fanout-rollback',
    title: '4. Fan-out Rollback Example',
    description: 'Step 3 failure after parallel fork triggers reverse-order rollback of both branches + Step 1.',
    createWorkflow: (delayMs) => {
      const workflow = new CiWorkFlow();
      workflow.register(makeStep('Enable Maintenance Shield', { delayMs }));

      const authChain = new GroupCommand('auth-chain', [
        { command: makeStep('Provision Database', { delayMs }), label: 'auth', subStep: '2.1' },
        { command: makeStep('Run Migrations', { delayMs }), label: 'auth', subStep: '2.2' },
      ]);

      const billingChain = new GroupCommand('billing-chain', [
        { command: makeStep('Provision Database', { delayMs }), label: 'billing', subStep: '2.1' },
        { command: makeStep('Run Migrations', { delayMs }), label: 'billing', subStep: '2.2' },
      ]);

      workflow.registerParallel('Microservice Rollout Fork', [authChain, billingChain]);
      workflow.register(
        makeStep('Switch Traffic & Finalize', {
          delayMs,
          reversible: false,
          failDo: 'Traffic switch health probe failed (503)',
        })
      );
      return workflow;
    },
  },
  'continue-on-error': {
    id: 'continue-on-error',
    title: "5. Don't Roll Back on Fail Example",
    description: 'continueOnError: true runs every remaining step forward without triggering rollback.',
    createWorkflow: (delayMs) => {
      const workflow = new CiWorkFlow({ continueOnError: true });
      workflow.register(makeStep('Drain Traffic from Edge', { delayMs, reversible: false }));
      workflow.register(
        makeStep('Delete Preview Container', {
          delayMs,
          failDo: 'Preview container already terminated (404)',
        })
      );
      workflow.register(makeStep('Delete Preview DNS Record', { delayMs }));
      workflow.register(makeStep('Purge Edge Cache', { delayMs, reversible: false }));
      return workflow;
    },
  },
  'rollback-fail': {
    id: 'rollback-fail',
    title: '6. Rollback Fail Example',
    description: 'Best-effort compensation continues rolling back earlier steps even when an undo() fails.',
    createWorkflow: (delayMs) => {
      const workflow = new CiWorkFlow();
      workflow.register(makeStep('Allocate Static IP', { delayMs }));
      workflow.register(
        makeStep('Create Cloud Database', {
          delayMs,
          failUndo: 'Drop database refused (active lease)',
        })
      );
      workflow.register(
        makeStep('Deploy Edge Worker', {
          delayMs,
          reversible: false,
          failDo: 'Worker bundle exceeded size limit',
        })
      );
      return workflow;
    },
  },
};

const ALL_ORDER: WikiExampleId[] = [
  'happy',
  'rollback',
  'fanout',
  'fanout-rollback',
  'continue-on-error',
  'rollback-fail',
];

function parseArgs(argv: string[]): {
  example: DemoSelection;
  failOnError: boolean;
  delayMs: number;
} {
  let example: DemoSelection = 'all';
  let failOnError = false;
  let delayMs = 200;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--example' && argv[i + 1]) {
      const val = argv[++i] as DemoSelection;
      if (val !== 'all' && !(val in WIKI_DEMOS)) {
        throw new Error(`Unknown --example "${val}". Expected "all" or one of: ${ALL_ORDER.join(', ')}`);
      }
      example = val;
    } else if (arg === '--fail-on-error' && argv[i + 1]) {
      failOnError = argv[++i] === 'true';
    } else if (arg === '--delay-ms' && argv[i + 1]) {
      const parsed = Number(argv[++i]);
      if (!Number.isFinite(parsed) || parsed < 0) {
        throw new Error(`Invalid --delay-ms value`);
      }
      delayMs = parsed;
    }
  }

  return { example, failOnError, delayMs };
}

export async function runDemoSelection(
  example: DemoSelection,
  options: { failOnError?: boolean; delayMs?: number } = {}
): Promise<void> {
  const failOnError = options.failOnError ?? false;
  const delayMs = options.delayMs ?? 200;

  if (example !== 'all') {
    const demo = WIKI_DEMOS[example];
    console.log(`\n=== Running ${demo.title} ===\n${demo.description}\n`);
    const workflow = demo.createWorkflow(delayMs);
    let caught: Error | undefined;
    try {
      await workflow.run();
    } catch (err) {
      caught = err instanceof Error ? err : new Error(String(err));
      console.error(`[Demo] Captured expected scenario error: ${caught.message}`);
    }
    if (caught && failOnError) {
      throw caught;
    }
    return;
  }

  // Isolate GITHUB_STEP_SUMMARY while running all 6 scenarios sequentially so
  // CiWorkFlow.writeStepSummary() does not overwrite earlier tables.
  const targetSummaryPath = process.env.GITHUB_STEP_SUMMARY;
  delete process.env.GITHUB_STEP_SUMMARY;

  const sections: string[] = [
    '# `[Demo] After: Single-Job saga-ci` — All 6 Wiki Scenarios\n',
    'All six documentation wiki scenarios executed in a **single GitHub Actions job**.\n',
  ];
  const errors: Error[] = [];

  try {
    for (const id of ALL_ORDER) {
      const demo = WIKI_DEMOS[id];
      console.log(`\n=== Running ${demo.title} ===\n${demo.description}\n`);
      const workflow = demo.createWorkflow(delayMs);
      let caught: Error | undefined;
      try {
        await workflow.run();
      } catch (err) {
        caught = err instanceof Error ? err : new Error(String(err));
        errors.push(new Error(`${demo.id}: ${caught.message}`));
        console.error(`[Demo] Captured expected scenario error (${demo.id}): ${caught.message}`);
      }

      const outcomeBadge = caught ? `Expected Error Triggered: \`${caught.message}\`` : 'Completed Cleanly';
      sections.push(`## ${demo.title}\n`);
      sections.push(`${demo.description} (**Outcome:** ${outcomeBadge})\n`);
      sections.push(workflow.renderMarkdownTable());
      sections.push('---\n');
    }
  } finally {
    if (targetSummaryPath) {
      process.env.GITHUB_STEP_SUMMARY = targetSummaryPath;
      fs.writeFileSync(targetSummaryPath, sections.join('\n'), 'utf-8');
    }
  }

  if (errors.length > 0 && failOnError) {
    throw new Error(
      `Demo scenarios triggered ${errors.length} intentional error(s): ${errors.map((e) => e.message).join(' | ')}`
    );
  }
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  const parsed = parseArgs(process.argv.slice(2));
  await runDemoSelection(parsed.example, {
    failOnError: parsed.failOnError,
    delayMs: parsed.delayMs,
  });
}

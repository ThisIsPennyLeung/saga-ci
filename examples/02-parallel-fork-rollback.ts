import { CiWorkFlow, Command, GroupCommand } from '../src/index.ts';
import type { WorkflowContext } from '../src/index.ts';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

class SimulatedStepCommand extends Command<unknown, { applied: boolean }> {
  public readonly name: string;
  private readonly delayMs?: number;
  private readonly failWith?: string;

  constructor(name: string, options: { delayMs?: number; failWith?: string } = {}) {
    super();
    this.name = name;
    this.delayMs = options.delayMs;
    this.failWith = options.failWith;
  }

  public takeSnapshot(_context: WorkflowContext<unknown>): { applied: boolean } {
    return { applied: false };
  }

  public shouldDo(_context: WorkflowContext<unknown>, _snapshot: { applied: boolean }): boolean {
    return true;
  }

  public async do(
    _context: WorkflowContext<unknown>,
    snapshot: { applied: boolean }
  ): Promise<void> {
    if (this.delayMs) await delay(this.delayMs);
    snapshot.applied = true;
    if (this.failWith) {
      throw new Error(this.failWith);
    }
  }

  public shouldUndo(_context: WorkflowContext<unknown>, snapshot: { applied: boolean }): boolean {
    return snapshot.applied;
  }

  public async undo(
    _context: WorkflowContext<unknown>,
    _snapshot: { applied: boolean }
  ): Promise<void> {
    await delay(15);
    console.log(`[Rollback] Compensated "${this.name}"`);
  }
}

function step(name: string, options: { delayMs?: number; failWith?: string } = {}): Command {
  return new SimulatedStepCommand(name, options);
}

const workflow = new CiWorkFlow();

// Step 1: Reversible maintenance shield
workflow.register(step('Enable Maintenance Shield', { delayMs: 20 }));

// Step 2: Parallel fork with nested sequential chains per module
const authChain = new GroupCommand('auth-chain', [
  { command: step('Provision Database', { delayMs: 25 }), label: 'auth', subStep: '2.1' },
  { command: step('Run Migrations', { delayMs: 20 }), label: 'auth', subStep: '2.2' },
]);

const billingChain = new GroupCommand('billing-chain', [
  { command: step('Provision Database', { delayMs: 30 }), label: 'billing', subStep: '2.1' },
  {
    command: step('Run Migrations', {
      delayMs: 35,
      failWith: 'Migration 004_ledger_idx timed out on lock',
    }),
    label: 'billing',
    subStep: '2.2',
  },
]);

workflow.registerParallel('Microservice Rollout Fork', [authChain, billingChain]);

try {
  await workflow.run();
} catch (err) {
  console.error('\n=== Caught Expected Rollback Error ===');
  console.error(err instanceof Error ? err.message : String(err));
  console.log('\n=== Final Markdown Report ===\n');
  console.log(workflow.renderMarkdownTable());
}

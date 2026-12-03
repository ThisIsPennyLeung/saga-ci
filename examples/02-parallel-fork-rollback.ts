import { CiWorkFlow, GroupCommand } from '../src/index.ts';
import type { ICommand } from '../src/index.ts';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function step(name: string, options: { delayMs?: number; failWith?: string } = {}): ICommand {
  return {
    name,
    shouldDo: () => true,
    do: async () => {
      if (options.delayMs) await delay(options.delayMs);
      if (options.failWith) {
        throw new Error(options.failWith);
      }
    },
    undo: async () => {
      await delay(15);
      console.log(`[Rollback] Compensated "${name}"`);
    },
  };
}

const workflow = new CiWorkFlow();

// Step 1: Reversible maintenance shield
workflow.register(step('Enable Maintenance Shield', { delayMs: 20 }), true);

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

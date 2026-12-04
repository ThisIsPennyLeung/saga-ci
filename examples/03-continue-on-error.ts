import { CiWorkFlow, Command } from '../src/index.ts';
import type { WorkflowContext } from '../src/index.ts';

class ActionCommand extends Command<unknown, void> {
  public readonly name: string;
  private readonly action: () => Promise<void> | void;

  constructor(name: string, action: () => Promise<void> | void) {
    super();
    this.name = name;
    this.action = action;
  }

  public takeSnapshot(_context: WorkflowContext<unknown>): void {
    return undefined;
  }

  public shouldDo(_context: WorkflowContext<unknown>, _snapshot: void): boolean {
    return true;
  }

  public async do(_context: WorkflowContext<unknown>, _snapshot: void): Promise<void> {
    await this.action();
  }

  public shouldUndo(_context: WorkflowContext<unknown>, _snapshot: void): boolean {
    return false;
  }

  public undo(_context: WorkflowContext<unknown>, _snapshot: void): void {}
}

// continueOnError: true runs every step and skips compensating rollback —
// ideal for teardown/cleanup or diagnostic audit workflows.
const teardown = new CiWorkFlow({ continueOnError: true });

teardown.register(
  new ActionCommand('Drain Traffic from Edge', () => {
    console.log('Edge traffic drained');
  })
);

teardown.registerGroup('Teardown Resources', [
  new ActionCommand('Delete Preview Container', () => {
    throw new Error('Preview container already terminated (404)');
  }),
  new ActionCommand('Delete Preview DNS Record', () => {
    console.log('Preview DNS record removed');
  }),
]);

try {
  await teardown.run();
} catch (err) {
  console.error('\n=== Composite Teardown Failure ===');
  console.error(err instanceof Error ? err.message : String(err));
  console.log('\n=== Final Markdown Report ===\n');
  console.log(teardown.renderMarkdownTable());
}

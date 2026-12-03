import { CiWorkFlow } from '../src/index.ts';

// continueOnError: true runs every step and skips compensating rollback —
// ideal for teardown/cleanup or diagnostic audit workflows.
const teardown = new CiWorkFlow({ continueOnError: true });

teardown.register(
  {
    name: 'Drain Traffic from Edge',
    shouldDo: () => true,
    do: async () => {
      console.log('Edge traffic drained');
    },
    undo: () => {},
  },
  false
);

teardown.registerGroup('Teardown Resources', [
  {
    command: {
      name: 'Delete Preview Container',
      shouldDo: () => true,
      do: async () => {
        throw new Error('Preview container already terminated (404)');
      },
      undo: () => {},
    },
    hasUndo: false,
  },
  {
    command: {
      name: 'Delete Preview DNS Record',
      shouldDo: () => true,
      do: async () => {
        console.log('Preview DNS record removed');
      },
      undo: () => {},
    },
    hasUndo: false,
  },
]);

try {
  await teardown.run();
} catch (err) {
  console.error('\n=== Composite Teardown Failure ===');
  console.error(err instanceof Error ? err.message : String(err));
  console.log('\n=== Final Markdown Report ===\n');
  console.log(teardown.renderMarkdownTable());
}

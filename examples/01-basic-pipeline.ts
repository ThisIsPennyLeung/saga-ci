import { CiWorkFlow } from '../src/index.ts';
import type { ICommand, IWorkflowBuilder } from '../src/index.ts';

interface AppReleaseContext {
  version: string;
  cacheWarm: boolean;
  services: string[];
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

class BuildServiceCommand implements ICommand<{ service: string; version: string }, { imageTag?: string }> {
  public readonly name: string;
  public readonly parameters: { service: string; version: string };
  public state: { imageTag?: string } = {};

  constructor(service: string, version: string) {
    this.name = `Build & Push ${service}`;
    this.parameters = { service, version };
  }

  public shouldDo(): boolean {
    return true;
  }

  public async do(): Promise<void> {
    await delay(40);
    this.state.imageTag = `ghcr.io/example/${this.parameters.service}:${this.parameters.version}`;
    console.log(`Built ${this.state.imageTag}`);
  }

  public async undo(): Promise<void> {
    if (this.state.imageTag) {
      console.log(`Deleting staging tag ${this.state.imageTag}`);
    }
  }
}

class ReleaseWorkflowBuilder implements IWorkflowBuilder<AppReleaseContext> {
  public build(ctx: AppReleaseContext): CiWorkFlow {
    const workflow = new CiWorkFlow();

    // Step 1: Read-only preflight check (hasUndo: false -> Undo = N/A)
    workflow.register(
      {
        name: 'Preflight Environment Check',
        shouldDo: () => true,
        do: async () => {
          await delay(20);
        },
        undo: () => {},
      },
      false
    );

    // Step 2: Conditional step skipped when cacheWarm is true
    workflow.register(
      {
        name: 'Warm Dependency Cache',
        shouldDo: () => !ctx.cacheWarm,
        do: async () => {
          await delay(25);
        },
        undo: () => {},
      },
      false
    );

    // Step 3: Parallel build group with bounded concurrency (max 2 at a time)
    workflow.registerParallel(
      'Build Service Containers',
      ctx.services.map((service) => ({
        command: new BuildServiceCommand(service, ctx.version),
        label: service,
      })),
      2
    );

    // Step 4: Final release promotion
    workflow.register({
      name: `Promote Release ${ctx.version}`,
      shouldDo: () => true,
      do: async () => {
        await delay(25);
      },
      undo: async () => {
        console.log(`Demoting release ${ctx.version}`);
      },
    });

    return workflow;
  }
}

const workflow = new ReleaseWorkflowBuilder().build({
  version: 'v1.4.0',
  cacheWarm: true,
  services: ['api-gateway', 'auth-service', 'worker'],
});

await workflow.run();
console.log('\n=== Final Summary Markdown ===\n');
console.log(workflow.renderMarkdownTable());

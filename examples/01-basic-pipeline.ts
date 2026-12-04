import { CiWorkFlow, Command } from '../src/index.ts';
import type { IWorkflowBuilder, WorkflowContext } from '../src/index.ts';

interface AppReleaseData {
  version: string;
  cacheWarm: boolean;
  services: string[];
  builtImages: Record<string, string>;
  promoted: boolean;
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

class PreflightCheckCommand extends Command<AppReleaseData, void> {
  public readonly name = 'Preflight Environment Check';

  public takeSnapshot(_context: WorkflowContext<AppReleaseData>): void {
    return undefined;
  }

  public shouldDo(_context: WorkflowContext<AppReleaseData>, _snapshot: void): boolean {
    return true;
  }

  public async do(_context: WorkflowContext<AppReleaseData>, _snapshot: void): Promise<void> {
    await delay(20);
  }

  public shouldUndo(_context: WorkflowContext<AppReleaseData>, _snapshot: void): boolean {
    return false;
  }

  public undo(_context: WorkflowContext<AppReleaseData>, _snapshot: void): void {}
}

class WarmDependencyCacheCommand extends Command<AppReleaseData, { cacheWarm: boolean }> {
  public readonly name = 'Warm Dependency Cache';

  public takeSnapshot(context: WorkflowContext<AppReleaseData>): { cacheWarm: boolean } {
    return { cacheWarm: context.data.cacheWarm };
  }

  public shouldDo(
    _context: WorkflowContext<AppReleaseData>,
    snapshot: { cacheWarm: boolean }
  ): boolean {
    return !snapshot.cacheWarm;
  }

  public async do(
    context: WorkflowContext<AppReleaseData>,
    _snapshot: { cacheWarm: boolean }
  ): Promise<void> {
    await delay(25);
    context.data.cacheWarm = true;
  }

  public shouldUndo(
    context: WorkflowContext<AppReleaseData>,
    snapshot: { cacheWarm: boolean }
  ): boolean {
    return context.data.cacheWarm !== snapshot.cacheWarm;
  }

  public undo(
    context: WorkflowContext<AppReleaseData>,
    snapshot: { cacheWarm: boolean }
  ): void {
    context.data.cacheWarm = snapshot.cacheWarm;
  }
}

class BuildServiceCommand extends Command<AppReleaseData, { previousTag?: string }> {
  public readonly name: string;
  public readonly service: string;

  constructor(service: string) {
    super();
    this.service = service;
    this.name = `Build & Push ${service}`;
  }

  public takeSnapshot(context: WorkflowContext<AppReleaseData>): { previousTag?: string } {
    return { previousTag: context.data.builtImages[this.service] };
  }

  public shouldDo(
    _context: WorkflowContext<AppReleaseData>,
    _snapshot: { previousTag?: string }
  ): boolean {
    return true;
  }

  public async do(
    context: WorkflowContext<AppReleaseData>,
    _snapshot: { previousTag?: string }
  ): Promise<void> {
    await delay(40);
    const imageTag = `ghcr.io/example/${this.service}:${context.data.version}`;
    context.data.builtImages[this.service] = imageTag;
    console.log(`Built ${imageTag}`);
  }

  public shouldUndo(
    context: WorkflowContext<AppReleaseData>,
    snapshot: { previousTag?: string }
  ): boolean {
    return context.data.builtImages[this.service] !== snapshot.previousTag;
  }

  public async undo(
    context: WorkflowContext<AppReleaseData>,
    snapshot: { previousTag?: string }
  ): Promise<void> {
    const builtTag = context.data.builtImages[this.service];
    if (builtTag) {
      console.log(`Deleting staging tag ${builtTag}`);
    }
    if (snapshot.previousTag === undefined) {
      delete context.data.builtImages[this.service];
    } else {
      context.data.builtImages[this.service] = snapshot.previousTag;
    }
  }
}

class PromoteReleaseCommand extends Command<AppReleaseData, { wasPromoted: boolean }> {
  public readonly name: string;

  constructor(version: string) {
    super();
    this.name = `Promote Release ${version}`;
  }

  public takeSnapshot(context: WorkflowContext<AppReleaseData>): { wasPromoted: boolean } {
    return { wasPromoted: context.data.promoted };
  }

  public shouldDo(
    _context: WorkflowContext<AppReleaseData>,
    snapshot: { wasPromoted: boolean }
  ): boolean {
    return !snapshot.wasPromoted;
  }

  public async do(
    context: WorkflowContext<AppReleaseData>,
    _snapshot: { wasPromoted: boolean }
  ): Promise<void> {
    await delay(25);
    context.data.promoted = true;
  }

  public shouldUndo(
    context: WorkflowContext<AppReleaseData>,
    snapshot: { wasPromoted: boolean }
  ): boolean {
    return context.data.promoted !== snapshot.wasPromoted;
  }

  public async undo(
    context: WorkflowContext<AppReleaseData>,
    snapshot: { wasPromoted: boolean }
  ): Promise<void> {
    context.data.promoted = snapshot.wasPromoted;
    console.log(`Demoting release ${context.data.version}`);
  }
}

class ReleaseWorkflowBuilder implements IWorkflowBuilder<AppReleaseData> {
  public build(data: AppReleaseData): CiWorkFlow<AppReleaseData> {
    const workflow = new CiWorkFlow<AppReleaseData>({ data });

    // Step 1: Read-only preflight check (shouldUndo returns false)
    workflow.register(new PreflightCheckCommand());

    // Step 2: Conditional step skipped when cacheWarm is true
    workflow.register(new WarmDependencyCacheCommand());

    // Step 3: Parallel build group with bounded concurrency (max 2 at a time)
    workflow.registerParallel(
      'Build Service Containers',
      data.services.map((service) => ({
        command: new BuildServiceCommand(service),
        label: service,
      })),
      2
    );

    // Step 4: Final release promotion
    workflow.register(new PromoteReleaseCommand(data.version));

    return workflow;
  }
}

const workflow = new ReleaseWorkflowBuilder().build({
  version: 'v1.4.0',
  cacheWarm: true,
  services: ['api-gateway', 'auth-service', 'worker'],
  builtImages: {},
  promoted: false,
});

await workflow.run();
console.log('\n=== Final Summary Markdown ===\n');
console.log(workflow.renderMarkdownTable());

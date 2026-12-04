import * as fs from 'node:fs';
import { Command, DoStatus, UndoStatus } from './ICommand.ts';
import type {
  GroupEntry,
  ScopedWorkflowView,
  StepRecord,
  StepView,
  WorkflowContext,
} from './ICommand.ts';
import { GroupCommand } from './GroupCommand.ts';
import type { GroupItem } from './GroupCommand.ts';

/**
 * One rendered leaf of the workflow: a plain step or a leaf item of a (possibly nested) group.
 */
interface FlatLeaf<TData = unknown> {
  step: string;
  name: string;
  status: StepRecord<TData> | GroupItem<TData>;
}

/**
 * Context inherited from the enclosing group items while flattening nested groups.
 */
interface FlattenScope {
  /** Positional step of the enclosing group item; undefined at the top level. */
  parentStep?: string;
  /** Nearest ancestor module label. */
  label?: string;
  /** Nearest ancestor explicit display step. */
  displayStep?: string;
}

export interface CiWorkFlowOptions<TData = unknown> {
  continueOnError?: boolean;
  data?: TData;
}

export class CiWorkFlow<TData = unknown> {
  public readonly continueOnError: boolean;
  private readonly initialData?: TData;
  private steps: StepRecord<TData>[] = [];
  private currentPosition: number = -1;

  constructor(options?: CiWorkFlowOptions<TData>) {
    this.continueOnError = options?.continueOnError ?? false;
    this.initialData = options?.data;
  }

  /**
   * Registers a Command subclass instance in the workflow sequence.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- heterogeneous snapshots across steps
  public register(command: Command<TData, any>): this {
    if (!(command instanceof Command)) {
      throw new TypeError('Registered step must be an instance of Command');
    }
    this.steps.push({
      stepNumber: this.steps.length + 1,
      command,
      doStatus: DoStatus.PENDING,
      undoStatus: UndoStatus.NONE,
      hasSnapshot: false,
    });
    return this;
  }

  /**
   * Registers a grouped execution subflow (sequential by default, or parallel if parallel=true).
   */
  public registerGroup(
    groupName: string,
    commands: GroupEntry<TData>[],
    parallel: boolean = false,
    maxConcurrency?: number,
    continueOnError?: boolean
  ): this {
    const nextStepNum = this.steps.length + 1;
    const groupCmd = new GroupCommand<TData>(
      groupName,
      commands,
      nextStepNum,
      parallel,
      maxConcurrency,
      continueOnError ?? this.continueOnError
    );
    groupCmd.onStepChange = () => this.print();

    this.steps.push({
      stepNumber: nextStepNum,
      command: groupCmd,
      doStatus: DoStatus.PENDING,
      undoStatus: UndoStatus.NONE,
      hasSnapshot: false,
    });
    return this;
  }

  /**
   * Registers a parallel execution group in the workflow sequence (alias for registerGroup with parallel=true).
   */
  public registerParallel(
    groupName: string,
    commands: GroupEntry<TData>[],
    maxConcurrency?: number,
    continueOnError?: boolean
  ): this {
    return this.registerGroup(groupName, commands, true, maxConcurrency, continueOnError);
  }

  public getSteps(): ReadonlyArray<StepRecord<TData>> {
    return this.steps;
  }

  public getCurrentPosition(): number {
    return this.currentPosition;
  }

  /**
   * Flattens every workflow step into renderable leaves. Plain steps become one leaf each.
   * A top-level group contributes its items; nested group items (branch chains) contribute
   * their children recursively, and only an empty group container is rendered as its own leaf.
   */
  private collectLeaves(): FlatLeaf<TData>[] {
    const leaves: FlatLeaf<TData>[] = [];

    for (const step of this.steps) {
      if (step.command instanceof GroupCommand) {
        this.flattenGroupItems(step.command.items, {}, leaves);
      } else {
        leaves.push({
          step: String(step.stepNumber),
          name: step.command.name,
          status: step,
        });
      }
    }

    return leaves;
  }

  /**
   * Recursively appends leaves for group items.
   *
   * Step number of a leaf, in priority order:
   *   1. its own explicit displaySubStep,
   *   2. the displaySubStep of the nearest ancestor that has one,
   *   3. the positional number: `<parent positional step>.<index+1>` for nested children.
   *
   * A label is prefixed to the name as `[label] name`; an item without its own label
   * inherits the nearest ancestor label.
   */
  private flattenGroupItems(
    items: ReadonlyArray<GroupItem<TData>>,
    scope: FlattenScope,
    out: FlatLeaf<TData>[]
  ): void {
    items.forEach((item, idx) => {
      const positionalStep = scope.parentStep === undefined ? item.subStep : `${scope.parentStep}.${idx + 1}`;
      const label = item.label ?? scope.label;
      const displayStep = item.displaySubStep ?? scope.displayStep;

      if (item.command instanceof GroupCommand && item.command.items.length > 0) {
        this.flattenGroupItems(
          item.command.items,
          { parentStep: positionalStep, label, displayStep },
          out
        );
        return;
      }

      out.push({
        step: displayStep ?? positionalStep,
        name: label ? `[${label}] ${item.command.name}` : item.command.name,
        status: item,
      });
    });
  }

  private buildWorkflowContext(
    step: StepRecord<TData>,
    state: { data: TData; isRollingBack: boolean; failure?: Error }
  ): WorkflowContext<TData> {
    const self = this;

    const workflowView: ScopedWorkflowView = {
      get currentStep(): StepView {
        return Object.freeze({
          step: String(step.stepNumber),
          name: step.command.name,
          doStatus: step.doStatus,
          undoStatus: step.undoStatus,
          ...(step.error ? { error: step.error } : {}),
        });
      },
      get steps(): ReadonlyArray<StepView> {
        return self.collectLeaves().map((leaf) =>
          Object.freeze({
            step: leaf.step,
            name: leaf.name,
            doStatus: leaf.status.doStatus,
            undoStatus: leaf.status.undoStatus,
            ...(leaf.status.error ? { error: leaf.status.error } : {}),
          })
        );
      },
      get currentPosition(): number {
        return self.currentPosition;
      },
      get continueOnError(): boolean {
        return self.continueOnError;
      },
      get isRollingBack(): boolean {
        return state.isRollingBack;
      },
      get failure(): Error | undefined {
        return state.failure;
      },
    };

    return {
      get data(): TData {
        return state.data;
      },
      set data(value: TData) {
        state.data = value;
      },
      workflow: workflowView,
    };
  }

  /**
   * Renders the execution matrix as a space-padded GitHub Flavored Markdown table.
   * Both stdout logging and GITHUB_STEP_SUMMARY share this exact aligned output.
   */
  public renderMarkdownTable(): string {
    interface FlatRow {
      step: string;
      name: string;
      doStatus: string;
      undoStatus: string;
    }

    const rows: FlatRow[] = this.collectLeaves().map((leaf) => ({
      step: leaf.step,
      name: leaf.name,
      doStatus: leaf.status.doStatus,
      undoStatus: leaf.status.undoStatus,
    }));

    // Calculate column widths with minimum baseline padding
    let maxStep = 4; // 'Step'
    let maxName = 4; // 'Name'
    let maxDo = 2;   // 'Do'
    let maxUndo = 4; // 'Undo'

    for (const row of rows) {
      if (row.step.length > maxStep) maxStep = row.step.length;
      if (row.name.length > maxName) maxName = row.name.length;
      if (row.doStatus.length > maxDo) maxDo = row.doStatus.length;
      if (row.undoStatus.length > maxUndo) maxUndo = row.undoStatus.length;
    }

    // Generous minimums for clean display
    maxStep = Math.max(maxStep, 4);
    maxName = Math.max(maxName, 39);
    maxDo = Math.max(maxDo, 7);
    maxUndo = Math.max(maxUndo, 8);

    const lines: string[] = [];
    lines.push('### Deployment Workflow Status Table\n');

    // Header & divider
    lines.push(
      `| ${'Step'.padEnd(maxStep)} | ${'Name'.padEnd(maxName)} | ${'Do'.padEnd(maxDo)} | ${'Undo'.padEnd(maxUndo)} |`
    );
    lines.push(
      `| :${'-'.repeat(maxStep - 1)} | :${'-'.repeat(maxName - 1)} | :${'-'.repeat(maxDo - 1)} | :${'-'.repeat(maxUndo - 1)} |`
    );

    // Rows
    for (const row of rows) {
      lines.push(
        `| ${row.step.padEnd(maxStep)} | ${row.name.padEnd(maxName)} | ${row.doStatus.padEnd(maxDo)} | ${row.undoStatus.padEnd(maxUndo)} |`
      );
    }
    lines.push('');

    // Append error details if any failures exist
    const errorBlock = this.renderErrorsMarkdown();
    if (errorBlock) {
      lines.push(errorBlock);
    }

    return lines.join('\n');
  }

  /**
   * Formats failure callouts and stack traces for GITHUB_STEP_SUMMARY when errors occur.
   */
  public renderErrorsMarkdown(): string {
    const errorEntries: Array<{ step: string; name: string; phase: 'Execution' | 'Rollback'; error: Error }> = [];

    for (const leaf of this.collectLeaves()) {
      if (leaf.status.error) {
        const phase = leaf.status.undoStatus === UndoStatus.FAILED ? 'Rollback' : 'Execution';
        errorEntries.push({
          step: leaf.step,
          name: leaf.name,
          phase,
          error: leaf.status.error,
        });
      }
    }

    if (errorEntries.length === 0) {
      return '';
    }

    const lines: string[] = [];
    lines.push('### ❌ Deployment Failure Details\n');

    for (const entry of errorEntries) {
      lines.push(`> [!CAUTION]`);
      lines.push(`> **Step ${entry.step} (${entry.name}) - ${entry.phase} Failed**`);
      lines.push(`>`);
      lines.push(`> \`\`\`text`);
      const msg = entry.error.stack || entry.error.message || String(entry.error);
      for (const line of msg.split('\n')) {
        lines.push(`> ${line}`);
      }
      lines.push(`> \`\`\`\n`);
    }

    return lines.join('\n');
  }

  /**
   * Appends / updates the Markdown execution table and failure details in $GITHUB_STEP_SUMMARY.
   */
  public writeStepSummary(): void {
    const summaryPath = process.env.GITHUB_STEP_SUMMARY;
    if (!summaryPath) {
      return;
    }
    try {
      fs.writeFileSync(summaryPath, this.renderMarkdownTable(), 'utf-8');
    } catch (err) {
      console.error('[CiWorkFlow] Warning: Failed to write to GITHUB_STEP_SUMMARY:', err);
    }
  }

  /**
   * Formats and prints the status table to stdout via console.log(renderMarkdownTable())
   * and synchronizes to GITHUB_STEP_SUMMARY.
   */
  public print(): void {
    const table = this.renderMarkdownTable();
    console.log(table);
    this.writeStepSummary();
  }

  private static isRollbackEligible<TData>(step: StepRecord<TData>): boolean {
    if (
      step.doStatus === DoStatus.PENDING ||
      step.doStatus === DoStatus.SKIPPED ||
      step.undoStatus === UndoStatus.NA ||
      step.undoStatus === UndoStatus.SHIELDED
    ) {
      return false;
    }
    if (step.command instanceof GroupCommand) {
      return step.command.hasCompensableWork();
    }
    return (
      step.hasSnapshot &&
      (step.doStatus === DoStatus.SUCCESS || step.doStatus === DoStatus.FAILED)
    );
  }

  /**
   * Executes the registered workflow commands forward sequentially.
   * For each step:
   * - Takes a snapshot via `takeSnapshot(context)`
   * - Evaluates `shouldDo(context, snapshot)`
   * - Runs `do(context, snapshot)` when `shouldDo` returns true
   *
   * On error with `continueOnError: false` (default), unwinds backwards from the failed step
   * evaluating `shouldUndo(context, snapshot)` and invoking `undo(context, snapshot)` when true.
   */
  public async run(data?: TData): Promise<void> {
    const executionFailures: Error[] = [];
    const runtimeState: { data: TData; isRollingBack: boolean; failure?: Error } = {
      data: data !== undefined ? data : (this.initialData ?? ({} as TData)),
      isRollingBack: false,
    };

    for (this.currentPosition = 0; this.currentPosition < this.steps.length; this.currentPosition++) {
      const step = this.steps[this.currentPosition];
      const context = this.buildWorkflowContext(step, runtimeState);
      step.doStatus = DoStatus.RUNNING;
      this.print();

      try {
        step.snapshot = await step.command.takeSnapshot(context);
        step.hasSnapshot = true;

        const shouldExecute = await step.command.shouldDo(context, step.snapshot);
        if (!shouldExecute) {
          step.doStatus = DoStatus.SKIPPED;
          step.undoStatus = UndoStatus.NA;
          this.print();
          continue;
        }

        await step.command.do(context, step.snapshot);

        // Handle commands that marked themselves as SKIPPED during do()
        if (step.doStatus === DoStatus.RUNNING) {
          step.doStatus = DoStatus.SUCCESS;
        }
        this.print();
      } catch (error) {
        const caughtError = error instanceof Error ? error : new Error(String(error));
        step.doStatus = DoStatus.FAILED;
        step.error = caughtError;
        executionFailures.push(caughtError);
        this.print();

        if (!this.continueOnError) {
          runtimeState.isRollingBack = true;
          runtimeState.failure = caughtError;

          console.error(`\n[CiWorkFlow] Workflow execution failed at Step ${this.currentPosition + 1}: ${caughtError.message}`);
          console.log('[CiWorkFlow] Initiating reverse-order compensating rollback...\n');

          const rollbackFailures: Error[] = [];

          // Compensating rollback loop in reverse order
          while (this.currentPosition >= 0) {
            const rollbackStep = this.steps[this.currentPosition];
            if (CiWorkFlow.isRollbackEligible(rollbackStep)) {
              const rollbackContext = this.buildWorkflowContext(rollbackStep, runtimeState);
              try {
                const needsUndo = await rollbackStep.command.shouldUndo(
                  rollbackContext,
                  rollbackStep.snapshot
                );
                if (!needsUndo) {
                  rollbackStep.undoStatus = UndoStatus.SKIPPED;
                  this.print();
                } else {
                  rollbackStep.undoStatus = UndoStatus.RUNNING;
                  this.print();
                  await rollbackStep.command.undo(rollbackContext, rollbackStep.snapshot);
                  if (rollbackStep.undoStatus === UndoStatus.RUNNING) {
                    rollbackStep.undoStatus = UndoStatus.REVERTED;
                  }
                  this.print();
                }
              } catch (undoErr) {
                console.error(
                  `[CiWorkFlow] Error undoing step ${rollbackStep.stepNumber} (${rollbackStep.command.name}):`,
                  undoErr
                );
                rollbackStep.undoStatus = UndoStatus.FAILED;
                rollbackStep.error = undoErr instanceof Error ? undoErr : new Error(String(undoErr));
                rollbackFailures.push(rollbackStep.error);
                this.print();
              }
            } else if (rollbackStep.undoStatus === UndoStatus.NA) {
              console.log(`[CiWorkFlow] Step ${rollbackStep.stepNumber} (${rollbackStep.command.name}) rollback: N/A`);
            }

            this.currentPosition--;
          }

          if (rollbackFailures.length > 0) {
            throw new Error(
              `Deployment failed: ${caughtError.message} (with ${rollbackFailures.length} rollback failure(s))`
            );
          }

          throw caughtError;
        }

        console.error(`\n[CiWorkFlow] Step ${this.currentPosition + 1} (${step.command.name}) failed with continueOnError enabled: ${caughtError.message}`);
      }
    }

    if (this.continueOnError && executionFailures.length > 0) {
      const msgs = executionFailures.map((e) => e.message).join('; ');
      throw new Error(`Workflow completed with ${executionFailures.length} failure(s): ${msgs}`);
    }
  }
}

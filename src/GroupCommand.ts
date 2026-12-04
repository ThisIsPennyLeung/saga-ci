import { Command, DoStatus, UndoStatus } from './ICommand.ts';
import type {
  GroupEntry,
  ScopedWorkflowView,
  StepView,
  WorkflowContext,
} from './ICommand.ts';

export interface GroupItem<TData = unknown> {
  subStep: string;
  /** Explicit display step from GroupEntryOptions.subStep; undefined when the number is positional. */
  displaySubStep?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- heterogeneous snapshots across items
  command: Command<TData, any>;
  label?: string;
  doStatus: DoStatus;
  undoStatus: UndoStatus;
  snapshot?: unknown;
  hasSnapshot: boolean;
  error?: Error;
}

export type ParallelItem<TData = unknown> = GroupItem<TData>;

function assertIsCommand(value: unknown, label: string): void {
  if (!(value instanceof Command)) {
    throw new TypeError(`${label} must be an instance of Command`);
  }
}

export class GroupCommand<TData = unknown> extends Command<TData, void> {
  public readonly name: string;
  public readonly items: GroupItem<TData>[] = [];
  public readonly parallel: boolean;
  public readonly maxConcurrency?: number;
  public readonly continueOnError: boolean;
  public onStepChange?: () => void;

  constructor(
    name: string,
    commands: GroupEntry<TData>[],
    baseStepNumber: number | string = '',
    parallel: boolean = false,
    maxConcurrency?: number,
    continueOnError: boolean = false
  ) {
    super();
    this.name = name;
    this.parallel = parallel;
    this.maxConcurrency = maxConcurrency;
    this.continueOnError = continueOnError;

    commands.forEach((entry, idx) => {
      const cmd = entry instanceof Command ? entry : entry.command;
      assertIsCommand(cmd, `Group entry ${idx + 1} in "${name}"`);
      const label = entry instanceof Command ? undefined : entry.label;
      const displaySubStep = entry instanceof Command ? undefined : entry.subStep;
      const subStep = baseStepNumber ? `${baseStepNumber}.${idx + 1}` : String(idx + 1);

      // A nested group (branch chain) reports its own progress through this group,
      // so the status table refreshes while the nested chain runs.
      if (cmd instanceof GroupCommand) {
        cmd.onStepChange = () => this.onStepChange?.();
      }

      this.items.push({
        subStep,
        displaySubStep,
        command: cmd,
        label,
        doStatus: DoStatus.PENDING,
        undoStatus: UndoStatus.NONE,
        hasSnapshot: false,
      });
    });
  }

  public takeSnapshot(_context: WorkflowContext<TData>): void {
    return undefined;
  }

  public shouldDo(_context: WorkflowContext<TData>, _snapshot: void): boolean {
    return true;
  }

  private toItemView(item: GroupItem<TData>): StepView {
    return Object.freeze({
      step: item.displaySubStep ?? item.subStep,
      name: item.label ? `[${item.label}] ${item.command.name}` : item.command.name,
      doStatus: item.doStatus,
      undoStatus: item.undoStatus,
      ...(item.error ? { error: item.error } : {}),
    });
  }

  private createFallbackContext(isRollingBack: boolean): WorkflowContext<TData> {
    const self = this;
    const workflowView: ScopedWorkflowView = {
      get currentStep(): StepView {
        return self.items[0]
          ? self.toItemView(self.items[0])
          : Object.freeze({
              step: '',
              name: self.name,
              doStatus: DoStatus.PENDING,
              undoStatus: UndoStatus.NONE,
            });
      },
      get steps(): ReadonlyArray<StepView> {
        return self.items.map((item) => self.toItemView(item));
      },
      currentPosition: 0,
      continueOnError: self.continueOnError,
      isRollingBack,
    };

    return {
      data: {} as TData,
      workflow: workflowView,
    };
  }

  private buildItemContext(
    parentContext: WorkflowContext<TData>,
    item: GroupItem<TData>,
    isRollingBack: boolean
  ): WorkflowContext<TData> {
    const self = this;
    const parentWorkflow = parentContext.workflow;

    const scopedWorkflow: ScopedWorkflowView = {
      get currentStep(): StepView {
        return self.toItemView(item);
      },
      get steps(): ReadonlyArray<StepView> {
        return parentWorkflow.steps;
      },
      get currentPosition(): number {
        return parentWorkflow.currentPosition;
      },
      get continueOnError(): boolean {
        return parentWorkflow.continueOnError;
      },
      get isRollingBack(): boolean {
        return parentWorkflow.isRollingBack || isRollingBack;
      },
      get failure(): Error | undefined {
        return parentWorkflow.failure;
      },
    };

    return {
      get data(): TData {
        return parentContext.data;
      },
      set data(value: TData) {
        parentContext.data = value;
      },
      workflow: scopedWorkflow,
    };
  }

  private async executeItem(item: GroupItem<TData>, baseContext: WorkflowContext<TData>): Promise<void> {
    item.doStatus = DoStatus.RUNNING;
    this.onStepChange?.();
    const itemContext = this.buildItemContext(baseContext, item, false);

    try {
      item.snapshot = await item.command.takeSnapshot(itemContext);
      item.hasSnapshot = true;

      const shouldExecute = await item.command.shouldDo(itemContext, item.snapshot);
      if (!shouldExecute) {
        item.doStatus = DoStatus.SKIPPED;
        item.undoStatus = UndoStatus.NA;
        return;
      }

      await item.command.do(itemContext, item.snapshot);
      if (item.doStatus === DoStatus.RUNNING) {
        item.doStatus = DoStatus.SUCCESS;
      }
    } catch (err) {
      item.doStatus = DoStatus.FAILED;
      item.error = err instanceof Error ? err : new Error(String(err));
      throw item.error;
    } finally {
      this.onStepChange?.();
    }
  }

  public async do(context?: WorkflowContext<TData>, _snapshot?: void): Promise<void> {
    const baseContext = context ?? this.createFallbackContext(false);

    if (this.parallel) {
      console.log(`[GroupCommand] Starting parallel execution of ${this.items.length} tasks for "${this.name}"...`);

      let results: PromiseSettledResult<void>[];

      if (this.maxConcurrency && this.maxConcurrency > 0 && this.maxConcurrency < this.items.length) {
        results = new Array(this.items.length);
        let nextIndex = 0;
        const workerCount = this.maxConcurrency;
        const workers = Array.from({ length: workerCount }, async () => {
          while (nextIndex < this.items.length) {
            const idx = nextIndex++;
            const item = this.items[idx];
            try {
              await this.executeItem(item, baseContext);
              results[idx] = { status: 'fulfilled', value: undefined };
            } catch (err) {
              results[idx] = { status: 'rejected', reason: err };
            }
          }
        });
        await Promise.all(workers);
      } else {
        results = await Promise.allSettled(
          this.items.map((item) => this.executeItem(item, baseContext))
        );
      }

      const failures = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      if (failures.length > 0) {
        const errorMsgs = failures.map((f) => f.reason?.message || String(f.reason)).join('; ');
        throw new Error(`Parallel execution failed in ${failures.length} task(s): ${errorMsgs}`);
      }
    } else {
      console.log(`[GroupCommand] Starting sequential execution of ${this.items.length} tasks for "${this.name}"...`);

      const failures: Error[] = [];

      for (const item of this.items) {
        try {
          await this.executeItem(item, baseContext);
        } catch (err) {
          const caught = err instanceof Error ? err : new Error(String(err));
          if (this.continueOnError) {
            failures.push(caught);
            continue;
          }
          throw caught;
        }
      }

      if (failures.length > 0) {
        const errorMsgs = failures.map((f) => f.message || String(f)).join('; ');
        throw new Error(`Sequential execution failed in ${failures.length} task(s) for "${this.name}": ${errorMsgs}`);
      }
    }
  }

  /**
   * Returns true when this group has at least one child (directly or in a nested chain)
   * that captured a snapshot and started `do()` (succeeded or failed).
   */
  public hasCompensableWork(): boolean {
    return this.items.some((item) => {
      if (item.command instanceof GroupCommand) {
        return item.command.hasCompensableWork();
      }
      return (
        item.hasSnapshot &&
        (item.doStatus === DoStatus.SUCCESS || item.doStatus === DoStatus.FAILED)
      );
    });
  }

  public shouldUndo(_context: WorkflowContext<TData>, _snapshot: void): boolean {
    return this.hasCompensableWork();
  }

  /**
   * Evaluates `shouldUndo` and compensates eligible children in reverse order.
   * Failed children are included because their partial effects may require restoration.
   * Skipped, pending, shielded, and snapshot-failed children are excluded.
   */
  public async undo(context?: WorkflowContext<TData>, _snapshot?: void): Promise<void> {
    console.log(`[GroupCommand] Initiating reverse-order rollback for group "${this.name}"...`);
    const baseContext = context ?? this.createFallbackContext(true);
    const rollbackFailures: Error[] = [];

    // do() has already settled every branch, so reverse item order is safe for parallel stages too.
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      if (!GroupCommand.isRollbackEligible(item)) {
        continue;
      }

      const itemContext = this.buildItemContext(baseContext, item, true);

      try {
        const needsUndo = await item.command.shouldUndo(itemContext, item.snapshot);
        if (!needsUndo) {
          item.undoStatus = UndoStatus.SKIPPED;
          continue;
        }

        item.undoStatus = UndoStatus.RUNNING;
        this.onStepChange?.();

        await item.command.undo(itemContext, item.snapshot);
        if (item.undoStatus === UndoStatus.RUNNING) {
          item.undoStatus = UndoStatus.REVERTED;
        }
      } catch (err) {
        const caught = err instanceof Error ? err : new Error(String(err));
        item.undoStatus = UndoStatus.FAILED;
        item.error = caught;
        rollbackFailures.push(caught);
      } finally {
        this.onStepChange?.();
      }
    }

    if (rollbackFailures.length > 0) {
      const errorMsgs = rollbackFailures.map((f) => f.message || String(f)).join('; ');
      throw new Error(
        `Group rollback encountered ${rollbackFailures.length} failure(s) in "${this.name}": ${errorMsgs}`
      );
    }
  }

  private static isRollbackEligible<TData>(item: GroupItem<TData>): boolean {
    if (
      item.doStatus === DoStatus.PENDING ||
      item.doStatus === DoStatus.SKIPPED ||
      item.undoStatus === UndoStatus.NA ||
      item.undoStatus === UndoStatus.SHIELDED
    ) {
      return false;
    }
    if (item.command instanceof GroupCommand) {
      return item.command.hasCompensableWork();
    }
    return (
      item.hasSnapshot &&
      (item.doStatus === DoStatus.SUCCESS || item.doStatus === DoStatus.FAILED)
    );
  }
}

export class ParallelGroupCommand<TData = unknown> extends GroupCommand<TData> {
  constructor(
    name: string,
    commands: GroupEntry<TData>[],
    baseStepNumber: number | string = '',
    maxConcurrency?: number,
    continueOnError: boolean = false
  ) {
    super(name, commands, baseStepNumber, true, maxConcurrency, continueOnError);
  }
}

import type { GroupEntry, ICommand, StepStatus, UndoStatus } from './ICommand.ts';

export interface GroupItem {
  subStep: string;
  /** Explicit display step from GroupEntryOptions.subStep; undefined when the number is positional. */
  displaySubStep?: string;
  command: ICommand;
  hasUndo: boolean;
  label?: string;
  doStatus: StepStatus;
  undoStatus: UndoStatus;
  error?: Error;
}

export type ParallelItem = GroupItem;

export class GroupCommand implements ICommand {
  public readonly name: string;
  public readonly items: GroupItem[] = [];
  public readonly parallel: boolean;
  public readonly maxConcurrency?: number;
  public readonly continueOnError: boolean;
  public onStepChange?: () => void;

  constructor(
    name: string,
    commands: GroupEntry[],
    baseStepNumber: number | string = '',
    parallel: boolean = false,
    maxConcurrency?: number,
    continueOnError: boolean = false
  ) {
    this.name = name;
    this.parallel = parallel;
    this.maxConcurrency = maxConcurrency;
    this.continueOnError = continueOnError;

    commands.forEach((entry, idx) => {
      const cmd = 'command' in entry ? entry.command : entry;
      const hasUndo = 'hasUndo' in entry ? (entry.hasUndo ?? true) : true;
      const label = 'label' in entry ? entry.label : undefined;
      const displaySubStep = 'subStep' in entry ? entry.subStep : undefined;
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
        hasUndo,
        label,
        doStatus: 'PENDING',
        undoStatus: hasUndo ? '-' : 'N/A',
      });
    });
  }

  public async shouldDo(): Promise<boolean> {
    return true;
  }

  public async do(): Promise<void> {
    if (this.parallel) {
      console.log(`[GroupCommand] Starting parallel execution of ${this.items.length} tasks for "${this.name}"...`);

      const executeItem = async (item: GroupItem) => {
        item.doStatus = 'RUNNING';
        this.onStepChange?.();

        try {
          const shouldExecute = await item.command.shouldDo();
          if (!shouldExecute) {
            item.doStatus = 'SKIPPED';
            item.undoStatus = 'N/A';
            return;
          }

          await item.command.do();
          if (item.doStatus === 'RUNNING') {
            item.doStatus = 'SUCCESS';
          }
        } catch (err) {
          item.doStatus = 'FAILED';
          item.error = err instanceof Error ? err : new Error(String(err));
          throw item.error;
        } finally {
          this.onStepChange?.();
        }
      };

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
              await executeItem(item);
              results[idx] = { status: 'fulfilled', value: undefined };
            } catch (err) {
              results[idx] = { status: 'rejected', reason: err };
            }
          }
        });
        await Promise.all(workers);
      } else {
        results = await Promise.allSettled(this.items.map((item) => executeItem(item)));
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
        item.doStatus = 'RUNNING';
        this.onStepChange?.();

        try {
          const shouldExecute = await item.command.shouldDo();
          if (!shouldExecute) {
            item.doStatus = 'SKIPPED';
            item.undoStatus = 'N/A';
            this.onStepChange?.();
            continue;
          }

          await item.command.do();
          if (item.doStatus === 'RUNNING') {
            item.doStatus = 'SUCCESS';
          }
        } catch (err) {
          item.doStatus = 'FAILED';
          item.error = err instanceof Error ? err : new Error(String(err));
          this.onStepChange?.();
          if (this.continueOnError) {
            failures.push(item.error);
            continue;
          }
          throw item.error;
        } finally {
          this.onStepChange?.();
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
   * that ran do() and either succeeded or failed, so it may have external effects to compensate.
   */
  public hasCompensableWork(): boolean {
    return this.items.some((item) => {
      if (item.command instanceof GroupCommand) {
        return item.command.hasCompensableWork();
      }
      return item.doStatus === 'SUCCESS' || item.doStatus === 'FAILED';
    });
  }

  /**
   * Compensates every child that started do() in this group, in reverse order.
   * Failed children are included because their partial effects must be reverted.
   * Skipped and never-started children are excluded. Every undo is attempted even if an
   * earlier one fails; a single aggregate error is thrown after all attempts.
   */
  public async undo(): Promise<void> {
    console.log(`[GroupCommand] Initiating reverse-order rollback for group "${this.name}"...`);
    const rollbackFailures: Error[] = [];

    // do() has already settled every branch, so reverse item order is safe for parallel stages too.
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      if (!GroupCommand.requiresUndo(item)) {
        continue;
      }

      item.undoStatus = 'RUNNING';
      this.onStepChange?.();

      try {
        await item.command.undo();
        if (item.undoStatus === 'RUNNING') {
          item.undoStatus = 'REVERTED';
        }
      } catch (err) {
        const caught = err instanceof Error ? err : new Error(String(err));
        item.undoStatus = 'FAILED';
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

  private static requiresUndo(item: GroupItem): boolean {
    if (!item.hasUndo || item.undoStatus === 'N/A' || item.undoStatus === 'SHIELDED') {
      return false;
    }
    if (item.command instanceof GroupCommand) {
      return item.command.hasCompensableWork();
    }
    return item.doStatus === 'SUCCESS' || item.doStatus === 'FAILED';
  }
}

export class ParallelGroupCommand extends GroupCommand {
  constructor(
    name: string,
    commands: GroupEntry[],
    baseStepNumber: number | string = '',
    maxConcurrency?: number,
    continueOnError: boolean = false
  ) {
    super(name, commands, baseStepNumber, true, maxConcurrency, continueOnError);
  }
}

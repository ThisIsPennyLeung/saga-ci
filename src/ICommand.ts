export const DoStatus = {
  PENDING: 'PENDING',
  RUNNING: 'RUNNING',
  SUCCESS: 'SUCCESS',
  FAILED: 'FAILED',
  SKIPPED: 'SKIPPED',
} as const;
export type DoStatus = (typeof DoStatus)[keyof typeof DoStatus];
export type StepStatus = DoStatus;

export const UndoStatus = {
  NONE: '-',
  NA: 'N/A',
  RUNNING: 'RUNNING',
  REVERTED: 'REVERTED',
  FAILED: 'FAILED',
  SKIPPED: 'SKIPPED',
  SHIELDED: 'SHIELDED',
} as const;
export type UndoStatus = (typeof UndoStatus)[keyof typeof UndoStatus];

/**
 * Read-only view of a single step or flattened group item exposed inside WorkflowContext.
 */
export interface StepView {
  readonly step: string;
  readonly name: string;
  readonly doStatus: DoStatus;
  readonly undoStatus: UndoStatus;
  readonly error?: Error;
}

/**
 * Read-only view of workflow execution state exposed to commands without exposing
 * executable command methods or workflow mutation APIs.
 */
export interface ScopedWorkflowView {
  readonly currentStep: StepView;
  readonly steps: ReadonlyArray<StepView>;
  readonly currentPosition: number;
  readonly continueOnError: boolean;
  readonly isRollingBack: boolean;
  readonly failure?: Error;
}

/**
 * Execution context passed to every Command lifecycle method.
 * Combines shared mutable user data (`data`) with a scoped read-only `workflow` view.
 */
export interface WorkflowContext<TData = unknown> {
  data: TData;
  readonly workflow: ScopedWorkflowView;
}

/**
 * Command / Saga base class for deployment CI steps.
 * Every step must explicitly implement snapshot capture, forward gating/execution,
 * and rollback gating/compensation without silent defaults.
 */
export abstract class Command<TData = unknown, TSnapshot = unknown> {
  /** Prevents structural object-literal bypasses of subclassing Command. */
  protected readonly _commandBrand = true;

  public abstract readonly name: string;

  /**
   * Captures pre-execution state before `shouldDo` runs.
   */
  public abstract takeSnapshot(context: WorkflowContext<TData>): Promise<TSnapshot> | TSnapshot;

  /**
   * Evaluates whether the forward deployment action should be executed.
   * Return false to skip `do()` and mark the step SKIPPED / N/A.
   */
  public abstract shouldDo(
    context: WorkflowContext<TData>,
    snapshot: TSnapshot
  ): Promise<boolean> | boolean;

  /**
   * Executes the forward deployment action.
   */
  public abstract do(context: WorkflowContext<TData>, snapshot: TSnapshot): Promise<void> | void;

  /**
   * Evaluates during rollback whether compensating `undo()` should run.
   * Return false to skip `undo()` and mark UndoStatus as SKIPPED.
   */
  public abstract shouldUndo(
    context: WorkflowContext<TData>,
    snapshot: TSnapshot
  ): Promise<boolean> | boolean;

  /**
   * Executes compensating rollback using the captured snapshot.
   */
  public abstract undo(context: WorkflowContext<TData>, snapshot: TSnapshot): Promise<void> | void;
}

export interface StepRecord<TData = unknown> {
  stepNumber: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- heterogeneous snapshots across steps
  command: Command<TData, any>;
  doStatus: DoStatus;
  undoStatus: UndoStatus;
  snapshot?: unknown;
  hasSnapshot: boolean;
  error?: Error;
}

/**
 * Options accepted by group constructors for a single child entry.
 * The child may be a plain Command or a GroupCommand (a branch chain).
 */
export interface GroupEntryOptions<TData = unknown> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- heterogeneous snapshots across entries
  command: Command<TData, any>;
  label?: string;
  /**
   * Explicit step number shown in the status table and failure callouts, such as "4.3".
   * Overrides the positional number for this entry and its nested children.
   */
  subStep?: string;
}

/**
 * A group child: either a bare Command or a Command with options.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- heterogeneous snapshots across entries
export type GroupEntry<TData = unknown> = Command<TData, any> | GroupEntryOptions<TData>;

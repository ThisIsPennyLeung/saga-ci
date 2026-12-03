export type StepStatus = 'PENDING' | 'RUNNING' | 'SUCCESS' | 'FAILED' | 'SKIPPED';
export type UndoStatus = '-' | 'N/A' | 'RUNNING' | 'REVERTED' | 'FAILED' | 'SHIELDED';

/**
 * Command / Saga pattern contract for deployment CI steps.
 * Each command encapsulates forward execution (`do`) and compensating rollback (`undo`).
 */
export interface ICommand<TParams = unknown, TState = unknown> {
  readonly name: string;
  readonly parameters?: TParams;
  state?: TState;

  /**
   * Evaluates whether the forward deployment action should be executed.
   * Returns false if the resource is already in the desired state (skipped).
   */
  shouldDo(): Promise<boolean> | boolean;

  /**
   * Executes the forward deployment action.
   */
  do(): Promise<void> | void;

  /**
   * Executes compensating rollback.
   * If rollback is not applicable (e.g. read-only validation or unexecuted conditional steps),
   * leaves implementation blank/no-op and reports N/A.
   */
  undo(): Promise<void> | void;
}

export interface StepRecord {
  stepNumber: number;
  command: ICommand;
  doStatus: StepStatus;
  undoStatus: UndoStatus;
  error?: Error;
}

/**
 * Options accepted by group constructors for a single child entry.
 * The child may be a plain command or a GroupCommand (a branch chain).
 */
export interface GroupEntryOptions {
  command: ICommand;
  hasUndo?: boolean;
  label?: string;
  /**
   * Explicit step number shown in the status table and failure callouts, such as "4.3".
   * Overrides the positional number for this entry and its nested children.
   */
  subStep?: string;
}

/**
 * A group child: either a bare command or a command with options.
 */
export type GroupEntry = ICommand | GroupEntryOptions;

import type { CiWorkFlow } from './ci-workflow.ts';

/**
 * Interface contract for workflow builders that construct and configure a CiWorkFlow.
 */
export interface IWorkflowBuilder<TContext = unknown> {
  build(context: TContext): CiWorkFlow;
}

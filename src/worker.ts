// Plugin worker entry facade: delegates to modular handlers under src/worker/.
// Type-only imports from 'orca/worker' (no runtime 'orca' import).

import type { Activate, OrcaWorkerApi } from 'orca/worker'
import { registerBackgroundFeatures } from './worker/background'
import { registerCodeupHandlers } from './worker/codeup-handlers'
import {
  createWorkerContext,
  SECRET_TOKEN_KEY,
  stopActiveWorker,
  STORAGE_USER_KEY,
  STORAGE_WORKSPACE_LINKS_KEY,
  type WorkerDeps
} from './worker/context'
import { registerDevopsHandlers } from './worker/devops-handlers'
import { registerFlowHandlers } from './worker/flow-handlers'
import { registerWorkerHooks } from './worker/hooks'
import { registerOrcaHandlers } from './worker/orca-handlers'
import { registerProjexHandlers } from './worker/projex-handlers'

export {
  SECRET_TOKEN_KEY,
  STORAGE_USER_KEY,
  STORAGE_WORKSPACE_LINKS_KEY,
  type WorkerDeps
}

export function createActivate(deps: WorkerDeps = {}): Activate {
  return function activate(orca: OrcaWorkerApi): void {
    const ctx = createWorkerContext(orca, deps)
    registerProjexHandlers(ctx)
    registerCodeupHandlers(ctx)
    registerFlowHandlers(ctx)
    registerDevopsHandlers(ctx)
    registerOrcaHandlers(ctx)
    registerBackgroundFeatures(ctx)
    registerWorkerHooks(ctx)
  }
}

export async function deactivate(): Promise<void> {
  stopActiveWorker()
}

export default createActivate()

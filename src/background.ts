import { startGatewayWorker } from './sales/worker.js';

/** Tarefas de fundo das features (ex.: worker do gateway). Cada uma devolve uma função de parada. */
export function startBackgroundJobs(): Array<() => Promise<void>> {
  return [startGatewayWorker()];
}

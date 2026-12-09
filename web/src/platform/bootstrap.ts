import { browserProcessingAdapter } from './adapters/browserAdapter';
import { engineManager } from './engineManager';

let bootstrapped = false;

export function bootstrapPlatformEngines(): void {
  if (bootstrapped) return;
  bootstrapped = true;
  engineManager.registerAdapters({
    browserAdapter: browserProcessingAdapter,
  });
}

bootstrapPlatformEngines();

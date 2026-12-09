import { browserProcessingAdapter } from './adapters/browserAdapter';
import { desktopProcessingAdapter } from './adapters/desktopAdapter';
import { engineManager } from './engineManager';

let bootstrapped = false;

export function bootstrapPlatformEngines(): void {
  if (bootstrapped) return;
  bootstrapped = true;
  engineManager.registerAdapters({
    desktopAdapter: desktopProcessingAdapter,
    browserAdapter: browserProcessingAdapter,
  });
}

bootstrapPlatformEngines();

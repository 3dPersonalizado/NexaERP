export type PlatformType = 'desktop-electron' | 'android-capacitor' | 'web-browser';

/**
 * Detects the runtime environment seamlessly.
 */
export function detectPlatform(): PlatformType {
  if (typeof window !== 'undefined' && 'electron' in window) {
    return 'desktop-electron';
  }
  
  const cap = typeof window !== 'undefined' && (window as any).Capacitor;
  if (cap && cap.isNative && ((typeof cap.getPlatform === 'function' && cap.getPlatform() === 'android') || cap.platform === 'android')) {
    return 'android-capacitor';
  }
  
  return 'web-browser';
}

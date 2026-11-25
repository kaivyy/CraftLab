import { useEffect, useState } from 'react';

/**
 * Tracks browser tab / mobile app foreground visibility so 3D WebGL viewports
 * pause continuous render loops while backgrounded, preventing mobile OS memory/GPU kills.
 */
export function usePageVisibility(): boolean {
  const [visible, setVisible] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : document.visibilityState !== 'hidden'
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibilityChange = () => {
      setVisible(document.visibilityState !== 'hidden');
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  return visible;
}

/**
 * Prevents permanent black-canvas loss when mobile browsers reclaim GPU memory in background tabs.
 */
export function attachWebGLContextRecovery(gl: { domElement: HTMLCanvasElement }): void {
  gl.domElement.addEventListener(
    'webglcontextlost',
    (ev) => {
      ev.preventDefault();
    },
    false
  );
}

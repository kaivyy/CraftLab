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
 * Prevents permanent black-canvas loss when mobile browsers reclaim GPU memory in background tabs,
 * returning a cleanup callback that removes both WebGL context listeners cleanly on unmount.
 */
export function attachWebGLContextRecovery(
  gl: { domElement: HTMLCanvasElement },
  onRestore?: () => void
): () => void {
  const onLost = (ev: Event) => {
    ev.preventDefault();
  };
  const onRestored = () => {
    onRestore?.();
  };
  gl.domElement.addEventListener('webglcontextlost', onLost, false);
  gl.domElement.addEventListener('webglcontextrestored', onRestored, false);
  return () => {
    gl.domElement.removeEventListener('webglcontextlost', onLost, false);
    gl.domElement.removeEventListener('webglcontextrestored', onRestored, false);
  };
}

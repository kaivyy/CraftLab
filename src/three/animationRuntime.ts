/**
 * Per-frame animation values shared between the R3F render loop and effects.
 * Kept outside React state so 60 FPS updates never trigger re-renders;
 * the store receives throttled copies for UI readouts.
 */
export const animationRuntime = {
  assemblyProgress: 0,
  /** Engine spool 0..1 (smoothed toward throttle when running) */
  spool: 0,
  /** Countdown timer (seconds) for electrical start-up spark & starter exciter arc */
  startSparkTimer: 0,
  /** Tracks previous engineRunning state to trigger startSparkTimer on engine start */
  wasRunning: false,
};

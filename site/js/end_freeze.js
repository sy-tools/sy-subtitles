// Pauses the preview just before the end so the player's end screen (Vimeo's
// "more from this user", YouTube's replay screen) never appears. The Vimeo
// account's end-screen setting is out of reach, so the last frame stays instead.

// getCurrentTime() is polled per animation frame plus postMessage latency, so
// the pause is requested this far before the end to beat 'ended'.
var END_FREEZE_EPSILON_SEC = 0.3;

// YouTube was measured on a real embed: the same per-frame steps as Vimeo, and
// 'ended' at the true media end, so the same window beats it.
var END_FREEZE_EPSILON_BY_PROVIDER = { vimeo: END_FREEZE_EPSILON_SEC, yt: 0.3 };

// state: {sec, duration, frozen, provider} -> 'freeze' | 'unfreeze' | null.
// The `frozen` latch lets a viewer who presses play watch the tail; rewinding
// below the threshold re-arms it.
function endFreezeAction(state) {
  if (!state || typeof state.sec !== 'number' || !isFinite(state.sec)) return null;
  var eps = END_FREEZE_EPSILON_BY_PROVIDER[state.provider] || END_FREEZE_EPSILON_SEC;
  var d = state.duration;
  if (typeof d !== 'number' || !isFinite(d) || d <= eps) return null;
  if (state.sec >= d - eps) {
    if (state.frozen) return null;
    return 'freeze';
  }
  return state.frozen ? 'unfreeze' : null;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    END_FREEZE_EPSILON_SEC: END_FREEZE_EPSILON_SEC,
    END_FREEZE_EPSILON_BY_PROVIDER: END_FREEZE_EPSILON_BY_PROVIDER,
    endFreezeAction: endFreezeAction,
  };
}

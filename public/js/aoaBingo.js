// Arcades on Acid token / coin / subtle fairground kit, blended with Seaside 90-Ball Bingo audio settings.
import { createAoaAudio, mountFairgroundButton, mountVolumePill } from "/js/aoaFairground.js?v=spk1";
import { settings, saveSettings, startMusic, stopMusic, musicPlaying, subscribeAudio, unlock } from "/js/audio.js?v=dab4";

export const aoa = createAoaAudio({
  storageKey: "bingo90.fairground.v1",
  fairDefault: false,
  isMuted: () => !!settings.muted || !settings.sfx || (typeof settings.master === "number" && settings.master <= 0.001),
  getVolume: () => (typeof settings.master === "number" ? settings.master : 0.85) * settings.sfx,
  getMasterVolume: () => (settings.muted ? 0 : (typeof settings.master === "number" ? settings.master : 0.85)),
});
aoa.attach();
export function addFairgroundControl(host, slider = true) { return mountFairgroundButton(aoa, host, { slider }); }
export function mountBingoVolumePill(host, { showMusic = true } = {}) {
  const pill = mountVolumePill(host, {
    getVolume: () => (typeof settings.master === "number" ? settings.master : 0.85),
    setVolume: (v) => { unlock(); settings.master = Math.max(0, Math.min(1, v)); if (v > 0) settings.muted = false; saveSettings(); aoa.setFairground({}); },
    isMuted: () => !!settings.muted,
    setMuted: (m) => { unlock(); settings.muted = !!m; saveSettings(); aoa.setFairground({}); },
    ...(showMusic ? {
      getMusicOn: () => musicPlaying(),
      setMusicOn: (on) => { unlock(); if (on) startMusic(); else stopMusic(); saveSettings(); },
      musicLabel: "Seaside waltz",
    } : {}),
    aoa,
  });
  if (pill) subscribeAudio(() => pill.paint());
  return pill;
}

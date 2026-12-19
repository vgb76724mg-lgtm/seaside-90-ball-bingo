// Arcades on Acid token / coin / subtle fairground kit, blended with the bingo sound settings.
import { createAoaAudio, mountFairgroundButton } from "/js/aoaFairground.js";
import { settings } from "/js/audio.js";
export const aoa = createAoaAudio({
  storageKey: "bingo90.fairground.v1",
  fairDefault: false,
  isMuted: () => !settings.sfx,
  getVolume: () => settings.sfx,
});
aoa.attach();
export function addFairgroundControl(host, slider = true) { return mountFairgroundButton(aoa, host, { slider }); }

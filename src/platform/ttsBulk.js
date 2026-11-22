import { listBanks, getTrack, shuffleTrackId } from '../data/db.js';
import { normalizeTtsText } from '../data/ttsCache.js';

async function textsForTrack(trackId) {
  const track = await getTrack(trackId);
  return (track?.words || []).map((w) => normalizeTtsText(w.word)).filter(Boolean);
}

export async function collectBankTexts(bankId) {
  const seq = await textsForTrack(bankId);
  const rnd = await textsForTrack(shuffleTrackId(bankId));
  return [...new Set([...seq, ...rnd])];
}

export async function collectAllTexts() {
  const banks = await listBanks();
  const all = [];
  for (const bank of banks) {
    all.push(...await collectBankTexts(bank.id));
  }
  return [...new Set(all)];
}

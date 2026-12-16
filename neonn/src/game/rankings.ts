import type { Account } from './auth';

/** Local ranking intentionally excludes email addresses and credential fields. */
export function playerRankings(accounts: Account[]) {
  return accounts.map(account => ({
    id: account.id, callsign: account.callsign, hero: account.save.heroId,
    score: account.save.highScore, currentLevel: account.save.currentLevel,
    runnerRank: account.save.level, runs: account.save.runs,
  })).sort((a,b) => b.score - a.score || b.currentLevel - a.currentLevel || a.callsign.localeCompare(b.callsign))
    .map((entry, index) => ({ ...entry, position: index + 1 }));
}
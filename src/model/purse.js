/** Credit a live purse without moving the baseline used by the next save. */
export function creditPurse(purse, amount) {
  const value = Number(amount);
  return {
    gold: Math.max(0, purse.gold + (Number.isFinite(value) ? value : 0)),
    goldSynced: purse.goldSynced,
  };
}

/** Carry the live purse's unsaved delta onto the latest stored figure. */
export function carryPurse(purse, storedGold) {
  const gold = Math.max(0, storedGold + (purse.gold - purse.goldSynced));
  return { gold, goldSynced: gold };
}

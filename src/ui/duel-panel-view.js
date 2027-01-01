import { conditionShare, dangerLabel, duelRoster, duelVisible } from "../model/duel-panel.js";

/** Identify the displayed roster without rebuilding unchanged rows on every frame. */
export function duelPanelSignature(roster, showDanger) {
  return JSON.stringify([roster.map((entry) => [
    entry.id, entry.name, Math.round(entry.hull), Math.round(entry.rigging), Math.round(entry.crew),
    entry.danger, entry.side, Number.isFinite(entry.distanceM) ? Math.round(entry.distanceM) : null,
  ]), showDanger ? 1 : 0]);
}

/**
 * The duel panel (S73): every hull in the fight, ours and theirs, each with her three
 * condition bars. It replaces the old target panel, which showed only the nearest enemy
 * and so hid the player's own side of the fight.
 *
 * The roster is rebuilt only when its numbers change: rebuilding it every frame would
 * restart the bars' transition on every tick and make them flicker.
 */
export function createDuelPanel({
  state, els, t, fmtInt, COMBAT, portClosed, fortInFight, activeFortPosition,
  encounterVisible, localisedHull, occupiedFortCombatant, dangerVisible, document, onFight = () => {} }) {
  let duelSignature = null;

  return function updateDuelPanel() {
    if (!state.world || !els.duelRoster) return;

    // S411: the panel shows the SELECTED captain's hulls — the helm and her own escorts — and never
    // another captain's. The player asked for it (verbatim): "en el mar, en el panel de combate, vamos
    // a mostrar siempre los barcos de la capitana seleccionada".
    //
    // The selected captain IS the one at the helm: choosing a captain takes her helm (S155-E), so
    // `state.runtimeShip`/`state.playerCombat` and `state.escorts` are exactly her squadron. The
    // parked squadrons (`state.squadrons`, `state.captainCombat`) are deliberately left out: their
    // hulls are not hers to answer for, and a panel that mixed two commands would tell the player she
    // is fighting with hulls she cannot steer.
    const own = [];
    if (state.playerCombat) {
      own.push({
        id: state.runtimeShip?.id ?? "captain",
        name: state.runtimeShip?.name ?? t("sea.target.captain"),
        x: state.world.ship.x,
        y: state.world.ship.y,
        combat: state.playerCombat,
      });
    }
    for (const escort of state.escorts) {
      if (!escort.combat) continue;
      own.push({ id: escort.id, name: escort.name, x: escort.x, y: escort.y, combat: escort.combat });
    }

    // The yard fights as one of ours (S74), so her hull and her garrison read in the same
    // panel as the ships in the fight. A yard the enemy holds is theirs now (S93): she
    // belongs on the other side of the roster, not this one.
    if (state.fortCombat && !portClosed(state.fortCombat) && fortInFight()) {
      own.push({ id: "fort", name: t("sea.fort.name"), ...activeFortPosition(), combat: state.fortCombat });
    }

    const hostile = state.world.encounters
      // A hostile the player cannot see is not in her panel (S167-E). One already firing at
      // her stays visible whatever the fog says (S167-G): a fight is not a place to hide.
      .filter((encounter) => encounter.type === "enemy" && encounter.combat && encounterVisible(encounter))
      .map((encounter) => ({
        id: encounter.id,
        name: localisedHull(encounter.hullId, t)?.name ?? t("sea.target.hostileSail"),
        hullId: encounter.hullId,
        x: encounter.x,
        y: encounter.y,
        combat: encounter.combat,
      }));

    // The yard the enemy holds is a hostile of her own (S93): she belongs on their side of
    // the roster, with the occupiers' garrison as her crew, so the player can read the fight
    // she has to win.
    const occupiedRow = occupiedFortCombatant();
    if (occupiedRow) {
      hostile.push({ id: "fort", name: t("sea.fort.name"), ...activeFortPosition(), combat: occupiedRow });
    }

    const roster = duelRoster({
      ours: own,
      theirs: hostile,
      engageRadiusM: COMBAT.engageRadiusM,
      ship: state.world.ship,
    });

    // S326: the panel is ALWAYS on the screen. Without a fight it is folded, not hidden: the player
    // asked to keep it in sight (verbatim) "el panel de combate se va a ver siempre, pero si no hay
    // combate esta minimizado, aunque se puede agrandar manualmente".
    //
    // S327: the player's own choice wins. `setDuelFolded` only touches the fold when the player has
    // not taken it over, so a panel she unfolded by hand stays unfolded with no fight to show, and
    // the fight unfolds it by itself when one starts.
    els.duelPanel.classList.remove("is-hidden");
    if (!duelVisible(roster)) {
      duelSignature = null;
      onFight(false);
      return;
    }
    onFight(true);

    const signature = duelPanelSignature(roster, dangerVisible());
    if (signature === duelSignature) return;
    duelSignature = signature;

    els.duelOurs.textContent = "";
    els.duelTheirs.textContent = "";
    for (const entry of roster) {
      const row = document.createElement("div");
      row.className = `duel-row is-${entry.side}`;
      row.dataset.shipId = String(entry.id);

      const head = document.createElement("div");
      head.className = "duel-head";
      const name = document.createElement("span");
      name.className = "duel-name";
      name.textContent = entry.name;
      head.append(name);
      // The danger number sits next to the name (S142-C), own hulls and enemies alike,
      // so the player compares two ships without leaving the panel. It is a label: the
      // fight does not read it (S142-B).
      if (dangerVisible()) {
        // A number the model could not produce reads as a dash, never as `NaN` (S142): a
        // stale module served from cache must not turn the panel into an error message.
        const label = dangerLabel(entry.danger);
        const danger = document.createElement("span");
        danger.className = "duel-danger";
        danger.dataset.danger = label === null ? "" : String(label);
        danger.title = label === null ? t("sea.danger.unknown") : t("sea.danger.title", { danger: fmtInt.format(label) });
        danger.textContent = label === null ? "—" : fmtInt.format(label);
        head.append(danger);
      }
      const distance = document.createElement("span");
      distance.className = "duel-distance";
      distance.textContent = Number.isFinite(entry.distanceM)
        ? t("sea.duel.distance", { distance: fmtInt.format(Math.round(entry.distanceM)) })
        : "";
      head.append(distance);

      const bars = document.createElement("div");
      bars.className = "duel-bars";
      for (const [key, label] of [
        ["hull", "sea.hull"],
        ["rigging", "sea.rigging"],
        ["crew", "sea.crew"],
      ]) {
        const bar = document.createElement("div");
        bar.className = `duel-bar duel-bar-${key}`;
        const fill = document.createElement("div");
        fill.className = `duel-fill duel-fill-${key}`;
        fill.style.width = `${Math.round(conditionShare(entry[key]) * 100)}%`;
        bar.title = `${t(label)}: ${Math.round(entry[key])} %`;
        bar.append(fill);
        bars.append(bar);
      }

      row.append(head, bars);
      // S194: each hull goes to the column of her own side, so the two lines never mix.
      (entry.side === "theirs" ? els.duelTheirs : els.duelOurs).append(row);
    }
  };
}

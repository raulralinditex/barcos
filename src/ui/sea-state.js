/**
 * The live state of the sea screen (S191), in one object instead of 26 loose module
 * bindings.
 *
 * This is not a new rule and it changes no behaviour: it is the same defaults `ui/sea.js`
 * already had, gathered in one place. It exists because the screen had grown to 4105 lines
 * in twelve sections, and **no section was independent**: each one read between 11 and 33
 * module bindings (`boot state` 32, `combat` 33, `main loop` 29). Moving a section out
 * without a single place to read the state from would break the screen rather than clean it.
 *
 * With the state as one object, a section can be handed what it needs and moved.
 *
 * Boot-owned fields deliberately do not exist yet: `yards` is attached by the sea's
 * boot after saved and mode-specific yards have been reconciled (it may be null).
 * `activeYardId` is attached by fort resolution once a nearby yard is known. Before
 * those steps, both reads return undefined and neither is an own property. Keep that
 * distinction: adding default properties is not required to document their lifecycle.
 *
 * Fleet-save ownership is not screen state: `lostHullIds` and `seaHoldsChanged` stay
 * private to sea.js. Losses persist for the voyage; hold claims are consumed by the
 * merge that publishes them, so a later yard purchase cannot be overwritten.
 *
 * Every collection is created per call on purpose: two voyages must never share an escorts
 * list or a wake.
 */

/**
 * The screen's own controls and per-frame readings. These are the fields the player moves
 * (throttle, helm) and the ones that change every frame (keys, wake, banner timer).
 */
function createSeaUi() {
  return {
    /** Simulation steps per frame: 1, 2, 4 or 8, cycled by the time-warp key (S31). */
    timeScale: 1,
    /** Automatic fire (S47): the shipyard check, read once when the sea opens. */
    autoFire: true,
    /** Whether an enemy was engaged on the last step, so S43 acts only on the edge. */
    wasEngaged: false,
    throttle: 0,
    rudder: 0,
    keys: new Set(),
    trail: [],
    bannerUntil: 0,
    // S382: a wreck pays gold and cargo in one step, and the cargo banner says who kept it, so it
    // holds the area instead of being overwritten by the gold line of the same frame.
    cargoBannerUntil: 0,
    lastEnemyWarning: 0,
  };
}

/**
 * One sea's state.
 *
 * `fleet` and `runtimeShip` can be seeded by the caller, because the module loads the saved
 * fleet before it can build the state; everything else starts at the value the module
 * already used.
 */
export function createSeaState({ fleet = { ships: [], captainId: null }, runtimeShip = null } = {}) {
  return {
    /** The camera, or null before the first frame (S166). */
    camera: null,
    /**
     * Whether the hand is steering the captain right now (S469/S471).
     *
     * The destination mark is not painted while this is true: the pointer already says where the
     * destination is, and a mark chasing it under the cursor is noise on top of the answer.
     */
    steering: false,
    /**
     * How close the sea is drawn (S430), as pixels per metre. It starts undefined so the screen's
     * own default applies; the wheel is the only thing that changes it, and it is not saved: a
     * voyage reopens at the scale the game shipped with, which is the one the player learned.
     */
    zoomScale: null,

    /** The fleet sheet, reassigned whenever a hull's condition changes (S22, S23). */
    fleet,
    /** The hull the player is sailing, or the parked hull she is only looking at (S207). */
    runtimeShip,
    /**
     * Whether the sea is being WATCHED instead of sailed (S207): nobody is afloat, so nothing is
     * steered, ordered or fired, and the fleet sheet is never written. The world still runs.
     */
    watcher: false,

    /** The screen's own controls and per-frame readings. */
    ui: createSeaUi(),

    /** The sea as the model sees it, or null before the first voyage. */
    world: null,

    /**
     * The sea's geography (S337), derived from the world's seed and cached here.
     *
     * It is not saved: the map is a pure function of the seed (S338), so a voyage that carries her
     * seed carries her coast. `terrainFor()` rebuilds it whenever the world she belongs to changes,
     * which is what keeps a reload and a brand-new sea from sharing one island layout.
     */
    terrain: null,
    terrainSeed: null,
    gold: 0,
    goldEarned: 0,
    markets: {},
    /**
     * The trade missions afloat, one per captain (S395). It rides in the sea save under
     * `missions`, so a reload puts every merchant back on the business she was about.
     */
    missions: {},
    /**
     * The trade order the player's own hand suspended (S396). It lives here and not in the save:
     * a trip interrupted by steering is resumed in the same session, and a reload puts the
     * merchant back on her mission from her record.
     */
    parkedTradeOrder: null,
    // What the sea has not yet applied to the stored record (S151): the clock the ports
    // recover on, and the purse as the sea last agreed it with that record.
    marketElapsedS: 0,
    goldSynced: 0,
    playerCombat: null,
    /**
     * The crew's reserve of every hull at sea, in seconds of game time, keyed by hull id
     * (S67, S132). Each hull carries her own days of provisions and burns only her own.
     */
    supplyByHull: {},
    /** Whether the player has been told her guns are dry (S121). */
    dryWarned: false,
    /** The shipyard as a combatant (S74), kept in the save so her damage survives a reload. */
    fortCombat: null,
    /** Victories the player has won, which is what grows the yard's battery (S74). */
    victories: 0,
    /** The escorts at sea (S36). */
    escorts: [],
    gameOver: false,
    gameOverAt: 0,
    gameOverShown: false,
    /**
     * S260-C: the conquest was won and the screen was already shown. It is a latch, not a
     * countdown, because the victory is the end of the voyage and not a moment inside it: the
     * player asked for the screen once, not a screen that comes back every second.
     */
    victoryShown: false,
    /** S260-C: when the victory screen was shown, so it waits for the last banner to be read. */
    victoryAt: 0,
    /** The one-shot effects of the current frame. */
    fx: [],
    /**
     * The squadrons that are not holding the helm (S155-D): her own captain hull, her own
     * formation and the standing orders she was last given.
     */
    squadrons: [],
    /**
     * The combatant of every captain afloat, keyed by hull id (S155-C). The active
     * captain's lives in `playerCombat`; the others live here.
     */
    captainCombat: new Map(),
    /**
     * What the active squadron was ordered to do besides the helm (S155-F/G), or null when
     * the helm is the player's.
     */
    activeOrder: null,
    /**
     * S264-E: the destination every OTHER captain afloat is sailing, by hull id.
     *
     * A destination cannot live in her squadron record and be advanced by the sea's own order
     * code: the arrival check and the pick-up round both need the encounters of the water, which
     * only the screen has. So the parked record carries the TRIP (the point she keeps sailing) and
     * this map carries the live order of the captain who is not steered, so taking her helm again
     * gives her back exactly the order she was following.
     */
    captainOrders: new Map(),
    /** The initial position is seeded at boot, so only movement into port counts. */
    wasInPort: false,
    /** The level the sea is showing, so a clear is announced once (S140-G). */
    announcedLevel: 1,
    /** A cleared level whose banner is waiting for the current one to finish (S140-G). */
    pendingLevel: null,
  };
}

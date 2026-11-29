import { Execution, Game, PlayerType } from "../game/Game";
import { GameID } from "../Schemas";
import { SpawnExecution } from "./SpawnExecution";

export class SpawnTimerExecution implements Execution {
  private mg: Game;
  private placedLatecomers = false;

  constructor(private gameID: GameID = "") {}

  init(mg: Game): void {
    this.mg = mg;
  }

  tick(): void {
    const lastPhaseTick = this.mg.config().numSpawnPhaseTurns();
    if (!this.placedLatecomers && this.mg.ticks() >= lastPhaseTick) {
      this.placedLatecomers = true;
      this.placeHumansWithoutSpawn();
    }
    if (this.mg.ticks() > lastPhaseTick) {
      this.mg.endSpawnPhase();
    }
  }

  // A connected human who has no territory when the spawn phase closes is
  // placed at a random spawn instead of being left out of the game. Their
  // pick may never have reached the simulation in time: a client still
  // loading the map, or running behind the server, sends a spawn intent that
  // lands after the phase and is refused (SpawnExecution), and the game then
  // went on without them. Queued on the last spawn-phase tick so they run
  // right after a pick sent on that tick, which keeps its chosen tile.
  // Nations mode places every country itself.
  private placeHumansWithoutSpawn(): void {
    if (this.mg.config().isNationsMode()) return;
    for (const player of this.mg.allPlayers()) {
      if (
        player.type() !== PlayerType.Human ||
        player.hasSpawned() ||
        player.isDisconnected()
      ) {
        continue;
      }
      this.mg.addExecution(
        new SpawnExecution(this.gameID, player.info(), undefined, false, true),
      );
    }
  }

  isActive(): boolean {
    return this.mg.inSpawnPhase();
  }

  activeDuringSpawnPhase(): boolean {
    return true;
  }
}

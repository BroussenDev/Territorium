import { Executor } from "../../../src/core/execution/ExecutionManager";
import {
  Game,
  GameType,
  PlayerInfo,
  PlayerType,
} from "../../../src/core/game/Game";
import { TileRef } from "../../../src/core/game/GameMap";
import { setup } from "../../util/Setup";

// A private lobby: its host and the players who joined it. Each must end the
// spawn phase with territory, whether or not their pick reached the
// simulation in time (a client still loading the map, or running behind the
// server, sends a pick that lands after the phase and is refused).
const host = new PlayerInfo("Host", PlayerType.Human, "host_c", "host_p", true);
const guest = new PlayerInfo("Guest", PlayerType.Human, "guest_c", "guest_p");

async function privateLobby(
  extra: Record<string, unknown> = {},
): Promise<{ game: Game; executor: Executor }> {
  const game = await setup(
    "big_plains",
    { gameType: GameType.Private, ...extra },
    [host, guest],
    undefined,
    undefined,
    false,
  );
  const executor = new Executor(game, "lobby_game", "host_c");
  game.addExecution(executor.spawnTimer());
  return { game, executor };
}

function pick(executor: Executor, game: Game, clientID: string, t: TileRef) {
  game.addExecution(
    executor.createExec({ type: "spawn", tile: t, clientID } as never),
  );
}

function landTile(game: Game, x: number, y: number): TileRef {
  const t = game.ref(x, y);
  expect(game.isLand(t)).toBe(true);
  return t;
}

function runPastSpawnPhase(game: Game) {
  const end = game.config().numSpawnPhaseTurns() + 5;
  while (game.ticks() < end) game.executeNextTick();
  expect(game.inSpawnPhase()).toBe(false);
}

describe("Spawning in a private lobby", () => {
  test("the host and a player who pick in time keep their tiles", async () => {
    const { game, executor } = await privateLobby();
    const hostTile = landTile(game, 20, 20);
    const guestTile = landTile(game, 80, 80);
    game.executeNextTick();
    pick(executor, game, "host_c", hostTile);
    pick(executor, game, "guest_c", guestTile);
    runPastSpawnPhase(game);

    expect(game.playerByClientID("host_c")!.spawnTile()).toBe(hostTile);
    expect(game.playerByClientID("guest_c")!.spawnTile()).toBe(guestTile);
  });

  test("a host whose pick lands after the spawn phase is still placed", async () => {
    const { game, executor } = await privateLobby();
    const guestTile = landTile(game, 80, 80);
    game.executeNextTick();
    pick(executor, game, "guest_c", guestTile);
    runPastSpawnPhase(game);

    // The host's client was behind: its pick reaches a game already underway.
    pick(executor, game, "host_c", landTile(game, 20, 20));
    game.executeNextTick();
    game.executeNextTick();

    const hostPlayer = game.playerByClientID("host_c")!;
    expect(hostPlayer.hasSpawned()).toBe(true);
    expect(hostPlayer.numTilesOwned()).toBeGreaterThan(0);
    expect(hostPlayer.isAlive()).toBe(true);
    // The late pick does not move the placement either.
    expect(hostPlayer.spawnTile()).not.toBe(game.ref(20, 20));
    expect(game.playerByClientID("guest_c")!.spawnTile()).toBe(guestTile);
  });

  test("players who never picked are placed when the phase ends", async () => {
    const { game } = await privateLobby();
    runPastSpawnPhase(game);
    game.executeNextTick();

    for (const clientID of ["host_c", "guest_c"]) {
      const p = game.playerByClientID(clientID)!;
      expect(p.hasSpawned()).toBe(true);
      expect(p.numTilesOwned()).toBeGreaterThan(0);
      expect(game.isLand(p.spawnTile()!)).toBe(true);
    }
  });

  test("a pick sent on the last spawn-phase tick keeps its tile", async () => {
    const { game, executor } = await privateLobby();
    const hostTile = landTile(game, 20, 20);
    const last = game.config().numSpawnPhaseTurns();
    while (game.ticks() < last) game.executeNextTick();
    pick(executor, game, "host_c", hostTile);
    runPastSpawnPhase(game);

    expect(game.playerByClientID("host_c")!.spawnTile()).toBe(hostTile);
  });

  test("a player who left before the end is not placed", async () => {
    const { game } = await privateLobby();
    game.playerByClientID("guest_c")!.markDisconnected(true);
    runPastSpawnPhase(game);
    game.executeNextTick();

    expect(game.playerByClientID("guest_c")!.hasSpawned()).toBe(false);
    expect(game.playerByClientID("host_c")!.hasSpawned()).toBe(true);
  });
});

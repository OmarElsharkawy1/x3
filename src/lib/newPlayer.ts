import { nameKey, tidyName } from "./names";
import type { Player } from "./types";

// Someone new isn't on the shared list until an organizer approves them: a player box holds this in their place.
const NEW = "new";
export const isNew = (id: string | null) => id === NEW;
export const newPlayer = async (name: string): Promise<Player> => ({ id: NEW, name: tidyName(name), nameKey: nameKey(name) }) as Player;
/** Everyone on the list, and the stand-in for the new name if there is one. */
export const withNew = (players: Player[], name: string | null): Player[] =>
  (name ? [...players, { id: NEW, name, nameKey: nameKey(name) } as Player] : players);

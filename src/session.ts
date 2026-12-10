import { createContext, useContext } from "react";
import type { Session } from "./data/hooks";

export const SessionContext = createContext<Session | null>(null);
export const useSessionContext = () => {
  const s = useContext(SessionContext);
  if (!s) throw new Error("SessionContext missing");
  return s;
};

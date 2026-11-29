"use client";

import { createContext, useContext } from "react";
import type { AutoScope } from "@/lib/auto-scope";

const ScopeContext = createContext<AutoScope | undefined>(undefined);

/** Which stage's Automations & AI this is (lib/auto-scope.ts). None: everything. */
export const AutoScopeProvider = ScopeContext.Provider;
export const useAutoScope = () => useContext(ScopeContext);

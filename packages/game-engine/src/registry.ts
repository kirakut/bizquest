import type { AnyGamePlugin } from './types';

/**
 * Registry of game types. The app and the server look games up by id,
 * so a new game is one register() call plus its UI component.
 */
const plugins = new Map<string, AnyGamePlugin>();

export function registerGame(plugin: AnyGamePlugin): void {
  if (plugins.has(plugin.id)) {
    throw new Error(`Game "${plugin.id}" is already registered`);
  }
  plugins.set(plugin.id, plugin);
}

export function getGame(id: string): AnyGamePlugin {
  const plugin = plugins.get(id);
  if (!plugin) throw new Error(`Unknown game type "${id}"`);
  return plugin;
}

export function listGames(): AnyGamePlugin[] {
  return [...plugins.values()];
}

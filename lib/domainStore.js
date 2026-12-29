// Persistence for the domain registry (data/domains.json in the content repo).
import { readDataFile, writeDataFile } from './store.js';

const REGISTRY_PATH = 'data/domains.json';

export async function loadDomainRegistry() {
  const data = await readDataFile(REGISTRY_PATH);
  if (!data || typeof data !== 'object' || !Array.isArray(data.domains)) {
    return { version: 1, updatedAt: null, domains: [] };
  }
  return { version: 1, ...data, domains: data.domains };
}

export async function saveDomainRegistry(registry, message) {
  return writeDataFile(REGISTRY_PATH, registry, message || 'domains: update registry');
}

export async function loadRoutingRegistry() {
  try {
    return await loadDomainRegistry();
  } catch {
    // A storage hiccup must never route a request to the wrong tenant.
    return { version: 1, domains: [] };
  }
}

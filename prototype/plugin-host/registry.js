import { AI_STUDIO_MANIFEST } from '../plugins/ai-studio/manifest.js';
import { CHEM_DEMO_MANIFEST } from '../plugins/chem-demo/manifest.js';
import * as aiAdapter from '../plugins/ai-studio/adapter.js';
import * as chemAdapter from '../plugins/chem-demo/adapter.js';
import { sampleAiTemplateDraft, sampleChemTemplateDraft } from './samples.js';

const adapters = {
  [AI_STUDIO_MANIFEST.pluginId]: {
    manifest: AI_STUDIO_MANIFEST,
    adapter: aiAdapter,
    sampleDraft: sampleAiTemplateDraft,
  },
  [CHEM_DEMO_MANIFEST.pluginId]: {
    manifest: CHEM_DEMO_MANIFEST,
    adapter: chemAdapter,
    sampleDraft: sampleChemTemplateDraft,
  },
};

export function listRegisteredPlugins() {
  return Object.values(adapters).map((entry) => entry.manifest);
}

export function getAdapter(pluginId) {
  return adapters[pluginId] || null;
}

export function ensurePluginsRegistered(lab, registerPlugin) {
  for (const entry of Object.values(adapters)) {
    if (!lab.plugins[entry.manifest.pluginId]) {
      registerPlugin(lab, entry.manifest);
    }
  }
}

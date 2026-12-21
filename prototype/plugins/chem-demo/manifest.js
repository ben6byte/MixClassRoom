import { PROTOCOL_VERSION } from '../../plugin-host/contract.js';

export const CHEM_DEMO_MANIFEST = Object.freeze({
  pluginId: 'miframe.chem-demo',
  name: '虚拟化学接口样例',
  pluginVersion: '0.1.0',
  protocolRange: [PROTOCOL_VERSION],
  projectFormatVersion: '1',
  enabled: true,
  capabilities: [
    'configure',
    'validateAssignment',
    'initializeOrResume',
    'saveWorkspace',
    'observe',
    'questionAnchor',
    'prepareResults',
    'submitCoordinate',
    'prepareInputs',
  ],
  inputSlots: [
    { slotId: 'conditions', kind: 'structured_data', maxCount: 1, required: true },
    { slotId: 'record-template', kind: 'structured_data', maxCount: 1, required: true },
  ],
  /** 故意不声明 video，用于 P01 能力拒绝 */
  outputKinds: [
    'structured_data',
    'document',
    'text',
    'project',
    'evidence',
    'chem.measurements.v1',
  ],
  entrypoints: {
    configure: 'plugins/chem-demo/ui.js#configure',
    runtime: 'plugins/chem-demo/ui.js#runtime',
    observe: 'plugins/chem-demo/ui.js#observe',
  },
  errorTypes: [
    'INPUT_INVALID',
    'ASSET_UNAVAILABLE',
    'REVISION_CONFLICT',
    'REQUIRED_RESULT_MISSING',
  ],
  extensionSchema: 'chem.exercise.v1',
  disclaimer: '本样例仅验证通用接口，不宣称真实化学仿真或专业准确性。',
});

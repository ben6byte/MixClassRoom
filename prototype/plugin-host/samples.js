import { PROTOCOL_VERSION } from './contract.js';

/** 演示角色图：内联 SVG data URL，明确标注为演示素材 */
export const DEMO_CHARACTER_A = {
  assetId: 'demo-character-a',
  version: 1,
  label: '角色甲（演示素材）',
  mime: 'image/svg+xml',
  demo: true,
  dataUrl: 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="200" viewBox="0 0 160 200"><rect width="160" height="200" fill="#f2f2f2"/><circle cx="80" cy="70" r="28" fill="#bbb"/><rect x="45" y="110" width="70" height="70" rx="12" fill="#999"/><text x="20" y="190" font-size="12" fill="#444">演示角色甲</text></svg>`),
};

export const DEMO_CHARACTER_B = {
  assetId: 'demo-character-b',
  version: 1,
  label: '角色乙（演示素材）',
  mime: 'image/svg+xml',
  demo: true,
  dataUrl: 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="200" viewBox="0 0 160 200"><rect width="160" height="200" fill="#ececec"/><circle cx="80" cy="70" r="28" fill="#888"/><rect x="45" y="110" width="70" height="70" rx="12" fill="#666"/><text x="20" y="190" font-size="12" fill="#333">演示角色乙</text></svg>`),
};

export const DEMO_SCRIPT = {
  assetId: 'demo-script',
  version: 2,
  label: '样例剧本（演示）',
  text: [
    '外景 咖啡馆门口 日',
    '甲站在门口，乙从街角走来。',
    '甲：你来晚了。',
    '乙停住，看向店内的灯光。',
    '乙：我先看看里面。',
  ].join('\n'),
};

export function sampleAiTemplateDraft() {
  return {
    protocolVersion: PROTOCOL_VERSION,
    templateId: 'demo-ai-assignment',
    title: '一场戏的分镜练习（演示）',
    brief: '根据人物参考图与剧本，整理可编辑分镜与提示词，并选择演示成果提交。',
    plugin: { id: 'miframe.ai-studio', version: '0.1.0', projectFormatVersion: '1' },
    inputBindings: [
      {
        slotId: 'characters',
        kind: 'image',
        purpose: 'reference',
        assetRef: { assetId: DEMO_CHARACTER_A.assetId, version: 1 },
        target: { schema: 'ai.input_target.v1', role: 'canvas.reference', characterId: 'character-a' },
      },
      {
        slotId: 'characters',
        kind: 'image',
        purpose: 'reference',
        assetRef: { assetId: DEMO_CHARACTER_B.assetId, version: 1 },
        target: { schema: 'ai.input_target.v1', role: 'canvas.reference', characterId: 'character-b' },
      },
      {
        slotId: 'script',
        kind: 'document',
        purpose: 'source',
        assetRef: { assetId: DEMO_SCRIPT.assetId, version: 2 },
        target: { schema: 'ai.input_target.v1', role: 'storyboard.source' },
      },
    ],
    submissionRequirements: [
      { slotId: 'prompts', kind: 'structured_data', schema: 'ai.shot_prompt_list.v1', required: true, minCount: 1 },
      { slotId: 'selected-images', kind: 'image', required: true, minCount: 1 },
      { slotId: 'selected-videos', kind: 'video', required: false, minCount: 0 },
    ],
    extension: {
      schema: 'ai.exercise.v1',
      preparationMode: 'teacher_prepared',
      editable: ['shot_prompt', 'image_selection'],
    },
    assets: {
      [DEMO_CHARACTER_A.assetId]: DEMO_CHARACTER_A,
      [DEMO_CHARACTER_B.assetId]: DEMO_CHARACTER_B,
      [DEMO_SCRIPT.assetId]: DEMO_SCRIPT,
    },
  };
}

export function sampleChemTemplateDraft() {
  return {
    protocolVersion: PROTOCOL_VERSION,
    templateId: 'demo-chem-assignment',
    title: '变量影响观察（演示·非真实化学）',
    brief: '调整获准变量，记录模拟输出并写简短解释。不宣称真实化学仿真或专业准确性。',
    plugin: { id: 'miframe.chem-demo', version: '0.1.0', projectFormatVersion: '1' },
    inputBindings: [
      {
        slotId: 'conditions',
        kind: 'structured_data',
        purpose: 'initial',
        assetRef: { assetId: 'demo-chem-conditions', version: 1 },
        target: { schema: 'chem.input_target.v1', role: 'panel.conditions' },
      },
      {
        slotId: 'record-template',
        kind: 'structured_data',
        purpose: 'template',
        assetRef: { assetId: 'demo-chem-table', version: 1 },
        target: { schema: 'chem.input_target.v1', role: 'records.table' },
      },
    ],
    submissionRequirements: [
      { slotId: 'measurements', kind: 'structured_data', schema: 'chem.measurements.v1', required: true, minCount: 1 },
      { slotId: 'report', kind: 'document', required: true, minCount: 1 },
    ],
    extension: {
      schema: 'chem.exercise.v1',
      variables: [
        { id: 'temp_c', label: '温度', unit: '°C', min: 20, max: 80, step: 5, default: 25 },
        { id: 'conc_m', label: '浓度', unit: 'mol/L', min: 0.1, max: 1.0, step: 0.1, default: 0.5 },
      ],
    },
    assets: {
      'demo-chem-conditions': {
        assetId: 'demo-chem-conditions',
        version: 1,
        label: '初始条件（演示）',
        data: { temp_c: 25, conc_m: 0.5, note: '模拟边界：数值仅为接口演示' },
      },
      'demo-chem-table': {
        assetId: 'demo-chem-table',
        version: 1,
        label: '记录表模板（演示）',
        columns: [
          { id: 'run', label: '轮次' },
          { id: 'temp_c', label: '温度 (°C)' },
          { id: 'conc_m', label: '浓度 (mol/L)' },
          { id: 'reading', label: '模拟读数' },
          { id: 'note', label: '观察' },
        ],
      },
    },
  };
}

/** 化学若误配视频必交，用于能力拒绝样例 */
export function sampleChemInvalidVideoRequirement() {
  const draft = sampleChemTemplateDraft();
  draft.submissionRequirements = [
    ...draft.submissionRequirements,
    { slotId: 'selected-videos', kind: 'video', required: true, minCount: 1 },
  ];
  return draft;
}

/**
 * 最小化学接口样例（FIX02：按绑定解析素材；运行前有限数值校验）。
 */

import { ERROR_CODES, makeError, ok } from '../../plugin-host/contract.js';

function clone(v) {
  return v == null ? v : structuredClone(v);
}

export function prepareInputs(draft) {
  const assets = draft.assets || {};
  for (const binding of draft.inputBindings || []) {
    const ref = binding.assetRef;
    if (!ref?.assetId) {
      return makeError(ERROR_CODES.INPUT_INVALID, `输入槽 ${binding.slotId} 缺少 assetRef`, {
        location: binding.slotId,
      });
    }
    if (ref.missing || !assets[ref.assetId]) {
      return makeError(ERROR_CODES.ASSET_UNAVAILABLE, `素材不可用：${binding.slotId}`, {
        location: binding.slotId,
        extra: { assetId: ref.assetId },
      });
    }
    const asset = assets[ref.assetId];
    if (ref.version != null && asset.version != null && Number(ref.version) !== Number(asset.version)) {
      return makeError(ERROR_CODES.ASSET_UNAVAILABLE, `素材版本不符：${binding.slotId}`, {
        location: binding.slotId,
        extra: { expected: ref.version, actual: asset.version },
      });
    }
  }

  const conditionsBinding = (draft.inputBindings || []).find((b) => b.slotId === 'conditions');
  const tableBinding = (draft.inputBindings || []).find((b) => b.slotId === 'record-template');
  if (!conditionsBinding?.assetRef?.assetId) {
    return makeError(ERROR_CODES.INPUT_INVALID, '缺少条件绑定', { location: 'conditions' });
  }
  if (!tableBinding?.assetRef?.assetId) {
    return makeError(ERROR_CODES.INPUT_INVALID, '缺少记录表绑定', { location: 'record-template' });
  }

  const conditionsAsset = assets[conditionsBinding.assetRef.assetId];
  const tableAsset = assets[tableBinding.assetRef.assetId];
  if (!conditionsAsset?.data) {
    return makeError(ERROR_CODES.ASSET_UNAVAILABLE, '条件素材无 data', {
      location: 'conditions',
      extra: { assetId: conditionsBinding.assetRef.assetId },
    });
  }
  if (!tableAsset?.columns) {
    return makeError(ERROR_CODES.ASSET_UNAVAILABLE, '记录表素材无 columns', {
      location: 'record-template',
      extra: { assetId: tableBinding.assetRef.assetId },
    });
  }

  const conditions = clone(conditionsAsset.data);
  const table = { columns: clone(tableAsset.columns) };
  const variables = clone(draft.extension?.variables || []);

  for (const v of variables) {
    if (conditions[v.id] == null) conditions[v.id] = v.default;
    if (v.unit && conditions[`${v.id}__unit`] == null) conditions[`${v.id}__unit`] = v.unit;
  }

  return ok({
    id: 'prep-chem-demo',
    version: 1,
    status: 'confirmed',
    method: 'schema_map_v1',
    sourceInputVersions: (draft.inputBindings || []).map((b) => clone(b.assetRef)).filter(Boolean),
    objects: [
      { type: 'conditions', data: conditions },
      { type: 'table', columns: table.columns },
    ],
    warnings: ['演示数据；非实验室规程，非已验证仿真模型'],
    needsConfirm: false,
    demo: true,
  });
}

export function buildInitialProject(preparation, launchPack) {
  const conditionsObj = preparation?.objects?.find((o) => o.type === 'conditions');
  const tableObj = preparation?.objects?.find((o) => o.type === 'table');
  return {
    schema: 'chem.project.v1',
    currentStage: 'adjust_variables',
    selectedObjectId: 'conditions',
    conditions: clone(conditionsObj?.data || {}),
    variables: clone(launchPack?.extension?.variables || []),
    table: {
      columns: clone(tableObj?.columns || []),
      rows: [],
    },
    report: '',
    runs: [],
    results: [],
    meta: {
      disclaimer: '接口演示 · 非真实化学仿真',
      demo: true,
    },
  };
}

export function runSimulation(project) {
  const beforeRows = project.table?.rows?.length || 0;
  const temp = Number(project.conditions.temp_c);
  const conc = Number(project.conditions.conc_m);
  if (!Number.isFinite(temp) || !Number.isFinite(conc)) {
    return makeError(ERROR_CODES.INPUT_INVALID, '温度／浓度必须为有限数值', {
      location: 'conditions',
      extra: { temp_c: project.conditions.temp_c, conc_m: project.conditions.conc_m },
    });
  }
  for (const v of project.variables || []) {
    const val = Number(project.conditions[v.id]);
    if (!Number.isFinite(val)) {
      return makeError(ERROR_CODES.INPUT_INVALID, `${v.label} 必须为有限数值`, { location: v.id });
    }
    if (Number.isFinite(v.min) && val < v.min) {
      return makeError(ERROR_CODES.INPUT_INVALID, `${v.label} 低于允许范围`, { location: v.id });
    }
    if (Number.isFinite(v.max) && val > v.max) {
      return makeError(ERROR_CODES.INPUT_INVALID, `${v.label} 高于允许范围`, { location: v.id });
    }
  }
  const reading = Number((temp * conc * 0.1).toFixed(3));
  if (!Number.isFinite(reading)) {
    return makeError(ERROR_CODES.INPUT_INVALID, '模拟读数无效', { location: 'reading' });
  }
  const run = {
    runId: `run-${(project.runs?.length || 0) + 1}`,
    temp_c: temp,
    conc_m: conc,
    reading,
    at: new Date().toISOString(),
    note: '模拟输出（无专业含义）',
  };
  project.runs = [...(project.runs || []), run];
  project.table.rows = [
    ...project.table.rows,
    {
      run: project.runs.length,
      temp_c: temp,
      conc_m: conc,
      reading,
      note: run.note,
    },
  ];
  if (project.table.rows.length !== beforeRows + 1) {
    return makeError(ERROR_CODES.INPUT_INVALID, '记录写入异常');
  }
  project.currentStage = 'record';
  project.selectedObjectId = `row-${project.table.rows.length}`;
  syncResults(project);
  return ok({ run: clone(run), project });
}

export function syncResults(project) {
  project.results = [
    {
      slotId: 'measurements',
      kind: 'structured_data',
      schema: 'chem.measurements.v1',
      data: { rows: clone(project.table.rows), runs: clone(project.runs) },
      ingestionStatus: 'stored',
      demo: true,
    },
    {
      slotId: 'report',
      kind: 'document',
      text: project.report || '',
      ingestionStatus: project.report?.trim() ? 'stored' : 'missing',
      invalid: !project.report?.trim(),
      demo: true,
    },
  ];
  return project;
}

export function setCondition(project, id, value) {
  project.conditions = { ...project.conditions, [id]: value };
  project.selectedObjectId = 'conditions';
  return ok({ project });
}

export function setReport(project, text) {
  project.report = text;
  project.currentStage = 'report';
  syncResults(project);
  return ok({ project });
}

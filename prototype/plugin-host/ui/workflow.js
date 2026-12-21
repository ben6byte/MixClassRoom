/**
 * FIX07：创作室阶段／下一步派生（只读状态，不写宿主存储）。
 * 日常主操作优先；诊断信息由壳层折叠展示。
 */

import { DEMO_CHARACTER_A, DEMO_CHARACTER_B } from '../samples.js';

/** 与界面文案一致：栅格 data URL + 仅内置演示 SVG。 */
export const STUDIO_IMAGE_SUPPORT_COPY =
  '支持 PNG／JPEG／WebP／GIF 栅格 data URL；SVG 仅内置演示角色甲／乙';

const TRUSTED_DEMO_SVG_DATA_URLS = new Set([
  DEMO_CHARACTER_A.dataUrl,
  DEMO_CHARACTER_B.dataUrl,
]);

export const STUDIO_STAGES = {
  TEACHER_SETUP: 'teacher_setup',
  TEACHER_PREPARE: 'teacher_prepare',
  TEACHER_CONFIRM: 'teacher_confirm',
  TEACHER_COURSE_PUBLISH: 'teacher_course_publish',
  TEACHER_BIND: 'teacher_bind',
  TEACHER_PUBLISH: 'teacher_publish',
  STUDENT_WORK: 'student_work',
  TEACHER_GUIDE: 'teacher_guide',
  READY_SUBMIT: 'ready_submit',
  SUBMITTED: 'submitted',
};

/**
 * @param {object} input
 * @returns {{ stage: string, headline: string, nextSteps: string[], blockers: string[], versionNote: string }}
 */
export function deriveWorkflow(input = {}) {
  const {
    role = 'teacher',
    view = 'configure',
    hasTemplate = false,
    hasDraft = false,
    hasPreparationCandidate = false,
    preparationConfirmed = false,
    hasPluginExercise = false,
    hasCoursePublication = false,
    /** @deprecated 仅有课堂绑定≠本插件可启动；请用 sessionHasPluginTemplate */
    sessionBound = false,
    /** 当前课堂发布快照是否实际含目标插件模板 */
    sessionHasPluginTemplate = false,
    boundPublicationLabel = '',
    boundTemplateVersion = null,
    latestPluginPublicationLabel = '',
    latestPluginTemplateVersion = null,
    confirmedTemplateVersion = null,
    hasAttempt = false,
    syncStatus = '',
    hasTouched = false,
    manifest = null,
    workspaceRevision = null,
    requiredSlots = [],
    manifestItems = [],
    submissionCount = 0,
    questionCount = 0,
    pendingGuidance = 0,
  } = input;

  // 当前课堂是否真能启动本插件：显式 sessionHasPluginTemplate，否则回退 hasTemplate
  // （不得用 sessionBound：旧发布绑定≠含本插件）
  const canLaunchInSession = typeof input.sessionHasPluginTemplate === 'boolean'
    ? sessionHasPluginTemplate
    : Boolean(hasTemplate);

  const blockers = [];
  const nextSteps = [];
  let stage = STUDIO_STAGES.TEACHER_SETUP;
  let headline = '准备任务';
  let versionNote = '';

  if (role === 'teacher' && view === 'configure') {
    // 依据草稿／候选／确认／课程发布／「当前课堂是否含本插件」分阶段
    if (!hasDraft) {
      stage = STUDIO_STAGES.TEACHER_SETUP;
      headline = '载入／编辑任务草稿';
      nextSteps.push('载入样例配置并准备分镜候选');
    } else if (!hasPreparationCandidate) {
      stage = STUDIO_STAGES.TEACHER_PREPARE;
      headline = '准备分镜候选';
      nextSteps.push('点击「准备分镜／初始化」生成候选');
    } else if (!preparationConfirmed || !hasPluginExercise) {
      stage = STUDIO_STAGES.TEACHER_CONFIRM;
      headline = '确认整包并发布插件任务';
      nextSteps.push('确认整包并发布插件任务（生成不可变模板版本）');
      if (!preparationConfirmed) {
        blockers.push('分镜候选尚未确认为整包');
      }
      if (!hasPluginExercise) {
        blockers.push('课程侧尚未登记已发布的插件任务');
      }
    } else if (!hasCoursePublication) {
      stage = STUDIO_STAGES.TEACHER_COURSE_PUBLISH;
      headline = '发布到课程';
      nextSteps.push('发布到课程，生成可供课堂选用的课程版本');
    } else if (!canLaunchInSession) {
      stage = STUDIO_STAGES.TEACHER_BIND;
      headline = '课堂选用发布版';
      nextSteps.push('到授课桌面用新课堂绑定含本插件任务的课程发布版（本页不自动绑定／不自动升级）');
      if (sessionBound && boundPublicationLabel) {
        versionNote = `当前课堂仍绑定 ${boundPublicationLabel}（无本插件任务）；课程已有可选用发布${latestPluginPublicationLabel ? `（${latestPluginPublicationLabel}）` : ''}。旧课堂不自动升级`;
      } else {
        versionNote = '插件任务与课程版本已就绪，等待课堂选用';
      }
      blockers.push('当前课堂发布快照尚不能启动本插件');
    } else {
      stage = STUDIO_STAGES.TEACHER_PUBLISH;
      headline = '任务已可授课';
      nextSteps.push('学生可在绑定课堂中启动；或继续调整草稿后重新确认／发布');
      const boundVer = boundTemplateVersion != null ? Number(boundTemplateVersion) : null;
      const latestVer = latestPluginTemplateVersion != null ? Number(latestPluginTemplateVersion) : null;
      const confirmedVer = confirmedTemplateVersion != null ? Number(confirmedTemplateVersion) : null;
      const notes = [];
      if (boundPublicationLabel) {
        notes.push(`当前课堂 ${boundPublicationLabel} → 模板 v${boundVer ?? '—'}`);
      } else {
        notes.push('当前课堂已绑定本插件模板');
      }
      if (latestVer != null && boundVer != null && latestVer > boundVer) {
        notes.push(`课程最新发布${latestPluginPublicationLabel ? ` ${latestPluginPublicationLabel}` : ''} 含模板 v${latestVer}；旧版可继续用，新课堂绑定后才用新任务`);
        nextSteps.push('若要用最新发布任务：到授课桌面开新课堂并选用最新发布版');
      }
      if (confirmedVer != null && boundVer != null && confirmedVer > boundVer) {
        notes.push(`已确认／登记模板 v${confirmedVer} 新于课堂绑定版，需重新发布到课程并换课堂选用后才会进入本课`);
      }
      versionNote = notes.join('。');
    }
  } else if (role === 'teacher' && view === 'observe') {
    stage = STUDIO_STAGES.TEACHER_GUIDE;
    headline = '观察与指导';
    if (!hasAttempt) blockers.push('当前选择键下学生尚未启动尝试');
    else {
      nextSteps.push('查看只读画布／镜头／成果');
      if (questionCount) nextSteps.push('按问题线程填写回复并发送');
      if (pendingGuidance) nextSteps.push(`处理 ${pendingGuidance} 条待验收返修`);
      else nextSteps.push('按需发过程评价或返修（可编辑正文）');
    }
  } else if (role === 'teacher' && view === 'preview') {
    stage = STUDIO_STAGES.STUDENT_WORK;
    headline = '教师预览（不可提交）';
    nextSteps.push('预览仅属 preview 身份，不写入学生成果');
  } else {
    // student workspace
    if (!hasAttempt) {
      stage = STUDIO_STAGES.STUDENT_WORK;
      headline = '启动当前尝试';
      nextSteps.push('点击「启动／恢复当前尝试」');
    } else if (submissionCount > 0 && !hasTouched && syncStatus === 'clean') {
      stage = STUDIO_STAGES.SUBMITTED;
      headline = '已有提交版本';
      nextSteps.push('可继续修改后重新固定清单并提交新版本');
    } else {
      const realManifest = isResultManifestRecord(manifest) ? manifest : null;
      const stale = isManifestStale({
        manifest: realManifest,
        workspaceRevision,
        syncStatus,
        hasTouched,
      });
      // 仅在已有真实清单时统计缺项；未固定前不误报「必交缺 N」
      const missing = realManifest
        ? missingRequiredSlots(requiredSlots, realManifest.items || manifestItems || [])
        : [];
      versionNote = formatVersionNote({
        workspaceRevision,
        manifest: realManifest,
        requiredSlots,
        missing,
      });
      if (stale || missing.length || syncStatus === 'dirty' || hasTouched) {
        stage = STUDIO_STAGES.STUDENT_WORK;
        headline = '完善作品并固定成果';
        if (hasTouched || syncStatus === 'dirty') blockers.push('有未保存编辑，请先保存');
        if (stale) blockers.push('成果清单已过期或与当前稿不一致，请重新「固定成果清单」');
        if (missing.length) blockers.push(`必交项缺失：${missing.join('、')}`);
        if (!realManifest && !hasTouched && syncStatus === 'clean') {
          nextSteps.push('先「固定成果清单」，再提交');
        } else {
          nextSteps.push('保存 → 固定成果清单 → 核对版本后提交');
        }
      } else if (realManifest) {
        stage = STUDIO_STAGES.READY_SUBMIT;
        headline = '可以提交当前清单';
        nextSteps.push(`提交清单 ${realManifest.manifestId}（rev ${realManifest.revision}）`);
      } else {
        stage = STUDIO_STAGES.STUDENT_WORK;
        headline = '固定成果后再提交';
        nextSteps.push('先「固定成果清单」，再提交');
      }
    }
  }

  return { stage, headline, nextSteps, blockers, versionNote };
}

/**
 * 真实成果清单：有 manifestId + items，且不是指导快照（snap: 键／snapshotId／bindKind）。
 * @param {object|null} entry
 * @param {string} [storageKey] lab.manifests 的键
 */
export function isResultManifestRecord(entry, storageKey = '') {
  if (!entry || typeof entry !== 'object') return false;
  const key = String(storageKey || '');
  if (key.startsWith('snap:')) return false;
  if (entry.bindKind === 'draft' || entry.bindKind === 'submission') return false;
  if (entry.snapshotId && !entry.manifestId) return false;
  const id = entry.manifestId;
  if (id == null || id === '' || typeof id !== 'string') return false;
  if (String(id).startsWith('snap:')) return false;
  if (!Array.isArray(entry.items)) return false;
  return true;
}

/**
 * 按 attempt 选取真实成果清单：先选中键，再回退最近一份；指导快照永不入选。
 */
export function pickResultManifestForAttempt(lab, attemptId, selectedId = null) {
  if (!attemptId || !lab?.manifests) return null;
  if (selectedId) {
    const hit = lab.manifests[selectedId];
    if (isResultManifestRecord(hit, selectedId) && hit.attemptId === attemptId) {
      return hit;
    }
  }
  const owned = Object.entries(lab.manifests)
    .filter(([key, m]) => isResultManifestRecord(m, key) && m.attemptId === attemptId)
    .map(([, m]) => m)
    .sort((a, b) => String(b.preparedAt || '').localeCompare(String(a.preparedAt || '')));
  return owned[0] || null;
}

const SLOT_LABELS = {
  prompts: '提示词列表',
  'selected-images': '选定图片',
  'selected-videos': '选定视频',
  measurements: '测量记录',
  report: '简短报告',
};

const KIND_LABELS = {
  structured_data: '结构化数据',
  image: '图片',
  video: '视频',
  document: '文档',
};

/** 易读必交项：标签 · kind · 数量（minCount） */
export function describeRequirement(req = {}) {
  const slotId = req.slotId || '';
  const label = req.label || SLOT_LABELS[slotId] || slotId || '未命名成果';
  const kind = KIND_LABELS[req.kind] || req.kind || '未声明类型';
  const min = req.minCount != null ? Number(req.minCount) : (req.required ? 1 : 0);
  const countNote = Number.isFinite(min) ? `至少 ${min} 项` : '';
  return {
    slotId,
    label,
    kind,
    kindRaw: req.kind || '',
    minCount: min,
    required: Boolean(req.required),
    text: countNote ? `${label}（${kind} · ${countNote}）` : `${label}（${kind}）`,
  };
}

export function listReadableRequirements(template) {
  return (template?.submissionRequirements || []).map((r) => describeRequirement(r));
}

/**
 * 可渲染图片 data URL 白名单（本原型不做通用 SVG 清洗）：
 * - PNG／JPEG／GIF／WebP 栅格 data URL
 * - 仅 samples.js 内置 DEMO_CHARACTER_A／B 的精确 SVG dataUrl
 * 拒绝其它 SVG、http／file／blob、HTML-data、javascript。
 */
export function isSafeImageDataUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed.startsWith('data:')) return false;
  if (/^data:text\/html/i.test(trimmed)) return false;
  if (/javascript:/i.test(trimmed)) return false;
  if (/^data:image\/svg\+xml/i.test(trimmed)) {
    return TRUSTED_DEMO_SVG_DATA_URLS.has(trimmed);
  }
  if (!/^data:image\/(png|jpe?g|gif|webp)(;charset=[^;,]+)?(;base64)?,/i.test(trimmed)) {
    return false;
  }
  if (/<script/i.test(trimmed)) return false;
  return true;
}

/** 是否为受信任的内置演示 SVG（精确匹配 A／B）。 */
export function isTrustedDemoSvgDataUrl(url) {
  return typeof url === 'string' && TRUSTED_DEMO_SVG_DATA_URLS.has(url.trim());
}

export function isManifestStale({
  manifest,
  workspaceRevision,
  syncStatus = '',
  hasTouched = false,
} = {}) {
  if (!isResultManifestRecord(manifest)) return false;
  if (hasTouched) return true;
  if (syncStatus && syncStatus !== 'clean') return true;
  if (workspaceRevision == null) return false;
  return Number(manifest.revision) !== Number(workspaceRevision);
}

export function missingRequiredSlots(requiredSlots = [], manifestItems = []) {
  const present = new Set(
    (manifestItems || [])
      .filter((it) => it && !it.invalid)
      .map((it) => it.slotId),
  );
  return (requiredSlots || []).filter((slotId) => !present.has(slotId));
}

export function formatVersionNote({
  workspaceRevision = null,
  manifest = null,
  requiredSlots = [],
  missing = [],
} = {}) {
  const parts = [];
  if (workspaceRevision != null) parts.push(`工作区 rev ${workspaceRevision}`);
  if (isResultManifestRecord(manifest)) {
    parts.push(`清单 ${manifest.manifestId} · rev ${manifest.revision}`);
  } else {
    parts.push('尚未固定成果清单');
  }
  if (requiredSlots.length) {
    parts.push(`必交 ${requiredSlots.length} 项${missing.length ? `（缺 ${missing.length}）` : ''}`);
  }
  return parts.join(' · ');
}

/**
 * 默认提交前闸门：拒绝静默提交过期清单。
 * 合同仍允许显式历史提交（allowHistorical=true）。
 */
export function gateDefaultSubmit({
  manifest = null,
  attemptId = null,
  workspaceRevision = null,
  syncStatus = '',
  hasTouched = false,
  requiredSlots = [],
  allowHistorical = false,
} = {}) {
  if (!attemptId) {
    return { ok: false, code: 'NO_ATTEMPT', message: '无 attempt，无法提交' };
  }
  if (!isResultManifestRecord(manifest)) {
    return {
      ok: false,
      code: 'NO_MANIFEST',
      message: '请先固定成果清单。保存当前作品后点击「固定成果清单」。',
    };
  }
  if (manifest.attemptId && manifest.attemptId !== attemptId) {
    return {
      ok: false,
      code: 'MANIFEST_SCOPE',
      message: '当前成果清单不属于本尝试，请为本尝试重新固定清单。',
    };
  }
  if (hasTouched || (syncStatus && syncStatus !== 'clean')) {
    return {
      ok: false,
      code: 'UNSAVED',
      message: '有未保存编辑。请先保存，再重新固定成果清单后提交。',
    };
  }
  const stale = isManifestStale({
    manifest,
    workspaceRevision,
    syncStatus,
    hasTouched: false,
  });
  if (stale && !allowHistorical) {
    return {
      ok: false,
      code: 'STALE_MANIFEST',
      message: `清单对应 rev ${manifest.revision}，当前工作区为 rev ${workspaceRevision}。请重新「固定成果清单」后再提交，避免静默提交旧稿。`,
    };
  }
  const missing = missingRequiredSlots(requiredSlots, manifest.items || []);
  if (missing.length) {
    return {
      ok: false,
      code: 'MISSING_REQUIRED',
      message: `必交项缺失：${missing.join('、')}。请补全后重新固定清单。`,
    };
  }
  return {
    ok: true,
    manifestId: manifest.manifestId,
    versionNote: formatVersionNote({
      workspaceRevision,
      manifest,
      requiredSlots,
      missing,
    }),
  };
}

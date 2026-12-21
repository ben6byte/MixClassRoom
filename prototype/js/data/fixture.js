import { IDS, SCHEMA_VERSION, PREP_LAYOUT_DEFAULTS } from './ids.js';
import { createCatalogItems } from './catalog.js';

const SCRIPT_LINES = [
  { id: 'DEMO-SCRIPT-001', text: '甲站在桌边，把钥匙拿在手里。乙坐着，用手按住蓝色文件夹。' },
  { id: 'DEMO-SCRIPT-002', text: '甲：“再不走，门卫要来催了。”' },
  { id: 'DEMO-SCRIPT-003', text: '乙没有抬头：“等一分钟。”' },
  { id: 'DEMO-SCRIPT-004', text: '甲：“你还要改哪儿？”乙把文件夹往自己身前收了一点：“第一页。”' },
  { id: 'DEMO-SCRIPT-005', text: '甲看向摊开的白纸：“这页你从下午就没写。”' },
  { id: 'DEMO-SCRIPT-006', text: '乙停了一下：“写了，就得真的拍。”' },
  { id: 'DEMO-SCRIPT-007', text: '甲看了看钥匙，把它放回桌上：“那先写第一镜。”' },
  { id: 'DEMO-SCRIPT-008', text: '乙把文件夹推到两人中间，拿起笔。甲拉开椅子坐下。笔尖落在纸上。结束。' },
];

const OBJECTIVES = [
  { id: 'DEMO-OBJECTIVE-001', text: '用一两句话说明两名角色在场景开始和结束时的目标及变化。' },
  { id: 'DEMO-OBJECTIVE-002', text: '在平面示意或分镜中标出人物关系轴线、摄影机位置和视线方向。' },
  { id: 'DEMO-OBJECTIVE-003', text: '设计 6—8 个镜头，使动作、道具位置与情绪变化能够连续理解。' },
  { id: 'DEMO-OBJECTIVE-004', text: '完成一段演示拍摄或拍摄方案，并根据反馈说明至少一处修改。' },
];

const TASK_BODY_V1 =
  '把一场戏拍清楚。\n\n' +
  '阅读《再等一分钟》，找出甲和乙各自想做什么，以及态度发生变化的时刻。为这场戏设计 6—8 个镜头，在分镜表中写明动作、对白或声音、机位和衔接理由。\n\n' +
  '拍摄前先检查：人物看向哪里，钥匙在哪里，文件夹由谁推动，前后镜头的动作是否接得上。完成后提交分镜表、一个演示片段和一段修改说明（说明一个镜头理由）。不能拍摄时，可以先提交带机位标记的拍摄方案，并在备注里说明原因。\n\n' +
  '可以直接引用课程知识条目，也可以从当前任务发起私密求助。AI 给出的建议可作为线索，最终镜头选择及理由由你自己说明。';

const TASK_BODY_V2D =
  '把一场戏拍清楚。\n\n' +
  '阅读《再等一分钟》，找出甲和乙各自想做什么，以及态度发生变化的时刻。为这场戏设计 6—8 个镜头，在分镜表中写明动作、对白或声音、机位和衔接理由。\n\n' +
  '拍摄前先检查：人物看向哪里，钥匙在哪里，文件夹由谁推动，前后镜头的动作是否接得上。完成后提交分镜表、一个演示片段和一段修改说明（说明一个镜头理由，并指出它对应的角色动作或情绪变化）。不能拍摄时，可以先提交带机位标记的拍摄方案，并在备注里说明原因。\n\n' +
  '可以直接引用课程知识条目，也可以从当前任务发起私密求助。AI 给出的建议可作为线索，最终镜头选择及理由由你自己说明。';

const RUBRIC_CRITERIA = [
  {
    id: 'DEMO-CRITERION-001',
    name: '叙事与角色变化',
    weight: 30,
    pass: '镜头能指出人物目标与转折，选择有理由',
    revise: '只记录对白，看不出甲为何留下',
  },
  {
    id: 'DEMO-CRITERION-002',
    name: '空间与动作连续',
    weight: 30,
    pass: '视线、人物位置和关键道具变化可理解',
    revise: '文件夹、钥匙或人物方向突变且没有解释',
  },
  {
    id: 'DEMO-CRITERION-003',
    name: '画面与声音表达',
    weight: 20,
    pass: '景别、声音和节奏服务于场景目标',
    revise: '镜头或声音遮蔽关键动作，无法辨认对白',
  },
  {
    id: 'DEMO-CRITERION-004',
    name: '交付与修改说明',
    weight: 20,
    pass: '分镜、片段／替代方案和修改说明关联清晰',
    revise: '缺交付物，反馈与返修版本无法对应',
  },
];

const REF_SHOTS = [
  {
    id: 'DEMO-SHOT-001',
    scripts: ['DEMO-SCRIPT-001', 'DEMO-SCRIPT-002', 'DEMO-SCRIPT-003'],
    sec: 10,
    framing: '双人中景；桌子同一侧固定机位',
    action: '甲持钥匙站立，乙按住文件夹；甲催促，乙说“等一分钟”',
    reason: '建立两人位置与相反状态；钥匙始终在甲手中',
  },
  {
    id: 'DEMO-SHOT-002',
    scripts: ['DEMO-SCRIPT-004'],
    sec: 8,
    framing: '乙的中近景；保持同侧视线',
    action: '乙把文件夹收近，说“第一页”',
    reason: '用动作表现回避；文件夹移动方向与上一镜一致',
  },
  {
    id: 'DEMO-SHOT-003',
    scripts: ['DEMO-SCRIPT-005'],
    sec: 8,
    framing: '甲的中近景；与上一镜视线相对',
    action: '甲看向白纸，说“这页你从下午就没写”',
    reason: '保留甲的催促；交代视线指向',
  },
  {
    id: 'DEMO-SHOT-004',
    scripts: ['DEMO-SCRIPT-006'],
    sec: 10,
    framing: '乙的近景；固定',
    action: '停顿后说“写了，就得真的拍”',
    reason: '给犹豫留时间；不要只靠对白速度表现情绪',
  },
  {
    id: 'DEMO-SHOT-005',
    scripts: ['DEMO-SCRIPT-007'],
    sec: 8,
    framing: '手与钥匙的近景',
    action: '钥匙轻放桌面，甲说“那先写第一镜”',
    reason: '以动作标记态度变化；确认落点',
  },
  {
    id: 'DEMO-SHOT-006',
    scripts: ['DEMO-SCRIPT-008'],
    sec: 10,
    framing: '回到双人中景',
    action: '乙推文件夹到中间，甲拉椅子坐下',
    reason: '回到已建立空间，体现关系变化',
  },
  {
    id: 'DEMO-SHOT-007',
    scripts: ['DEMO-SCRIPT-008'],
    sec: 6,
    framing: '笔尖与白纸的近景',
    action: '笔尖落下；保留落笔声',
    reason: '用行动结束；笔与文件夹位置接续上一镜',
  },
];

function makeBlocks(taskBody) {
  return [
    {
      id: IDS.BLOCK_010,
      type: 'script',
      title: '剧本文本：《再等一分钟》',
      stageIds: ['DEMO-STAGE-PRE', 'DEMO-STAGE-IN'],
      visibility: 'shared',
      studentContent: {
        scene: '一间安静的排练教室。桌子靠近窗，门在桌子另一侧。桌上有蓝色文件夹、白纸、笔和一串钥匙。',
        lines: SCRIPT_LINES,
      },
      teacherTip: null,
      answer: null,
      knowledgeRefs: [],
      activityId: null,
      rubricId: null,
    },
    {
      id: IDS.BLOCK_011,
      type: 'objectives',
      title: '学习目标',
      stageIds: ['DEMO-STAGE-PRE'],
      visibility: 'shared',
      studentContent: { objectives: OBJECTIVES },
      teacherTip: null,
      answer: null,
      knowledgeRefs: [],
      activityId: null,
      rubricId: null,
    },
    {
      id: IDS.BLOCK_012,
      type: 'quiz',
      title: '课前判断',
      stageIds: ['DEMO-STAGE-PRE'],
      visibility: 'shared',
      studentContent: {
        questionId: IDS.QUESTION_001,
        stem: '为了拍出人物从犹豫到行动的变化，只要对白完整，手部动作和道具位置就不必在前后镜头中保持可理解的关系。对，还是错？',
        options: [
          { id: IDS.OPTION_TRUE, label: '对' },
          { id: IDS.OPTION_FALSE, label: '错' },
        ],
      },
      teacherTip: '查看作答分布，不根据单题推断能力高低。',
      answer: {
        correctOptionId: IDS.OPTION_FALSE,
        explanation:
          '错。关键动作和道具关系可以帮助观众理解人物变化。连续性不要求画面毫无差异，而是让观众能理解动作如何衔接；有意打断连续性的表达，需要相应设计理由。',
        answerExplanationVisibility: 'after_teacher_reveal',
      },
      knowledgeRefs: [],
      activityId: IDS.ACTIVITY_001,
      rubricId: null,
    },
    {
      id: IDS.BLOCK_020,
      type: 'teacher_only',
      title: '教师诊断提示',
      stageIds: ['DEMO-STAGE-PRE', 'DEMO-STAGE-IN'],
      visibility: 'teacher_only',
      studentContent: null,
      teacherTip:
        '先让学生指出动作变化，再讨论景别，避免一开始只争论“近景好还是远景好”。\n' +
        '乙按住文件夹、甲放下钥匙、乙拿起笔，是三个可以观察的行动节点。\n' +
        '如果学生把所有镜头都设计成对话正反打，可追问：“不听对白，哪一个画面能看出甲决定留下？”\n' +
        '对“越轴”先检查观众是否还能理解空间，再讨论选择；不要将所有跨轴拍摄一律判错。\n' +
        '预留一个不依赖插件或视频播放的方案：使用纸面分镜表与文字机位说明完成活动。',
      answer: null,
      knowledgeRefs: [{ id: IDS.KNOWLEDGE_090, version: 1 }],
      activityId: null,
      rubricId: null,
    },
    {
      id: IDS.BLOCK_030,
      type: 'task',
      title: '空间与镜头任务',
      stageIds: ['DEMO-STAGE-IN'],
      visibility: 'shared',
      studentContent: { body: taskBody },
      teacherTip: '讲解时先推送人物关系轴线条目，再开放分镜实践。',
      answer: null,
      knowledgeRefs: [{ id: IDS.KNOWLEDGE_001, version: 1 }],
      activityId: IDS.ACTIVITY_002,
      rubricId: IDS.RUBRIC,
    },
    {
      id: IDS.BLOCK_031,
      type: 'board_template',
      title: '分镜表',
      stageIds: ['DEMO-STAGE-IN'],
      visibility: 'shared',
      studentContent: {
        templateId: IDS.BOARD,
        columns: [
          { id: 'shot_id', name: '镜头编号' },
          { id: 'scene_ref', name: '对应剧情段落' },
          { id: 'duration_sec', name: '预计秒数' },
          { id: 'shot_size', name: '景别' },
          { id: 'camera_position', name: '机位与方向' },
          { id: 'movement', name: '镜头运动' },
          { id: 'action', name: '动作与视线' },
          { id: 'audio', name: '对白／声音' },
          { id: 'prop_continuity', name: '道具与连续性' },
          { id: 'reason', name: '镜头理由' },
          { id: 'asset_ref', name: '草图／素材' },
        ],
      },
      teacherTip: '强调镜头编号稳定，调序不改编号。',
      answer: null,
      knowledgeRefs: [],
      activityId: IDS.ACTIVITY_003,
      rubricId: null,
    },
    {
      id: IDS.BLOCK_032,
      type: 'submission',
      title: '试拍与提交',
      stageIds: ['DEMO-STAGE-IN', 'DEMO-STAGE-POST'],
      visibility: 'shared',
      studentContent: {
        body: '提交分镜表、演示片段（或拍摄方案）与修改说明。不能拍摄时注明原因。',
      },
      teacherTip: '开放提交后查看求助与获授权作品。',
      answer: null,
      knowledgeRefs: [{ id: IDS.KNOWLEDGE_002, version: 1 }],
      activityId: IDS.ACTIVITY_003,
      rubricId: IDS.RUBRIC,
    },
    {
      id: IDS.BLOCK_033,
      type: 'plugin_entry',
      title: '白板入口',
      stageIds: ['DEMO-STAGE-IN'],
      visibility: 'shared',
      studentContent: {
        pluginId: IDS.PLUGIN_WB,
        label: '分镜空间白板（模拟）',
        fallback: '若白板不可用，改用分镜表与文字机位说明。',
      },
      teacherTip: '插件失败时引导学生使用纸面／表格替代流程。',
      answer: null,
      knowledgeRefs: [{ id: IDS.KNOWLEDGE_001, version: 1 }],
      activityId: null,
      rubricId: null,
    },
    {
      id: IDS.BLOCK_034,
      type: 'media_placeholder',
      title: '媒体占位',
      stageIds: ['DEMO-STAGE-IN'],
      visibility: 'shared',
      studentContent: {
        mediaId: IDS.MEDIA,
        caption: '双人戏拍摄占位图',
        note: '暂无视频文件；播放按钮不可用（演示占位）。',
      },
      teacherTip: null,
      answer: null,
      knowledgeRefs: [],
      activityId: null,
      rubricId: null,
    },
    {
      id: IDS.BLOCK_040,
      type: 'rubric',
      title: '作品量规',
      stageIds: ['DEMO-STAGE-PRE', 'DEMO-STAGE-IN', 'DEMO-STAGE-POST'],
      visibility: 'shared',
      studentContent: {
        rubricId: IDS.RUBRIC,
        version: 1,
        maxScore: 100,
        criteria: RUBRIC_CRITERIA,
      },
      teacherTip: null,
      answer: null,
      knowledgeRefs: [{ id: IDS.KNOWLEDGE_003, version: 1 }],
      activityId: null,
      rubricId: IDS.RUBRIC,
    },
    {
      id: IDS.BLOCK_050,
      type: 'reflection',
      title: '返修与反思',
      stageIds: ['DEMO-STAGE-POST'],
      visibility: 'shared',
      studentContent: {
        body: '根据反馈返修；说明修改；可选一条经验申请贡献到课程知识。',
      },
      teacherTip: '回复问题、批阅返修、审核知识贡献。',
      answer: null,
      knowledgeRefs: [{ id: IDS.KNOWLEDGE_003, version: 1 }],
      activityId: IDS.ACTIVITY_004,
      rubricId: IDS.RUBRIC,
    },
    {
      id: IDS.BLOCK_090,
      type: 'teacher_reference',
      title: '教师参考方案',
      stageIds: ['DEMO-STAGE-IN'],
      visibility: 'teacher_only',
      studentContent: null,
      teacherTip:
        '参考解释：甲放下钥匙是态度转折的行动证据；乙最后落笔意味着开始承担拍摄行动。\n' +
        '下方参考分镜只是可讨论方案，不是唯一答案。',
      answer: { referenceShots: REF_SHOTS, totalSec: 60 },
      knowledgeRefs: [{ id: IDS.KNOWLEDGE_090, version: 1 }],
      activityId: null,
      rubricId: null,
    },
  ];
}

function makeStages() {
  return [
    {
      id: 'DEMO-STAGE-PRE',
      name: '课前',
      durationMin: 15,
      blockIds: [IDS.BLOCK_010, IDS.BLOCK_011, IDS.BLOCK_012, IDS.BLOCK_020, IDS.BLOCK_040],
      items: [
        { id: 'pre-read', label: '阅读与问题', blockIds: [IDS.BLOCK_010, IDS.BLOCK_011, IDS.BLOCK_012] },
      ],
    },
    {
      id: 'DEMO-STAGE-IN',
      name: '课中',
      durationMin: 90,
      blockIds: [
        IDS.BLOCK_010,
        IDS.BLOCK_030,
        IDS.BLOCK_031,
        IDS.BLOCK_032,
        IDS.BLOCK_033,
        IDS.BLOCK_034,
        IDS.BLOCK_040,
        IDS.BLOCK_090,
      ],
      items: [
        { id: 'in-intro', label: '情境导入', blockIds: [IDS.BLOCK_010, IDS.BLOCK_030], kind: 'lecture' },
        { id: 'in-demo', label: '示范', blockIds: [IDS.BLOCK_030, IDS.BLOCK_090], kind: 'lecture' },
        { id: 'in-practice', label: '分镜实践', blockIds: [IDS.BLOCK_031, IDS.BLOCK_032, IDS.BLOCK_033], kind: 'practice' },
        { id: 'in-discuss', label: '交流', blockIds: [IDS.BLOCK_032, IDS.BLOCK_040], kind: 'lecture' },
      ],
    },
    {
      id: 'DEMO-STAGE-POST',
      name: '课后',
      durationMin: 30,
      blockIds: [IDS.BLOCK_032, IDS.BLOCK_050, IDS.BLOCK_040],
      items: [
        { id: 'post-revise', label: '拍摄与返修', blockIds: [IDS.BLOCK_032, IDS.BLOCK_050] },
      ],
    },
  ];
}

function makeKnowledge() {
  return [
    {
      id: IDS.KNOWLEDGE_001,
      version: 1,
      title: '人物关系轴线',
      summary: '先把两人的空间关系画清楚，再标机位。镜头方向变化时检查视线和位置是否仍容易理解。',
      sourceKb: IDS.KB_T01,
      shareSet: IDS.KB_TS01,
      studentReadable: true,
      origin: '本原型原创演示内容',
    },
    {
      id: IDS.KNOWLEDGE_002,
      version: 1,
      title: '连续性检查',
      summary: '每条结束时记录手部、道具、人物朝向；重拍前核对。对刻意变化补写意图。',
      sourceKb: IDS.KB_T01,
      shareSet: IDS.KB_TS01,
      studentReadable: true,
      origin: '本原型原创演示内容',
    },
    {
      id: IDS.KNOWLEDGE_003,
      version: 1,
      title: '拍摄交付检查',
      summary: '分镜表、片段或替代方案、修改说明需对应同一任务与作品版本。',
      sourceKb: IDS.KB_C01,
      shareSet: null,
      studentReadable: true,
      origin: '本原型原创演示内容',
    },
    {
      id: IDS.KNOWLEDGE_090,
      version: 1,
      title: '本任务参考讲解',
      summary: '甲放下钥匙与乙落笔构成行动转折；包含题目解析与教师参考分镜链接。',
      sourceKb: IDS.KB_T01,
      shareSet: null,
      studentReadable: false,
      origin: '本原型原创演示内容',
    },
  ];
}

function makeActivities() {
  return [
    {
      id: IDS.ACTIVITY_001,
      title: '课前判断与疑问',
      stageId: 'DEMO-STAGE-PRE',
      status: 'open',
      openPolicy: 'independent',
      answerReveal: 'after_teacher_reveal',
      answeringEnabled: true,
      responseForms: ['choice', 'short_text'],
    },
    {
      id: IDS.ACTIVITY_002,
      title: '角色目标与机位',
      stageId: 'DEMO-STAGE-IN',
      status: 'not_open',
      openPolicy: 'teacher_open',
      answerReveal: 'never_auto',
      answeringEnabled: false,
      responseForms: ['text', 'sketch'],
    },
    {
      id: IDS.ACTIVITY_003,
      title: '分镜编排与试拍',
      stageId: 'DEMO-STAGE-IN',
      status: 'open',
      openPolicy: 'teacher_open',
      answerReveal: 'never_auto',
      answeringEnabled: true,
      responseForms: ['board', 'media_placeholder', 'text'],
    },
    {
      id: IDS.ACTIVITY_004,
      title: '返修与贡献',
      stageId: 'DEMO-STAGE-POST',
      status: 'not_open',
      openPolicy: 'teacher_open',
      answerReveal: 'never_auto',
      answeringEnabled: false,
      responseForms: ['text', 'contribution'],
    },
  ];
}

/** 来源模板独立于课程稿和课堂；每次调用返回独立副本。 */
export function createSourceTemplates() {
  return structuredClone(makeBlocks(TASK_BODY_V1)).map((block) => ({
    ...block,
    sourceResourceVersionId: IDS.RESOURCE_V1,
  }));
}

/** 已知演示 V1 的固定流程与活动；用于缺少历史字段的旧版迁移。 */
export function createV1Snapshots() {
  return {
    stageSnapshot: structuredClone(makeStages()),
    activitySnapshot: structuredClone(makeActivities()),
  };
}

/** 深拷贝基线样例 —— 仅初始化或显式恢复时使用 */
export function createBaselineFixture() {
  const blocksV1 = makeBlocks(TASK_BODY_V1);
  const blocksV2d = makeBlocks(TASK_BODY_V2D);
  const stages = makeStages();
  const knowledge = makeKnowledge();
  const activities = makeActivities();

  const stagesClone = structuredClone(stages);
  return {
    schemaVersion: SCHEMA_VERSION,
    fixtureId: IDS.FIXTURE,
    fixtureVersion: '0.2.0',
    isDemo: true,
    activeUserId: IDS.USER_T01,
    scenarioId: 'DEMO-SCENARIO-BASE',
    policy: {
      materialOpenDefault: 'self_study_after_publish',
      materialOpenOptions: ['self_study_after_publish', 'stage_gated'],
      navigationDefault: 'follow_then_free',
      navigationOptions: ['follow_then_free', 'free_with_broadcast'],
    },
    users: [
      { id: IDS.USER_T01, name: '演示教师', role: 'teacher' },
      { id: IDS.USER_S01, name: '演示学生 A', role: 'student' },
      { id: IDS.USER_S02, name: '演示学生 B', role: 'student' },
    ],
    course: {
      id: IDS.COURSE,
      title: '微电影编导·演示课程',
      classId: IDS.CLASS,
      className: '演示班 A',
      lastPrepUnitId: IDS.UNIT,
      lastPrepBlockId: IDS.BLOCK_030,
    },
    unit: {
      id: IDS.UNIT,
      courseId: IDS.COURSE,
      title: '一场戏的分镜与拍摄',
      taskId: IDS.TASK,
      taskTitle: '把《再等一分钟》拍成可理解的一场戏',
      stages: stagesClone,
    },
    catalogItems: createCatalogItems(),
    sourceBlocks: createSourceTemplates(),
    knowledge,
    privateNotes: [
      {
        id: IDS.NOTE_S01,
        ownerId: IDS.USER_S01,
        body: '我画机位时容易把桌边方向写反。下次先给门和窗各画一个符号。另一个故事想法先留在这里，不提交。',
      },
      {
        id: IDS.NOTE_S02,
        ownerId: IDS.USER_S02,
        body: '我说对白时容易提前挪动文件夹，试拍前想自己练两遍。这个练习记录暂时不分享。',
      },
    ],
    publications: [
      {
        id: IDS.RELEASE_001,
        versionLabel: 'V1',
        resourceVersionId: IDS.RESOURCE_V1,
        classId: IDS.CLASS,
        publishedAt: '2026-11-28T10:00:00+08:00',
        status: 'published',
        requestId: 'req-release-001',
        blockSnapshot: structuredClone(blocksV1),
        stageSnapshot: structuredClone(stagesClone),
        activitySnapshot: structuredClone(activities),
        diffNote: null,
      },
    ],
    draft: {
      id: IDS.RELEASE_002D,
      resourceVersionId: IDS.RESOURCE_V2D,
      basePublicationId: IDS.RELEASE_001,
      revision: 1,
      status: 'clean',
      saveError: null,
      blocks: structuredClone(blocksV2d),
      stages: structuredClone(stagesClone),
      selectedBlockId: IDS.BLOCK_030,
      dirtyFields: [],
      lastSavedAt: '2026-11-29T16:00:00+08:00',
      changeSummary: '修改说明要求：说明一个镜头理由，并指出它对应的角色动作或情绪变化',
    },
    workbench: {
      category: 'media',
      search: '',
      mode: 'course',
      stagingDrafts: {},
      activeStagingId: null,
      centerTab: 'content',
      aiTranscriptOpen: false,
      aiMessages: [],
      editorBuffers: {},
      aiInput: '',
      selectedStageId: 'DEMO-STAGE-IN',
      insertStageId: 'DEMO-STAGE-IN',
    },
    activities: structuredClone(activities),
    sessions: {
      [IDS.SESSION_001]: {
        id: IDS.SESSION_001,
        courseId: IDS.COURSE,
        classId: IDS.CLASS,
        publicationId: IDS.RELEASE_001,
        status: 'live',
        connectionStatus: 'connected',
        navigationMode: 'follow_teacher',
        currentFlowItemId: 'in-demo',
        currentBlockId: IDS.BLOCK_030,
        eventSeq: 12,
        activityRuns: {
          [IDS.ACTIVITY_001]: { status: 'open', answeringEnabled: true },
          [IDS.ACTIVITY_002]: { status: 'not_open', answeringEnabled: false },
          [IDS.ACTIVITY_003]: { status: 'open', answeringEnabled: true },
          [IDS.ACTIVITY_004]: { status: 'not_open', answeringEnabled: false },
        },
        broadcastActive: false,
        startedAt: '2026-11-30T09:00:00+08:00',
        endedAt: null,
        pendingCommands: [],
      },
      [IDS.SESSION_002]: {
        id: IDS.SESSION_002,
        courseId: IDS.COURSE,
        classId: IDS.CLASS,
        publicationId: null,
        status: 'not_started',
        connectionStatus: 'offline',
        navigationMode: 'follow_teacher',
        currentFlowItemId: 'in-intro',
        currentBlockId: IDS.BLOCK_010,
        eventSeq: 0,
        activityRuns: {
          [IDS.ACTIVITY_001]: { status: 'not_open', answeringEnabled: false },
          [IDS.ACTIVITY_002]: { status: 'not_open', answeringEnabled: false },
          [IDS.ACTIVITY_003]: { status: 'not_open', answeringEnabled: false },
          [IDS.ACTIVITY_004]: { status: 'not_open', answeringEnabled: false },
        },
        broadcastActive: false,
        startedAt: null,
        endedAt: null,
        pendingCommands: [],
        presence: {},
      },
    },
    presence: {
      [IDS.SESSION_001]: {
        [IDS.USER_S01]: 'connected',
        [IDS.USER_S02]: 'disconnected',
      },
    },
    helpThreads: [
      {
        id: IDS.HELP_001,
        askerId: IDS.USER_S01,
        scope: 'private',
        status: 'waiting_student',
        contextRefs: [IDS.TASK, IDS.BLOCK_030],
        unreadTeacher: false,
        messages: [
          {
            id: 'DEMO-HELP-M001',
            speakerId: IDS.USER_S01,
            body: '甲从站着变成坐下，原来的两人轴线还按站着时的位置判断吗？',
          },
          {
            id: 'DEMO-HELP-M002',
            speakerId: IDS.USER_T01,
            body: '先画出两人位置和视线。甲如果只在同一位置坐下，重点检查镜头中的左右关系是否仍清楚。请把你准备使用的两个机位标出来。',
          },
          {
            id: 'DEMO-HELP-M003',
            speakerId: IDS.USER_S01,
            body: '我把甲的近景画在桌子另一侧了。是不是可以先加一个能看清双方位置的镜头，再说明为什么换到那里？',
          },
          {
            id: 'DEMO-HELP-M004',
            speakerId: IDS.USER_T01,
            body: '可以把这个方案与保持同侧的方案并排比较，判断哪个更符合转折。先交两张机位草图，我再看；这里没有必须换侧的要求。',
          },
        ],
        replyDraft: null,
      },
      {
        id: IDS.HELP_002,
        askerId: IDS.USER_S02,
        scope: 'private',
        status: 'waiting_teacher',
        contextRefs: [IDS.TASK, 'DEMO-SUBMISSION-S02-V1'],
        unreadTeacher: true,
        messages: [
          {
            id: 'DEMO-HELP-M005',
            speakerId: IDS.USER_S02,
            body: '重拍时文件夹已经推到中间了，但前一个镜头还在乙面前。我应该补一个推文件夹的动作，还是重拍前一镜？',
          },
        ],
        replyDraft:
          '先查看情绪转折发生在哪里。你可以补上推文件夹的动作，或调整已有镜头的进入点，让动作连续。请在分镜表标出衔接位置，再选择改动较少且叙事清楚的方案。',
      },
    ],
    submissions: [
      {
        id: IDS.SUBMISSION_S01_V1,
        studentId: IDS.USER_S01,
        taskId: IDS.TASK,
        publicationId: IDS.RELEASE_001,
        attempt: 1,
        status: 'needs_revision',
        source: 'self_study',
        sessionId: null,
        summary: '6 镜头分镜表；拍摄片段占位；理由为“用近景表现犹豫”',
        isLatest: false,
      },
      {
        id: IDS.SUBMISSION_S01_V2,
        studentId: IDS.USER_S01,
        taskId: IDS.TASK,
        publicationId: IDS.RELEASE_001,
        attempt: 2,
        status: 'pending_review',
        source: 'self_study',
        sessionId: null,
        summary: '7 镜头分镜表；补入钥匙近景；增加转折理由；片段仍为占位',
        isLatest: true,
      },
      {
        id: IDS.SUBMISSION_S02_V1,
        studentId: IDS.USER_S02,
        taskId: IDS.TASK,
        publicationId: IDS.RELEASE_001,
        attempt: 1,
        status: 'needs_revision',
        source: 'self_study',
        sessionId: null,
        summary: '6 镜头分镜表；文件夹位置存在演示连续性问题；片段占位',
        isLatest: true,
      },
    ],
    answers: [
      {
        id: 'DEMO-ANSWER-001',
        studentId: IDS.USER_S01,
        questionId: IDS.QUESTION_001,
        optionId: IDS.OPTION_FALSE,
        reason: '动作能表现人物是否开始行动',
        correct: true,
        source: 'self_study',
        sessionId: null,
      },
    ],
    contribution: {
      id: IDS.CONTRIBUTION,
      contributorId: IDS.USER_S01,
      status: 'pending_review',
      title: '拍摄结束时的四项连续性记录',
      body: '每条结束时记录手的位置、道具位置、身体朝向和主要视线。下一条开始前逐项核对；如果故意改变，在分镜备注里说明理由。',
      note: '本样例学生提交的演示练习经验，待教师审核。不含私人笔记。',
    },
    ai: {
      connectionId: IDS.AI_CONN_T01,
      status: 'mock_ready',
      modelLabel: '演示教学模型',
      account: {
        id: IDS.AI_ACCOUNT_T01,
        total: 5000,
        used: 1200,
        reserved: 0,
        balance: 3800,
      },
      lastRun: null,
      presetReply:
        '①先指出两名角色态度变化的动作，再决定景别。②比较相邻镜头中人物视线和文件夹的位置，说明哪里需要连接。',
      label: '预置演示回复，未调用模型',
    },
    plugin: {
      instanceId: IDS.PLUGIN_INSTANCE,
      pluginId: IDS.PLUGIN_WB,
      version: '0.1-demo',
      name: '分镜空间白板（模拟）',
      status: 'idle',
      lastResult: null,
      lastError: null,
      input: {
        pluginInstanceId: IDS.PLUGIN_INSTANCE,
        taskId: IDS.TASK,
        sceneId: IDS.SCENE,
        knowledgeRefs: [{ id: IDS.KNOWLEDGE_001, version: 1 }],
        parameters: {
          canvasWidth: 960,
          canvasHeight: 540,
          showRelationshipLine: true,
          showCameraLabels: true,
        },
      },
      plannedPlugins: ['虚拟实验', '虚拟摄影棚', 'AI 剪辑', 'AI 剧本医生', '提词器'],
    },
    ui: {
      route: 'courses',
      teachScenario: 'existing',
      faultMode: null,
      faultSessionId: null,
      publishRequestId: null,
      lastPublishRequestIds: [],
      answerRevealed: false,
      materialOpenPolicy: 'self_study_after_publish',
      previewOpen: false,
      screenCastOpen: false,
      dirtyNavGuard: null,
      prepLayout: { ...PREP_LAYOUT_DEFAULTS },
    },
    meta: {
      demoBanner: '原型演示 · 演示数据 · 未连接真实课堂／API／插件',
    },
  };
}

export { TASK_BODY_V1, TASK_BODY_V2D, RUBRIC_CRITERIA, REF_SHOTS };

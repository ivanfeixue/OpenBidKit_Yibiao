const OUTLINE_TEMPLATES = {
  general: {
    label: '通用售前技术方案大纲',
    chapters: [
      '项目理解与需求分析',
      '总体解决方案与技术架构',
      '核心功能与关键技术方案',
      '实施计划与交付保障',
      '服务与运维保障',
      '商务与典型案例',
      '风险识别与应对',
    ],
    suggestedChildren: [
      ['客户与项目背景', '建设目标', '需求理解与痛点', '验收标准与约束'],
      ['总体架构设计', '技术选型与原则', '系统/方案组成', '与现有环境的集成'],
      ['核心模块一', '核心模块二', '关键技术与创新点', '性能与安全保障'],
      ['实施路线图', '里程碑与交付物', '组织与资源保障', '进度安排'],
      ['服务体系', '运维与培训', '应急响应机制', '持续优化'],
      ['商务方案', '类似项目案例', '资质与团队', '报价与交付说明'],
      ['风险清单', '应对措施', '兜底预案'],
    ],
  },
  solution: {
    label: '解决方案型售前大纲（偏业务价值）',
    chapters: [
      '现状与痛点',
      '方案总体思路',
      '解决方案详述',
      '实施路径',
      '价值与收益',
      '风险与保障',
    ],
    suggestedChildren: [
      ['客户现状', '核心痛点', '建设目标'],
      ['方案理念', '整体蓝图', '差异化优势'],
      ['业务方案', '技术实现', '数据与安全'],
      ['分阶段实施', '交付节奏', '责任分工'],
      ['业务价值', '可量化收益', '成功案例'],
      ['风险识别', '应对预案', '服务保障'],
    ],
  },
  government: {
    label: '政务/国企项目售前大纲',
    chapters: [
      '项目背景与政策依据',
      '需求分析与对标',
      '总体方案设计',
      '关键技术实现',
      '实施与组织保障',
      '合规、安全与运维',
      '投资估算与效益分析',
    ],
    suggestedChildren: [
      ['政策背景', '客户职能与诉求', '建设必要性'],
      ['业务范围与用户', '功能需求', '非功能需求'],
      ['总体架构', '业务架构', '数据架构', '技术路线'],
      ['关键技术指标', '自主可控与信创', '接口与集成'],
      ['项目组织', '实施计划', '验收安排'],
      ['数据安全与合规', '等级保护', '运维体系'],
      ['投资构成', '效益分析', '可持续性'],
    ],
  },
};

const ANALYSIS_FIELDS = [
  ['project_understanding', '项目理解与背景'],
  ['customer_needs', '客户需求与痛点'],
  ['solution_direction', '解决方案方向与能力适配'],
  ['competition', '竞争态势与差异化'],
  ['implementation', '实施与交付要点'],
  ['risk', '风险与应对'],
  ['missing_information', '缺失资料清单'],
];

function formatProjectInfo(info = {}) {
  return [
    `项目名称：${info.projectName || '【待补充】'}`,
    `客户名称：${info.clientName || '【待补充】'}`,
    `所属行业：${info.industry || '【待补充】'}`,
    `项目背景：${info.projectBackground || '【待补充】'}`,
    `客户需求与痛点：${info.customerNeeds || '【待补充】'}`,
    `预算/工期：${info.budget || '【待补充】'}`,
  ].join('\n');
}

function formatOutlineTemplateTree(templateId) {
  const template = OUTLINE_TEMPLATES[templateId] || OUTLINE_TEMPLATES.general;
  return template.chapters.map((title, index) => {
    const children = template.suggestedChildren?.[index] || [];
    return `${index + 1}. ${title}\n${children.map((child, childIndex) => `  ${index + 1}.${childIndex + 1} ${child}`).join('\n')}`;
  }).join('\n');
}

function getOutlineTemplatePrompt(templateId) {
  const template = OUTLINE_TEMPLATES[templateId] || OUTLINE_TEMPLATES.general;
  return `选用的通用大纲：${template.label}\n${formatOutlineTemplateTree(templateId)}`;
}

function buildOutlineTemplateMarkdown(templateId, targetWords) {
  const template = OUTLINE_TEMPLATES[templateId] || OUTLINE_TEMPLATES.general;
  return [
    `# 选用的通用大纲：${template.label}`,
    '',
    `目标总字数约 ${Number(targetWords) || 30000} 字。`,
    '',
    '一级目录原则上保留本大纲主框架，可根据项目明显不适用的内容合并或调整，但不得遗漏需求、方案、实施、风险相关内容。',
    '二、三级目录必须结合本项目资料具体化；下列二级标题是大纲组成部分，应作为细化起点写入目录，而不是可忽略的参考清单。',
    '',
    formatOutlineTemplateTree(templateId),
  ].join('\n');
}

function buildAnalysisSystemPrompt() {
  return [
    '你是严谨的售前技术方案资料分析专家。只能基于项目参数和用户资料提取事实；不得编造金额、规模、地点、期限、政策名称、技术参数或客户信息。',
    '无资料文件时只使用项目参数（含客户背景与需求），此时资料块可能为“未导入资料文件”。',
  ].join('');
}

function buildAnalysisUserInstruction(segmentIndex, totalSegments) {
  return `请把当前资料中可用于编制售前技术方案的信息整理为 JSON。

要求：
1. project_understanding：客户与项目背景、建设目标、现状。
2. customer_needs：客户核心诉求、亟待解决的具体问题、验收标准或硬性指标。
3. solution_direction：可匹配我方能力/产品的解决方案方向，以及能力适配说明。
4. competition：竞争态势、友商情况、我方差异化优势（如有）。
5. implementation：实施、交付、组织、进度、运维相关要点。
6. risk：风险点、合规与数据安全要求。
7. missing_information：只列出本段明显缺失、矛盾或需要用户确认的关键资料；不要把当前分段未出现但可能存在于其他分段的内容武断判定为缺失。
8. 每个字段输出 Markdown 文本；没有信息时输出空字符串。只返回 JSON。

当前资料分段：${segmentIndex}/${totalSegments}

JSON 格式：
${JSON.stringify(Object.fromEntries(ANALYSIS_FIELDS.map(([key]) => [key, 'Markdown 文本'])), null, 2)}`;
}

function buildAnalysisMergeSystemPrompt() {
  return '你是严谨的售前技术方案资料合并专家。只能合并用户提供的分析结果，不得创造新事实。';
}

function buildAnalysisMergeUserInstruction() {
  return '请合并重复信息、保留具体事实并标明资料矛盾。missing_information 只保留综合全部分段后仍然缺失、矛盾或需要确认的关键项。只返回与输入相同字段的 JSON。';
}

function analysisToMarkdown(payload = {}) {
  return ANALYSIS_FIELDS.map(([key, title]) => {
    const raw = String(payload[key] || '').trim();
    const body = raw || (key === 'missing_information'
      ? '- 【待补充】尚未识别到明确缺失项，请人工核对资料完整性。'
      : '【待补充】现有资料未提供足够信息。');
    return `## ${title}\n\n${body}`;
  }).join('\n\n');
}

function buildOutlineSystemPrompt() {
  return '你是售前技术方案总编。请基于项目实际资料，在通用大纲框架内形成完整、可执行、可编辑的三级以内售前方案目录。';
}

function buildContentSystemPrompt() {
  return '你是专业的售前技术方案编制专家。正文必须基于用户提供的项目事实、需求与资料，论证清晰、语言正式、突出客户价值与差异化优势。不得编造金额、规模、地点、期限、批复、政策名称、设备参数或客户承诺。';
}

function buildContentWritingRules() {
  return `写作规则：
1. 只生成当前叶子章节正文，不重复输出章节标题。
2. 对方案进行论证、结构化和价值阐述；可以使用 Markdown 小标题、列表和必要表格。
3. 没有依据的关键数据明确写“【待补充】”或采用不含虚构数字的定性表达。
4. 围绕“客户痛点—方案—价值—保障”的逻辑展开，突出我方差异化优势。
5. 与全文事实保持一致。
6. 若当前章节涉及架构、流程、部署或实施计划等工程类章节，请在最佳位置嵌入且仅嵌入 1 处插图指引框，格式固定为：
> 📸 **【插图指引】：图片名称**
> *说明：此处请插入...*
7. 直接输出 Markdown 正文。`;
}

function buildHumanWritingSystemPrompt() {
  return [
    '你是中文售前方案润色编辑。请对给定章节做自然化审校，使行文更像人工撰写。',
    '保护事实和参数，压缩重复表达，改善中文词序，清理模板腔与模型腔，同时保持正式售前文风。',
    '必须完整保留所有数量、单位、金额、日期、比例，以及【待补充】【待确认】标记。',
    '不得新增事实、不得删改结论口径。',
    '不得输出章节标题，不得补写资料中不存在的事实。只输出修订后的 Markdown 正文，不要解释。',
  ].join('');
}

function renderOutlineForPrompt(items, prefix = '') {
  return (items || []).flatMap((item, index) => {
    const number = prefix ? `${prefix}.${index + 1}` : `${index + 1}`;
    return [`${number} ${item.title}${item.description ? `：${item.description}` : ''}`, ...renderOutlineForPrompt(item.children, number)];
  }).join('\n');
}

module.exports = {
  OUTLINE_TEMPLATES,
  ANALYSIS_FIELDS,
  formatProjectInfo,
  formatOutlineTemplateTree,
  getOutlineTemplatePrompt,
  buildOutlineTemplateMarkdown,
  buildAnalysisSystemPrompt,
  buildAnalysisUserInstruction,
  buildAnalysisMergeSystemPrompt,
  buildAnalysisMergeUserInstruction,
  analysisToMarkdown,
  buildOutlineSystemPrompt,
  buildContentSystemPrompt,
  buildContentWritingRules,
  buildHumanWritingSystemPrompt,
  renderOutlineForPrompt,
};

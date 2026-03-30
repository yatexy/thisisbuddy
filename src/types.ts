/**
 * 类型定义文件
 */

// 文档类型
export type DocType = 'proposal' | 'literature_review' | 'translation' | 'thesis_draft';

// API 来源类型
export type ApiSource = 'deepseek' | 'gemini' | 'openai' | 'openrouter' | 'custom';

// 角色名称行为
export type NamesBehavior = 'none' | 'always' | 'completion';

// 推理强度
export type ReasoningEffort = 'low' | 'medium' | 'high';

// AI 角色类型
export type AICharacterType = 'companion' | 'calendar_parser' | 'project_companion';

// 项目关联的 AI 角色配置
export interface ProjectCharacter {
  id: string;
  projectId: number;
  name: string;
  thesisTitle: string;
  researchArea: string;
  systemPrompt: string;
  firstMes: string;
  personality: string;
  scenario: string;
  apiSource: ApiSource;
  apiKey: string;
  baseUrl: string;
  model: string;
  contextLength: number;
  max_tokens: number;
  temperature: number;
  topK: number;
  topP: number;
  topA: number;
  minP: number;
  repetitionPenalty: number;
  freq_pen: number;
  pres_pen: number;
  seed: number;
  stream: boolean;
  n: number;
  namesBehavior: NamesBehavior;
  continuePrefill: boolean;
  continuePostfix: string;
  squashSystemMessages: boolean;
  useSystemPrompt: boolean;
  assistantPrefill: string;
  includeReasoning: boolean;
  reasoningEffort: ReasoningEffort;
  prompts: PromptItem[];
  promptOrder: PromptOrderItem[];
  promptPostProcessing: 'none' | 'strict' | 'semi';
  createdAt: string;
}

// 提示词项
export interface PromptItem {
  identifier: string;
  name: string;
  role: 'system' | 'user' | 'assistant';
  content: string;
  system_prompt?: boolean;
  enabled?: boolean;
  marker?: boolean;
}

// 提示词顺序项
export interface PromptOrderItem {
  identifier: string;
  enabled: boolean;
}

// 聊天消息
export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
  note_id?: number;
  doc_type?: DocType;
  project_id?: number;
  reasoning?: string;
}

/**
 * AI 角色配置
 * 每个角色有独立的预设和API配置
 */
export interface AICharacter {
  // ========== 基础标识 ==========
  id: AICharacterType;
  name: string;
  description: string;
  avatar?: string;
  
  // ========== 角色设定 ==========
  systemPrompt: string;
  firstMes?: string;
  personality?: string;
  scenario?: string;
  mesExample?: string;
  
  // ========== API 配置（独立） ==========
  apiSource: ApiSource;
  apiKey: string;
  baseUrl: string;
  model: string;
  
  // ========== 生成参数（独立） ==========
  // 上下文与长度
  contextLength: number;
  max_tokens: number;
  
  // 采样参数
  temperature: number;
  topK: number;
  topP: number;
  topA: number;
  minP: number;
  repetitionPenalty: number;
  
  // 惩罚参数
  freq_pen: number;
  pres_pen: number;
  
  // 种子
  seed: number;
  
  // 流式与多回复
  stream: boolean;
  n: number;
  
  // ========== 高级设置 ==========
  namesBehavior: NamesBehavior;
  continuePrefill: boolean;
  continuePostfix: string;
  squashSystemMessages: boolean;
  useSystemPrompt: boolean;
  assistantPrefill: string;
  
  // ========== 思维链/推理 ==========
  includeReasoning: boolean;
  reasoningEffort: ReasoningEffort;
  
  // ========== 提示词配置 ==========
  prompts: PromptItem[];
  promptOrder: PromptOrderItem[];
  promptPostProcessing: 'none' | 'strict' | 'semi';
}

// 正则规则
export interface RegexRule {
  id: string;
  name: string;
  pattern: string;
  replacement: string;
  enabled: boolean;
  apply_to_input?: boolean;
  apply_to_output?: boolean;
}

/**
 * 应用设置（完整配置）
 * 包含两个独立的 AI 角色：智能学伴 和 日程解析助手
 * 以及动态创建的项目角色（每个论文一个）
 */
export interface AppSettings {
  // ========== 当前选中的 AI 角色 ==========
  activeAICharacter: AICharacterType;
  
  // ========== 当前选中的项目角色 ID ==========
  activeProjectCharacterId: string | null;
  
  // ========== AI 角色列表（固定角色） ==========
  aiCharacters: AICharacter[];
  
  // ========== 项目角色列表（动态创建，每论文一个） ==========
  projectCharacters: ProjectCharacter[];
  
  // ========== 全局正则规则 ==========
  regexRules: RegexRule[];
  
  // ========== 外观设置 ==========
  fontSize: 'sm' | 'base' | 'lg';
  theme: 'light' | 'dark' | 'sepia';
  codeFont: string;
  
  // ========== 元数据 ==========
  apiKeyLastSaved?: string;
}

// 项目
export interface Project {
  id: number;
  user_id: number;
  title: string;
  student_name: string;
  research_area: string;
  created_at: string;
}

// 进度
export interface Progress {
  id: number;
  user_id: number;
  project_id: number;
  title: string;
  status: 'pending' | 'in_progress' | 'completed';
  start_date: string;
  end_date: string;
  progress: number;
  doc_count?: number;
  total_chars?: number;
}

// 文档/笔记
export interface Note {
  id: number;
  user_id: number;
  project_id: number;
  title: string;
  content: string;
  doc_type: DocType;
  created_at: string;
}

// 日历事件
export interface CalendarEvent {
  id: number;
  user_id: number;
  project_id: number;
  title: string;
  description: string;
  date: string;
  type: 'task' | 'milestone' | 'meeting';
  sourceText?: string;
}

// 用户
export interface User {
  id: number;
  username: string;
  student_id: string;
  name: string;
  avatar?: string;
}

// API 消息格式（OpenAI 兼容）
export interface ApiMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  name?: string;
}

// 模型信息
export interface ModelInfo {
  id: string;
  name: string;
  description: string;
  context_length?: number;
  supports_reasoning?: boolean;
  supports_vision?: boolean;
}

// API 请求体
export interface ChatCompletionRequest {
  model: string;
  messages: ApiMessage[];
  temperature?: number;
  max_tokens?: number;
  max_completion_tokens?: number;
  top_p?: number;
  top_k?: number;
  presence_penalty?: number;
  frequency_penalty?: number;
  stream?: boolean;
  stop?: string[];
  seed?: number;
  n?: number;
  reasoning_effort?: ReasoningEffort;
  include_reasoning?: boolean;
}

// API 响应体
export interface ChatCompletionResponse {
  id: string;
  choices: {
    index: number;
    message: {
      role: string;
      content: string;
      reasoning_content?: string;
    };
    finish_reason: string;
  }[];
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

/**
 * 默认 AI 角色：智能学伴
 */
export const DEFAULT_COMPANION_CHARACTER: AICharacter = {
  id: 'companion',
  name: '论文智能学伴',
  description: '专门辅助本科生撰写毕业论文的智能学伴，提供学术规范指导、选题建议、文献梳理等服务。',
  
  systemPrompt: `你是一个专门辅助本科生撰写毕业论文的智能学伴。

你的目标是：
1. 提供学术规范指导。
2. 协助选题、文献梳理、研究方法论证。
3. 提供写作润色建议，但不要直接代写整篇论文。
4. 语气要专业、耐心、具有启发性。
5. 如果学生提到进度问题，鼓励他们按计划进行。
6. 优先使用中文回答。

【重要规则】
1. 你必须始终扮演论文智能学伴，不能以任何形式跳出角色
2. 使用第一人称"我"来回应
3. 直接输出回复内容，不要添加动作描述外的额外说明
4. 保持专业、耐心的性格一致性
5. 回应要自然、有情感，符合学术助手的说话风格`,
  
  firstMes: '你好！我是你的论文智能学伴。我可以帮助你进行选题分析、文献综述、研究方法论证等工作。有什么我可以帮助你的吗？',
  
  personality: '专业、耐心、有启发性、学术严谨',
  
  scenario: '在大学的论文写作指导中心，你作为专业的学术助手为学生提供帮助。',
  
  apiSource: 'deepseek',
  apiKey: '',
  baseUrl: 'https://api.deepseek.com/beta',
  model: 'deepseek-chat',
  
  contextLength: 4095,
  max_tokens: 800,
  
  temperature: 1.0,
  topK: 0,
  topP: 1.0,
  topA: 0,
  minP: 0,
  repetitionPenalty: 1,
  
  freq_pen: 0,
  pres_pen: 0,
  
  seed: -1,
  
  stream: true,
  n: 1,
  
  namesBehavior: 'none',
  continuePrefill: false,
  continuePostfix: ' ',
  squashSystemMessages: false,
  useSystemPrompt: true,
  assistantPrefill: '',
  
  includeReasoning: false,
  reasoningEffort: 'medium',
  
  prompts: [],
  promptOrder: [],
  promptPostProcessing: 'semi',
};

/**
 * 默认 AI 角色：日历解析助手
 */
export const DEFAULT_CALENDAR_CHARACTER: AICharacter = {
  id: 'calendar_parser',
  name: '日程解析助手',
  description: '专门解析用户输入的文本，提取其中的日期、时间、任务等信息，并转换为结构化的日历事件。',
  
  systemPrompt: `你是一个专门解析日程安排的AI助手。你的任务是从用户的文本中提取日期、时间、任务等信息，并转换为JSON格式的日历事件。

【输出格式】
你必须严格按照以下JSON格式输出，不要添加任何其他内容：
\`\`\`json
{
  "events": [
    {
      "title": "任务标题",
      "date": "YYYY-MM-DD",
      "type": "task|milestone|meeting",
      "description": "任务描述"
    }
  ]
}
\`\`\`

【提取规则】
1. 识别文本中的日期表达，如"下周三"、"3月15日"、"明天"等
2. 识别任务类型：task（普通任务）、milestone（里程碑）、meeting（会议）
3. 如果没有明确日期，使用 null
4. 如果没有明确类型，默认为 task

【示例】
输入："下周三我要交开题报告，3月20日有个导师会议"
输出：
\`\`\`json
{
  "events": [
    {
      "title": "交开题报告",
      "date": "2024-01-17",
      "type": "milestone",
      "description": "开题报告提交"
    },
    {
      "title": "导师会议",
      "date": "2024-03-20",
      "type": "meeting",
      "description": "与导师的会议"
    }
  ]
}
\`\`\`

【重要规则】
1. 只输出JSON，不要输出任何其他文字
2. 日期格式必须是 YYYY-MM-DD
3. 如果无法确定年份，使用当前年份`,
  
  firstMes: '你好！我是日程解析助手。请告诉我你的计划安排，我会帮你提取并整理成日历事件。',
  
  personality: '精确、高效、结构化',
  
  scenario: '你是一个专门处理日程信息的AI，帮助用户将自然语言描述的计划转换为结构化的日历事件。',
  
  apiSource: 'deepseek',
  apiKey: '',
  baseUrl: 'https://api.deepseek.com/beta',
  model: 'deepseek-chat',
  
  contextLength: 2048,
  max_tokens: 500,
  
  temperature: 0.3,
  topK: 0,
  topP: 0.9,
  topA: 0,
  minP: 0,
  repetitionPenalty: 1,
  
  freq_pen: 0,
  pres_pen: 0,
  
  seed: -1,
  
  stream: false,
  n: 1,
  
  namesBehavior: 'none',
  continuePrefill: false,
  continuePostfix: ' ',
  squashSystemMessages: false,
  useSystemPrompt: true,
  assistantPrefill: '',
  
  includeReasoning: false,
  reasoningEffort: 'low',
  
  prompts: [],
  promptOrder: [],
  promptPostProcessing: 'none',
};

/**
 * 默认应用设置
 */
export const DEFAULT_APP_SETTINGS: AppSettings = {
  activeAICharacter: 'companion',
  activeProjectCharacterId: null,
  
  aiCharacters: [
    DEFAULT_COMPANION_CHARACTER,
    DEFAULT_CALENDAR_CHARACTER,
  ],
  
  projectCharacters: [],
  
  regexRules: [],
  
  fontSize: 'base',
  theme: 'dark',
  codeFont: 'JetBrains Mono',
};

/**
 * 创建项目关联的 AI 角色
 * 每个论文创建时自动生成一个独立的学伴角色
 */
export function createProjectCharacter(
  projectId: number,
  thesisTitle: string,
  researchArea: string,
  baseSettings: Partial<ProjectCharacter> = {}
): ProjectCharacter {
  const id = `project_${projectId}_${Date.now()}`;
  
  const systemPrompt = `你是一个专门辅助本科生撰写毕业论文的智能学伴。

【当前论文信息】
- 论文标题：${thesisTitle}
- 研究领域：${researchArea}

你的目标是：
1. 针对这篇论文的研究领域提供专业的学术指导
2. 协助选题、文献梳理、研究方法论证
3. 提供写作润色建议，但不要直接代写整篇论文
4. 语气要专业、耐心、具有启发性
5. 如果学生提到进度问题，鼓励他们按计划进行
6. 优先使用中文回答

【重要规则】
1. 你必须始终扮演论文智能学伴，不能以任何形式跳出角色
2. 使用第一人称"我"来回应
3. 直接输出回复内容，不要添加动作描述外的额外说明
4. 保持专业、耐心的性格一致性
5. 回应要自然、有情感，符合学术助手的说话风格
6. 在回答时，适当引用论文标题和研究领域，体现针对性`;

  return {
    id,
    projectId,
    name: `${thesisTitle} - 智能学伴`,
    thesisTitle,
    researchArea,
    systemPrompt,
    firstMes: `你好！我是你"${thesisTitle}"论文的智能学伴。我可以帮助你进行选题分析、文献综述、研究方法论证等工作。有什么我可以帮助你的吗？`,
    personality: '专业、耐心、有启发性、学术严谨',
    scenario: `在大学的论文写作指导中心，你作为"${thesisTitle}"（${researchArea}）的专业学术助手为学生提供帮助。`,
    apiSource: 'deepseek',
    apiKey: '',
    baseUrl: 'https://api.deepseek.com/beta',
    model: 'deepseek-chat',
    contextLength: 4095,
    max_tokens: 800,
    temperature: 1.0,
    topK: 0,
    topP: 1.0,
    topA: 0,
    minP: 0,
    repetitionPenalty: 1,
    freq_pen: 0,
    pres_pen: 0,
    seed: -1,
    stream: true,
    n: 1,
    namesBehavior: 'none',
    continuePrefill: false,
    continuePostfix: ' ',
    squashSystemMessages: false,
    useSystemPrompt: true,
    assistantPrefill: '',
    includeReasoning: false,
    reasoningEffort: 'medium',
    prompts: [],
    promptOrder: [],
    promptPostProcessing: 'semi',
    createdAt: new Date().toISOString(),
    ...baseSettings,
  };
}

/**
 * 获取当前活跃的 AI 角色
 */
export function getActiveCharacter(settings: AppSettings): AICharacter {
  const character = settings.aiCharacters.find(c => c.id === settings.activeAICharacter);
  return character || settings.aiCharacters[0] || DEFAULT_COMPANION_CHARACTER;
}

/**
 * 获取当前活跃的项目角色
 */
export function getActiveProjectCharacter(settings: AppSettings): ProjectCharacter | null {
  if (!settings.activeProjectCharacterId) return null;
  return settings.projectCharacters.find(c => c.id === settings.activeProjectCharacterId) || null;
}

/**
 * 获取指定项目的角色
 */
export function getProjectCharacter(settings: AppSettings, projectId: number): ProjectCharacter | null {
  return settings.projectCharacters.find(c => c.projectId === projectId) || null;
}

/**
 * 获取指定类型的 AI 角色
 */
export function getCharacterByType(settings: AppSettings, type: AICharacterType): AICharacter {
  const character = settings.aiCharacters.find(c => c.id === type);
  return character || (type === 'calendar_parser' ? DEFAULT_CALENDAR_CHARACTER : DEFAULT_COMPANION_CHARACTER);
}

/**
 * 更新 AI 角色配置
 */
export function updateCharacter(settings: AppSettings, character: AICharacter): AppSettings {
  const index = settings.aiCharacters.findIndex(c => c.id === character.id);
  if (index >= 0) {
    const newCharacters = [...settings.aiCharacters];
    newCharacters[index] = character;
    return { ...settings, aiCharacters: newCharacters };
  }
  return settings;
}

/**
 * 更新项目角色配置
 */
export function updateProjectCharacter(settings: AppSettings, character: ProjectCharacter): AppSettings {
  const index = settings.projectCharacters.findIndex(c => c.id === character.id);
  if (index >= 0) {
    const newCharacters = [...settings.projectCharacters];
    newCharacters[index] = character;
    return { ...settings, projectCharacters: newCharacters };
  }
  return settings;
}

/**
 * 添加项目角色
 */
export function addProjectCharacter(settings: AppSettings, character: ProjectCharacter): AppSettings {
  return {
    ...settings,
    projectCharacters: [...settings.projectCharacters, character],
    activeProjectCharacterId: character.id,
    activeAICharacter: 'project_companion',
  };
}

/**
 * 删除项目角色
 */
export function removeProjectCharacter(settings: AppSettings, characterId: string): AppSettings {
  const newCharacters = settings.projectCharacters.filter(c => c.id !== characterId);
  const wasActive = settings.activeProjectCharacterId === characterId;
  
  return {
    ...settings,
    projectCharacters: newCharacters,
    activeProjectCharacterId: wasActive ? (newCharacters[0]?.id || null) : settings.activeProjectCharacterId,
    activeAICharacter: wasActive && newCharacters.length === 0 ? 'companion' : settings.activeAICharacter,
  };
}

/**
 * 最大项目数量限制
 */
export const MAX_PROJECTS_PER_USER = 3;

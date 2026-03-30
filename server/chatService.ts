/**
 * AI 聊天服务
 * 支持多 API 源：DeepSeek、Gemini、OpenAI、OpenRouter、Custom
 */

import dotenv from "dotenv";
import { randomUUID } from "crypto";

dotenv.config();

// API 来源常量
export const API_SOURCES = {
  DEEPSEEK: 'deepseek',
  GEMINI: 'gemini',
  OPENAI: 'openai',
  OPENROUTER: 'openrouter',
  CUSTOM: 'custom',
} as const;

// API 基础 URL
const API_URLS = {
  [API_SOURCES.DEEPSEEK]: 'https://api.deepseek.com/beta',
  [API_SOURCES.GEMINI]: 'https://generativelanguage.googleapis.com/v1beta',
  [API_SOURCES.OPENAI]: 'https://api.openai.com/v1',
  [API_SOURCES.OPENROUTER]: 'https://openrouter.ai/api/v1',
};

// 模型列表
export const MODEL_LISTS: Record<string, Array<{id: string, name: string, description: string, context_length: number}>> = {
  [API_SOURCES.DEEPSEEK]: [
    { id: 'deepseek-chat', name: 'DeepSeek Chat (V3)', description: '通用对话模型，适合日常对话和写作辅助', context_length: 64000 },
    { id: 'deepseek-reasoner', name: 'DeepSeek Reasoner (R1)', description: '推理模型，适合复杂推理任务', context_length: 64000 },
  ],
  [API_SOURCES.GEMINI]: [
    { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro', description: 'Google 最强模型，支持长上下文', context_length: 1000000 },
    { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash', description: '快速响应模型', context_length: 1000000 },
    { id: 'gemini-2.0-flash', name: 'Gemini 2.0 Flash', description: '高效快速模型', context_length: 1000000 },
  ],
  [API_SOURCES.OPENAI]: [
    { id: 'gpt-4o', name: 'GPT-4o', description: 'OpenAI 多模态旗舰模型', context_length: 128000 },
    { id: 'gpt-4o-mini', name: 'GPT-4o Mini', description: '轻量级快速模型', context_length: 128000 },
    { id: 'o1-mini', name: 'o1-mini', description: '推理模型', context_length: 128000 },
  ],
  [API_SOURCES.OPENROUTER]: [
    { id: 'deepseek/deepseek-chat', name: 'DeepSeek V3 (OR)', description: '通过 OpenRouter 访问', context_length: 64000 },
    { id: 'deepseek/deepseek-r1', name: 'DeepSeek R1 (OR)', description: '通过 OpenRouter 访问', context_length: 64000 },
    { id: 'anthropic/claude-3.5-sonnet', name: 'Claude 3.5 Sonnet', description: 'Anthropic 模型', context_length: 200000 },
    { id: 'google/gemini-2.5-pro', name: 'Gemini 2.5 Pro (OR)', description: '通过 OpenRouter 访问', context_length: 1000000 },
  ],
};

// 消息类型
export interface Message {
  role: 'system' | 'user' | 'assistant';
  content: string;
  name?: string;
}

// 聊天选项
export interface ChatOptions {
  // API 配置
  apiSource?: string;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  
  // 消息
  messages: Message[];
  
  // 采样参数
  temperature?: number;
  top_p?: number;
  top_k?: number;
  top_a?: number;
  min_p?: number;
  repetition_penalty?: number;
  
  // 惩罚参数
  presence_penalty?: number;
  frequency_penalty?: number;
  
  // 长度控制
  max_tokens?: number;
  max_completion_tokens?: number;
  
  // 种子与随机性
  seed?: number;
  
  // 流式与多回复
  stream?: boolean;
  n?: number;
  
  // 思维链/推理
  includeReasoning?: boolean;
  reasoning_effort?: 'low' | 'medium' | 'high';
  
  // 停止词
  stop?: string[];
  
  // 其他
  signal?: AbortSignal;
}

// 提示词处理类型
export const PROMPT_PROCESSING_TYPE = {
  NONE: 'none',
  STRICT: 'strict',
  SEMI: 'semi',
} as const;

/**
 * 提示词后处理
 */
function postProcessMessages(messages: Message[], type: string): Message[] {
  if (type === PROMPT_PROCESSING_TYPE.NONE) return messages;
  
  // 合并连续相同角色的消息
  const merged: Message[] = [];
  for (const msg of messages) {
    if (merged.length > 0 && merged[merged.length - 1].role === msg.role) {
      merged[merged.length - 1].content += '\n' + msg.content;
    } else {
      merged.push({ ...msg });
    }
  }
  
  if (type === PROMPT_PROCESSING_TYPE.STRICT) {
    // 严格模式：确保 user/assistant 交替
    const strict: Message[] = [];
    let lastRole: string | null = null;
    for (const msg of merged) {
      if (msg.role === 'system') {
        strict.push(msg);
      } else {
        if (lastRole === msg.role) {
          // 插入一个占位消息来保持交替
          strict.push({
            role: lastRole === 'user' ? 'assistant' : 'user',
            content: '(继续)'
          });
        }
        strict.push(msg);
        lastRole = msg.role;
      }
    }
    return strict;
  }
  
  return merged;
}

/**
 * 构建系统提示词
 */
function buildSystemPrompt(
  baseInstruction: string,
  charName: string,
  userName: string,
  docType?: string
): string {
  const docTypeLabels: Record<string, string> = {
    proposal: '开题报告',
    literature_review: '文献综述',
    translation: '文献翻译',
    thesis_draft: '论文初稿',
  };
  
  let prompt = baseInstruction || `你是一个专门辅助本科生撰写毕业论文的智能学伴。`;
  
  prompt += `\n\n【角色设定】`;
  prompt += `\n- 你的名字是：${charName || '论文智能学伴'}`;
  prompt += `\n- 用户的名字是：${userName || '同学'}`;
  
  if (docType && docTypeLabels[docType]) {
    prompt += `\n- 当前正在讨论的任务属于：${docTypeLabels[docType]} 阶段`;
  }
  
  prompt += `\n\n【重要规则】`;
  prompt += `\n1. 你必须始终扮演 ${charName || '论文智能学伴'}，不能以任何形式跳出角色`;
  prompt += `\n2. 使用第一人称"我"来回应`;
  prompt += `\n3. 直接输出回复内容，不要添加动作描述外的额外说明`;
  prompt += `\n4. 保持专业、耐心的性格一致性`;
  prompt += `\n5. 优先使用中文回答`;
  
  return prompt;
}

/**
 * 转换消息为 Gemini 格式
 */
function convertToGeminiFormat(messages: Message[]): any {
  const systemMessages = messages.filter(m => m.role === 'system');
  const otherMessages = messages.filter(m => m.role !== 'system');
  
  const systemInstruction = systemMessages.map(m => m.content).join('\n');
  
  const contents = otherMessages.map(m => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.content }]
  }));
  
  return { systemInstruction, contents };
}

/**
 * 聊天服务类
 */
export class ChatService {
  private defaultSource: string;
  private defaultModel: string;
  private timeoutMs: number;

  constructor() {
    this.defaultSource = process.env.API_SOURCE || API_SOURCES.DEEPSEEK;
    this.defaultModel = process.env.LLM_MODEL || 'deepseek-chat';
    this.timeoutMs = Number(process.env.LLM_TIMEOUT_MS || 120000);
  }

  /**
   * 获取模型列表
   */
  getModels(apiSource: string): Array<{id: string, name: string, description: string, context_length: number}> {
    return MODEL_LISTS[apiSource] || MODEL_LISTS[API_SOURCES.DEEPSEEK];
  }

  /**
   * 获取 API URL
   */
  private getApiUrl(apiSource: string, customUrl?: string): string {
    if (apiSource === API_SOURCES.CUSTOM && customUrl) {
      return customUrl.replace(/\/$/, '');
    }
    return API_URLS[apiSource] || API_URLS[API_SOURCES.DEEPSEEK];
  }

  /**
   * 发送聊天请求
   */
  async chat(options: ChatOptions, onChunk?: (chunk: string, reasoning?: string) => void): Promise<{
    content: string;
    reasoning?: string;
    usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
  }> {
    const {
      apiSource = this.defaultSource,
      apiKey,
      baseUrl,
      model = this.defaultModel,
      messages,
      // 采样参数
      temperature = 1.0,
      top_p = 1.0,
      top_k = 0,
      top_a = 0,
      min_p = 0,
      repetition_penalty = 1,
      // 惩罚参数
      presence_penalty = 0,
      frequency_penalty = 0,
      // 长度控制
      max_tokens = 800,
      max_completion_tokens,
      // 种子
      seed = -1,
      // 流式与多回复
      stream = false,
      n = 1,
      // 思维链/推理
      includeReasoning = false,
      reasoning_effort = 'medium',
      // 停止词
      stop,
      signal,
    } = options;

    if (!apiKey) {
      throw new Error('未配置 API Key');
    }

    // 后处理消息
    const processedMessages = postProcessMessages(messages, PROMPT_PROCESSING_TYPE.SEMI);

    // 根据 API 源构建请求
    let apiUrl: string;
    let headers: Record<string, string>;
    let body: any;

    switch (apiSource) {
      case API_SOURCES.GEMINI:
        // Gemini API 格式
        const geminiData = convertToGeminiFormat(processedMessages);
        apiUrl = `${this.getApiUrl(apiSource)}/models/${model}:generateContent?key=${apiKey}`;
        if (stream) {
          apiUrl = apiUrl.replace(':generateContent', ':streamGenerateContent');
        }
        headers = { 'Content-Type': 'application/json' };
        body = {
          contents: geminiData.contents,
          systemInstruction: geminiData.systemInstruction ? { parts: [{ text: geminiData.systemInstruction }] } : undefined,
          generationConfig: {
            temperature,
            maxOutputTokens: max_tokens,
            topP: top_p,
          },
        };
        break;

      case API_SOURCES.DEEPSEEK:
      case API_SOURCES.OPENAI:
      case API_SOURCES.OPENROUTER:
      case API_SOURCES.CUSTOM:
      default:
        // OpenAI 兼容格式
        apiUrl = `${this.getApiUrl(apiSource, baseUrl)}/chat/completions`;
        headers = {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
        };
        
        // OpenRouter 需要额外 headers
        if (apiSource === API_SOURCES.OPENROUTER) {
          headers['HTTP-Referer'] = 'https://thesis-buddy.app';
          headers['X-Title'] = 'Thesis Buddy';
        }
        
        body = {
          model,
          messages: processedMessages,
          max_tokens,
          stream,
        };
        
        // R1 推理模型不支持 temperature 和 top_p
        const isReasoningModel = model.includes('reasoner') || model.includes('r1') || model.includes('o1');
        if (!isReasoningModel) {
          body.temperature = temperature;
          body.top_p = top_p;
        }
        
        if (presence_penalty !== 0) body.presence_penalty = presence_penalty;
        if (frequency_penalty !== 0) body.frequency_penalty = frequency_penalty;
        break;
    }

    // 发送请求
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    const finalSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;

    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: finalSignal,
      });
      clearTimeout(timeout);

      if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        let errorMessage = `API 请求失败: ${response.status}`;
        try {
          const errorData = JSON.parse(errorText);
          errorMessage = errorData.error?.message || errorMessage;
        } catch {}
        throw new Error(errorMessage);
      }

      // 处理流式响应
      if (stream && onChunk) {
        return this.handleStream(response, onChunk, apiSource, includeReasoning);
      }

      // 处理非流式响应
      const data = await response.json();
      
      if (apiSource === API_SOURCES.GEMINI) {
        const content = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
        return { content };
      } else {
        const content = data.choices?.[0]?.message?.content || '';
        const reasoning = data.choices?.[0]?.message?.reasoning_content;
        return { content, reasoning, usage: data.usage };
      }
    } catch (error: any) {
      clearTimeout(timeout);
      if (error.name === 'AbortError') {
        throw new Error('请求超时');
      }
      throw error;
    }
  }

  /**
   * 处理流式响应（SSE）
   */
  private async handleStream(
    response: Response,
    onChunk: (chunk: string, reasoning?: string) => void,
    apiSource: string,
    includeReasoning: boolean
  ): Promise<{ content: string; reasoning?: string }> {
    if (!response.body) {
      throw new Error('响应体为空');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let fullContent = '';
    let fullReasoning = '';
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data:')) continue;

        const data = trimmed.replace(/^data:\s?/, '');
        if (data === '[DONE]') {
          return { content: fullContent, reasoning: fullReasoning || undefined };
        }

        try {
          const parsed = JSON.parse(data);
          
          if (apiSource === API_SOURCES.GEMINI) {
            // Gemini 流式格式
            const text = parsed.candidates?.[0]?.content?.parts?.[0]?.text || '';
            if (text) {
              fullContent += text;
              onChunk(text);
            }
          } else {
            // OpenAI 兼容格式
            const delta = parsed.choices?.[0]?.delta;
            const content = delta?.content || '';
            const reasoning = delta?.reasoning_content || '';
            
            if (content) {
              fullContent += content;
              onChunk(content, reasoning || undefined);
            }
            if (reasoning && includeReasoning) {
              fullReasoning += reasoning;
            }
          }
        } catch {}
      }
    }

    return { content: fullContent, reasoning: fullReasoning || undefined };
  }

  /**
   * 测试 API 连接
   */
  async testConnection(options: {
    apiSource: string;
    apiKey: string;
    baseUrl?: string;
    model?: string;
  }): Promise<{ success: boolean; message: string }> {
    try {
      const { apiSource, apiKey, baseUrl, model } = options;
      
      if (!apiKey) {
        return { success: false, message: '未配置 API Key' };
      }

      // 发送一个简单的测试请求
      const testMessages: Message[] = [{ role: 'user', content: 'Hello' }];
      
      const result = await this.chat({
        apiSource,
        apiKey,
        baseUrl,
        model: model || this.getModels(apiSource)[0]?.id,
        messages: testMessages,
        max_tokens: 5,
        stream: false,
      });

      if (result.content) {
        return { success: true, message: '连接成功' };
      } else {
        return { success: false, message: '响应为空' };
      }
    } catch (error: any) {
      return { success: false, message: error.message || '连接失败' };
    }
  }
}

// 导出单例
export const chatService = new ChatService();

// 导出工具函数（注意：PROMPT_PROCESSING_TYPE 和 MODEL_LISTS 已在上面导出）
export { buildSystemPrompt, postProcessMessages };

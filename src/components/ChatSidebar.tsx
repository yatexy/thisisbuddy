import { useState, useEffect, useRef } from 'react';
import { Send, Bot, Loader2, Calendar as CalendarIcon, ChevronRight, ChevronLeft, User as UserIcon, AlertCircle, Bug, Copy, Trash2, X, FolderOpen, Sparkles, FileText, Check, FileCheck } from 'lucide-react';
import Markdown from 'react-markdown';
import { ChatMessage, AppSettings, DocType, RegexRule, AICharacter, ProjectCharacter, getActiveCharacter, getProjectCharacter, Note } from '../types';

/**
 * 侧边栏聊天组件
 * 提供与 AI 学伴对话的功能，支持多 API 源（DeepSeek、Gemini、OpenAI、OpenRouter、Custom）
 * 支持双 AI 角色切换：智能学伴 和 日程解析助手
 * 支持项目角色：每个论文项目有独立的 AI 学伴
 * 支持文档切换时自动通知AI、AI润色建议功能
 * 支持选择其他文档作为参考
 */
interface ChatSidebarProps {
  settings: AppSettings;
  activeNoteId: number | null;
  activeDocType: DocType;
  projectId: number | null;
  activeNoteTitle?: string;
  activeProgressTitle?: string;
  documentContent?: string;
  onNavigateToCalendar?: (text?: string) => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  characterType?: 'companion' | 'calendar_parser' | 'project_companion';
  userAvatar?: string;
}

// API 来源常量（与后端保持一致）
const API_SOURCES = {
  DEEPSEEK: 'deepseek',
  GEMINI: 'gemini',
  OPENAI: 'openai',
  OPENROUTER: 'openrouter',
  CUSTOM: 'custom',
} as const;

// 文档类型标签
const docLabels: Record<DocType, string> = {
  proposal: '开题报告',
  literature_review: '文献综述',
  translation: '文献翻译',
  thesis_draft: '论文初稿',
};

/**
 * 正则表达式替换工具函数
 */
const applyRegex = (text: string, rules: RegexRule[]) => {
  if (!rules || rules.length === 0) return text;
  let result = text;
  rules.forEach(rule => {
    if (rule.enabled && rule.pattern) {
      try {
        let pattern = rule.pattern;
        let flags = 'g';
        if (pattern.startsWith('/') && pattern.lastIndexOf('/') > 0) {
          const lastSlash = pattern.lastIndexOf('/');
          flags = pattern.slice(lastSlash + 1) || 'g';
          pattern = pattern.slice(1, lastSlash);
        }
        const regex = new RegExp(pattern, flags);
        result = result.replace(regex, rule.replacement);
      } catch (e) {
        console.error('正则表达式错误:', rule.pattern, e);
      }
    }
  });
  return result;
};

/**
 * 构建系统提示词
 */
const buildSystemPrompt = (
  baseInstruction: string,
  charName: string,
  userName: string,
  docType: DocType
): string => {
  let prompt = baseInstruction || `你是一个专门辅助本科生撰写毕业论文的智能学伴。`;

  prompt += `\n\n【角色设定】`;
  prompt += `\n- 你的名字是：${charName || '论文智能学伴'}`;
  prompt += `\n- 用户的名字是：${userName || '同学'}`;
  prompt += `\n- 当前正在讨论的任务属于：${docLabels[docType]} 阶段。请针对该阶段提供具体的学术建议。`;

  prompt += `\n\n【重要规则】`;
  prompt += `\n1. 你必须始终扮演 ${charName || '论文智能学伴'}，不能以任何形式跳出角色`;
  prompt += `\n2. 使用第一人称"我"来回应`;
  prompt += `\n3. 直接输出回复内容，不要添加动作描述外的额外说明`;
  prompt += `\n4. 保持专业、耐心的性格一致性`;
  prompt += `\n5. 优先使用中文回答`;

  return prompt;
};

/**
 * 日志类型定义
 */
type LogLevel = 'info' | 'warn' | 'error';
interface LogEntry {
  id: string;
  level: LogLevel;
  message: string;
  ts: number;
  data?: any;
}

export default function ChatSidebar({
  settings,
  activeNoteId,
  activeDocType,
  projectId,
  activeNoteTitle,
  activeProgressTitle,
  documentContent,
  onNavigateToCalendar,
  isCollapsed = false,
  onToggleCollapse,
  characterType = 'companion',
  userAvatar
}: ChatSidebarProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const [chatLogs, setChatLogs] = useState<LogEntry[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const historyAbortControllerRef = useRef<AbortController | null>(null);
  const loadingProjectIdRef = useRef<number | null>(null);
  
  // 参考文档相关状态
  const [projectNotes, setProjectNotes] = useState<Note[]>([]);
  const [selectedRefNoteIds, setSelectedRefNoteIds] = useState<Set<number>>(new Set());
  const [showRefDocSelector, setShowRefDocSelector] = useState(false);
  const [refDocContents, setRefDocContents] = useState<Map<number, string>>(new Map());

  // 获取当前使用的角色配置
  // 如果是项目角色，使用项目角色的配置；否则使用固定角色
  const projectCharacter = projectId ? getProjectCharacter(settings, projectId) : null;
  const fixedCharacter = settings.aiCharacters.find(c => c.id === characterType) || settings.aiCharacters[0];
  
  // 决定使用哪个角色
  const useProjectCharacter = characterType === 'project_companion' && projectCharacter;
  const character = useProjectCharacter ? null : fixedCharacter;
  const activeProjectCharacter = useProjectCharacter ? projectCharacter : null;
  
  // 统一获取角色属性的辅助函数
  const getCharProp = <T,>(prop: keyof AICharacter | keyof ProjectCharacter, defaultValue: T): T => {
    if (activeProjectCharacter) {
      return (activeProjectCharacter as any)[prop] ?? defaultValue;
    }
    if (character) {
      return (character as any)[prop] ?? defaultValue;
    }
    return defaultValue;
  };

  // 添加日志
  const addLog = (level: LogLevel, message: string, data?: any) => {
    const entry: LogEntry = { id: Math.random().toString(36).slice(2), level, message, ts: Date.now(), data };
    setChatLogs(prev => [entry, ...prev].slice(0, 100));
    if (level === 'error') {
      console.error(`[ChatSidebar] ${message}`, data);
    } else if (level === 'warn') {
      console.warn(`[ChatSidebar] ${message}`, data);
    } else {
      console.log(`[ChatSidebar] ${message}`, data);
    }
  };

  // 加载历史消息（按项目ID加载，每个项目独立的聊天历史）
  useEffect(() => {
    // 取消之前的历史加载请求
    if (historyAbortControllerRef.current) {
      historyAbortControllerRef.current.abort();
    }

    // 立即清空消息，避免显示旧项目的聊天记录
    setMessages([]);

    if (!projectId) {
      loadingProjectIdRef.current = null;
      return;
    }

    // 记录当前加载的项目ID
    loadingProjectIdRef.current = projectId;

    // 创建新的 AbortController
    const abortController = new AbortController();
    historyAbortControllerRef.current = abortController;

    const loadHistory = async () => {
      try {
        const res = await fetch(`/api/chat?project_id=${projectId}`, {
          signal: abortController.signal
        });
        
        // 检查是否仍然是当前项目（避免竞态条件）
        if (loadingProjectIdRef.current !== projectId) {
          return;
        }
        
        if (res.ok) {
          const data = await res.json();
          setMessages(data || []);
          addLog('info', '加载项目聊天历史', { projectId, count: data?.length || 0 });
        } else {
          addLog('warn', '加载聊天历史失败', { status: res.status });
        }
      } catch (err: any) {
        if (err.name === 'AbortError') return;
        addLog('error', '加载聊天历史异常', { message: err?.message });
      }
    };

    loadHistory();

    return () => {
      abortController.abort();
    };
  }, [projectId]);

  // 自动滚动到底部
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  // 清理 AbortController
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  // 加载项目文档列表（用于参考文档选择）
  useEffect(() => {
    if (!projectId) {
      setProjectNotes([]);
      setSelectedRefNoteIds(new Set());
      setRefDocContents(new Map());
      return;
    }

    const loadProjectNotes = async () => {
      try {
        const res = await fetch(`/api/notes?project_id=${projectId}`);
        if (res.ok) {
          const data = await res.json();
          // 过滤掉当前文档
          const otherNotes = (data || []).filter((n: Note) => n.id !== activeNoteId);
          setProjectNotes(otherNotes);
        }
      } catch (err: any) {
        addLog('error', '加载项目文档列表失败', { message: err?.message });
      }
    };

    loadProjectNotes();
  }, [projectId, activeNoteId]);

  // 切换参考文档选择
  const toggleRefDoc = async (noteId: number) => {
    const newSelected = new Set(selectedRefNoteIds);
    
    if (newSelected.has(noteId)) {
      newSelected.delete(noteId);
      // 移除缓存的内容
      const newContents = new Map(refDocContents);
      newContents.delete(noteId);
      setRefDocContents(newContents);
    } else {
      newSelected.add(noteId);
      // 加载文档内容
      if (!refDocContents.has(noteId)) {
        try {
          const res = await fetch(`/api/notes?id=${noteId}`);
          if (res.ok) {
            const data = await res.json();
            if (data && data.content) {
              setRefDocContents(prev => new Map(prev).set(noteId, data.content));
            }
          }
        } catch (err: any) {
          addLog('error', '加载参考文档内容失败', { noteId, message: err?.message });
        }
      }
    }
    
    setSelectedRefNoteIds(newSelected);
  };

  /**
   * 发送消息并调用后端 AI 接口
   * 支持多 AI 角色切换（包括项目角色）
   */
  const handleSend = async () => {
    if (!input.trim() || isLoading) return;

    // 检查 API 配置（使用角色配置）
    const apiKey = getCharProp('apiKey', '');
    const model = getCharProp('model', '');
    
    if (!apiKey) {
      addLog('error', '未配置 API Key', { 
        characterType,
        projectId,
        isProjectCharacter: !!activeProjectCharacter 
      });
      setMessages(prev => [...prev, {
        role: 'model',
        text: '⚠️ 请先进入设置页面配置 API Key'
      }]);
      return;
    }

    if (!model) {
      addLog('error', '未选择模型', { 
        characterType,
        projectId,
        isProjectCharacter: !!activeProjectCharacter 
      });
      setMessages(prev => [...prev, {
        role: 'model',
        text: '⚠️ 请先进入设置页面选择模型'
      }]);
      return;
    }

    // 1. 对用户输入应用正则表达式规则
    const processedInput = applyRegex(input, settings.regexRules || []);
    
    // 构建隐藏的上下文前缀（用户看不到，但会发送给AI）
    const thesisTitle = activeProjectCharacter?.thesisTitle || '论文';
    const docTitle = activeNoteTitle || '文档';
    const stageName = activeProgressTitle || '';
    
    // 构建参考文档上下文
    let refDocContext = '';
    if (selectedRefNoteIds.size > 0) {
      const refDocs: string[] = [];
      projectNotes.forEach(note => {
        if (selectedRefNoteIds.has(note.id)) {
          const content = refDocContents.get(note.id) || '';
          const truncatedContent = content.length > 2000 ? content.slice(0, 2000) + '\n...(内容过长，已截断)' : content;
          refDocs.push(`【${note.title}】\n${truncatedContent}`);
        }
      });
      if (refDocs.length > 0) {
        refDocContext = `\n\n以下是本论文的其他相关文档，请作为参考：\n${refDocs.join('\n\n')}\n`;
      }
    }
    
    const hiddenContext = `我是一名本科生，现在正在写「${thesisTitle}」论文的「${docTitle}」文档${stageName ? `（属于「${stageName}」阶段）` : ''}，针对该文档的书写，我有一些问题：${refDocContext}`;
    
    // 发送给 API 的完整消息（包含隐藏上下文）
    const apiInput = `${hiddenContext}\n\n${processedInput}`;
    
    addLog('info', '发送消息', {
      input: processedInput,
      hiddenContext,
      activeNoteId,
      projectId,
      characterType,
      isProjectCharacter: !!activeProjectCharacter,
      apiSource: getCharProp('apiSource', 'deepseek'),
      model: getCharProp('model', '')
    });

    // UI 显示的消息（用户原始输入，不包含隐藏上下文）
    const userMessage: ChatMessage = {
      role: 'user',
      text: processedInput,
      note_id: activeNoteId || undefined,
      doc_type: activeDocType,
      project_id: projectId
    };

    // 更新本地 UI 状态
    setMessages(prev => [...prev, userMessage]);
    const currentInput = input;
    setInput('');
    setIsLoading(true);

    // 创建 AbortController 用于取消请求
    abortControllerRef.current = new AbortController();

    // 2. 保存用户消息到数据库（按项目保存，note_id 可选）
    if (projectId) {
      fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: 'user',
          text: processedInput,
          note_id: activeNoteId || null,
          doc_type: activeDocType,
          project_id: projectId
        })
      })
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          addLog('info', '用户消息保存成功', { projectId, textLength: processedInput.length });
        } else {
          addLog('error', '用户消息保存失败', { error: data.error });
        }
      })
      .catch(err => addLog('error', '保存用户消息失败', { message: err?.message }));
    }

    try {
      // 3. 准备请求体（使用角色配置）
      const systemPrompt = buildSystemPrompt(
        getCharProp('systemPrompt', ''),
        getCharProp('name', 'AI 学伴'),
        '同学',
        activeDocType
      );

      const contextLength = getCharProp('contextLength', 10);
      
      // 构建消息历史
      // 注意：发送给 API 的消息包含隐藏上下文
      const apiMessages = [
        { role: 'system' as const, content: systemPrompt },
        ...messages.slice(-contextLength).map(m => ({
          role: m.role === 'model' ? 'assistant' as const : 'user' as const,
          content: m.text
        })),
        { role: 'user' as const, content: apiInput }
      ];

      // 构建请求体（使用角色配置）
      const requestBody = {
        // API 配置
        apiSource: getCharProp('apiSource', API_SOURCES.DEEPSEEK),
        apiKey: apiKey,
        baseUrl: getCharProp('baseUrl', 'https://api.deepseek.com/beta'),
        model: model,

        // 消息
        messages: apiMessages,

        // 生成参数
        temperature: getCharProp('temperature', 1.0),
        top_p: getCharProp('topP', 1.0),
        top_k: getCharProp('topK', 0),
        top_a: getCharProp('topA', 0),
        min_p: getCharProp('minP', 0),
        repetition_penalty: getCharProp('repetitionPenalty', 1),
        
        // 惩罚参数
        presence_penalty: getCharProp('pres_pen', 0),
        frequency_penalty: getCharProp('freq_pen', 0),
        
        // 长度控制
        max_tokens: getCharProp('max_tokens', 800),
        
        // 种子
        seed: getCharProp('seed', -1),
        
        // 流式与多回复
        stream: getCharProp('stream', true),
        n: getCharProp('n', 1),
        
        // 思维链/推理
        includeReasoning: getCharProp('includeReasoning', false),
        reasoning_effort: getCharProp('reasoningEffort', 'medium'),
        
        // 角色设定（传递给后端用于构建系统提示词）
        systemInstruction: getCharProp('systemPrompt', ''),
        characterName: getCharProp('name', 'AI 学伴'),
        userName: '同学',
        docType: activeDocType,
      };

      addLog('info', '发送 API 请求', {
        apiSource: requestBody.apiSource,
        model: requestBody.model,
        messageCount: apiMessages.length,
        stream: requestBody.stream,
        characterType,
        isProjectCharacter: !!activeProjectCharacter
      });

      // 4. 发送请求
      const response = await fetch('/api/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
        signal: abortControllerRef.current.signal,
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        let errorMessage = errorText;
        try {
          const errorJson = JSON.parse(errorText);
          errorMessage = errorJson.error || errorText;
        } catch {}
        addLog('error', 'API 请求失败', { status: response.status, error: errorMessage });
        throw new Error(errorMessage || `HTTP error! status: ${response.status}`);
      }

      const requestId = response.headers.get('x-request-id') || '';
      if (requestId) addLog('info', '请求已受理', { requestId });

      // 5. 处理响应
      let fullResponse = '';
      let reasoningContent = '';

      if (requestBody.stream) {
        // 流式响应处理（SSE）
        const reader = response.body?.getReader();
        const decoder = new TextDecoder('utf-8');

        if (!reader) {
          throw new Error('无法读取响应流');
        }

        // 先添加一个空的 AI 消息占位
        setMessages(prev => [...prev, {
          role: 'model',
          text: '',
          note_id: activeNoteId || null,
          doc_type: activeDocType,
          project_id: projectId
        }]);

        const aiMessageIndex = messages.length + 1; // 用户消息已添加

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value, { stream: true });
          const lines = chunk.split('\n').filter(line => line.trim() !== '');

          for (const line of lines) {
            if (!line.startsWith('data: ')) continue;

            const data = line.slice(6).trim();
            if (data === '[DONE]') {
              addLog('info', '流式响应完成', { requestId, length: fullResponse.length });
              break;
            }

            try {
              const parsed = JSON.parse(data);

              // 检查错误
              if (parsed.error) {
                throw new Error(typeof parsed.error === 'string' ? parsed.error : JSON.stringify(parsed.error));
              }

              // 提取内容
              const delta = parsed.choices?.[0]?.delta;
              const content = delta?.content || '';
              const reasoning = delta?.reasoning_content || '';

              if (content) {
                fullResponse += content;
              }
              if (reasoning) {
                reasoningContent += reasoning;
              }

              // 实时更新 UI
              if (content || reasoning) {
                setMessages(prev => {
                  const newMessages = [...prev];
                  if (newMessages[aiMessageIndex]) {
                    newMessages[aiMessageIndex] = {
                      ...newMessages[aiMessageIndex],
                      text: fullResponse,
                      reasoning: reasoningContent || undefined
                    };
                  }
                  return newMessages;
                });
              }
            } catch (e: any) {
              if (e.message && !e.message.includes('Unexpected end of JSON input')) {
                throw e;
              }
            }
          }
        }
      } else {
        // 非流式响应
        const data = await response.json();
        fullResponse = data.choices?.[0]?.message?.content || '';
        reasoningContent = data.choices?.[0]?.message?.reasoning_content || '';

        setMessages(prev => [...prev, {
          role: 'model',
          text: fullResponse,
          reasoning: reasoningContent || undefined,
          note_id: activeNoteId || null,
          doc_type: activeDocType,
          project_id: projectId
        }]);
      }

      // 6. 应用正则后处理并保存到数据库（按项目保存）
      const finalResponse = applyRegex(fullResponse, settings.regexRules || []);

      if (projectId) {
        fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            role: 'model',
            text: finalResponse,
            reasoning: reasoningContent || undefined,
            note_id: activeNoteId || null,
            doc_type: activeDocType,
            project_id: projectId
          })
        })
        .then(res => res.json())
        .then(data => {
          if (data.success) {
            addLog('info', 'AI 消息保存成功', { projectId, textLength: finalResponse.length });
          } else {
            addLog('error', 'AI 消息保存失败', { error: data.error });
          }
        })
        .catch(err => addLog('error', '保存 AI 消息失败', { message: err?.message }));
      }

      addLog('info', '聊天完成', {
        requestId,
        responseLength: finalResponse.length,
        hasReasoning: !!reasoningContent
      });

    } catch (error: any) {
      if (error.name === 'AbortError') {
        addLog('info', '用户取消请求', {});
        return;
      }

      addLog('error', '聊天出错', { message: error?.message });
      setMessages(prev => [...prev, {
        role: 'model',
        text: `❌ 连接 AI 服务时出错: ${error.message}`
      }]);

      // 恢复输入以便重试
      setInput(currentInput);
    } finally {
      setIsLoading(false);
      abortControllerRef.current = null;
    }
  };

  /**
   * 取消当前请求
   */
  const handleCancel = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      addLog('info', '用户取消请求', {});
    }
  };

  /**
   * 清空聊天记录
   */
  const handleClear = async () => {
    if (!projectId) return;

    if (!confirm('确定要清空当前项目的聊天记录吗？')) return;

    try {
      // 这里应该调用后端 API 删除聊天记录
      // 暂时只是清空前端状态
      setMessages([]);
      addLog('info', '清空项目聊天记录', { projectId });
    } catch (err: any) {
      addLog('error', '清空聊天记录失败', { message: err?.message });
    }
  };

  /**
   * AI润色建议
   */
  const handlePolish = async () => {
    if (!documentContent || !documentContent.trim() || isLoading) return;
    
    const apiKey = getCharProp('apiKey', '');
    const model = getCharProp('model', '');
    if (!apiKey || !model) {
      setMessages(prev => [...prev, {
        role: 'model',
        text: '⚠️ 请先配置 API Key 和模型'
      }]);
      return;
    }

    const polishPrompt = `请帮我润色以下正文内容，从语言表达、逻辑结构、学术规范、可读性四个方面提出具体的改进建议：

**正文内容**：
${documentContent.slice(0, 3000)}${documentContent.length > 3000 ? '\n\n...(内容过长，已截断)' : ''}`;

    setInput(polishPrompt);
    
    setTimeout(() => {
      const sendButton = document.querySelector('[data-send-button]') as HTMLButtonElement;
      if (sendButton && !sendButton.disabled) {
        sendButton.click();
      }
    }, 100);
  };

  /**
   * 结构检查
   */
  const handleStructureCheck = async () => {
    if (!documentContent || !documentContent.trim() || isLoading) return;
    
    const apiKey = getCharProp('apiKey', '');
    const model = getCharProp('model', '');
    if (!apiKey || !model) {
      setMessages(prev => [...prev, {
        role: 'model',
        text: '⚠️ 请先配置 API Key 和模型'
      }]);
      return;
    }

    const structurePrompt = `请帮我检查以下正文的结构是否合理，分析整体结构、段落组织、论证逻辑、过渡衔接四个方面：

**正文内容**：
${documentContent.slice(0, 3000)}${documentContent.length > 3000 ? '\n\n...(内容过长，已截断)' : ''}`;

    setInput(structurePrompt);
    
    setTimeout(() => {
      const sendButton = document.querySelector('[data-send-button]') as HTMLButtonElement;
      if (sendButton && !sendButton.disabled) {
        sendButton.click();
      }
    }, 100);
  };

  const isDark = settings.theme === 'dark';
  const isSepia = settings.theme === 'sepia';

  // 收起状态的侧边栏
  if (isCollapsed) {
    return (
      <div
        className={`h-full flex flex-col items-center py-4 border-l transition-colors duration-300 ${
          isDark ? 'bg-[#1a1a1b] border-zinc-800' : isSepia ? 'bg-[#f4ecd8] border-[#e0d8c0]' : 'bg-white border-zinc-200'
        }`}
        style={{ width: '48px' }}
      >
        <button
          onClick={onToggleCollapse}
          className={`p-2 rounded-lg transition-colors mb-4 ${
            isDark ? 'text-zinc-400 hover:text-white hover:bg-zinc-800' : 'text-zinc-500 hover:text-zinc-800 hover:bg-zinc-100'
          }`}
          title="展开聊天"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <div className={`p-2 rounded-lg ${isDark ? 'text-emerald-500' : 'text-emerald-600'}`}>
          <Bot className="w-5 h-5" />
        </div>
      </div>
    );
  }

  return (
    <div
      className={`h-full flex flex-col border-l transition-colors duration-300 ${
        isDark ? 'bg-[#1a1a1b] border-zinc-800' : isSepia ? 'bg-[#f4ecd8] border-[#e0d8c0]' : 'bg-white border-zinc-200'
      }`}
      style={{ width: '380px', minWidth: '380px' }}
    >
      {/* 头部 */}
      <div className={`flex items-center justify-between px-4 py-3 border-b ${isDark ? 'border-zinc-800' : 'border-zinc-200'}`}>
        <div className="flex items-center gap-2">
          <div className={`p-1.5 rounded-lg ${isDark ? 'bg-emerald-500/10 text-emerald-500' : 'bg-emerald-100 text-emerald-600'}`}>
            {activeProjectCharacter ? <FolderOpen className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
          </div>
          <div>
            <h3 className={`font-semibold text-sm ${isDark ? 'text-white' : 'text-zinc-800'}`}>
              {getCharProp('name', 'AI 学伴')}
            </h3>
            <p className={`text-xs ${isDark ? 'text-zinc-500' : 'text-zinc-500'}`}>
              {activeProjectCharacter ? (
                <span className="text-emerald-500">项目角色 · {getCharProp('thesisTitle', '')}</span>
              ) : (
                getCharProp('apiSource', '') ? `${getCharProp('apiSource', '')} · ${getCharProp('model', '')}` : '未配置 API'
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {/* 调试按钮 */}
          <button
            onClick={() => setShowDebug(!showDebug)}
            className={`p-2 rounded-lg transition-colors ${
              showDebug
                ? (isDark ? 'bg-amber-500/20 text-amber-400' : 'bg-amber-100 text-amber-600')
                : (isDark ? 'text-zinc-500 hover:text-zinc-300' : 'text-zinc-500 hover:text-zinc-700')
            }`}
            title="调试日志"
          >
            <Bug className="w-4 h-4" />
          </button>

          {/* 清空按钮 */}
          <button
            onClick={handleClear}
            className={`p-2 rounded-lg transition-colors ${isDark ? 'text-zinc-500 hover:text-red-400' : 'text-zinc-500 hover:text-red-600'}`}
            title="清空聊天记录"
          >
            <Trash2 className="w-4 h-4" />
          </button>

          {/* 收起按钮 */}
          <button
            onClick={onToggleCollapse}
            className={`p-2 rounded-lg transition-colors ${isDark ? 'text-zinc-400 hover:text-white' : 'text-zinc-500 hover:text-zinc-800'}`}
            title="收起"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* 消息列表 */}
      <div
        ref={scrollRef}
        className={`flex-1 overflow-y-auto p-4 space-y-4 ${isDark ? 'custom-scrollbar' : 'custom-scrollbar-light'}`}
      >
        {messages.length === 0 ? (
          <div className={`text-center py-12 ${isDark ? 'text-zinc-600' : 'text-zinc-400'}`}>
            {activeProjectCharacter ? <FolderOpen className="w-12 h-12 mx-auto mb-4 opacity-50" /> : <Bot className="w-12 h-12 mx-auto mb-4 opacity-50" />}
            <p className="text-sm">开始和你的 AI 学伴对话吧</p>
            <p className="text-xs mt-2 opacity-70">
              {activeProjectCharacter ? (
                <span>{getCharProp('thesisTitle', '论文')} · {getCharProp('researchArea', '研究领域')}</span>
              ) : (
                getCharProp('apiKey', '') ? `当前使用: ${getCharProp('apiSource', '')} · ${getCharProp('model', '')}` : '请先配置 API Key'
              )}
            </p>
          </div>
        ) : (
          messages.map((msg, idx) => (
            <div key={idx} className={`flex gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 overflow-hidden ${
                msg.role === 'user'
                  ? (isDark ? 'bg-emerald-500/20 text-emerald-400' : 'bg-emerald-100 text-emerald-600')
                  : (isDark ? 'bg-zinc-700 text-zinc-300' : 'bg-zinc-200 text-zinc-600')
              }`}>
                {msg.role === 'user' 
                  ? (userAvatar 
                    ? <img src={userAvatar} alt="用户头像" className="w-full h-full object-cover" />
                    : <UserIcon className="w-4 h-4" />)
                  : <Bot className="w-4 h-4" />}
              </div>

              <div className={`max-w-[80%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                msg.role === 'user'
                  ? (isDark ? 'bg-emerald-600 text-white' : 'bg-emerald-500 text-white')
                  : (isDark ? 'bg-zinc-800 text-zinc-200' : 'bg-zinc-100 text-zinc-800')
              }`}>
                {msg.role === 'model' ? (
                  <>
                    {/* 显示推理过程（如果开启） */}
                    {msg.reasoning && getCharProp('includeReasoning', false) && (
                      <div className={`mb-3 p-2 rounded text-xs font-mono ${
                        isDark ? 'bg-zinc-900/50 text-zinc-500' : 'bg-zinc-200/50 text-zinc-600'
                      }`}>
                        <div className="font-bold mb-1">思考过程:</div>
                        {msg.reasoning}
                      </div>
                    )}
                    <Markdown
                      components={{
                        code: ({ node, inline, className, children, ...props }: any) => {
                          const match = /language-(\w+)/.exec(className || '');
                          return !inline && match ? (
                            <div className="relative group my-2">
                              <div className={`text-xs px-3 py-1 rounded-t-lg ${isDark ? 'bg-zinc-950 text-zinc-400' : 'bg-zinc-200 text-zinc-600'}`}>
                                {match[1]}
                              </div>
                              <pre className={`p-3 rounded-b-lg overflow-x-auto text-xs ${isDark ? 'bg-zinc-950' : 'bg-zinc-100'}`}>
                                <code {...props} className={className}>
                                  {children}
                                </code>
                              </pre>
                            </div>
                          ) : (
                            <code {...props} className={`px-1.5 py-0.5 rounded text-xs ${isDark ? 'bg-zinc-950 text-emerald-400' : 'bg-zinc-200 text-emerald-700'}`}>
                              {children}
                            </code>
                          );
                        }
                      }}
                    >
                      {msg.text}
                    </Markdown>
                  </>
                ) : (
                  msg.text
                )}
              </div>
            </div>
          ))
        )}

        {isLoading && (
          <div className="flex gap-3">
            <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${isDark ? 'bg-zinc-700' : 'bg-zinc-200'}`}>
              <Bot className="w-4 h-4 text-zinc-400" />
            </div>
            <div className={`flex items-center gap-2 px-4 py-3 rounded-2xl ${isDark ? 'bg-zinc-800' : 'bg-zinc-100'}`}>
              <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
              <span className={`text-sm ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>思考中...</span>
              <button
                onClick={handleCancel}
                className="ml-2 px-2 py-1 text-xs rounded bg-red-500/20 text-red-400 hover:bg-red-500/30 transition-colors"
              >
                取消
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 输入区域 */}
      <div className={`p-4 border-t ${isDark ? 'border-zinc-800' : 'border-zinc-200'}`}>
        {/* 参考文档选择器 */}
        {projectNotes.length > 0 && (
          <div className="mb-3">
            <button
              onClick={() => setShowRefDocSelector(!showRefDocSelector)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-all w-full justify-between ${
                selectedRefNoteIds.size > 0
                  ? (isDark ? 'bg-emerald-500/20 text-emerald-400' : 'bg-emerald-50 text-emerald-600')
                  : (isDark ? 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700' : 'bg-zinc-100 text-zinc-500 hover:bg-zinc-200')
              }`}
            >
              <span className="flex items-center gap-2">
                <FileCheck className="w-3.5 h-3.5" />
                {selectedRefNoteIds.size > 0 ? `已选择 ${selectedRefNoteIds.size} 个参考文档` : '添加参考文档'}
              </span>
              <ChevronRight className={`w-3.5 h-3.5 transition-transform ${showRefDocSelector ? 'rotate-90' : ''}`} />
            </button>
            
            {showRefDocSelector && (
              <div className={`mt-2 p-2 rounded-lg border max-h-40 overflow-y-auto ${
                isDark ? 'bg-zinc-900 border-zinc-700' : 'bg-white border-zinc-200'
              }`}>
                {projectNotes.map(note => (
                  <label
                    key={note.id}
                    className={`flex items-center gap-2 p-2 rounded-lg cursor-pointer transition-colors ${
                      selectedRefNoteIds.has(note.id)
                        ? (isDark ? 'bg-emerald-500/10' : 'bg-emerald-50')
                        : (isDark ? 'hover:bg-zinc-800' : 'hover:bg-zinc-50')
                    }`}
                  >
                    <div className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                      selectedRefNoteIds.has(note.id)
                        ? 'bg-emerald-500 border-emerald-500'
                        : (isDark ? 'border-zinc-600' : 'border-zinc-300')
                    }`}>
                      {selectedRefNoteIds.has(note.id) && <Check className="w-3 h-3 text-white" />}
                    </div>
                    <input
                      type="checkbox"
                      checked={selectedRefNoteIds.has(note.id)}
                      onChange={() => toggleRefDoc(note.id)}
                      className="hidden"
                    />
                    <FileText className={`w-3.5 h-3.5 ${isDark ? 'text-zinc-500' : 'text-zinc-400'}`} />
                    <span className={`text-xs truncate flex-1 ${isDark ? 'text-zinc-300' : 'text-zinc-700'}`}>
                      {note.title}
                    </span>
                    <span className={`text-[10px] ${isDark ? 'text-zinc-600' : 'text-zinc-400'}`}>
                      {docLabels[note.doc_type] || note.doc_type}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>
        )}
        
        {/* 快捷功能按钮 */}
        {documentContent && documentContent.trim().length > 0 && (
          <div className="flex gap-2 mb-3">
            <button
              onClick={handlePolish}
              disabled={isLoading || !getCharProp('apiKey', '')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                isLoading || !getCharProp('apiKey', '')
                  ? (isDark ? 'bg-zinc-800 text-zinc-600 cursor-not-allowed' : 'bg-zinc-100 text-zinc-400 cursor-not-allowed')
                  : (isDark ? 'bg-purple-500/20 text-purple-400 hover:bg-purple-500/30' : 'bg-purple-50 text-purple-600 hover:bg-purple-100')
              }`}
              title="AI润色建议"
            >
              <Sparkles className="w-3.5 h-3.5" />
              润色建议
            </button>
            <button
              onClick={handleStructureCheck}
              disabled={isLoading || !getCharProp('apiKey', '')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                isLoading || !getCharProp('apiKey', '')
                  ? (isDark ? 'bg-zinc-800 text-zinc-600 cursor-not-allowed' : 'bg-zinc-100 text-zinc-400 cursor-not-allowed')
                  : (isDark ? 'bg-blue-500/20 text-blue-400 hover:bg-blue-500/30' : 'bg-blue-50 text-blue-600 hover:bg-blue-100')
              }`}
              title="检查论文结构"
            >
              <FileText className="w-3.5 h-3.5" />
              结构检查
            </button>
          </div>
        )}
        
        <div className={`flex gap-2 p-2 rounded-xl border ${
          isDark ? 'bg-zinc-900/50 border-zinc-700' : 'bg-zinc-50 border-zinc-200'
        }`}>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder={getCharProp('apiKey', '') ? "输入消息..." : "请先配置 API Key"}
            disabled={isLoading || !getCharProp('apiKey', '')}
            className={`flex-1 bg-transparent resize-none outline-none text-sm px-2 py-1 min-h-[20px] max-h-[100px] ${
              isDark ? 'text-zinc-200 placeholder-zinc-600' : 'text-zinc-800 placeholder-zinc-400'
            }`}
            rows={1}
          />
          <button
            data-send-button
            onClick={handleSend}
            disabled={!input.trim() || isLoading || !getCharProp('apiKey', '')}
            className={`p-2 rounded-lg transition-all ${
              input.trim() && !isLoading && getCharProp('apiKey', '')
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-zinc-700 text-zinc-500 cursor-not-allowed'
            }`}
          >
            {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </div>
        <div className={`flex justify-between items-center mt-2 text-xs ${isDark ? 'text-zinc-600' : 'text-zinc-400'}`}>
          <span>按 Enter 发送，Shift + Enter 换行</span>
          <span>{getCharProp('apiSource', '未配置')} · {getCharProp('model', '未选择')}</span>
        </div>
      </div>

      {/* 调试面板 */}
      {showDebug && (
        <div className={`border-t ${isDark ? 'border-zinc-800 bg-zinc-900/50' : 'border-zinc-200 bg-zinc-50'}`}>
          <div className={`flex items-center justify-between px-4 py-2 border-b ${isDark ? 'border-zinc-800' : 'border-zinc-200'}`}>
            <span className={`text-xs font-semibold ${isDark ? 'text-zinc-400' : 'text-zinc-600'}`}>调试日志</span>
            <button
              onClick={() => setChatLogs([])}
              className={`text-xs ${isDark ? 'text-zinc-500 hover:text-zinc-300' : 'text-zinc-400 hover:text-zinc-600'}`}
            >
              清空
            </button>
          </div>
          <div className="h-48 overflow-y-auto p-2 space-y-1">
            {chatLogs.length === 0 ? (
              <div className={`text-center py-8 text-xs ${isDark ? 'text-zinc-600' : 'text-zinc-400'}`}>暂无日志</div>
            ) : (
              chatLogs.map((log) => (
                <div
                  key={log.id}
                  className={`text-xs p-2 rounded ${
                    log.level === 'error'
                      ? (isDark ? 'bg-red-900/20 text-red-400' : 'bg-red-50 text-red-600')
                      : log.level === 'warn'
                      ? (isDark ? 'bg-amber-900/20 text-amber-400' : 'bg-amber-50 text-amber-600')
                      : (isDark ? 'bg-zinc-800/50 text-zinc-400' : 'bg-zinc-100 text-zinc-600')
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="opacity-50">{new Date(log.ts).toLocaleTimeString()}</span>
                    <span className="font-medium">{log.message}</span>
                  </div>
                  {log.data && (
                    <pre className={`mt-1 text-[10px] overflow-x-auto ${isDark ? 'text-zinc-500' : 'text-zinc-500'}`}>
                      {JSON.stringify(log.data, null, 2)}
                    </pre>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

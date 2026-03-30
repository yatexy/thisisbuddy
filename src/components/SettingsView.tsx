import React, { useState, useEffect } from 'react';
import { 
  AppSettings, RegexRule, ApiSource, ModelInfo, NamesBehavior, ReasoningEffort,
  DEFAULT_APP_SETTINGS, AICharacter, AICharacterType, getActiveCharacter, updateCharacter
} from '../types';
import { 
  Save, RotateCcw, Sliders, Palette, Globe, Key, 
  Zap, Plus, Trash2, Settings, User, Code, Loader2,
  ChevronDown, Server, Bot, Sparkles, MessageSquare,
  Brain, Hash, Quote, Layers, Edit3, Copy, CheckCircle, X,
  Calendar, Users, ChevronLeft, ChevronRight
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

/**
 * 设置页面组件：支持双 AI 角色预设切换
 */
interface SettingsViewProps {
  settings: AppSettings;
  onSave: (settings: AppSettings) => void;
}

type TabType = 'ai_characters' | 'presets' | 'api' | 'regex' | 'appearance';

// API 源配置
const API_SOURCES: { id: ApiSource; name: string; icon: React.ElementType; description: string; defaultUrl: string }[] = [
  { id: 'deepseek', name: 'DeepSeek', icon: Bot, description: 'DeepSeek 官方 API', defaultUrl: 'https://api.deepseek.com/beta' },
  { id: 'gemini', name: 'Google Gemini', icon: Sparkles, description: 'Google AI Studio', defaultUrl: 'https://generativelanguage.googleapis.com/v1beta' },
  { id: 'openai', name: 'OpenAI', icon: Zap, description: 'OpenAI 官方 API', defaultUrl: 'https://api.openai.com/v1' },
  { id: 'openrouter', name: 'OpenRouter', icon: Server, description: '统一 API 网关', defaultUrl: 'https://openrouter.ai/api/v1' },
  { id: 'custom', name: '自定义', icon: Settings, description: '自定义 API', defaultUrl: '' },
];

// 角色名称行为选项
const NAMES_BEHAVIOR_OPTIONS: { value: NamesBehavior; label: string; description: string }[] = [
  { value: 'none', label: '不添加', description: '不在消息中添加角色名称' },
  { value: 'always', label: '始终添加', description: '在所有消息中添加角色名称' },
  { value: 'completion', label: '仅补全', description: '仅在 AI 回复中添加角色名称' },
];

// 推理强度选项
const REASONING_EFFORT_OPTIONS: { value: ReasoningEffort; label: string; description: string }[] = [
  { value: 'low', label: '低', description: '快速响应，较少推理' },
  { value: 'medium', label: '中等', description: '平衡推理深度和速度' },
  { value: 'high', label: '高', description: '深度推理，响应较慢' },
];

// AI 角色图标映射（固定角色）
const CHARACTER_ICONS: Record<Exclude<AICharacterType, 'project_companion'>, React.ElementType> = {
  companion: Bot,
  calendar_parser: Calendar,
};

export default function SettingsView({ settings, onSave }: SettingsViewProps) {
  const [activeTab, setActiveTab] = useState<TabType>('ai_characters');
  const [localSettings, setLocalSettings] = useState<AppSettings>(settings);
  const [selectedCharacterId, setSelectedCharacterId] = useState<AICharacterType>(settings.activeAICharacter);
  const [testStatus, setTestStatus] = useState<'idle' | 'testing' | 'success' | 'error'>('idle');
  const [testError, setTestError] = useState('');
  
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [isLoadingModels, setIsLoadingModels] = useState(false);
  const [modelError, setModelError] = useState('');
  const [isModelDropdownOpen, setIsModelDropdownOpen] = useState(false);

  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'success'>('idle');
  const [showSaveToast, setShowSaveToast] = useState(false);

  // 当 settings prop 更新时，同步到 localSettings
  useEffect(() => {
    setLocalSettings(settings);
  }, [settings]);

  // 获取当前选中的角色
  const selectedCharacter = localSettings.aiCharacters.find(c => c.id === selectedCharacterId) || localSettings.aiCharacters[0];

  // 更新选中角色的配置
  const updateSelectedCharacter = (updates: Partial<AICharacter>) => {
    const updatedCharacter = { ...selectedCharacter, ...updates };
    const newSettings = updateCharacter(localSettings, updatedCharacter);
    setLocalSettings(newSettings);
  };

  const handleSave = () => {
    setSaveStatus('saving');
    
    setTimeout(() => {
      onSave({
        ...localSettings,
        activeAICharacter: selectedCharacterId,
        apiKeyLastSaved: selectedCharacter.apiKey ? new Date().toLocaleString() : undefined
      });
      
      setSaveStatus('success');
      setShowSaveToast(true);
      
      setTimeout(() => {
        setShowSaveToast(false);
        setSaveStatus('idle');
      }, 3000);
    }, 300);
  };

  const handleReset = () => {
    setLocalSettings(DEFAULT_APP_SETTINGS);
    setSelectedCharacterId('companion');
  };

  const testConnection = async () => {
    setTestStatus('testing');
    setTestError('');
    
    try {
      const response = await fetch('/api/ai/test-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          settings: {
            apiSource: selectedCharacter.apiSource,
            apiKey: selectedCharacter.apiKey,
            baseUrl: selectedCharacter.baseUrl,
            model: selectedCharacter.model
          }
        })
      });

      if (response.ok) {
        setTestStatus('success');
      } else {
        const data = await response.json();
        throw new Error(data.error || "连接失败");
      }
    } catch (err: any) {
      setTestStatus('error');
      setTestError(err.message || "未知错误");
    }
  };

  const fetchModels = async () => {
    if (!selectedCharacter.apiKey && selectedCharacter.apiSource !== 'gemini') {
      setModelError('请先配置 API Key');
      return;
    }

    setIsLoadingModels(true);
    setModelError('');
    
    try {
      const response = await fetch('/api/ai/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          settings: {
            apiSource: selectedCharacter.apiSource,
            apiKey: selectedCharacter.apiKey,
            baseUrl: selectedCharacter.baseUrl
          }
        })
      });

      if (response.ok) {
        const data = await response.json();
        setModels(data.models || []);
      } else {
        const data = await response.json();
        throw new Error(data.error || "获取模型列表失败");
      }
    } catch (err: any) {
      setModelError(err.message || "获取模型列表失败");
      setModels([]);
    } finally {
      setIsLoadingModels(false);
    }
  };

  const handleApiSourceChange = (source: ApiSource) => {
    const sourceConfig = API_SOURCES.find(s => s.id === source);
    updateSelectedCharacter({
      apiSource: source,
      baseUrl: sourceConfig?.defaultUrl || '',
      model: ''
    });
  };

  const handleSelectModel = (modelId: string) => {
    updateSelectedCharacter({ model: modelId });
    setIsModelDropdownOpen(false);
  };

  useEffect(() => {
    if (activeTab === 'api' || activeTab === 'ai_characters') {
      fetchModels();
    }
  }, [activeTab, selectedCharacter.apiSource]);

  const currentSource = API_SOURCES.find(s => s.id === selectedCharacter.apiSource);
  const currentModel = models.find(m => m.id === selectedCharacter.model);
  const isReasoningModel = selectedCharacter.model?.includes('reasoner') || 
                           selectedCharacter.model?.includes('r1') || 
                           selectedCharacter.model?.includes('o1');

  // 侧边栏导航项
  const sidebarItems = [
    { id: 'ai_characters', icon: Users, label: 'AI 角色管理' },
    { id: 'presets', icon: Sliders, label: '对话补全预设' },
    { id: 'api', icon: Globe, label: 'API 设置' },
    { id: 'regex', icon: Code, label: '正则脚本' },
    { id: 'appearance', icon: Palette, label: '界面外观' },
  ];

  return (
    <div className="flex h-[calc(100vh-120px)] bg-[#1a1a1b] rounded-2xl overflow-hidden border border-zinc-800 shadow-2xl text-zinc-300 font-sans">
      {/* 侧边栏导航 */}
      <div className="w-16 md:w-48 bg-[#111112] border-r border-zinc-800 flex flex-col">
        <div className="p-4 border-b border-zinc-800 flex items-center gap-3">
          <Settings className="w-5 h-5 text-emerald-500" />
          <span className="hidden md:block font-bold text-sm tracking-wider uppercase">系统配置</span>
        </div>
        
        <nav className="flex-1 py-4">
          {sidebarItems.map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id as TabType)}
              className={`w-full flex items-center gap-3 px-4 py-3 transition-all relative group ${
                activeTab === item.id 
                  ? 'text-emerald-400 bg-emerald-500/5' 
                  : 'text-zinc-500 hover:text-zinc-300 hover:bg-white/5'
              }`}
            >
              <item.icon className={`w-5 h-5 ${activeTab === item.id ? 'text-emerald-400' : ''}`} />
              <span className="hidden md:block text-xs font-medium">{item.label}</span>
              {activeTab === item.id && (
                <motion.div 
                  layoutId="activeTab"
                  className="absolute left-0 top-0 bottom-0 w-1 bg-emerald-500"
                />
              )}
            </button>
          ))}
        </nav>

        <div className="p-4 border-t border-zinc-800 space-y-2">
          <button
            onClick={handleSave}
            disabled={saveStatus === 'saving'}
            className={`w-full flex items-center justify-center gap-2 py-2 text-white rounded-lg text-xs font-bold transition-all shadow-lg ${
              saveStatus === 'saving' 
                ? 'bg-emerald-600/50 cursor-wait' 
                : saveStatus === 'success'
                ? 'bg-green-600'
                : 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-900/20'
            }`}
          >
            {saveStatus === 'saving' ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span className="hidden md:block">保存中...</span>
              </>
            ) : saveStatus === 'success' ? (
              <>
                <CheckCircle className="w-3.5 h-3.5" />
                <span className="hidden md:block">已保存</span>
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5" />
                <span className="hidden md:block">保存更改</span>
              </>
            )}
          </button>
          <button
            onClick={handleReset}
            className="w-full flex items-center justify-center gap-2 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-400 rounded-lg text-xs font-bold transition-all"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden md:block">重置默认</span>
          </button>
        </div>
      </div>

      {/* 保存成功弹窗提示 */}
      <AnimatePresence>
        {showSaveToast && (
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 50, scale: 0.9 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50"
          >
            <div className="flex items-center gap-3 px-6 py-4 bg-gradient-to-r from-emerald-600 to-green-600 text-white rounded-2xl shadow-2xl shadow-emerald-900/30 border border-emerald-500/30">
              <div className="flex items-center justify-center w-10 h-10 bg-white/20 rounded-full">
                <CheckCircle className="w-6 h-6" />
              </div>
              <div>
                <div className="font-bold text-sm">设置已保存</div>
                <div className="text-xs text-emerald-100 opacity-90">所有配置已成功保存到数据库</div>
              </div>
              <button
                onClick={() => setShowSaveToast(false)}
                className="ml-2 p-1 hover:bg-white/20 rounded-lg transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 主内容区域 */}
      <div className="flex-1 overflow-y-auto bg-[#1a1a1b] custom-scrollbar">
        <div className="p-6 max-w-4xl mx-auto">
          <AnimatePresence mode="wait">
            {/* 标签页 1: AI 角色管理 */}
            {activeTab === 'ai_characters' && (
              <motion.div
                key="ai_characters"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                className="space-y-6"
              >
                <header>
                  <h2 className="text-lg font-bold text-white flex items-center gap-2">
                    <Users className="w-5 h-5 text-emerald-500" />
                    AI 角色管理
                  </h2>
                  <p className="text-zinc-500 text-xs mt-1">管理不同的 AI 角色，每个角色有独立的预设和 API 配置</p>
                </header>

                {/* 角色选择卡片 */}
                <div className="grid grid-cols-2 gap-4">
                  {localSettings.aiCharacters.map((character) => {
                    const Icon = CHARACTER_ICONS[character.id];
                    const isSelected = selectedCharacterId === character.id;
                    
                    return (
                      <button
                        key={character.id}
                        onClick={() => setSelectedCharacterId(character.id)}
                        className={`p-4 rounded-xl border transition-all text-left ${
                          isSelected
                            ? 'border-emerald-500 bg-emerald-500/10'
                            : 'border-zinc-800 bg-[#111112] hover:border-zinc-700'
                        }`}
                      >
                        <div className="flex items-center gap-3 mb-3">
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                            isSelected ? 'bg-emerald-500/20 text-emerald-400' : 'bg-zinc-800 text-zinc-400'
                          }`}>
                            <Icon className="w-5 h-5" />
                          </div>
                          <div>
                            <div className={`font-bold text-sm ${isSelected ? 'text-emerald-400' : 'text-zinc-200'}`}>
                              {character.name}
                            </div>
                            <div className="text-[10px] text-zinc-500">{character.apiSource || '未配置'}</div>
                          </div>
                        </div>
                        <p className="text-[10px] text-zinc-500 line-clamp-2">{character.description}</p>
                        
                        <div className="mt-3 flex items-center gap-2 text-[10px]">
                          <span className={`px-2 py-0.5 rounded ${
                            character.apiKey ? 'bg-emerald-500/20 text-emerald-400' : 'bg-zinc-800 text-zinc-500'
                          }`}>
                            {character.apiKey ? '已配置' : '未配置'}
                          </span>
                          <span className="text-zinc-600">{character.model || '未选择模型'}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* 选中角色的详细配置 */}
                {selectedCharacter && (
                  <div className="bg-[#111112] rounded-xl border border-zinc-800 overflow-hidden">
                    <div className="p-4 border-b border-zinc-800 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        {React.createElement(CHARACTER_ICONS[selectedCharacter.id], { 
                          className: `w-5 h-5 ${selectedCharacterId === selectedCharacter.id ? 'text-emerald-400' : 'text-zinc-400'}`
                        })}
                        <span className="font-bold text-zinc-200">{selectedCharacter.name}</span>
                      </div>
                      <span className="text-[10px] text-zinc-500">ID: {selectedCharacter.id}</span>
                    </div>
                    
                    <div className="p-4 space-y-4">
                      {/* 角色描述 */}
                      <div className="space-y-2">
                        <label className="text-[10px] text-zinc-500 uppercase">角色描述</label>
                        <textarea
                          value={selectedCharacter.description}
                          onChange={(e) => updateSelectedCharacter({ description: e.target.value })}
                          className="w-full h-16 bg-[#1a1a1b] border border-zinc-700 rounded-lg p-2 text-xs outline-none resize-none"
                        />
                      </div>

                      {/* 系统提示词 */}
                      <div className="space-y-2">
                        <label className="text-[10px] text-zinc-500 uppercase">系统提示词 (System Prompt)</label>
                        <textarea
                          value={selectedCharacter.systemPrompt}
                          onChange={(e) => updateSelectedCharacter({ systemPrompt: e.target.value })}
                          className="w-full h-40 bg-[#1a1a1b] border border-zinc-700 rounded-lg p-3 text-xs font-mono leading-relaxed outline-none resize-none"
                        />
                      </div>

                      {/* 角色设定 */}
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <label className="text-[10px] text-zinc-500">性格特点</label>
                          <input
                            type="text"
                            value={selectedCharacter.personality || ''}
                            onChange={(e) => updateSelectedCharacter({ personality: e.target.value })}
                            className="w-full bg-[#1a1a1b] border border-zinc-700 rounded-lg p-2 text-xs outline-none"
                          />
                        </div>
                        <div className="space-y-2">
                          <label className="text-[10px] text-zinc-500">场景设定</label>
                          <input
                            type="text"
                            value={selectedCharacter.scenario || ''}
                            onChange={(e) => updateSelectedCharacter({ scenario: e.target.value })}
                            className="w-full bg-[#1a1a1b] border border-zinc-700 rounded-lg p-2 text-xs outline-none"
                          />
                        </div>
                      </div>

                      {/* 开场白 */}
                      <div className="space-y-2">
                        <label className="text-[10px] text-zinc-500">开场白 (First Message)</label>
                        <textarea
                          value={selectedCharacter.firstMes || ''}
                          onChange={(e) => updateSelectedCharacter({ firstMes: e.target.value })}
                          className="w-full h-20 bg-[#1a1a1b] border border-zinc-700 rounded-lg p-2 text-xs outline-none resize-none"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </motion.div>
            )}

            {/* 标签页 2: 对话补全预设 */}
            {activeTab === 'presets' && (
              <motion.div
                key="presets"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                className="space-y-6"
              >
                <header className="flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-bold text-white flex items-center gap-2">
                      <Sliders className="w-5 h-5 text-emerald-500" />
                      对话补全预设
                    </h2>
                    <p className="text-zinc-500 text-xs mt-1">当前编辑: {selectedCharacter.name}</p>
                  </div>
                  
                  {/* 角色快速切换 */}
                  <div className="flex items-center gap-2">
                    {localSettings.aiCharacters.map((char) => {
                      const Icon = CHARACTER_ICONS[char.id];
                      return (
                        <button
                          key={char.id}
                          onClick={() => setSelectedCharacterId(char.id)}
                          className={`p-2 rounded-lg transition-all ${
                            selectedCharacterId === char.id
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : 'bg-zinc-800 text-zinc-500 hover:text-zinc-300'
                          }`}
                          title={char.name}
                        >
                          <Icon className="w-4 h-4" />
                        </button>
                      );
                    })}
                  </div>
                </header>

                {/* 上下文与长度 */}
                <div className="bg-[#111112] p-4 rounded-xl border border-zinc-800 space-y-4">
                  <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-widest flex items-center gap-2">
                    <Layers className="w-3.5 h-3.5" /> 上下文与长度
                  </h3>
                  
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="text-[10px] text-zinc-500">上下文长度（token）</label>
                      <input 
                        type="number"
                        value={selectedCharacter.contextLength || 4095}
                        onChange={(e) => updateSelectedCharacter({ contextLength: parseInt(e.target.value) || 0 })}
                        className="w-full bg-[#1a1a1b] border border-zinc-700 rounded-lg p-2 text-sm outline-none"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] text-zinc-500">最大回复长度（token）</label>
                      <input 
                        type="number"
                        value={selectedCharacter.max_tokens || 300}
                        onChange={(e) => updateSelectedCharacter({ max_tokens: parseInt(e.target.value) || 0 })}
                        className="w-full bg-[#1a1a1b] border border-zinc-700 rounded-lg p-2 text-sm outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* 采样参数 */}
                <div className="bg-[#111112] p-4 rounded-xl border border-zinc-800 space-y-4">
                  <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-widest flex items-center gap-2">
                    <Zap className="w-3.5 h-3.5" /> 采样参数
                  </h3>

                  <div className="space-y-2">
                    <div className="flex justify-between items-center">
                      <label className="text-xs text-zinc-400">温度 (Temperature)</label>
                      <span className="text-xs font-mono text-emerald-500">{selectedCharacter.temperature}</span>
                    </div>
                    <input 
                      type="range" min="0" max="2" step="0.1"
                      value={selectedCharacter.temperature || 1.0}
                      onChange={(e) => updateSelectedCharacter({ temperature: parseFloat(e.target.value) })}
                      className="w-full h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                      disabled={isReasoningModel}
                    />
                    {isReasoningModel && <p className="text-[10px] text-zinc-600">推理模型不支持 temperature</p>}
                  </div>

                  <div className="space-y-2">
                    <div className="flex justify-between items-center">
                      <label className="text-xs text-zinc-400">Top P</label>
                      <span className="text-xs font-mono text-emerald-500">{selectedCharacter.topP}</span>
                    </div>
                    <input 
                      type="range" min="0" max="1" step="0.01"
                      value={selectedCharacter.topP || 1.0}
                      onChange={(e) => updateSelectedCharacter({ topP: parseFloat(e.target.value) })}
                      className="w-full h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                      disabled={isReasoningModel}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="text-[10px] text-zinc-500">频率惩罚</label>
                      <input 
                        type="number" step="0.1" min="-2" max="2"
                        value={selectedCharacter.freq_pen || 0}
                        onChange={(e) => updateSelectedCharacter({ freq_pen: parseFloat(e.target.value) || 0 })}
                        className="w-full bg-[#1a1a1b] border border-zinc-700 rounded-lg p-2 text-xs outline-none"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] text-zinc-500">存在惩罚</label>
                      <input 
                        type="number" step="0.1" min="-2" max="2"
                        value={selectedCharacter.pres_pen || 0}
                        onChange={(e) => updateSelectedCharacter({ pres_pen: parseFloat(e.target.value) || 0 })}
                        className="w-full bg-[#1a1a1b] border border-zinc-700 rounded-lg p-2 text-xs outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* 种子与随机性 */}
                <div className="bg-[#111112] p-4 rounded-xl border border-zinc-800 space-y-4">
                  <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-widest flex items-center gap-2">
                    <Hash className="w-3.5 h-3.5" /> 种子与随机性
                  </h3>
                  
                  <div className="space-y-2">
                    <label className="text-[10px] text-zinc-500">种子 (Seed)</label>
                    <input 
                      type="number"
                      value={selectedCharacter.seed ?? -1}
                      onChange={(e) => updateSelectedCharacter({ seed: parseInt(e.target.value) })}
                      className="w-full bg-[#1a1a1b] border border-zinc-700 rounded-lg p-2 text-sm outline-none"
                    />
                    <p className="text-[10px] text-zinc-600">-1 表示随机种子</p>
                  </div>
                </div>

                {/* 流式与多回复 */}
                <div className="bg-[#111112] p-4 rounded-xl border border-zinc-800 space-y-4">
                  <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-widest flex items-center gap-2">
                    <MessageSquare className="w-3.5 h-3.5" /> 流式与多回复
                  </h3>

                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-sm">流式传输</div>
                      <div className="text-[10px] text-zinc-500">实时显示 AI 回复</div>
                    </div>
                    <button
                      onClick={() => updateSelectedCharacter({ stream: !selectedCharacter.stream })}
                      className={`w-12 h-6 rounded-full transition-colors relative ${
                        selectedCharacter.stream ? 'bg-emerald-500' : 'bg-zinc-700'
                      }`}
                    >
                      <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-transform ${
                        selectedCharacter.stream ? 'translate-x-7' : 'translate-x-1'
                      }`} />
                    </button>
                  </div>
                </div>

                {/* 思维链/推理 */}
                <div className="bg-[#111112] p-4 rounded-xl border border-zinc-800 space-y-4">
                  <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-widest flex items-center gap-2">
                    <Brain className="w-3.5 h-3.5" /> 思维链/推理
                  </h3>

                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-sm">请求思维链</div>
                      <div className="text-[10px] text-zinc-500">显示模型的思考过程</div>
                    </div>
                    <button
                      onClick={() => updateSelectedCharacter({ includeReasoning: !selectedCharacter.includeReasoning })}
                      className={`w-12 h-6 rounded-full transition-colors relative ${
                        selectedCharacter.includeReasoning ? 'bg-emerald-500' : 'bg-zinc-700'
                      }`}
                    >
                      <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-transform ${
                        selectedCharacter.includeReasoning ? 'translate-x-7' : 'translate-x-1'
                      }`} />
                    </button>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] text-zinc-500">推理强度</label>
                    <div className="grid grid-cols-3 gap-2">
                      {REASONING_EFFORT_OPTIONS.map((option) => (
                        <button
                          key={option.value}
                          onClick={() => updateSelectedCharacter({ reasoningEffort: option.value })}
                          className={`p-2 rounded-lg border text-center transition-all ${
                            selectedCharacter.reasoningEffort === option.value
                              ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400'
                              : 'border-zinc-700 bg-[#1a1a1b] text-zinc-400 hover:border-zinc-600'
                          }`}
                        >
                          <div className="text-sm font-medium">{option.label}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* 标签页 3: API 设置 */}
            {activeTab === 'api' && (
              <motion.div
                key="api"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                className="space-y-6"
              >
                <header className="flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-bold text-white flex items-center gap-2">
                      <Globe className="w-5 h-5 text-emerald-500" />
                      API 配置
                    </h2>
                    <p className="text-zinc-500 text-xs mt-1">当前编辑: {selectedCharacter.name}</p>
                  </div>
                  
                  <div className="flex items-center gap-2">
                    {localSettings.aiCharacters.map((char) => {
                      const Icon = CHARACTER_ICONS[char.id];
                      return (
                        <button
                          key={char.id}
                          onClick={() => setSelectedCharacterId(char.id)}
                          className={`p-2 rounded-lg transition-all ${
                            selectedCharacterId === char.id
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : 'bg-zinc-800 text-zinc-500 hover:text-zinc-300'
                          }`}
                          title={char.name}
                        >
                          <Icon className="w-4 h-4" />
                        </button>
                      );
                    })}
                  </div>
                </header>

                {/* API 源选择 */}
                <div className="space-y-3">
                  <label className="block text-[10px] font-bold text-zinc-500 uppercase tracking-widest">选择 API 源</label>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                    {API_SOURCES.map((source) => (
                      <button
                        key={source.id}
                        onClick={() => handleApiSourceChange(source.id)}
                        className={`p-3 rounded-xl border transition-all flex flex-col items-center gap-1 ${
                          selectedCharacter.apiSource === source.id
                            ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400'
                            : 'border-zinc-800 bg-[#111112] text-zinc-500 hover:border-zinc-700'
                        }`}
                      >
                        <source.icon className="w-5 h-5" />
                        <span className="text-xs font-bold">{source.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* 连接设置 */}
                  <div className="bg-[#111112] p-4 rounded-xl border border-zinc-800 space-y-4">
                    <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-widest flex items-center gap-2">
                      <Zap className="w-3.5 h-3.5" /> 连接设置
                    </h3>
                    
                    <div className="space-y-3">
                      <div className="space-y-2">
                        <label className="block text-[10px] text-zinc-500">API 密钥</label>
                        <div className="relative">
                          <input 
                            type="password"
                            value={selectedCharacter.apiKey || ''}
                            onChange={(e) => updateSelectedCharacter({ apiKey: e.target.value })}
                            className="w-full bg-[#1a1a1b] border border-zinc-700 rounded-lg p-2 pr-10 text-sm outline-none"
                            placeholder={selectedCharacter.apiSource === 'gemini' ? 'AIza...' : 'sk-...'}
                          />
                          <Key className="absolute right-3 top-2.5 w-4 h-4 text-zinc-600" />
                        </div>
                      </div>

                      {selectedCharacter.apiSource === 'custom' && (
                        <div className="space-y-2">
                          <label className="block text-[10px] text-zinc-500">自定义 Base URL</label>
                          <input 
                            type="text"
                            value={selectedCharacter.baseUrl || ''}
                            onChange={(e) => updateSelectedCharacter({ baseUrl: e.target.value })}
                            className="w-full bg-[#1a1a1b] border border-zinc-700 rounded-lg p-2 text-sm outline-none"
                            placeholder="https://api.example.com/v1"
                          />
                        </div>
                      )}

                      <div className="space-y-2">
                        <label className="block text-[10px] text-zinc-500">模型选择</label>
                        <div className="relative">
                          <button
                            onClick={() => setIsModelDropdownOpen(!isModelDropdownOpen)}
                            disabled={isLoadingModels}
                            className="w-full bg-[#1a1a1b] border border-zinc-700 rounded-lg p-2 text-sm outline-none flex items-center justify-between"
                          >
                            <span className="truncate">
                              {isLoadingModels ? '加载中...' : 
                               currentModel ? `${currentModel.name}` : 
                               '选择模型'}
                            </span>
                            <ChevronDown className={`w-4 h-4 transition-transform ${isModelDropdownOpen ? 'rotate-180' : ''}`} />
                          </button>
                          
                          {isModelDropdownOpen && (
                            <div className="absolute top-full left-0 right-0 mt-1 bg-[#1a1a1b] border border-zinc-700 rounded-lg max-h-60 overflow-y-auto z-50">
                              {models.map((model) => (
                                <button
                                  key={model.id}
                                  onClick={() => handleSelectModel(model.id)}
                                  className={`w-full p-3 text-left hover:bg-zinc-800 transition-colors ${
                                    selectedCharacter.model === model.id ? 'bg-emerald-500/10 text-emerald-400' : ''
                                  }`}
                                >
                                  <div className="text-sm font-medium">{model.name}</div>
                                  <div className="text-[10px] text-zinc-500">{model.description}</div>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                        {modelError && <p className="text-[10px] text-red-400">{modelError}</p>}
                      </div>

                      <button
                        onClick={testConnection}
                        disabled={testStatus === 'testing'}
                        className={`w-full py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                          testStatus === 'success' ? 'bg-emerald-600/20 text-emerald-400 border border-emerald-500/30' :
                          testStatus === 'error' ? 'bg-red-600/20 text-red-400 border border-red-500/30' :
                          'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
                        }`}
                      >
                        {testStatus === 'testing' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                        {testStatus === 'testing' ? '测试中...' : 
                         testStatus === 'success' ? '连接成功' : 
                         testStatus === 'error' ? '连接失败' : '测试连接'}
                      </button>
                      {testError && <p className="text-[10px] text-red-400 text-center">{testError}</p>}
                    </div>
                  </div>

                  {/* 当前配置摘要 */}
                  <div className="bg-[#111112] p-4 rounded-xl border border-zinc-800 space-y-4">
                    <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-widest">当前配置</h3>
                    
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="text-zinc-500">角色</span>
                        <span className="text-zinc-300">{selectedCharacter.name}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">API 源</span>
                        <span className="text-zinc-300">{currentSource?.name || '未选择'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">模型</span>
                        <span className="text-zinc-300 truncate ml-4">{currentModel?.name || selectedCharacter.model || '未选择'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">温度</span>
                        <span className="text-zinc-300">{selectedCharacter.temperature}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">上下文</span>
                        <span className="text-zinc-300">{selectedCharacter.contextLength} tokens</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">最大回复</span>
                        <span className="text-zinc-300">{selectedCharacter.max_tokens} tokens</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">流式输出</span>
                        <span className="text-zinc-300">{selectedCharacter.stream ? '开启' : '关闭'}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* 标签页 4: 正则脚本 */}
            {activeTab === 'regex' && (
              <motion.div
                key="regex"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                className="space-y-6"
              >
                <header className="flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-bold text-white flex items-center gap-2">
                      <Code className="w-5 h-5 text-emerald-500" />
                      正则脚本 (Regex)
                    </h2>
                    <p className="text-zinc-500 text-xs mt-1">全局正则规则，应用于所有 AI 角色</p>
                  </div>
                  <button 
                    onClick={() => {
                      const newRule: RegexRule = {
                        id: Date.now().toString(),
                        name: '新规则',
                        pattern: '',
                        replacement: '',
                        enabled: true,
                        apply_to_input: true,
                        apply_to_output: true
                      };
                      setLocalSettings({
                        ...localSettings,
                        regexRules: [...(localSettings.regexRules || []), newRule]
                      });
                    }}
                    className="flex items-center gap-2 px-3 py-2 bg-emerald-600/10 text-emerald-500 border border-emerald-500/20 rounded-lg text-xs font-bold hover:bg-emerald-600/20 transition-all"
                  >
                    <Plus className="w-4 h-4" /> 添加规则
                  </button>
                </header>

                <div className="space-y-3">
                  {(localSettings.regexRules || []).map((rule) => (
                    <div key={rule.id} className="bg-[#111112] border border-zinc-800 rounded-xl overflow-hidden">
                      <div className="p-3 flex items-center justify-between border-b border-zinc-800/50">
                        <div className="flex items-center gap-3">
                          <input 
                            type="checkbox" 
                            checked={rule.enabled}
                            onChange={() => {
                              setLocalSettings({
                                ...localSettings,
                                regexRules: (localSettings.regexRules || []).map(r => 
                                  r.id === rule.id ? { ...r, enabled: !r.enabled } : r
                                )
                              });
                            }}
                            className="w-4 h-4 rounded border-zinc-700 bg-zinc-800 text-emerald-500 focus:ring-emerald-500"
                          />
                          <input 
                            type="text" 
                            value={rule.name}
                            onChange={(e) => {
                              setLocalSettings({
                                ...localSettings,
                                regexRules: (localSettings.regexRules || []).map(r => 
                                  r.id === rule.id ? { ...r, name: e.target.value } : r
                                )
                              });
                            }}
                            className="bg-transparent border-none text-sm font-bold text-zinc-200 outline-none"
                            placeholder="规则名称"
                          />
                        </div>
                        <button 
                          onClick={() => {
                            setLocalSettings({
                              ...localSettings,
                              regexRules: (localSettings.regexRules || []).filter(r => r.id !== rule.id)
                            });
                          }}
                          className="p-1.5 text-zinc-600 hover:text-red-400 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="p-3 grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="text-[10px] text-zinc-500 uppercase">匹配模式</label>
                          <input 
                            type="text" 
                            value={rule.pattern}
                            onChange={(e) => {
                              setLocalSettings({
                                ...localSettings,
                                regexRules: (localSettings.regexRules || []).map(r => 
                                  r.id === rule.id ? { ...r, pattern: e.target.value } : r
                                )
                              });
                            }}
                            className="w-full bg-[#1a1a1b] border border-zinc-700 rounded-lg p-2 text-xs font-mono outline-none"
                            placeholder="/pattern/g"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] text-zinc-500 uppercase">替换为</label>
                          <input 
                            type="text" 
                            value={rule.replacement}
                            onChange={(e) => {
                              setLocalSettings({
                                ...localSettings,
                                regexRules: (localSettings.regexRules || []).map(r => 
                                  r.id === rule.id ? { ...r, replacement: e.target.value } : r
                                )
                              });
                            }}
                            className="w-full bg-[#1a1a1b] border border-zinc-700 rounded-lg p-2 text-xs font-mono outline-none"
                            placeholder="replacement"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                  {(localSettings.regexRules || []).length === 0 && (
                    <div className="text-center py-12 border-2 border-dashed border-zinc-800 rounded-xl">
                      <Code className="w-12 h-12 text-zinc-800 mx-auto mb-4" />
                      <p className="text-zinc-600 text-sm">暂无正则规则</p>
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {/* 标签页 5: 界面外观 */}
            {activeTab === 'appearance' && (
              <motion.div
                key="appearance"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                className="space-y-6"
              >
                <header>
                  <h2 className="text-lg font-bold text-white flex items-center gap-2">
                    <Palette className="w-5 h-5 text-emerald-500" />
                    界面与外观
                  </h2>
                </header>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="bg-[#111112] p-4 rounded-xl border border-zinc-800 space-y-4">
                    <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-widest">主题选择</h3>
                    <div className="grid grid-cols-3 gap-2">
                      {(['dark', 'light', 'sepia'] as const).map((t) => (
                        <button
                          key={t}
                          onClick={() => setLocalSettings({ ...localSettings, theme: t })}
                          className={`p-3 rounded-xl border transition-all flex flex-col items-center gap-2 ${
                            localSettings.theme === t 
                              ? 'border-emerald-500 bg-emerald-500/5 text-emerald-400' 
                              : 'border-zinc-800 bg-[#1a1a1b] text-zinc-500 hover:border-zinc-700'
                          }`}
                        >
                          <div className={`w-full h-8 rounded-lg ${
                            t === 'light' ? 'bg-white' : 
                            t === 'sepia' ? 'bg-[#f4ecd8]' : 'bg-zinc-900'
                          } border border-zinc-800`} />
                          <span className="text-xs font-bold">
                            {t === 'light' ? '明亮' : t === 'sepia' ? '护眼' : '深色'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="bg-[#111112] p-4 rounded-xl border border-zinc-800 space-y-4">
                    <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-widest">排版设置</h3>
                    <div className="space-y-3">
                      <div className="space-y-1">
                        <label className="text-[10px] text-zinc-500">字体大小</label>
                        <select 
                          value={localSettings.fontSize || 'base'}
                          onChange={(e) => setLocalSettings({ ...localSettings, fontSize: e.target.value as any })}
                          className="w-full bg-[#1a1a1b] border border-zinc-700 rounded-lg p-2 text-sm outline-none"
                        >
                          <option value="sm">较小</option>
                          <option value="base">标准</option>
                          <option value="lg">较大</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] text-zinc-500">代码字体</label>
                        <select 
                          value={localSettings.codeFont || 'JetBrains Mono'}
                          onChange={(e) => setLocalSettings({ ...localSettings, codeFont: e.target.value })}
                          className="w-full bg-[#1a1a1b] border border-zinc-700 rounded-lg p-2 text-sm outline-none"
                        >
                          <option value="JetBrains Mono">JetBrains Mono</option>
                          <option value="Fira Code">Fira Code</option>
                          <option value="Source Code Pro">Source Code Pro</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

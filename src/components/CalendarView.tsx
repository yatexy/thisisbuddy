import React, { useState, useEffect, useMemo } from 'react';
import { 
  Calendar as CalendarIcon, 
  ChevronLeft, 
  ChevronRight, 
  Plus, 
  Sparkles, 
  Trash2, 
  Clock, 
  AlertCircle,
  CheckCircle2,
  Info,
  X,
  Layers,
  Loader2,
  Filter,
  GitBranch
} from 'lucide-react';
import { 
  format, 
  addMonths, 
  subMonths, 
  startOfMonth, 
  endOfMonth, 
  startOfWeek, 
  endOfWeek, 
  isSameMonth, 
  isSameDay, 
  addDays, 
  parseISO,
  isToday
} from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { AppSettings, CalendarEvent, Project, getCharacterByType } from '../types';
import { motion, AnimatePresence } from 'motion/react';

/**
 * 学术日历组件：支持手动添加日程和 AI 智能解析文本提取日程
 * 使用独立的 "日程解析助手" AI 角色
 * 支持按项目筛选日程，不同项目用不同颜色标注
 */
interface CalendarViewProps {
  settings: AppSettings;
  initialText?: string;
  projectId: number | null;
  allProjects: Project[];
  onSelectProject?: (id: number | null) => void;
}

// 预定义的项目颜色方案
const PROJECT_COLORS = [
  { name: 'emerald', bg: 'bg-emerald-500/10', border: 'border-emerald-500/20', text: 'text-emerald-500', dot: 'bg-emerald-500' },
  { name: 'blue', bg: 'bg-blue-500/10', border: 'border-blue-500/20', text: 'text-blue-500', dot: 'bg-blue-500' },
  { name: 'purple', bg: 'bg-purple-500/10', border: 'border-purple-500/20', text: 'text-purple-500', dot: 'bg-purple-500' },
  { name: 'amber', bg: 'bg-amber-500/10', border: 'border-amber-500/20', text: 'text-amber-500', dot: 'bg-amber-500' },
  { name: 'rose', bg: 'bg-rose-500/10', border: 'border-rose-500/20', text: 'text-rose-500', dot: 'bg-rose-500' },
  { name: 'indigo', bg: 'bg-indigo-500/10', border: 'border-indigo-500/20', text: 'text-indigo-500', dot: 'bg-indigo-500' },
  { name: 'cyan', bg: 'bg-cyan-500/10', border: 'border-cyan-500/20', text: 'text-cyan-500', dot: 'bg-cyan-500' },
  { name: 'orange', bg: 'bg-orange-500/10', border: 'border-orange-500/20', text: 'text-orange-500', dot: 'bg-orange-500' },
];

export default function CalendarView({ settings, initialText, projectId, allProjects, onSelectProject }: CalendarViewProps) {
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [inputText, setInputText] = useState(initialText || '');
  const [showAddModal, setShowAddModal] = useState(false);
  const [filterMode, setFilterMode] = useState<'all' | 'single'>('all');
  const [selectedFilterProjectId, setSelectedFilterProjectId] = useState<number | null>(null);
  const [targetProjectId, setTargetProjectId] = useState<number | null>(projectId);
  const [showSuccessToast, setShowSuccessToast] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [extractedCount, setExtractedCount] = useState(0);
  const [newEvent, setNewEvent] = useState<Partial<CalendarEvent>>({
    title: '',
    description: '',
    date: format(new Date(), 'yyyy-MM-dd'),
    type: 'task'
  });

  const calendarCharacter = getCharacterByType(settings, 'calendar_parser');

  useEffect(() => {
    setTargetProjectId(projectId);
  }, [projectId]);

  /**
   * 初始化及依赖变化时加载日程数据
   */
  useEffect(() => {
    fetchEvents();
    if (initialText) {
      setInputText(initialText);
    }
  }, [initialText, filterMode, selectedFilterProjectId]);

  /**
   * 从后端 API 获取日程数据
   */
  const fetchEvents = async () => {
    try {
      let url = '/api/calendar-events';
      if (filterMode === 'single' && selectedFilterProjectId) {
        url = `/api/calendar-events?project_id=${selectedFilterProjectId}`;
      }
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setEvents(data);
      }
    } catch (err) {
      console.error('获取日程失败:', err);
    }
  };

  /**
   * 计算属性：为每个项目分配一个固定的颜色
   */
  const projectColorMap = useMemo(() => {
    const map: Record<number, typeof PROJECT_COLORS[0]> = {};
    allProjects.forEach((p, i) => {
      map[p.id] = PROJECT_COLORS[i % PROJECT_COLORS.length];
    });
    return map;
  }, [allProjects]);

  /**
   * 获取项目的颜色类
   */
  const getProjectColorClasses = (projectId: number | null) => {
    if (!projectId) return PROJECT_COLORS[0];
    return projectColorMap[projectId] || PROJECT_COLORS[0];
  };

  /**
   * AI 智能解析：从非结构化文本中提取日期和任务
   * 使用独立的 "日程解析助手" AI 角色
   */
  const handleAnalyze = async () => {
    if (!inputText.trim() || !targetProjectId) return;
    
    if (!calendarCharacter.apiKey) {
      alert('请先在设置中为"日程解析助手"配置 API Key');
      return;
    }

    if (!calendarCharacter.model) {
      alert('请先在设置中为"日程解析助手"选择模型');
      return;
    }

    setIsAnalyzing(true);

    try {
      const systemPrompt = `${calendarCharacter.systemPrompt}

当前日期是: ${format(new Date(), 'yyyy-MM-dd')} (星期${format(new Date(), 'eeee', { locale: zhCN })})。`;

      const messages = [
        { role: 'system' as const, content: systemPrompt },
        { role: 'user' as const, content: inputText }
      ];

      const response = await fetch('/api/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages,
          apiSource: calendarCharacter.apiSource,
          apiKey: calendarCharacter.apiKey,
          baseUrl: calendarCharacter.baseUrl,
          model: calendarCharacter.model,
          temperature: calendarCharacter.temperature,
          max_tokens: calendarCharacter.max_tokens,
          top_p: calendarCharacter.topP,
          stream: false,
          systemInstruction: calendarCharacter.systemPrompt,
          characterName: calendarCharacter.name,
          userName: '同学',
          docType: 'thesis_draft',
        })
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "AI 解析失败");
      }

      const data = await response.json();
      const text = data.choices?.[0]?.message?.content || '';
      
      let extractedEvents: any[] = [];
      try {
        const jsonMatch = text.match(/```json\s*([\s\S]*?)\s*```/) || text.match(/\[[\s\S]*\]/);
        const jsonStr = jsonMatch ? (jsonMatch[1] || jsonMatch[0]) : text;
        const parsed = JSON.parse(jsonStr);
        
        if (parsed.events && Array.isArray(parsed.events)) {
          extractedEvents = parsed.events;
        } else if (Array.isArray(parsed)) {
          extractedEvents = parsed;
        }
      } catch (e) {
        console.error("解析 AI 响应失败:", e, text);
        alert('AI 返回格式错误，请稍后再试。');
        return;
      }
      
      if (!Array.isArray(extractedEvents) || extractedEvents.length === 0) {
        alert('未能从文本中提取到有效的日期安排。');
        return;
      }

      for (const event of extractedEvents) {
        await fetch('/api/calendar-events', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            title: event.title,
            description: event.description || '',
            date: event.date,
            type: event.type || 'task',
            sourceText: inputText, 
            project_id: targetProjectId 
          })
        });
      }

      setInputText('');
      fetchEvents();
      
      // 显示美化的成功提示
      const projectName = allProjects.find(p => p.id === targetProjectId)?.title || '未知项目';
      setExtractedCount(extractedEvents.length);
      setSuccessMessage(`已为「${projectName}」添加 ${extractedEvents.length} 个日程安排`);
      setShowSuccessToast(true);
      setTimeout(() => setShowSuccessToast(false), 4000);
      
    } catch (err: any) {
      console.error('AI 解析失败:', err);
      alert(err.message || 'AI 分析失败，请检查 API Key 或网络连接。');
    } finally {
      setIsAnalyzing(false);
    }
  };

  /**
   * 删除日程事件
   */
  const handleDeleteEvent = async (id: number) => {
    try {
      const res = await fetch(`/api/calendar-events/${id}`, { method: 'DELETE' });
      if (res.ok) {
        fetchEvents();
      }
    } catch (err) {
      console.error('删除日程失败:', err);
    }
  };

  /**
   * 手动添加日程
   */
  const handleAddManual = async () => {
    if (!newEvent.title || !newEvent.date || !projectId) return;
    try {
      const res = await fetch('/api/calendar-events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...newEvent, project_id: projectId })
      });
      if (res.ok) {
        setShowAddModal(false);
        setNewEvent({
          title: '',
          description: '',
          date: format(new Date(), 'yyyy-MM-dd'),
          type: 'task'
        });
        fetchEvents();
      }
    } catch (err) {
      console.error('添加日程失败:', err);
    }
  };

  const isDark = settings.theme === 'dark';
  const isSepia = settings.theme === 'sepia';

  // 根据主题动态计算样式类名
  const cardBg = isDark ? 'bg-zinc-900/50 border-zinc-800' : isSepia ? 'bg-[#fdf6e3] border-[#eee8d5]' : 'bg-white border-zinc-200';
  const innerBg = isDark ? 'bg-zinc-950 border-zinc-800' : isSepia ? 'bg-[#eee8d5] border-[#d3c6aa]' : 'bg-zinc-50 border-zinc-200';
  const textColor = isDark ? 'text-zinc-100' : isSepia ? 'text-[#5b4636]' : 'text-zinc-900';
  const subTextColor = isDark ? 'text-zinc-500' : isSepia ? 'text-[#857a6b]' : 'text-zinc-500';
  const gridBorder = isDark ? 'border-zinc-800/50' : isSepia ? 'border-[#eee8d5]' : 'border-zinc-200';

  /**
   * 渲染日历头部：包含月份切换和筛选按钮
   */
  const renderHeader = () => {
    return (
      <div className="flex flex-col md:flex-row md:items-center justify-between mb-8 gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-emerald-600/20 rounded-2xl flex items-center justify-center text-emerald-500">
            <CalendarIcon className="w-6 h-6" />
          </div>
          <div>
            <h2 className={`text-2xl font-black tracking-tight ${textColor}`}>学术日历</h2>
            <p className={`${subTextColor} text-sm`}>管理你的论文进度与重要安排</p>
          </div>
        </div>
        
        <div className="flex items-center gap-3 flex-wrap">
          {/* 项目筛选下拉 */}
          <div className="flex items-center gap-2">
            <Filter className={`w-4 h-4 ${subTextColor}`} />
            <select
              value={filterMode === 'all' ? 'all' : selectedFilterProjectId || ''}
              onChange={(e) => {
                const value = e.target.value;
                if (value === 'all') {
                  setFilterMode('all');
                  setSelectedFilterProjectId(null);
                } else {
                  setFilterMode('single');
                  setSelectedFilterProjectId(Number(value));
                }
              }}
              className={`px-3 py-2 rounded-xl border text-xs font-bold ${cardBg} ${textColor} outline-none focus:ring-2 focus:ring-emerald-500/20`}
            >
              <option value="all">全部项目</option>
              {allProjects.map(p => (
                <option key={p.id} value={p.id}>{p.title}</option>
              ))}
            </select>
          </div>

          {/* 颜色图例（仅全部显示时） */}
          {filterMode === 'all' && allProjects.length > 1 && (
            <div className={`flex items-center gap-2 px-3 py-2 rounded-xl ${innerBg} border`}>
              <span className={`text-[10px] font-bold ${subTextColor}`}>图例:</span>
              {allProjects.map((p, i) => {
                const color = PROJECT_COLORS[i % PROJECT_COLORS.length];
                return (
                  <div key={p.id} className="flex items-center gap-1">
                    <div className={`w-2 h-2 rounded-full ${color.dot}`} />
                    <span className={`text-[10px] ${subTextColor} max-w-[60px] truncate`}>{p.title}</span>
                  </div>
                );
              })}
            </div>
          )}

          {/* 月份切换控件 */}
          <div className={`flex items-center gap-3 ${innerBg} p-1.5 rounded-xl border`}>
            <button 
              onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}
              className={`p-2 hover:bg-emerald-500/10 rounded-lg transition-colors ${subTextColor} hover:text-emerald-500`}
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <span className={`px-4 font-bold min-w-[120px] text-center text-sm ${textColor}`}>
              {format(currentMonth, 'yyyy年 MMMM', { locale: zhCN })}
            </span>
            <button 
              onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}
              className={`p-2 hover:bg-emerald-500/10 rounded-lg transition-colors ${subTextColor} hover:text-emerald-500`}
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  /**
   * 渲染星期表头
   */
  const renderDays = () => {
    const days = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    return (
      <div className="grid grid-cols-7 mb-2">
        {days.map((day, i) => (
          <div key={i} className={`text-center text-[10px] font-black ${subTextColor} uppercase tracking-widest py-2`}>
            {day}
          </div>
        ))}
      </div>
    );
  };

  /**
   * 渲染日历主体网格
   */
  const renderCells = () => {
    const monthStart = startOfMonth(currentMonth); // 月初
    const monthEnd = endOfMonth(monthStart); // 月末
    const startDate = startOfWeek(monthStart); // 日历视图的第一天（可能是上个月的）
    const endDate = endOfWeek(monthEnd); // 日历视图的最后一天（可能是下个月的）

    const rows = [];
    let days = [];
    let day = startDate;
    let formattedDate = "";

    // 循环生成每一周的网格
    while (day <= endDate) {
      for (let i = 0; i < 7; i++) {
        formattedDate = format(day, "d");
        const cloneDay = day;
        // 筛选出属于这一天的日程
        const dayEvents = events.filter(e => isSameDay(parseISO(e.date), cloneDay));
        
        const isCurrentMonth = isSameMonth(day, monthStart);
        const isTodayDay = isToday(day);

        days.push(
          <div
            key={day.toString()}
            className={`min-h-[120px] border ${gridBorder} p-2 transition-all relative group ${
              !isCurrentMonth ? (isDark ? "bg-zinc-900/20 text-zinc-800" : "bg-zinc-50/50 text-zinc-300") : (isDark ? "bg-zinc-900/40" : "bg-white")
            } ${isTodayDay ? "ring-1 ring-inset ring-emerald-500/50 bg-emerald-500/5" : ""}`}
          >
            <div className="flex justify-between items-start mb-1">
              <span className={`text-sm font-bold ${isTodayDay ? "text-emerald-500" : isCurrentMonth ? textColor : subTextColor}`}>
                {formattedDate}
              </span>
              {isTodayDay && (
                <span className="text-[8px] bg-emerald-500 text-white px-1.5 py-0.5 rounded-full font-black uppercase">TODAY</span>
              )}
            </div>
            {/* 渲染当天的日程列表 */}
            <div className="flex flex-col gap-1 overflow-y-auto max-h-[80px] scrollbar-hide">
              {dayEvents.map(event => {
                const colorClasses = getProjectColorClasses(event.project_id);
                const showProjectLabel = filterMode === 'all' && allProjects.length > 1 && event.project_id;
                const projectName = showProjectLabel ? allProjects.find(p => p.id === event.project_id)?.title : '';

                return (
                  <div 
                    key={event.id}
                    className={`text-[9px] px-1.5 py-1 rounded-lg border flex items-center gap-1 group/event relative font-bold ${colorClasses.bg} ${colorClasses.border} ${colorClasses.text}`}
                    title={`${event.title}${showProjectLabel ? ` (${projectName})` : ''}`}
                  >
                    <div className={`w-1 h-1 rounded-full shrink-0 ${colorClasses.dot}`} />
                    <span className="truncate flex-1">{event.title}</span>
                    <button 
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteEvent(event.id);
                      }}
                      className="opacity-0 group-hover/event:opacity-100 p-0.5 hover:text-red-500 transition-opacity"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        );
        day = addDays(day, 1);
      }
      rows.push(
        <div className="grid grid-cols-7" key={day.toString()}>
          {days}
        </div>
      );
      days = [];
    }
    return <div className={`rounded-3xl overflow-hidden border ${isDark ? 'border-zinc-800' : 'border-zinc-200'} shadow-2xl`}>{rows}</div>;
  };

  return (
    <div className="max-w-7xl mx-auto">
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        {/* 左侧栏：AI 解析输入框和近期安排列表 */}
        <div className="lg:col-span-1 flex flex-col gap-6">
          {/* AI 解析卡片 */}
          <div className={`${cardBg} rounded-3xl p-6 shadow-xl relative`}>
            <div className="flex items-center gap-2 mb-4 text-emerald-500">
              <Sparkles className="w-5 h-5" />
              <h3 className={`font-black ${textColor}`}>AI 智能解析</h3>
            </div>
            <p className={`text-xs ${subTextColor} mb-4 leading-relaxed font-medium`}>
              粘贴学院公告、导师邮件或微信聊天记录，AI 将自动提取日期并同步到日历。
            </p>
            
            {/* 论文项目选择 */}
            <div className="mb-4">
              <label className={`text-[10px] font-black ${subTextColor} uppercase tracking-widest mb-2 block flex items-center gap-2`}>
                <GitBranch className="w-3 h-3" />
                添加到论文项目
              </label>
              <select
                value={targetProjectId || ''}
                onChange={(e) => setTargetProjectId(Number(e.target.value) || null)}
                className={`w-full ${innerBg} rounded-xl p-3 text-sm outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all ${textColor} border`}
              >
                <option value="">请选择论文项目</option>
                {allProjects.map(p => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
              </select>
            </div>
            
            <div className="relative">
              <textarea 
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="例如：下周三下午2点在302会议室开组会，请大家准备好文献综述初稿..."
                className={`w-full h-32 ${innerBg} rounded-2xl p-4 text-sm outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all resize-none mb-4 ${textColor}`}
              />
              {inputText && (
                <button 
                  onClick={() => setInputText('')}
                  className="absolute top-3 right-3 p-1.5 text-zinc-500 hover:text-emerald-500 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <button 
              onClick={handleAnalyze}
              disabled={isAnalyzing || !inputText.trim() || !targetProjectId}
              className={`w-full py-3.5 rounded-2xl font-black text-sm flex items-center justify-center gap-2 transition-all ${
                isAnalyzing || !inputText.trim() || !targetProjectId
                ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed' 
                : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/20'
              }`}
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  解析中...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  开始解析
                </>
              )}
            </button>
          </div>

          {/* 近期安排列表卡片 */}
          <div className={`${cardBg} rounded-3xl p-6 shadow-xl flex-1`}>
            <div className="flex items-center justify-between mb-6">
              <h3 className={`font-black flex items-center gap-2 ${textColor}`}>
                <Clock className={`w-4 h-4 ${subTextColor}`} />
                近期安排
              </h3>
              <button 
                onClick={() => setShowAddModal(true)}
                className={`p-2 hover:bg-emerald-500/10 rounded-xl ${subTextColor} hover:text-emerald-500 transition-colors`}
              >
                <Plus className="w-5 h-5" />
              </button>
            </div>
            <div className="flex flex-col gap-3 max-h-[400px] overflow-y-auto pr-2 scrollbar-thin">
              {events.length === 0 ? (
                <div className="text-center py-12">
                  <Info className={`w-10 h-10 ${isDark ? 'text-zinc-800' : 'text-zinc-100'} mx-auto mb-3`} />
                  <p className={`text-xs ${subTextColor} font-medium`}>暂无安排，快去解析一段文本吧</p>
                </div>
              ) : (
                events
                  .filter(e => parseISO(e.date) >= new Date())
                  .sort((a, b) => parseISO(a.date).getTime() - parseISO(b.date).getTime())
                  .slice(0, 10)
                  .map(event => {
                    const colorClasses = getProjectColorClasses(event.project_id);
                    const showProjectLabel = filterMode === 'all' && allProjects.length > 1 && event.project_id;
                    const projectName = showProjectLabel ? allProjects.find(p => p.id === event.project_id)?.title : '';

                    return (
                      <div key={event.id} className={`${innerBg} p-4 rounded-2xl group relative hover:border-emerald-500/30 transition-all border-l-4 ${colorClasses.border.replace('/20', '')}`}>
                        <div className="flex items-start justify-between mb-2">
                          <span className={`text-[9px] px-2 py-0.5 rounded-full font-black uppercase ${colorClasses.bg} ${colorClasses.text}`}>
                            {event.type === 'milestone' ? '里程碑' :
                             event.type === 'meeting' ? '会议' :
                             event.type === 'task' ? '任务' : '其他'}
                          </span>
                          <span className={`text-[10px] ${subTextColor} font-black font-mono`}>{event.date}</span>
                        </div>
                        <h4 className={`text-xs font-black mb-1 truncate pr-8 ${textColor}`}>{event.title}</h4>
                        <p className={`text-[10px] ${subTextColor} line-clamp-2 leading-relaxed font-medium`}>{event.description}</p>
                        {showProjectLabel && (
                          <div className="flex items-center gap-1 mt-2">
                            <GitBranch className={`w-3 h-3 ${colorClasses.text}`} />
                            <span className={`text-[10px] ${colorClasses.text} font-bold`}>{projectName}</span>
                          </div>
                        )}
                        <button 
                          onClick={() => handleDeleteEvent(event.id)}
                          className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 p-1.5 text-zinc-500 hover:text-red-500 transition-all"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })
              )}
            </div>
          </div>
        </div>

        {/* 右侧：日历网格 */}
        <div className="lg:col-span-3">
          {renderHeader()}
          {renderDays()}
          {renderCells()}
        </div>
      </div>

      {/* 手动添加日程的弹窗 */}
      <AnimatePresence>
        {showAddModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowAddModal(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-md"
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className={`relative w-full max-w-md ${cardBg} rounded-[2rem] p-10 shadow-2xl border transition-colors`}
            >
              <h3 className={`text-2xl font-black mb-8 flex items-center gap-3 ${textColor}`}>
                <Plus className="text-emerald-500 w-6 h-6" />
                添加手动安排
              </h3>
              <div className="space-y-6">
                <div>
                  <label className={`text-[10px] font-black ${subTextColor} uppercase tracking-widest mb-2 block`}>标题</label>
                  <input 
                    type="text"
                    value={newEvent.title || ''}
                    onChange={(e) => setNewEvent({...newEvent, title: e.target.value})}
                    className={`w-full ${innerBg} rounded-2xl p-4 text-sm outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all ${textColor}`}
                    placeholder="例如：提交开题报告"
                  />
                </div>
                <div className="grid grid-cols-2 gap-6">
                  <div>
                    <label className={`text-[10px] font-black ${subTextColor} uppercase tracking-widest mb-2 block`}>日期</label>
                    <input 
                      type="date"
                      value={newEvent.date || ''}
                      onChange={(e) => setNewEvent({...newEvent, date: e.target.value})}
                      className={`w-full ${innerBg} rounded-2xl p-4 text-sm outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all ${textColor}`}
                    />
                  </div>
                  <div>
                    <label className={`text-[10px] font-black ${subTextColor} uppercase tracking-widest mb-2 block`}>类型</label>
                    <select 
                      value={newEvent.type || 'task'}
                      onChange={(e) => setNewEvent({...newEvent, type: e.target.value as any})}
                      className={`w-full ${innerBg} rounded-2xl p-4 text-sm outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all ${textColor} appearance-none`}
                    >
                      <option value="task">任务</option>
                      <option value="deadline">截止日期</option>
                      <option value="meeting">会议</option>
                      <option value="other">其他</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className={`text-[10px] font-black ${subTextColor} uppercase tracking-widest mb-2 block`}>描述</label>
                  <textarea 
                    value={newEvent.description || ''}
                    onChange={(e) => setNewEvent({...newEvent, description: e.target.value})}
                    className={`w-full h-32 ${innerBg} rounded-2xl p-4 text-sm outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all resize-none ${textColor}`}
                    placeholder="添加更多细节..."
                  />
                </div>
              </div>
              <div className="flex gap-4 mt-10">
                <button 
                  onClick={() => setShowAddModal(false)}
                  className={`flex-1 py-4 rounded-2xl font-black text-sm ${innerBg} ${textColor} hover:bg-red-500/10 hover:text-red-500 hover:border-red-500/30 transition-all`}
                >
                  取消
                </button>
                <button 
                  onClick={handleAddManual}
                  className="flex-1 py-4 rounded-2xl font-black text-sm bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/20 transition-all"
                >
                  保存安排
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 成功提示 Toast */}
      <AnimatePresence>
        {showSuccessToast && (
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 50, scale: 0.9 }}
            className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[200]"
          >
            <div className={`flex items-center gap-4 px-6 py-4 rounded-2xl shadow-2xl border ${
              isDark ? 'bg-zinc-900 border-emerald-500/30' : 'bg-white border-emerald-200'
            }`}>
              <div className="w-12 h-12 bg-emerald-500/20 rounded-xl flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6 text-emerald-500" />
              </div>
              <div>
                <p className={`font-black ${textColor}`}>解析成功</p>
                <p className={`text-sm ${subTextColor}`}>{successMessage}</p>
              </div>
              <div className="flex items-center gap-1 ml-4">
                {[...Array(Math.min(extractedCount, 5))].map((_, i) => (
                  <motion.div
                    key={i}
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={{ delay: i * 0.1 }}
                    className="w-2 h-2 rounded-full bg-emerald-500"
                  />
                ))}
                {extractedCount > 5 && (
                  <span className={`text-xs ${subTextColor} ml-1`}>+{extractedCount - 5}</span>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

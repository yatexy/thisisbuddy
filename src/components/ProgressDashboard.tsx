import React, { useEffect, useState, useRef } from 'react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell
} from 'recharts';
import { Progress, AppSettings, Project, MAX_PROJECTS_PER_USER, createProjectCharacter, ProjectCharacter, Note, DocType } from '../types';
import { 
  CheckCircle2, Circle, Clock, GitBranch, Loader2, Plus, X, 
  Edit2, Trash2, ChevronRight, Layout, MoreVertical, Check,
  FileText, BookOpen, AlertCircle, ChevronDown, Upload, Download
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Document, Packer, Paragraph, TextRun, HeadingLevel } from 'docx';
import { saveAs } from 'file-saver';

interface StageNote {
  id: number;
  title: string;
  doc_type: string;
  created_at: string;
  project_id: number;
  content?: string;
}

/**
 * 进度管理面板组件：负责显示和管理论文的各个阶段进度
 * 支持创建论文项目并自动生成对应的 AI 角色
 */
interface ProgressDashboardProps {
  projectId: number | null;
  projects: Project[];
  settings: AppSettings;
  onProjectCreated: (id: number) => void;
  onSelectProject: (id: number) => void;
  onSettingsUpdate: (settings: AppSettings) => void;
  onProjectDeleted: () => void;
  onOpenNote?: (noteId: number, docType: DocType) => void;
  progressData?: Progress[];
  onProgressDataChange?: (data: Progress[]) => void;
  onNoteImported?: () => void;
}

export default function ProgressDashboard({ 
  projectId, 
  projects, 
  settings, 
  onProjectCreated,
  onSelectProject,
  onSettingsUpdate,
  onProjectDeleted,
  onOpenNote,
  progressData: externalProgressData,
  onProgressDataChange,
  onNoteImported
}: ProgressDashboardProps) {
  // --- 状态定义 ---
  const [progressData, setProgressData] = useState<Progress[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [editingStageId, setEditingStageId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [isCreatingProject, setIsCreatingProject] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newProjectTitle, setNewProjectTitle] = useState('');
  const [newProjectResearchArea, setNewProjectResearchArea] = useState('');
  const [createError, setCreateError] = useState('');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletingProject, setDeletingProject] = useState<Project | null>(null);
  const [isDeletingProject, setIsDeletingProject] = useState(false);
  
  // 阶段展开相关状态
  const [expandedStageId, setExpandedStageId] = useState<number | null>(null);
  const [stageNotes, setStageNotes] = useState<StageNote[]>([]);
  const [isLoadingNotes, setIsLoadingNotes] = useState(false);
  const [isImportingNote, setIsImportingNote] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importingToStageId, setImportingToStageId] = useState<number | null>(null);

  /**
   * 当选中的项目 ID 变化时，从服务器获取该项目的进度数据（带统计信息）
   */
  useEffect(() => {
    if (!projectId) return;
    
    setIsLoading(true);
    fetch(`/api/projects/${projectId}/progress-with-stats`)
      .then(res => {
        if (res.status === 401) return [];
        if (!res.ok) throw new Error(`获取进度失败: ${res.status}`);
        return res.json();
      })
      .then(data => {
        const progressArray = Array.isArray(data) ? data : [];
        setProgressData(progressArray);
        if (onProgressDataChange) {
          onProgressDataChange(progressArray);
        }
      })
      .catch(err => {
        console.error('获取进度出错:', err);
        setProgressData([]);
        if (onProgressDataChange) {
          onProgressDataChange([]);
        }
      })
      .finally(() => setIsLoading(false));
  }, [projectId]);

  /**
   * 打开创建项目弹窗
   */
  const openCreateModal = () => {
    if (projects.length >= MAX_PROJECTS_PER_USER) {
      setCreateError(`每个用户最多只能创建 ${MAX_PROJECTS_PER_USER} 个论文项目`);
      return;
    }
    setNewProjectTitle('');
    setNewProjectResearchArea('');
    setCreateError('');
    setShowCreateModal(true);
  };

  /**
   * 创建一个全新的论文项目，同时创建对应的 AI 角色
   */
  const handleCreateNewProject = async () => {
    if (isCreatingProject) return;
    
    if (!newProjectTitle.trim()) {
      setCreateError('请输入论文标题');
      return;
    }
    
    if (!newProjectResearchArea.trim()) {
      setCreateError('请输入研究领域');
      return;
    }

    setIsCreatingProject(true);
    setCreateError('');
    
    try {
      const response = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newProjectTitle.trim(),
          research_area: newProjectResearchArea.trim()
        }),
      });

      if (response.ok) {
        const projectData = await response.json();
        
        // 创建项目关联的 AI 角色
        const newCharacter = createProjectCharacter(
          projectData.id,
          newProjectTitle.trim(),
          newProjectResearchArea.trim(),
          {
            // 继承默认角色的 API 配置
            apiSource: settings.aiCharacters[0]?.apiSource || 'deepseek',
            apiKey: settings.aiCharacters[0]?.apiKey || '',
            baseUrl: settings.aiCharacters[0]?.baseUrl || 'https://api.deepseek.com/beta',
            model: settings.aiCharacters[0]?.model || 'deepseek-chat',
          }
        );
        
        // 更新设置，添加新角色
        const updatedSettings = {
          ...settings,
          projectCharacters: [...settings.projectCharacters, newCharacter],
          activeProjectCharacterId: newCharacter.id,
          activeAICharacter: 'project_companion' as const,
        };
        
        onSettingsUpdate(updatedSettings);
        setShowCreateModal(false);
        onProjectCreated(projectData.id);
      } else {
        const errData = await response.json();
        setCreateError(errData.error || '创建项目失败');
      }
    } catch (error) {
      console.error('创建项目出错:', error);
      setCreateError('创建项目失败，请稍后再试');
    } finally {
      setIsCreatingProject(false);
    }
  };

  /**
   * 更新某个阶段的标题
   */
  const handleUpdateStageTitle = async (id: number) => {
    if (!editTitle.trim()) {
      setEditingStageId(null);
      return;
    }

    try {
      const res = await fetch(`/api/progress/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: editTitle })
      });
      if (res.ok) {
        // 更新本地状态，避免重新请求服务器
        setProgressData(prev => prev.map(p => p.id === id ? { ...p, title: editTitle } : p));
        setEditingStageId(null);
      }
    } catch (err) {
      console.error('更新阶段标题失败:', err);
    }
  };

  /**
   * 为当前项目添加一个新的进度阶段
   */
  const handleAddStage = async () => {
    if (!projectId || progressData.length >= 10) return; // 最多 10 个阶段
    
    try {
      const res = await fetch(`/api/projects/${projectId}/progress-item`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: '新阶段' })
      });
      if (res.ok) {
        // 重新获取数据以确保日期和顺序正确
        const refreshRes = await fetch(`/api/projects/${projectId}/progress`);
        if (refreshRes.ok) {
          const refreshData = await refreshRes.json();
          setProgressData(refreshData);
        }
      }
    } catch (err) {
      console.error('添加阶段失败:', err);
    }
  };

  /**
   * 删除一个进度阶段
   */
  const handleDeleteStage = async (id: number) => {
    if (progressData.length <= 3) {
      alert('最少需要保留 3 个阶段');
      return;
    }

    try {
      const res = await fetch(`/api/progress/${id}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        setProgressData(prev => prev.filter(p => p.id !== id));
        if (expandedStageId === id) {
          setExpandedStageId(null);
        }
      }
    } catch (err) {
      console.error('删除阶段失败:', err);
    }
  };

  /**
   * 展开/收起阶段，加载关联的文档
   */
  const handleToggleStage = async (stageId: number) => {
    if (expandedStageId === stageId) {
      setExpandedStageId(null);
      setStageNotes([]);
      return;
    }

    setExpandedStageId(stageId);
    setIsLoadingNotes(true);
    setStageNotes([]);

    try {
      const res = await fetch(`/api/notes/by-progress/${stageId}`);
      if (res.ok) {
        const notes = await res.json();
        setStageNotes(notes);
      }
    } catch (err) {
      console.error('获取阶段文档失败:', err);
    } finally {
      setIsLoadingNotes(false);
    }
  };

  /**
   * 导入文档到阶段
   */
  const handleImportToStage = async (e: React.ChangeEvent<HTMLInputElement>, stageId: number) => {
    const file = e.target.files?.[0];
    if (!file || !projectId || !stageId) {
      console.error('导入文档失败: 缺少必要参数', { file: !!file, projectId, stageId });
      return;
    }

    console.log('开始导入文档:', { fileName: file.name, projectId, stageId });

    setIsImportingNote(true);
    setImportingToStageId(stageId);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('project_id', projectId.toString());
      formData.append('title', file.name.replace(/\.[^/.]+$/, ''));
      formData.append('progress_id', stageId.toString());

      console.log('发送请求到服务器...');

      const res = await fetch('/api/notes/upload', {
        method: 'POST',
        body: formData,
      });

      console.log('服务器响应状态:', res.status);

      const data = await res.json();
      console.log('服务器响应数据:', data);

      if (data.id) {
        console.log('导入成功，文档ID:', data.id);
        
        const notesRes = await fetch(`/api/notes/by-progress/${stageId}`);
        if (notesRes.ok) {
          const notes = await notesRes.json();
          console.log('刷新阶段文档列表，数量:', notes.length);
          setStageNotes(notes);
        }
        // 刷新进度数据（统计数据）
        if (projectId) {
          const progressRes = await fetch(`/api/projects/${projectId}/progress-with-stats`);
          if (progressRes.ok) {
            const newProgressData = await progressRes.json();
            console.log('刷新进度数据，数量:', newProgressData.length);
            setProgressData(newProgressData);
            if (onProgressDataChange) {
              onProgressDataChange(newProgressData);
            }
          }
        }
        // 通知父组件刷新论文工作台的文档列表
        if (onNoteImported) {
          console.log('通知父组件刷新论文工作台');
          onNoteImported();
        }
      } else {
        console.error('导入文档失败:', data);
        alert(data.error || '导入文档失败');
      }
    } catch (err) {
      console.error('导入文档异常:', err);
      alert('导入文档失败');
    } finally {
      setIsImportingNote(false);
      setImportingToStageId(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  /**
   * 导出文档
   */
  const handleExportNote = async (noteId: number, noteTitle: string) => {
    try {
      const res = await fetch(`/api/notes?id=${noteId}`);
      const note = await res.json();

      if (!note || !note.content) {
        alert('文档内容为空');
        return;
      }

      const tempDiv = document.createElement('div');
      tempDiv.innerHTML = note.content;

      const children = Array.from(tempDiv.childNodes);
      const paragraphs: Paragraph[] = [];

      children.forEach(node => {
        if (node.nodeType === Node.ELEMENT_NODE) {
          const el = node as HTMLElement;
          let heading: any = undefined;

          if (el.tagName === 'H1') heading = HeadingLevel.HEADING_1;
          else if (el.tagName === 'H2') heading = HeadingLevel.HEADING_2;
          else if (el.tagName === 'H3') heading = HeadingLevel.HEADING_3;

          const text = el.innerText || '';
          if (text.trim()) {
            paragraphs.push(new Paragraph({
              children: [new TextRun(text)],
              heading: heading
            }));
          }
        } else if (node.nodeType === Node.TEXT_NODE) {
          const text = node.textContent || '';
          if (text.trim()) {
            paragraphs.push(new Paragraph({
              children: [new TextRun(text)]
            }));
          }
        }
      });

      const doc = new Document({
        sections: [{
          properties: {},
          children: paragraphs,
        }],
      });

      const blob = await Packer.toBlob(doc);
      saveAs(blob, `${noteTitle}.docx`);
    } catch (error) {
      console.error('导出失败:', error);
      alert('导出文档失败');
    }
  };

  /**
   * 打开文档进行编辑
   */
  const handleOpenNote = (noteId: number, docType: string) => {
    if (onOpenNote) {
      onOpenNote(noteId, docType as DocType);
    }
  };

  /**
   * 标记阶段为完成
   */
  const handleCompleteStage = async (stageId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    
    try {
      const res = await fetch(`/api/progress/${stageId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'completed' }),
      });
      
      if (res.ok) {
        setProgressData(prev => prev.map(p => 
          p.id === stageId ? { ...p, status: 'completed' as const } : p
        ));
        if (onProgressDataChange) {
          onProgressDataChange(progressData.map(p => 
            p.id === stageId ? { ...p, status: 'completed' as const } : p
          ));
        }
      }
    } catch (err) {
      console.error('标记完成失败:', err);
    }
  };

  /**
   * 标记阶段为进行中
   */
  const handleStartStage = async (stageId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    
    try {
      const res = await fetch(`/api/progress/${stageId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'in_progress' }),
      });
      
      if (res.ok) {
        setProgressData(prev => prev.map(p => 
          p.id === stageId ? { ...p, status: 'in_progress' as const } : p
        ));
        if (onProgressDataChange) {
          onProgressDataChange(progressData.map(p => 
            p.id === stageId ? { ...p, status: 'in_progress' as const } : p
          ));
        }
      }
    } catch (err) {
      console.error('标记进行中失败:', err);
    }
  };

  /**
   * 打开删除项目确认弹窗
   */
  const openDeleteModal = (project: Project, e: React.MouseEvent) => {
    e.stopPropagation();
    setDeletingProject(project);
    setShowDeleteModal(true);
  };

  /**
   * 删除论文项目及其关联数据
   */
  const handleDeleteProject = async () => {
    if (!deletingProject || isDeletingProject) return;
    
    setIsDeletingProject(true);
    
    try {
      const response = await fetch(`/api/projects/${deletingProject.id}`, {
        method: 'DELETE',
      });

      if (response.ok) {
        // 删除对应的项目角色
        const projectCharacter = settings.projectCharacters.find(c => c.projectId === deletingProject.id);
        if (projectCharacter) {
          const updatedSettings = {
            ...settings,
            projectCharacters: settings.projectCharacters.filter(c => c.projectId !== deletingProject.id),
            activeProjectCharacterId: settings.activeProjectCharacterId === projectCharacter.id 
              ? (settings.projectCharacters.find(c => c.projectId !== deletingProject.id)?.id || null)
              : settings.activeProjectCharacterId,
          };
          onSettingsUpdate(updatedSettings);
        }
        
        setShowDeleteModal(false);
        setDeletingProject(null);
        
        // 通知父组件刷新项目列表
        onProjectDeleted();
      } else {
        const errData = await response.json();
        alert(errData.error || '删除项目失败');
      }
    } catch (error) {
      console.error('删除项目出错:', error);
      alert('删除项目失败，请稍后再试');
    } finally {
      setIsDeletingProject(false);
    }
  };

  // --- 样式计算 ---
  const isDark = settings.theme === 'dark';
  const isSepia = settings.theme === 'sepia';

  const cardBg = isDark ? 'bg-zinc-900 border-zinc-800' : isSepia ? 'bg-[#fdf6e3] border-[#eee8d5]' : 'bg-white border-zinc-200';
  const textColor = isDark ? 'text-zinc-100' : isSepia ? 'text-[#5b4636]' : 'text-zinc-900';
  const subTextColor = isDark ? 'text-zinc-400' : isSepia ? 'text-[#857a6b]' : 'text-zinc-500';
  const borderColor = isDark ? 'border-zinc-800' : isSepia ? 'border-[#eee8d5]' : 'border-zinc-100';
  const activeTabBg = isDark ? 'bg-zinc-800 text-emerald-400 border-emerald-500/50' : isSepia ? 'bg-[#eee8d5] text-[#5b4636] border-[#5b4636]/50' : 'bg-emerald-50 text-emerald-600 border-emerald-200';
  const inactiveTabBg = isDark ? 'bg-zinc-900 text-zinc-500 border-zinc-800 hover:bg-zinc-800' : isSepia ? 'bg-[#fdf6e3] text-[#857a6b] border-[#eee8d5] hover:bg-[#eee8d5]' : 'bg-white text-zinc-500 border-zinc-200 hover:bg-zinc-50';

  return (
    <div className="flex flex-col h-full gap-6">
      {/* 类似浏览器的标签栏：用于在不同论文项目之间切换 */}
      <div className="flex items-center gap-1 overflow-x-auto pb-2 scrollbar-hide shrink-0">
        {projects.map((p) => (
          <div
            key={p.id}
            className={`flex items-center gap-2 px-4 py-2 rounded-t-xl border-t border-x transition-all min-w-[140px] max-w-[200px] relative group cursor-pointer ${
              projectId === p.id ? activeTabBg : inactiveTabBg
            }`}
            onClick={() => onSelectProject(p.id)}
          >
            <GitBranch className={`w-3.5 h-3.5 shrink-0 ${projectId === p.id ? 'text-emerald-500' : 'text-zinc-400'}`} />
            <span className="text-xs font-bold truncate pr-4">{p.title}</span>
            {/* 删除按钮 */}
            <button
              onClick={(e) => openDeleteModal(p, e)}
              className={`absolute right-1 top-1/2 -translate-y-1/2 p-1 rounded opacity-0 group-hover:opacity-100 transition-all ${
                isDark ? 'hover:bg-red-500/20 text-zinc-500 hover:text-red-400' : 'hover:bg-red-100 text-zinc-400 hover:text-red-500'
              }`}
              title="删除此论文项目"
            >
              <X className="w-3 h-3" />
            </button>
            {projectId === p.id && (
              <motion.div 
                layoutId="activeTab"
                className="absolute bottom-0 left-0 right-0 h-0.5 bg-emerald-500"
              />
            )}
          </div>
        ))}
        {/* 新建项目按钮 */}
        <button
          onClick={openCreateModal}
          disabled={isCreatingProject}
          className={`p-2 rounded-lg border transition-all ml-2 ${isDark ? 'bg-zinc-800 border-zinc-700 text-zinc-400 hover:text-emerald-400' : 'bg-zinc-100 border-zinc-200 text-zinc-500 hover:text-emerald-600'}`}
          title="新建论文项目"
        >
          {isCreatingProject ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
        </button>
      </div>

      {/* 项目数量提示 */}
      {projects.length >= MAX_PROJECTS_PER_USER && (
        <div className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs ${isDark ? 'bg-amber-500/10 text-amber-400' : 'bg-amber-50 text-amber-600'}`}>
          <AlertCircle className="w-4 h-4" />
          <span>已达到最大项目数量限制（{MAX_PROJECTS_PER_USER} 个）</span>
        </div>
      )}

      {/* 主内容区域 */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-2 space-y-6 scrollbar-thin">
        {isLoading ? (
          <div className={`flex flex-col items-center justify-center h-64 rounded-2xl border ${cardBg} gap-4`}>
            <Loader2 className="w-8 h-8 animate-spin text-emerald-500" />
            <p className={subTextColor}>正在同步进度数据...</p>
          </div>
        ) : !projectId ? (
          <div className={`flex flex-col items-center justify-center h-64 rounded-2xl border ${cardBg} gap-4`}>
            <Layout className={`w-12 h-12 ${isDark ? 'text-zinc-800' : 'text-zinc-200'}`} />
            <p className={subTextColor}>请点击上方加号开启您的第一篇论文进度管理</p>
          </div>
        ) : (
          <>
            {/* 统计概览卡片 */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className={`${cardBg} p-5 rounded-2xl border shadow-sm`}>
                <div className={`flex items-center gap-2 ${subTextColor} mb-2`}>
                  <CheckCircle2 className="w-4 h-4" />
                  <span className="text-xs font-bold uppercase tracking-wider">完成进度</span>
                </div>
                <div className={`text-2xl font-black ${textColor}`}>
                  {progressData.filter(p => p.status === 'completed').length} / {progressData.length}
                </div>
              </div>
              <div className={`${cardBg} p-5 rounded-2xl border shadow-sm`}>
                <div className={`flex items-center gap-2 ${subTextColor} mb-2`}>
                  <FileText className="w-4 h-4" />
                  <span className="text-xs font-bold uppercase tracking-wider">总字数</span>
                </div>
                <div className="text-2xl font-black text-emerald-500">
                  {progressData.reduce((sum, p) => sum + (p.total_chars || 0), 0).toLocaleString()}
                </div>
              </div>
              <div className={`${cardBg} p-5 rounded-2xl border shadow-sm`}>
                <div className={`flex items-center gap-2 ${subTextColor} mb-2`}>
                  <GitBranch className="w-4 h-4" />
                  <span className="text-xs font-bold uppercase tracking-wider">关联文档</span>
                </div>
                <div className={`text-2xl font-black ${textColor}`}>
                  {progressData.reduce((sum, p) => sum + (p.doc_count || 0), 0)} <span className="text-xs font-medium text-zinc-500">篇</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* 字数可视化图表 */}
              <div className={`${cardBg} p-6 rounded-2xl border shadow-sm`}>
                <h3 className={`text-sm font-bold ${textColor} mb-6 flex items-center gap-2`}>
                  字数统计
                </h3>
                <div className="h-64 min-w-0">
                  {progressData && progressData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%" key={`chart-${projectId}`}>
                      <BarChart
                        data={progressData.map(p => ({
                          ...p,
                          chars: p.total_chars || 0
                        }))}
                        layout="vertical"
                        margin={{ top: 5, right: 30, left: 40, bottom: 5 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={isDark ? "#27272a" : isSepia ? "#eee8d5" : "#f0f0f0"} />
                        <XAxis type="number" hide />
                        <YAxis 
                          dataKey="title" 
                          type="category" 
                          width={80} 
                          tick={{ fontSize: 11, fill: isDark ? '#a1a1aa' : isSepia ? '#857a6b' : '#71717a', fontWeight: 'bold' }}
                        />
                        <Tooltip 
                          cursor={{ fill: isDark ? '#27272a' : isSepia ? '#eee8d5' : '#f8fafc' }}
                          contentStyle={{ 
                            borderRadius: '12px', 
                            border: 'none', 
                            backgroundColor: isDark ? '#18181b' : isSepia ? '#fdf6e3' : '#ffffff', 
                            color: textColor,
                            fontSize: '12px'
                          }}
                          formatter={(value: number) => [`${value.toLocaleString()} 字`, '字数']}
                        />
                        <Bar dataKey="chars" radius={[0, 4, 4, 0]} barSize={20}>
                          {progressData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.status === 'completed' ? '#10b981' : entry.status === 'in_progress' ? '#3b82f6' : isDark ? '#27272a' : '#e4e4e7'} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-zinc-500 text-xs">暂无进度数据</div>
                  )}
                </div>
              </div>

              {/* 可编辑的阶段列表：管理每个阶段的具体信息 */}
              <div className={`${cardBg} p-6 rounded-2xl border shadow-sm flex flex-col`}>
                <div className="flex items-center justify-between mb-6">
                  <h3 className={`text-sm font-bold ${textColor} flex items-center gap-2`}>
                    阶段管理与编辑
                  </h3>
                  <button
                    onClick={handleAddStage}
                    disabled={progressData.length >= 10}
                    className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                      progressData.length >= 10 
                        ? 'opacity-50 cursor-not-allowed' 
                        : 'text-emerald-500 hover:bg-emerald-500/10'
                    }`}
                  >
                    <Plus className="w-3 h-3" />
                    添加阶段
                  </button>
                </div>
                
                <div className="space-y-2 flex-1 overflow-y-auto pr-2 scrollbar-thin">
                  {progressData.map((item) => (
                    <div key={item.id} className="space-y-1">
                      <div 
                        className={`group flex items-center justify-between p-3 rounded-xl border ${borderColor} hover:border-emerald-500/30 transition-all cursor-pointer ${
                          expandedStageId === item.id ? 'border-emerald-500/50 bg-emerald-500/5' : ''
                        }`}
                        onClick={() => handleToggleStage(item.id)}
                      >
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          <div className="shrink-0">
                            {item.status === 'completed' ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                            ) : item.status === 'in_progress' ? (
                              <Clock className="w-4 h-4 text-blue-500" />
                            ) : (
                              <Circle className={`w-4 h-4 ${isDark ? 'text-zinc-700' : 'text-zinc-200'}`} />
                            )}
                          </div>
                          
                          {editingStageId === item.id ? (
                            <div className="flex items-center gap-2 flex-1" onClick={(e) => e.stopPropagation()}>
                              <input
                                autoFocus
                                type="text"
                                value={editTitle}
                                onChange={(e) => setEditTitle(e.target.value)}
                                onBlur={() => handleUpdateStageTitle(item.id)}
                                onKeyDown={(e) => e.key === 'Enter' && handleUpdateStageTitle(item.id)}
                                className={`flex-1 bg-transparent border-b border-emerald-500 outline-none text-sm font-bold ${textColor}`}
                              />
                              <button onClick={() => handleUpdateStageTitle(item.id)}>
                                <Check className="w-4 h-4 text-emerald-500" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <span className={`text-sm font-bold truncate ${textColor}`}>{item.title}</span>
                                <button 
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setEditingStageId(item.id);
                                    setEditTitle(item.title);
                                  }}
                                  className="opacity-0 group-hover:opacity-100 p-1 text-zinc-500 hover:text-emerald-500 transition-all"
                                >
                                  <Edit2 className="w-3 h-3" />
                                </button>
                              </div>
                              <div className={`text-[10px] ${subTextColor}`}>{item.start_date} 至 {item.end_date}</div>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-3 shrink-0 ml-4">
                          {/* 完成按钮 */}
                          {item.status !== 'completed' ? (
                            <button
                              onClick={(e) => handleCompleteStage(item.id, e)}
                              className={`opacity-0 group-hover:opacity-100 px-2 py-1 rounded-lg text-[10px] font-bold transition-all ${
                                isDark 
                                  ? 'bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30' 
                                  : 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100'
                              }`}
                            >
                              标记完成
                            </button>
                          ) : (
                            <button
                              onClick={(e) => handleStartStage(item.id, e)}
                              className={`opacity-0 group-hover:opacity-100 px-2 py-1 rounded-lg text-[10px] font-bold transition-all ${
                                isDark 
                                  ? 'bg-zinc-700 text-zinc-400 hover:bg-zinc-600' 
                                  : 'bg-zinc-200 text-zinc-500 hover:bg-zinc-300'
                              }`}
                            >
                              重新开始
                            </button>
                          )}
                          
                          <div className="flex flex-col items-end">
                            <div className="flex items-center gap-1 text-xs font-black text-emerald-500">
                              <FileText className="w-3 h-3" />
                              {item.doc_count || 0} 篇
                            </div>
                            <div className={`text-[10px] ${subTextColor}`}>
                              {(item.total_chars || 0).toLocaleString()} 字
                            </div>
                          </div>
                          <ChevronDown className={`w-4 h-4 ${subTextColor} transition-transform ${expandedStageId === item.id ? 'rotate-180' : ''}`} />
                          <button 
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteStage(item.id);
                            }}
                            className={`opacity-0 group-hover:opacity-100 p-1 text-zinc-500 hover:text-red-500 transition-all ${progressData.length <= 3 ? 'hidden' : ''}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* 展开的文档列表 */}
                      <AnimatePresence>
                        {expandedStageId === item.id && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            className="overflow-hidden"
                          >
                            <div className={`ml-8 p-3 rounded-xl ${isDark ? 'bg-zinc-800/50' : 'bg-zinc-50'} border ${borderColor}`}>
                              <div className="flex items-center justify-between mb-2">
                                <span className={`text-[10px] font-black ${subTextColor} uppercase tracking-wider`}>
                                  关联文档 ({stageNotes.length})
                                </span>
                                <label
                                  onClick={(e) => e.stopPropagation()}
                                  className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer transition-all ${
                                    isDark ? 'bg-zinc-700 text-zinc-300 hover:bg-zinc-600' : 'bg-zinc-200 text-zinc-600 hover:bg-zinc-300'
                                  } ${isImportingNote ? 'pointer-events-none opacity-50' : ''}`}
                                >
                                  {isImportingNote && importingToStageId === item.id ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Upload className="w-3 h-3" />
                                  )}
                                  导入文档
                                  <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept=".docx,.txt,.md"
                                    onChange={(e) => handleImportToStage(e, item.id)}
                                    className="hidden"
                                  />
                                </label>
                              </div>

                              {isLoadingNotes ? (
                                <div className="flex items-center justify-center py-4">
                                  <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
                                </div>
                              ) : stageNotes.length > 0 ? (
                                <div className="space-y-1">
                                  {stageNotes.map((note) => (
                                    <div
                                      key={note.id}
                                      className={`flex items-center justify-between p-2 rounded-lg ${isDark ? 'bg-zinc-700/50 hover:bg-zinc-700' : 'bg-white hover:bg-zinc-100'} transition-all group`}
                                    >
                                      <div className="flex items-center gap-2 flex-1 min-w-0">
                                        <FileText className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`} />
                                        <span className={`text-xs truncate ${textColor}`}>{note.title}</span>
                                      </div>
                                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-all">
                                        <button
                                          onClick={() => handleOpenNote(note.id, note.doc_type)}
                                          className={`p-1 rounded ${isDark ? 'hover:bg-zinc-600 text-zinc-400 hover:text-emerald-400' : 'hover:bg-zinc-200 text-zinc-500 hover:text-emerald-600'}`}
                                          title="编辑"
                                        >
                                          <Edit2 className="w-3 h-3" />
                                        </button>
                                        <button
                                          onClick={() => handleExportNote(note.id, note.title)}
                                          className={`p-1 rounded ${isDark ? 'hover:bg-zinc-600 text-zinc-400 hover:text-blue-400' : 'hover:bg-zinc-200 text-zinc-500 hover:text-blue-600'}`}
                                          title="导出"
                                        >
                                          <Download className="w-3 h-3" />
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className={`text-center py-4 text-xs ${subTextColor}`}>
                                  暂无关联文档，点击上方按钮导入
                                </div>
                              )}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* 创建项目弹窗 */}
      <AnimatePresence>
        {showCreateModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowCreateModal(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-md"
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className={`relative w-full max-w-md ${cardBg} rounded-[2rem] p-8 shadow-2xl border transition-colors`}
            >
              <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12 bg-emerald-500/20 rounded-2xl flex items-center justify-center text-emerald-500">
                  <FileText className="w-6 h-6" />
                </div>
                <div>
                  <h3 className={`text-xl font-black ${textColor}`}>创建新论文项目</h3>
                  <p className={`text-xs ${subTextColor}`}>将自动创建对应的 AI 学伴角色</p>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className={`text-[10px] font-black ${subTextColor} uppercase tracking-widest mb-2 block flex items-center gap-2`}>
                    <FileText className="w-3 h-3" />
                    论文标题
                  </label>
                  <input 
                    type="text"
                    value={newProjectTitle}
                    onChange={(e) => setNewProjectTitle(e.target.value)}
                    className={`w-full ${isDark ? 'bg-zinc-800 border-zinc-700' : 'bg-zinc-50 border-zinc-200'} rounded-xl p-3 text-sm outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all ${textColor}`}
                    placeholder="例如：基于深度学习的图像识别研究"
                  />
                </div>

                <div>
                  <label className={`text-[10px] font-black ${subTextColor} uppercase tracking-widest mb-2 block flex items-center gap-2`}>
                    <BookOpen className="w-3 h-3" />
                    研究领域
                  </label>
                  <input 
                    type="text"
                    value={newProjectResearchArea}
                    onChange={(e) => setNewProjectResearchArea(e.target.value)}
                    className={`w-full ${isDark ? 'bg-zinc-800 border-zinc-700' : 'bg-zinc-50 border-zinc-200'} rounded-xl p-3 text-sm outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all ${textColor}`}
                    placeholder="例如：计算机视觉、自然语言处理、机器学习..."
                  />
                </div>

                {createError && (
                  <div className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs ${isDark ? 'bg-red-500/10 text-red-400' : 'bg-red-50 text-red-600'}`}>
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{createError}</span>
                  </div>
                )}

                <div className={`text-[10px] ${subTextColor} p-3 rounded-lg ${isDark ? 'bg-zinc-800/50' : 'bg-zinc-100'}`}>
                  <p className="font-bold mb-1">创建后将自动：</p>
                  <ul className="space-y-1 list-disc list-inside">
                    <li>生成该论文专属的 AI 学伴角色</li>
                    <li>创建默认的进度阶段</li>
                    <li>初始化文档模板</li>
                  </ul>
                </div>
              </div>

              <div className="flex gap-3 mt-6">
                <button 
                  onClick={() => setShowCreateModal(false)}
                  className={`flex-1 py-3 rounded-xl font-bold text-sm ${isDark ? 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'} transition-all`}
                >
                  取消
                </button>
                <button 
                  onClick={handleCreateNewProject}
                  disabled={isCreatingProject || !newProjectTitle.trim() || !newProjectResearchArea.trim()}
                  className={`flex-1 py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all ${
                    isCreatingProject || !newProjectTitle.trim() || !newProjectResearchArea.trim()
                      ? 'bg-zinc-700 text-zinc-500 cursor-not-allowed'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/20'
                  }`}
                >
                  {isCreatingProject ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      创建中...
                    </>
                  ) : (
                    <>
                      <Plus className="w-4 h-4" />
                      创建项目
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 删除项目确认弹窗 */}
      <AnimatePresence>
        {showDeleteModal && deletingProject && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isDeletingProject && setShowDeleteModal(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-md"
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className={`relative w-full max-w-md ${cardBg} rounded-[2rem] p-8 shadow-2xl border transition-colors`}
            >
              <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12 bg-red-500/20 rounded-2xl flex items-center justify-center text-red-500">
                  <Trash2 className="w-6 h-6" />
                </div>
                <div>
                  <h3 className={`text-xl font-black ${textColor}`}>删除论文项目</h3>
                  <p className={`text-xs ${subTextColor}`}>此操作不可撤销</p>
                </div>
              </div>

              <div className={`p-4 rounded-xl mb-6 ${isDark ? 'bg-zinc-800' : 'bg-zinc-100'}`}>
                <p className={`text-sm ${subTextColor} mb-2`}>即将删除：</p>
                <p className={`font-bold ${textColor}`}>{deletingProject.title}</p>
                {deletingProject.research_area && (
                  <p className={`text-xs ${subTextColor} mt-1`}>研究领域：{deletingProject.research_area}</p>
                )}
              </div>

              <div className={`text-xs ${subTextColor} p-3 rounded-lg ${isDark ? 'bg-red-500/10' : 'bg-red-50'} border ${isDark ? 'border-red-500/20' : 'border-red-100'}`}>
                <p className="font-bold text-red-500 mb-2">删除后将同时删除：</p>
                <ul className="space-y-1 list-disc list-inside text-red-400">
                  <li>该论文的所有进度阶段</li>
                  <li>该论文的所有文档内容</li>
                  <li>该论文的所有聊天记录</li>
                  <li>该论文的 AI 学伴角色</li>
                </ul>
              </div>

              <div className="flex gap-3 mt-6">
                <button 
                  onClick={() => setShowDeleteModal(false)}
                  disabled={isDeletingProject}
                  className={`flex-1 py-3 rounded-xl font-bold text-sm ${isDark ? 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'} transition-all disabled:opacity-50`}
                >
                  取消
                </button>
                <button 
                  onClick={handleDeleteProject}
                  disabled={isDeletingProject}
                  className={`flex-1 py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all ${
                    isDeletingProject
                      ? 'bg-zinc-700 text-zinc-500 cursor-not-allowed'
                      : 'bg-red-600 hover:bg-red-500 text-white shadow-lg shadow-red-600/20'
                  }`}
                >
                  {isDeletingProject ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      删除中...
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-4 h-4" />
                      确认删除
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

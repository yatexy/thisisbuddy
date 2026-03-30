import React from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import CharacterCount from '@tiptap/extension-character-count';
import { Bold, Italic, List, ListOrdered, Heading1, Heading2, Quote, Undo, Redo, FileText, ClipboardList, Languages, BookOpen, Plus, X, Download, Loader2, GitBranch, Trash2, Upload, AlertCircle, CheckCircle2 } from 'lucide-react';
import { DocType, Note, AppSettings, Project, Progress } from '../types';
import { Document, Packer, Paragraph, TextRun, HeadingLevel } from 'docx';
import { saveAs } from 'file-saver';
import { motion, AnimatePresence } from 'motion/react';

/**
 * 论文编辑器组件：提供富文本编辑功能，并自动保存到服务器
 * 支持多论文项目切换
 */
interface ThesisEditorProps {
  activeNoteId: number | null;
  projectId: number | null;
  projects: Project[];
  progressData?: Progress[];
  refreshKey?: number;
  onNoteChange: (id: number, type: DocType, title?: string, progressTitle?: string, content?: string) => void;
  onSelectProject: (id: number) => void;
  settings: AppSettings;
}

export default function ThesisEditor({ 
  activeNoteId, 
  projectId, 
  projects,
  progressData = [],
  refreshKey = 0,
  onNoteChange, 
  onSelectProject,
  settings 
}: ThesisEditorProps) {
  const [notes, setNotes] = React.useState<Note[]>([]);
  const [isModalOpen, setIsModalOpen] = React.useState(false);
  const [newDoc, setNewDoc] = React.useState<{ title: string; type: DocType; progressId: number | null }>({ title: '', type: 'thesis_draft', progressId: null });
  const [isExporting, setIsExporting] = React.useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = React.useState<number | null>(null);
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [isImporting, setIsImporting] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const isDark = settings.theme === 'dark';
  const isSepia = settings.theme === 'sepia';

  const cardBg = isDark ? 'bg-zinc-900 border-zinc-800' : isSepia ? 'bg-[#fdf6e3] border-[#eee8d5]' : 'bg-white border-zinc-200';
  const textColor = isDark ? 'text-zinc-100' : isSepia ? 'text-[#5b4636]' : 'text-zinc-900';
  const subTextColor = isDark ? 'text-zinc-400' : isSepia ? 'text-[#857a6b]' : 'text-zinc-500';
  const activeTabBg = isDark ? 'bg-zinc-800 text-emerald-400 border-emerald-500/50' : isSepia ? 'bg-[#eee8d5] text-[#5b4636] border-[#5b4636]/50' : 'bg-emerald-50 text-emerald-600 border-emerald-200';
  const inactiveTabBg = isDark ? 'bg-zinc-900 text-zinc-500 border-zinc-800 hover:bg-zinc-800' : isSepia ? 'bg-[#fdf6e3] text-[#857a6b] border-[#eee8d5] hover:bg-[#eee8d5]' : 'bg-white text-zinc-500 border-zinc-200 hover:bg-zinc-50';

  const docTypeIcons: Record<DocType, any> = {
    proposal: ClipboardList,
    literature_review: BookOpen,
    translation: Languages,
    thesis_draft: FileText,
  };

  /**
   * 导出文档为 Word (.docx)
   */
  const handleExportWord = async () => {
    if (!editor || !activeNoteId) return;
    
    const currentNote = notes.find(n => n.id === activeNoteId);
    if (!currentNote) return;

    setIsExporting(true);
    try {
      // 简单的 HTML 转 Word 逻辑
      // 注意：这里只是一个基础实现，复杂的 HTML 结构可能需要更完善的解析器
      const html = editor.getHTML();
      const tempDiv = document.createElement('div');
      tempDiv.innerHTML = html;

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
      saveAs(blob, `${currentNote.title || '论文文档'}.docx`);
    } catch (error) {
      console.error('导出失败:', error);
      alert('导出 Word 失败，请稍后再试');
    } finally {
      setIsExporting(false);
    }
  };

  /**
   * 初始化 Tiptap 编辑器
   */
  const editor = useEditor({
    extensions: [
      StarterKit,
      Placeholder.configure({
        placeholder: '在此开始撰写你的内容...',
      }),
      CharacterCount,
    ],
    content: '', // 初始内容为空
    editorProps: {
      attributes: {
        // 设置编辑区域的样式类名
        class: `prose ${isDark ? 'prose-invert' : ''} max-w-none focus:outline-none min-h-[500px] p-8`,
        style: `font-family: ${settings.codeFont || 'inherit'}`,
      },
    },
    /**
     * 当编辑器内容发生变化时的回调
     */
    onUpdate: ({ editor }) => {
      // 安全检查：确保编辑器存在且有选中的文档
      if (!editor || editor.isDestroyed || !editor.view || !editor.view.dom || !activeNoteId) return;
      
      try {
        const content = editor.getHTML(); // 获取 HTML 格式的内容
        
        // --- 自动保存逻辑（防抖处理） ---
        // 防抖：如果 1 秒内多次修改，只执行最后一次保存请求，减轻服务器压力
        const timeoutId = (window as any)._saveTimeout;
        if (timeoutId) clearTimeout(timeoutId);
        
        (window as any)._saveTimeout = setTimeout(() => {
          if (!editor || editor.isDestroyed) return;
          fetch('/api/notes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: activeNoteId, content, project_id: projectId }),
          }).catch(err => console.error('保存文档失败:', err));
        }, 1000);
      } catch (e) {
        console.error('编辑器更新失败:', e);
      }
    }
  });

  /**
   * 获取当前项目下的所有文档列表
   */
  const fetchNotes = () => {
    if (!projectId) return;
    fetch(`/api/notes?project_id=${projectId}`)
      .then(res => {
        if (res.status === 401) return [];
        if (!res.ok) throw new Error('获取文档列表失败');
        return res.json();
      })
      .then(data => {
        if (Array.isArray(data)) {
          setNotes(data);
          // 如果有文档但当前没选中，则默认选中第一个
          if (data.length > 0 && !activeNoteId) {
            const firstNote = data[0];
            onNoteChange(firstNote.id, firstNote.doc_type, firstNote.title, undefined, firstNote.content || '');
          }
        } else {
          setNotes([]);
        }
      })
      .catch(err => {
        console.error('获取文档列表出错:', err);
        setNotes([]);
      });
  };

  // 当项目 ID 变化或刷新键变化时，重新加载文档列表
  React.useEffect(() => {
    fetchNotes();
  }, [projectId, refreshKey]);

  /**
   * 当切换文档 (activeNoteId 变化) 时，从服务器获取该文档的详细内容并填充到编辑器
   */
  React.useEffect(() => {
    if (!editor || editor.isDestroyed || !activeNoteId) return;
    
    fetch(`/api/notes?id=${activeNoteId}`)
      .then(res => {
        if (!res.ok) throw new Error('获取文档内容失败');
        return res.json();
      })
      .then(data => {
        if (!editor || editor.isDestroyed || !editor.view || !editor.view.dom) return;
        if (data && data.content !== undefined) {
          editor.commands.setContent(data.content); // 设置编辑器内容
        } else {
          editor.commands.setContent('');
        }
      })
      .catch(err => console.error('获取文档内容出错:', err));
  }, [activeNoteId, editor]);

  /**
   * 处理新建文档的表单提交
   */
  const handleCreateDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDoc.title.trim() || !projectId) return;

    try {
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: newDoc.title, doc_type: newDoc.type, project_id: projectId, progress_id: newDoc.progressId }),
      });
      const data = await res.json();
      if (data.id) {
        setIsModalOpen(false);
        const progressTitle = newDoc.progressId ? progressData.find(p => p.id === newDoc.progressId)?.title : undefined;
        onNoteChange(data.id, newDoc.type, newDoc.title, progressTitle, '');
        setNewDoc({ title: '', type: 'thesis_draft', progressId: null });
        fetchNotes();
      }
    } catch (err) {
      console.error('创建文档失败:', err);
    }
  };

  /**
   * 删除文档
   */
  const handleDeleteDoc = async (noteId: number) => {
    if (isDeleting) return;
    setIsDeleting(true);
    
    try {
      const res = await fetch(`/api/notes/${noteId}`, {
        method: 'DELETE',
      });
      
      if (res.ok) {
        setNotes(prev => prev.filter(n => n.id !== noteId));
        setShowDeleteConfirm(null);
        
        if (activeNoteId === noteId) {
          const remainingNotes = notes.filter(n => n.id !== noteId);
          if (remainingNotes.length > 0) {
            const nextNote = remainingNotes[0];
            onNoteChange(nextNote.id, nextNote.doc_type, nextNote.title, undefined, nextNote.content || '');
          } else {
            onNoteChange(0, 'thesis_draft', '', '', '');
          }
        }
      } else {
        alert('删除文档失败');
      }
    } catch (err) {
      console.error('删除文档失败:', err);
      alert('删除文档失败');
    } finally {
      setIsDeleting(false);
    }
  };

  /**
   * 导入文档
   */
  const handleImportDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !projectId) return;
    
    setIsImporting(true);
    
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('project_id', projectId.toString());
      formData.append('title', file.name.replace(/\.[^/.]+$/, ''));
      
      const res = await fetch('/api/notes/upload', {
        method: 'POST',
        body: formData,
      });
      
      const data = await res.json();
      
      if (data.id) {
        fetchNotes();
        onNoteChange(data.id, data.doc_type, data.title, undefined, data.content || '');
      } else {
        alert(data.error || '导入文档失败');
      }
    } catch (err) {
      console.error('导入文档失败:', err);
      alert('导入文档失败');
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  // 组件卸载时清理定时器，防止内存泄漏
  React.useEffect(() => {
    return () => {
      const timeoutId = (window as any)._saveTimeout;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, []);

  if (!editor || editor.isDestroyed) return null;

  return (
    <div className={`flex flex-col h-full rounded-xl shadow-sm border overflow-hidden relative transition-colors duration-300 ${
      isDark ? 'bg-zinc-900 border-zinc-800' : 
      isSepia ? 'bg-[#fdf6e3] border-[#eee8d5]' : 'bg-white border-zinc-200'
    }`}>
      {/* 论文项目切换标签栏 */}
      <div className="flex items-center gap-1 overflow-x-auto pb-2 scrollbar-hide shrink-0 px-2 pt-2">
        {projects.map((p) => (
          <button
            key={p.id}
            onClick={() => onSelectProject(p.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-t-xl border-t border-x transition-all min-w-[140px] max-w-[200px] relative group ${
              projectId === p.id ? activeTabBg : inactiveTabBg
            }`}
          >
            <GitBranch className={`w-3.5 h-3.5 shrink-0 ${projectId === p.id ? 'text-emerald-500' : 'text-zinc-400'}`} />
            <span className="text-xs font-bold truncate">{p.title}</span>
            {projectId === p.id && (
              <motion.div 
                layoutId="activeEditorTab"
                className="absolute bottom-0 left-0 right-0 h-0.5 bg-emerald-500"
              />
            )}
          </button>
        ))}
      </div>

      {/* 顶部文档切换栏：显示当前项目的所有文档标签 */}
      <div className={`flex items-center border-b px-2 overflow-x-auto no-scrollbar ${
        isDark ? 'bg-zinc-800 border-zinc-700' : 
        isSepia ? 'bg-[#eee8d5] border-[#d3c6aa]' : 'bg-zinc-50/30 border-zinc-100'
      }`}>
        {notes.map((note) => {
          const Icon = docTypeIcons[note.doc_type] || FileText;
          return (
            <div
              key={note.id}
              className={`relative group flex items-center`}
            >
              <button
                onClick={() => onNoteChange(note.id, note.doc_type, note.title, undefined, note.content || '')}
                className={`flex items-center gap-2 px-4 py-3 text-xs font-medium transition-all border-b-2 whitespace-nowrap ${
                  activeNoteId === note.id 
                    ? 'border-emerald-500 text-emerald-600 bg-white' 
                    : `border-transparent ${isDark ? 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-700' : 'text-zinc-500 hover:text-zinc-700 hover:bg-zinc-100/50'}`
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {note.title}
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setShowDeleteConfirm(note.id);
                }}
                className={`absolute -right-1 top-1/2 -translate-y-1/2 p-0.5 rounded-full opacity-0 group-hover:opacity-100 transition-all ${
                  isDark ? 'bg-zinc-700 text-zinc-400 hover:text-red-400 hover:bg-zinc-600' : 'bg-zinc-200 text-zinc-500 hover:text-red-500 hover:bg-zinc-300'
                }`}
                title="删除文档"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}
        {/* 新建文档按钮 */}
        <button
          onClick={() => setIsModalOpen(true)}
          className="p-2 ml-2 text-zinc-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-full transition-colors"
          title="新建文档"
        >
          <Plus className="w-4 h-4" />
        </button>
        {/* 导入文档按钮 */}
        <label
          className={`p-2 ml-1 text-zinc-400 hover:text-blue-600 hover:bg-blue-50 rounded-full transition-colors cursor-pointer ${isImporting ? 'pointer-events-none' : ''}`}
          title="导入文档"
        >
          {isImporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
          <input
            ref={fileInputRef}
            type="file"
            accept=".docx,.doc,.txt,.md"
            onChange={handleImportDoc}
            className="hidden"
          />
        </label>
      </div>

      {/* 删除确认弹窗 */}
      <AnimatePresence>
        {showDeleteConfirm !== null && (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className={`rounded-2xl shadow-2xl border w-full max-w-sm overflow-hidden ${
                isDark ? 'bg-zinc-800 border-zinc-700' : 'bg-white border-zinc-200'
              }`}
            >
              <div className="p-6">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 bg-red-500/20 rounded-xl flex items-center justify-center">
                    <Trash2 className="w-5 h-5 text-red-500" />
                  </div>
                  <div>
                    <h3 className={`font-bold ${textColor}`}>删除文档</h3>
                    <p className={`text-xs ${subTextColor}`}>此操作不可撤销</p>
                  </div>
                </div>
                <p className={`text-sm ${subTextColor} mb-6`}>
                  确定要删除「{notes.find(n => n.id === showDeleteConfirm)?.title}」吗？
                </p>
                <div className="flex gap-3">
                  <button
                    onClick={() => setShowDeleteConfirm(null)}
                    disabled={isDeleting}
                    className={`flex-1 py-2 rounded-xl font-medium text-sm ${isDark ? 'bg-zinc-700 text-zinc-300 hover:bg-zinc-600' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'} transition-all`}
                  >
                    取消
                  </button>
                  <button
                    onClick={() => handleDeleteDoc(showDeleteConfirm!)}
                    disabled={isDeleting}
                    className="flex-1 py-2 rounded-xl font-medium text-sm bg-red-600 text-white hover:bg-red-500 transition-all flex items-center justify-center gap-2"
                  >
                    {isDeleting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        删除中...
                      </>
                    ) : (
                      '确认删除'
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 新建文档弹窗 - 使用 CSS 动画避免 React DOM 冲突 */}
      {isModalOpen && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm p-4">
          <div 
            className={`rounded-xl shadow-xl border w-full max-w-md overflow-hidden ${
              isDark ? 'bg-zinc-800 border-zinc-700' : 'bg-white border-zinc-200'
            }`}
            style={{ animation: 'modalZoomIn 0.2s ease-out' }}
          >
            <div className={`flex items-center justify-between p-4 border-b ${
              isDark ? 'border-zinc-700' : 'border-zinc-100'
            }`}>
              <h3 className={`font-semibold ${isDark ? 'text-zinc-100' : 'text-zinc-800'}`}>新建文档</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-zinc-400 hover:text-zinc-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateDoc} className="p-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-500 uppercase mb-1">文档名称</label>
                <input
                  autoFocus
                  type="text"
                  value={newDoc.title}
                  onChange={(e) => setNewDoc({ ...newDoc, title: e.target.value })}
                  placeholder="例如：开题报告初稿"
                  className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none text-sm ${
                    isDark ? 'bg-zinc-900 border-zinc-700 text-zinc-100' : 'bg-white border-zinc-200 text-zinc-800'
                  }`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-500 uppercase mb-1">文档类型</label>
                <select
                  value={newDoc.type}
                  onChange={(e) => setNewDoc({ ...newDoc, type: e.target.value as DocType })}
                  className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none text-sm ${
                    isDark ? 'bg-zinc-900 border-zinc-700 text-zinc-100' : 'bg-white border-zinc-200 text-zinc-800'
                  }`}
                >
                  <option value="proposal">开题报告</option>
                  <option value="literature_review">文献综述</option>
                  <option value="translation">文献翻译</option>
                  <option value="thesis_draft">论文初稿</option>
                </select>
              </div>
              {progressData.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-zinc-500 uppercase mb-1">关联进度阶段（可选）</label>
                  <select
                    value={newDoc.progressId || ''}
                    onChange={(e) => setNewDoc({ ...newDoc, progressId: e.target.value ? Number(e.target.value) : null })}
                    className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none text-sm ${
                      isDark ? 'bg-zinc-900 border-zinc-700 text-zinc-100' : 'bg-white border-zinc-200 text-zinc-800'
                    }`}
                  >
                    <option value="">不关联任何阶段</option>
                    {progressData.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} ({p.status === 'completed' ? '已完成' : p.status === 'in_progress' ? '进行中' : '待开始'})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <button
                type="submit"
                disabled={!newDoc.title.trim()}
                className="w-full py-2 bg-emerald-600 text-white rounded-lg font-medium text-sm hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                创建文档
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 编辑器工具栏：提供加粗、标题、列表等功能按钮 */}
      <div className={`flex items-center gap-1 p-2 border-b ${
        isDark ? 'bg-zinc-800 border-zinc-700' : 
        isSepia ? 'bg-[#eee8d5] border-[#d3c6aa]' : 'bg-zinc-50/50 border-zinc-100'
      }`}>
        <button
          onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
          className={`p-2 rounded hover:bg-zinc-200 ${editor.isActive('heading', { level: 1 }) ? 'bg-zinc-200' : ''}`}
          title="标题 1"
        >
          <Heading1 className="w-4 h-4" />
        </button>
        <button
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          className={`p-2 rounded hover:bg-zinc-200 ${editor.isActive('heading', { level: 2 }) ? 'bg-zinc-200' : ''}`}
          title="标题 2"
        >
          <Heading2 className="w-4 h-4" />
        </button>
        <div className="w-px h-4 bg-zinc-300 mx-1" />
        <button
          onClick={() => editor.chain().focus().toggleBold().run()}
          className={`p-2 rounded hover:bg-zinc-200 ${editor.isActive('bold') ? 'bg-zinc-200' : ''}`}
          title="加粗"
        >
          <Bold className="w-4 h-4" />
        </button>
        <button
          onClick={() => editor.chain().focus().toggleItalic().run()}
          className={`p-2 rounded hover:bg-zinc-200 ${editor.isActive('italic') ? 'bg-zinc-200' : ''}`}
          title="斜体"
        >
          <Italic className="w-4 h-4" />
        </button>
        <div className="w-px h-4 bg-zinc-300 mx-1" />
        <button
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          className={`p-2 rounded hover:bg-zinc-200 ${editor.isActive('bulletList') ? 'bg-zinc-200' : ''}`}
          title="无序列表"
        >
          <List className="w-4 h-4" />
        </button>
        <button
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          className={`p-2 rounded hover:bg-zinc-200 ${editor.isActive('orderedList') ? 'bg-zinc-200' : ''}`}
          title="有序列表"
        >
          <ListOrdered className="w-4 h-4" />
        </button>
        <button
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          className={`p-2 rounded hover:bg-zinc-200 ${editor.isActive('blockquote') ? 'bg-zinc-200' : ''}`}
          title="引用"
        >
          <Quote className="w-4 h-4" />
        </button>
        <div className="flex-1" />
        <button
          onClick={() => editor.chain().focus().undo().run()}
          className="p-2 rounded hover:bg-zinc-200"
          title="撤销"
        >
          <Undo className="w-4 h-4" />
        </button>
        <button
          onClick={() => editor.chain().focus().redo().run()}
          className="p-2 rounded hover:bg-zinc-200"
          title="重做"
        >
          <Redo className="w-4 h-4" />
        </button>
        <div className="w-px h-4 bg-zinc-300 mx-1" />
        <button
          onClick={handleExportWord}
          disabled={isExporting || !activeNoteId}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
            isDark 
              ? 'bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600/30' 
              : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
          } disabled:opacity-50 disabled:cursor-not-allowed`}
          title="导出为 Word"
        >
          {isExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
          导出 Word
        </button>
      </div>

      {/* 实际的编辑器内容区域 */}
      <div className="flex-1 overflow-y-auto">
        <EditorContent editor={editor} />
      </div>

      {/* 底部状态栏：显示字数统计和保存状态 */}
      <div className={`p-2 border-t flex justify-between items-center text-[10px] uppercase tracking-wider font-medium ${
        isDark ? 'bg-zinc-800 border-zinc-700 text-zinc-500' : 
        isSepia ? 'bg-[#eee8d5] border-[#d3c6aa] text-[#a69c81]' : 'bg-zinc-50/50 border-zinc-100 text-zinc-500'
      }`}>
        <div>
          {editor.storage?.characterCount?.words?.() || 0} 词 | {editor.storage?.characterCount?.characters?.() || 0} 字符
        </div>
        <div>
          {activeNoteId ? '实时保存中...' : '未选择文档'}
        </div>
      </div>
    </div>
  );
}

import React, { useState, useEffect } from 'react';
import { 
  LayoutDashboard, 
  FileText, 
  Settings, 
  GraduationCap,
  Bell,
  Menu,
  X,
  PlusCircle,
  Calendar as CalendarIcon,
  ChevronDown,
  Camera,
  Loader2,
  Key,
  User as UserIcon,
  LogOut,
  FolderOpen,
  CheckCircle
} from 'lucide-react';
import ChatSidebar from './components/ChatSidebar';
import ThesisEditor from './components/ThesisEditor';
import ProgressDashboard from './components/ProgressDashboard';
import SettingsView from './components/SettingsView';
import CalendarView from './components/CalendarView';
import { AppSettings, DocType, User, Project, DEFAULT_APP_SETTINGS, Progress } from './types';
import { motion, AnimatePresence } from 'motion/react';
import AuthView from './components/AuthView';
import Toast, { ToastType } from './components/Toast';

/**
 * App 主组件：整个前端应用的入口和状态管理中心
 */
export default function App() {
  // --- 状态定义 ---
  const [user, setUser] = useState<User | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState(true);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'editor' | 'settings' | 'calendar'>('dashboard');
  const [calendarInitialText, setCalendarInitialText] = useState<string>('');
  const [activeNoteId, setActiveNoteId] = useState<number | null>(null);
  const [activeDocType, setActiveDocType] = useState<DocType>('thesis_draft');
  const [isChatSidebarCollapsed, setIsChatSidebarCollapsed] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: ToastType } | null>(null);
  const [progressData, setProgressData] = useState<Progress[]>([]);
  const [activeNoteTitle, setActiveNoteTitle] = useState<string>('');
  const [activeProgressTitle, setActiveProgressTitle] = useState<string>('');
  const [documentContent, setDocumentContent] = useState<string>('');
  const [noteRefreshKey, setNoteRefreshKey] = useState(0);

  // 用户设置状态：初始化为默认设置
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  // 个人信息编辑弹窗状态
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [profileForm, setProfileForm] = useState({
    username: '',
    name: '',
    avatar: ''
  });
  const [passwordForm, setPasswordForm] = useState({
    name: '',
    oldPassword: '',
    newPassword: '',
    confirmPassword: ''
  });
  const [isUpdatingProfile, setIsUpdatingProfile] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [activeProfileTab, setActiveProfileTab] = useState<'info' | 'password'>('info');
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const avatarInputRef = React.useRef<HTMLInputElement>(null);

  const showToast = (message: string, type: ToastType = 'info') => {
    setToast({ message, type });
  };

  /**
   * 初始化：检查用户登录状态并加载用户数据
   */
  useEffect(() => {
    fetch('/api/me')
      .then(res => {
        if (res.ok) return res.json();
        throw new Error('未登录');
      })
      .then(data => {
        setUser(data);
        // 登录成功后并行加载用户设置和项目列表
        loadUserSettings();
        fetchProjects();
        showToast(`欢迎回来, ${data.name}!`, 'success');
      })
      .catch(() => setUser(null))
      .finally(() => setIsAuthChecking(false));
  }, []);

  /**
   * 从服务器加载用户设置
   */
  const loadUserSettings = async () => {
    try {
      const res = await fetch('/api/settings');
      if (res.ok) {
        const savedSettings = await res.json();
        console.log('[DEBUG] 加载设置:', savedSettings);
        if (Object.keys(savedSettings).length > 0) {
          // 合并默认设置和保存的设置
          setSettings(prev => {
            const merged = { ...prev, ...savedSettings };
            console.log('[DEBUG] 合并后设置:', Object.keys(merged));
            return merged;
          });
        }
      }
    } catch (err) {
      console.error('加载设置失败:', err);
    } finally {
      setSettingsLoaded(true);
    }
  };

  /**
   * 保存设置到服务器
   */
  const saveSettings = async (newSettings: AppSettings) => {
    console.log('[DEBUG] 保存设置:', Object.keys(newSettings));
    setSettings(newSettings);
    
    // 保存到服务器
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newSettings)
      });
      const data = await res.json();
      console.log('[DEBUG] 保存响应:', data);
    } catch (err) {
      console.error('保存设置失败:', err);
      showToast('设置保存失败，请重试', 'error');
    }
  };

  /**
   * 从服务器获取项目列表
   */
  const fetchProjects = async (selectId?: number) => {
    try {
      const res = await fetch('/api/projects');
      if (res.ok) {
        const data = await res.json();
        if (data.length === 0 && user) {
          const createRes = await fetch('/api/projects', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: '我的第一篇论文' })
          });
          if (createRes.ok) {
            const newProj = await createRes.json();
            setProjects([newProj]);
            setSelectedProjectId(newProj.id);
            showToast('已为您创建默认项目', 'info');
            return;
          }
        }
        setProjects(data);
        if (selectId) {
          setSelectedProjectId(selectId);
        } else if (data.length > 0 && !selectedProjectId) {
          setSelectedProjectId(data[0].id);
        }
      }
    } catch (err) {
      console.error('获取项目列表失败:', err);
      showToast('获取项目列表失败', 'error');
    }
  };

  /**
   * 上传头像
   */
  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // 检查文件类型
    const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      showToast('只支持 JPG、PNG、GIF、WEBP 格式的图片', 'error');
      return;
    }

    // 检查文件大小 (最大 2MB)
    if (file.size > 2 * 1024 * 1024) {
      showToast('图片大小不能超过 2MB', 'error');
      return;
    }

    setIsUploadingAvatar(true);

    try {
      const formData = new FormData();
      formData.append('avatar', file);

      const res = await fetch('/api/user/avatar', {
        method: 'POST',
        body: formData
      });

      const data = await res.json();

      if (res.ok) {
        setProfileForm(prev => ({ ...prev, avatar: data.avatarUrl }));
        setUser(prev => prev ? { ...prev, avatar: data.avatarUrl } : null);
        showToast('头像上传成功', 'success');
      } else {
        showToast(data.error || '上传失败', 'error');
      }
    } catch (err) {
      console.error('上传头像失败:', err);
      showToast('上传失败', 'error');
    } finally {
      setIsUploadingAvatar(false);
      if (avatarInputRef.current) {
        avatarInputRef.current.value = '';
      }
    }
  };

  /**
   * 打开个人信息编辑弹窗
   */
  const openProfileModal = () => {
    if (user) {
      setProfileForm({
        username: user.username || '',
        name: user.name || '',
        avatar: user.avatar || ''
      });
      setPasswordForm({
        name: '',
        oldPassword: '',
        newPassword: '',
        confirmPassword: ''
      });
      setProfileError('');
      setPasswordError('');
      setActiveProfileTab('info');
      setShowProfileModal(true);
    }
  };

  /**
   * 更新用户名
   */
  const handleUpdateProfile = async () => {
    if (!profileForm.username.trim()) {
      setProfileError('用户名不能为空');
      return;
    }

    setIsUpdatingProfile(true);
    setProfileError('');

    try {
      const res = await fetch('/api/user/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: profileForm.username,
          avatar: profileForm.avatar
        })
      });

      const data = await res.json();

      if (res.ok) {
        setUser({ ...user!, username: profileForm.username, avatar: profileForm.avatar });
        showToast('个人信息更新成功', 'success');
      } else {
        setProfileError(data.error || '更新失败');
      }
    } catch (err) {
      setProfileError('网络错误，请稍后重试');
    } finally {
      setIsUpdatingProfile(false);
    }
  };

  /**
   * 修改密码
   */
  const handleChangePassword = async () => {
    if (!passwordForm.name.trim()) {
      setPasswordError('请输入真实姓名');
      return;
    }
    if (!passwordForm.oldPassword) {
      setPasswordError('请输入旧密码');
      return;
    }
    if (!passwordForm.newPassword || passwordForm.newPassword.length < 6) {
      setPasswordError('新密码至少6位');
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setPasswordError('两次输入的密码不一致');
      return;
    }

    setIsChangingPassword(true);
    setPasswordError('');

    try {
      const res = await fetch('/api/user/password', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: passwordForm.name,
          oldPassword: passwordForm.oldPassword,
          newPassword: passwordForm.newPassword
        })
      });

      const data = await res.json();

      if (res.ok) {
        showToast('密码修改成功', 'success');
        setPasswordForm({ ...passwordForm, oldPassword: '', newPassword: '', confirmPassword: '' });
      } else {
        setPasswordError(data.error || '修改失败');
      }
    } catch (err) {
      setPasswordError('网络错误，请稍后重试');
    } finally {
      setIsChangingPassword(false);
    }
  };

  /**
   * 退出登录
   */
  const handleLogout = async () => {
    try {
      await fetch('/api/logout', { method: 'POST' });
      setUser(null);
      setActiveTab('dashboard');
      setProjects([]);
      setSelectedProjectId(null);
      setSettings(DEFAULT_APP_SETTINGS);
      showToast('已成功退出登录', 'success');
    } catch (err) {
      console.error('退出登录失败:', err);
      showToast('退出登录失败', 'error');
    }
  };

  /**
   * 新项目创建成功回调
   */
  const handleProjectCreated = async (newId?: number) => {
    await fetchProjects(newId);
    if (newId) {
      setSelectedProjectId(newId);
      showToast('项目创建成功', 'success');
    }
    setActiveTab('dashboard');
  };

  /**
   * 项目删除后刷新列表
   */
  const handleProjectDeleted = async () => {
    await fetchProjects();
    showToast('项目已删除', 'success');
  };

  // --- 渲染逻辑 ---

  // 加载中状态
  if (isAuthChecking) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-16 h-16 bg-emerald-600 rounded-2xl flex items-center justify-center animate-pulse">
            <GraduationCap className="text-white w-8 h-8" />
          </div>
          <div className="text-zinc-400 text-sm">加载中...</div>
        </div>
      </div>
    );
  }

  // 未登录状态：显示登录注册页面
  if (!user) {
    return <AuthView onAuthSuccess={(userData) => {
      setUser(userData);
      loadUserSettings();
      fetchProjects();
    }} />;
  }

  // 已登录状态：显示主界面
  return (
    <div className={`flex h-screen text-zinc-900 font-sans overflow-hidden transition-colors duration-300 ${
      settings.theme === 'dark' ? 'bg-zinc-950 text-zinc-100' : 
      settings.theme === 'sepia' ? 'bg-[#f4ecd8] text-[#5b4636]' : 'bg-zinc-100'
    }`}>
      {/* 左侧主导航栏 */}
      <aside className="w-16 md:w-20 bg-zinc-900 flex flex-col items-center py-6 gap-8 z-50">
        <div className="w-10 h-10 bg-emerald-600 rounded-xl flex items-center justify-center shadow-lg shadow-emerald-900/20">
          <GraduationCap className="text-white w-6 h-6" />
        </div>
        
        <nav className="flex flex-col gap-4">
          <button 
            onClick={() => setActiveTab('dashboard')}
            className={`p-3 rounded-xl transition-all ${activeTab === 'dashboard' ? 'bg-zinc-800 text-emerald-400' : 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800'}`}
            title="仪表盘"
          >
            <LayoutDashboard className="w-6 h-6" />
          </button>
          <button 
            onClick={() => setActiveTab('editor')}
            className={`p-3 rounded-xl transition-all ${activeTab === 'editor' ? 'bg-zinc-800 text-emerald-400' : 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800'}`}
            title="编辑器"
          >
            <FileText className="w-6 h-6" />
          </button>
          <button 
            onClick={() => setActiveTab('calendar')}
            className={`p-3 rounded-xl transition-all ${activeTab === 'calendar' ? 'bg-zinc-800 text-emerald-400' : 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800'}`}
            title="学术日历"
          >
            <CalendarIcon className="w-6 h-6" />
          </button>
        </nav>

        <div className="mt-auto flex flex-col gap-4">
          <div className="flex flex-col items-center gap-2 mb-4">
            <button 
              onClick={openProfileModal}
              className="relative group"
              title="点击编辑个人信息"
            >
              <div className="w-12 h-12 bg-zinc-800 rounded-xl flex items-center justify-center border border-zinc-700 overflow-hidden group-hover:border-emerald-500/50 transition-all">
                {user.avatar ? (
                  <img src={user.avatar} alt="头像" className="w-full h-full object-cover" />
                ) : (
                  <UserIcon className="w-6 h-6 text-zinc-400" />
                )}
              </div>
              <div className="absolute -bottom-1 -right-1 w-5 h-5 bg-zinc-700 rounded-full flex items-center justify-center border-2 border-zinc-900 group-hover:bg-emerald-500 transition-all">
                <Camera className="w-2.5 h-2.5 text-zinc-400 group-hover:text-white" />
              </div>
            </button>
            <div className="text-center">
              <div className="text-xs font-medium text-zinc-300 truncate max-w-[80px]">{user.username}</div>
              <div className="text-[10px] text-zinc-500">{user.student_id}</div>
            </div>
            <button 
              onClick={handleLogout}
              className="p-2 text-zinc-500 hover:text-red-400 transition-colors"
              title="退出登录"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
          <button 
            onClick={() => setActiveTab('settings')}
            className={`p-3 rounded-xl transition-all ${activeTab === 'settings' ? 'bg-zinc-800 text-emerald-400' : 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800'}`}
            title="设置"
          >
            <Settings className="w-6 h-6" />
          </button>
        </div>
      </aside>

      {/* 中间主内容区域 */}
      <main className={`flex-1 flex flex-col min-w-0 ${
        settings.theme === 'dark' ? 'bg-zinc-900' : 
        settings.theme === 'sepia' ? 'bg-[#fdf6e3]' : 'bg-zinc-50'
      }`}>
        {/* 顶部标题栏 */}
        <header className={`h-16 border-b flex items-center justify-between px-6 shrink-0 ${
          settings.theme === 'dark' ? 'bg-zinc-900 border-zinc-800' : 
          settings.theme === 'sepia' ? 'bg-[#fdf6e3] border-[#eee8d5]' : 'bg-white border-zinc-200'
        }`}>
          <div className="flex items-center gap-6">
            <h1 className="text-lg font-bold tracking-tight">
              {activeTab === 'dashboard' ? '进度管理中心' : 
               activeTab === 'editor' ? '论文写作工作台' : 
               activeTab === 'calendar' ? '学术日历' : '系统设置'}
            </h1>
          </div>

          <div className="flex items-center gap-4">
            <button 
              onClick={() => setIsChatSidebarCollapsed(!isChatSidebarCollapsed)}
              className="p-2 text-zinc-400 hover:text-zinc-600 transition-colors"
              title={isChatSidebarCollapsed ? "展开 AI 侧边栏" : "收起 AI 侧边栏"}
            >
              {isChatSidebarCollapsed ? <Menu className="w-5 h-5" /> : <X className="w-5 h-5" />}
            </button>
          </div>
        </header>

        {/* 页面内容视图 */}
        <div className={`flex-1 overflow-y-auto p-6 ${
          settings.fontSize === 'sm' ? 'text-sm' : 
          settings.fontSize === 'lg' ? 'text-lg' : 'text-base'
        }`}>
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="h-full"
            >
              {activeTab === 'dashboard' ? (
                <ProgressDashboard 
                  projectId={selectedProjectId} 
                  projects={projects} 
                  settings={settings} 
                  onProjectCreated={handleProjectCreated}
                  onSelectProject={setSelectedProjectId}
                  onSettingsUpdate={saveSettings}
                  onProjectDeleted={handleProjectDeleted}
                  onOpenNote={(noteId, docType) => {
                    setActiveNoteId(noteId);
                    setActiveDocType(docType);
                    setActiveTab('editor');
                  }}
                  progressData={progressData}
                  onProgressDataChange={setProgressData}
                  onNoteImported={() => setNoteRefreshKey(k => k + 1)}
                />
              ) : 
               activeTab === 'editor' ? <ThesisEditor 
                 activeNoteId={activeNoteId} 
                 projectId={selectedProjectId}
                 projects={projects}
                 progressData={progressData}
                 refreshKey={noteRefreshKey}
                 onNoteChange={(id, type, title, progressTitle, content) => {
                   setActiveNoteId(id);
                   setActiveDocType(type);
                   if (title) setActiveNoteTitle(title);
                   if (progressTitle) setActiveProgressTitle(progressTitle);
                   if (content !== undefined) setDocumentContent(content);
                 }}
                 onSelectProject={setSelectedProjectId}
                 settings={settings}
               /> : 
               activeTab === 'calendar' ? <CalendarView settings={settings} initialText={calendarInitialText} projectId={selectedProjectId} allProjects={projects} /> :
               <SettingsView settings={settings} onSave={saveSettings} />}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>

      {/* 右侧 AI 聊天侧边栏 */}
      {activeTab !== 'calendar' && (
        <ChatSidebar 
          settings={settings} 
          activeNoteId={activeNoteId} 
          activeDocType={activeDocType} 
          projectId={selectedProjectId}
          activeNoteTitle={activeNoteTitle}
          activeProgressTitle={activeProgressTitle}
          documentContent={documentContent}
          isCollapsed={isChatSidebarCollapsed}
          onToggleCollapse={() => setIsChatSidebarCollapsed(!isChatSidebarCollapsed)}
          onNavigateToCalendar={(text) => {
            setCalendarInitialText(text || '');
            setActiveTab('calendar');
          }}
          characterType="project_companion"
          userAvatar={user?.avatar}
        />
      )}

      {/* 个人信息编辑弹窗 */}
      <AnimatePresence>
        {showProfileModal && user && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowProfileModal(false)}
              className={`absolute inset-0 backdrop-blur-md ${
                settings.theme === 'dark' ? 'bg-black/80' : 
                settings.theme === 'sepia' ? 'bg-[#3d3528]/80' : 'bg-black/50'
              }`}
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className={`relative w-full max-w-md rounded-[2rem] p-6 shadow-2xl border ${
                settings.theme === 'dark' ? 'bg-zinc-900 border-zinc-800' : 
                settings.theme === 'sepia' ? 'bg-[#fdf6e3] border-[#d3c6aa]' : 'bg-white border-zinc-200'
              }`}
            >
              <div className="flex items-center justify-between mb-6">
                <h3 className={`text-lg font-bold ${
                  settings.theme === 'dark' ? 'text-white' : 
                  settings.theme === 'sepia' ? 'text-[#5b4636]' : 'text-zinc-900'
                }`}>个人信息</h3>
                <button
                  onClick={() => setShowProfileModal(false)}
                  className={`p-2 transition-colors ${
                    settings.theme === 'dark' ? 'text-zinc-500 hover:text-zinc-300' : 
                    settings.theme === 'sepia' ? 'text-[#857a6b] hover:text-[#5b4636]' : 'text-zinc-400 hover:text-zinc-600'
                  }`}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* 标签切换 */}
              <div className="flex gap-2 mb-6">
                <button
                  onClick={() => setActiveProfileTab('info')}
                  className={`flex-1 py-2 px-4 rounded-xl text-sm font-medium transition-all ${
                    activeProfileTab === 'info'
                      ? 'bg-emerald-500/20 text-emerald-600 border border-emerald-500/30'
                      : settings.theme === 'dark' 
                        ? 'bg-zinc-800 text-zinc-400 hover:text-zinc-300' 
                        : settings.theme === 'sepia'
                          ? 'bg-[#eee8d5] text-[#857a6b] hover:text-[#5b4636]'
                          : 'bg-zinc-100 text-zinc-500 hover:text-zinc-700'
                  }`}
                >
                  基本信息
                </button>
                <button
                  onClick={() => setActiveProfileTab('password')}
                  className={`flex-1 py-2 px-4 rounded-xl text-sm font-medium transition-all ${
                    activeProfileTab === 'password'
                      ? 'bg-emerald-500/20 text-emerald-600 border border-emerald-500/30'
                      : settings.theme === 'dark' 
                        ? 'bg-zinc-800 text-zinc-400 hover:text-zinc-300' 
                        : settings.theme === 'sepia'
                          ? 'bg-[#eee8d5] text-[#857a6b] hover:text-[#5b4636]'
                          : 'bg-zinc-100 text-zinc-500 hover:text-zinc-700'
                  }`}
                >
                  修改密码
                </button>
              </div>

              {activeProfileTab === 'info' ? (
                <div className="space-y-4">
                  {/* 头像 */}
                  <div className="flex flex-col items-center gap-3 mb-6">
                    <div className="relative group">
                      <div className={`w-24 h-24 rounded-2xl flex items-center justify-center border overflow-hidden ${
                        settings.theme === 'dark' ? 'bg-zinc-800 border-zinc-700' : 
                        settings.theme === 'sepia' ? 'bg-[#eee8d5] border-[#d3c6aa]' : 'bg-zinc-100 border-zinc-200'
                      }`}>
                        {profileForm.avatar ? (
                          <img src={profileForm.avatar} alt="头像" className="w-full h-full object-cover" />
                        ) : (
                          <UserIcon className={`w-12 h-12 ${
                            settings.theme === 'dark' ? 'text-zinc-500' : 
                            settings.theme === 'sepia' ? 'text-[#857a6b]' : 'text-zinc-400'
                          }`} />
                        )}
                      </div>
                      <label className={`absolute inset-0 flex items-center justify-center bg-black/50 rounded-2xl opacity-0 group-hover:opacity-100 transition-all cursor-pointer ${
                        isUploadingAvatar ? 'pointer-events-none' : ''
                      }`}>
                        {isUploadingAvatar ? (
                          <Loader2 className="w-6 h-6 text-white animate-spin" />
                        ) : (
                          <Camera className="w-6 h-6 text-white" />
                        )}
                        <input
                          ref={avatarInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/gif,image/webp"
                          onChange={handleAvatarUpload}
                          className="hidden"
                          disabled={isUploadingAvatar}
                        />
                      </label>
                    </div>
                    <p className={`text-[10px] ${
                      settings.theme === 'dark' ? 'text-zinc-500' : 
                      settings.theme === 'sepia' ? 'text-[#857a6b]' : 'text-zinc-500'
                    }`}>点击头像更换图片（支持 JPG、PNG、GIF、WEBP，最大 2MB）</p>
                  </div>

                  {/* 学号（只读） */}
                  <div>
                    <label className={`text-[10px] uppercase ${
                      settings.theme === 'dark' ? 'text-zinc-500' : 
                      settings.theme === 'sepia' ? 'text-[#857a6b]' : 'text-zinc-500'
                    }`}>学号</label>
                    <div className={`w-full border rounded-xl p-3 text-sm mt-1 ${
                      settings.theme === 'dark' ? 'bg-zinc-800/50 border-zinc-700 text-zinc-400' : 
                      settings.theme === 'sepia' ? 'bg-[#eee8d5]/50 border-[#d3c6aa] text-[#857a6b]' : 'bg-zinc-50 border-zinc-200 text-zinc-500'
                    }`}>
                      {user.student_id}
                    </div>
                  </div>

                  {/* 用户名 */}
                  <div>
                    <label className={`text-[10px] uppercase ${
                      settings.theme === 'dark' ? 'text-zinc-500' : 
                      settings.theme === 'sepia' ? 'text-[#857a6b]' : 'text-zinc-500'
                    }`}>用户名</label>
                    <input
                      type="text"
                      value={profileForm.username}
                      onChange={(e) => setProfileForm({ ...profileForm, username: e.target.value })}
                      className={`w-full border rounded-xl p-3 text-sm outline-none focus:border-emerald-500 transition-all mt-1 ${
                        settings.theme === 'dark' ? 'bg-zinc-800 border-zinc-700 text-white' : 
                        settings.theme === 'sepia' ? 'bg-[#eee8d5] border-[#d3c6aa] text-[#5b4636]' : 'bg-zinc-50 border-zinc-200 text-zinc-900'
                      }`}
                      placeholder="请输入用户名"
                    />
                  </div>

                  {profileError && (
                    <div className="text-red-500 text-xs text-center">{profileError}</div>
                  )}

                  <button
                    onClick={handleUpdateProfile}
                    disabled={isUpdatingProfile}
                    className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-medium transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {isUpdatingProfile ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        保存中...
                      </>
                    ) : (
                      <>
                        <CheckCircle className="w-4 h-4" />
                        保存更改
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className={`p-3 border rounded-xl ${
                    settings.theme === 'dark' ? 'bg-amber-500/10 border-amber-500/20' : 
                    settings.theme === 'sepia' ? 'bg-[#f4e8c8] border-[#d3c6aa]' : 'bg-amber-50 border-amber-200'
                  }`}>
                    <p className={`text-xs ${
                      settings.theme === 'dark' ? 'text-amber-400' : 
                      settings.theme === 'sepia' ? 'text-[#8b7355]' : 'text-amber-600'
                    }`}>修改密码需要验证姓名和旧密码</p>
                  </div>

                  <div>
                    <label className={`text-[10px] uppercase ${
                      settings.theme === 'dark' ? 'text-zinc-500' : 
                      settings.theme === 'sepia' ? 'text-[#857a6b]' : 'text-zinc-500'
                    }`}>姓名验证</label>
                    <input
                      type="text"
                      value={passwordForm.name}
                      onChange={(e) => setPasswordForm({ ...passwordForm, name: e.target.value })}
                      className={`w-full border rounded-xl p-3 text-sm outline-none focus:border-emerald-500 transition-all mt-1 ${
                        settings.theme === 'dark' ? 'bg-zinc-800 border-zinc-700 text-white' : 
                        settings.theme === 'sepia' ? 'bg-[#eee8d5] border-[#d3c6aa] text-[#5b4636]' : 'bg-zinc-50 border-zinc-200 text-zinc-900'
                      }`}
                      placeholder="请输入姓名以验证身份"
                    />
                  </div>

                  <div>
                    <label className={`text-[10px] uppercase ${
                      settings.theme === 'dark' ? 'text-zinc-500' : 
                      settings.theme === 'sepia' ? 'text-[#857a6b]' : 'text-zinc-500'
                    }`}>旧密码</label>
                    <input
                      type="password"
                      value={passwordForm.oldPassword}
                      onChange={(e) => setPasswordForm({ ...passwordForm, oldPassword: e.target.value })}
                      className={`w-full border rounded-xl p-3 text-sm outline-none focus:border-emerald-500 transition-all mt-1 ${
                        settings.theme === 'dark' ? 'bg-zinc-800 border-zinc-700 text-white' : 
                        settings.theme === 'sepia' ? 'bg-[#eee8d5] border-[#d3c6aa] text-[#5b4636]' : 'bg-zinc-50 border-zinc-200 text-zinc-900'
                      }`}
                      placeholder="请输入旧密码"
                    />
                  </div>

                  <div>
                    <label className={`text-[10px] uppercase ${
                      settings.theme === 'dark' ? 'text-zinc-500' : 
                      settings.theme === 'sepia' ? 'text-[#857a6b]' : 'text-zinc-500'
                    }`}>新密码</label>
                    <input
                      type="password"
                      value={passwordForm.newPassword}
                      onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
                      className={`w-full border rounded-xl p-3 text-sm outline-none focus:border-emerald-500 transition-all mt-1 ${
                        settings.theme === 'dark' ? 'bg-zinc-800 border-zinc-700 text-white' : 
                        settings.theme === 'sepia' ? 'bg-[#eee8d5] border-[#d3c6aa] text-[#5b4636]' : 'bg-zinc-50 border-zinc-200 text-zinc-900'
                      }`}
                      placeholder="请输入新密码（至少6位）"
                    />
                  </div>

                  <div>
                    <label className={`text-[10px] uppercase ${
                      settings.theme === 'dark' ? 'text-zinc-500' : 
                      settings.theme === 'sepia' ? 'text-[#857a6b]' : 'text-zinc-500'
                    }`}>确认新密码</label>
                    <input
                      type="password"
                      value={passwordForm.confirmPassword}
                      onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
                      className={`w-full border rounded-xl p-3 text-sm outline-none focus:border-emerald-500 transition-all mt-1 ${
                        settings.theme === 'dark' ? 'bg-zinc-800 border-zinc-700 text-white' : 
                        settings.theme === 'sepia' ? 'bg-[#eee8d5] border-[#d3c6aa] text-[#5b4636]' : 'bg-zinc-50 border-zinc-200 text-zinc-900'
                      }`}
                      placeholder="请再次输入新密码"
                    />
                  </div>

                  {passwordError && (
                    <div className="text-red-500 text-xs text-center">{passwordError}</div>
                  )}

                  <button
                    onClick={handleChangePassword}
                    disabled={isChangingPassword}
                    className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-medium transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {isChangingPassword ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        修改中...
                      </>
                    ) : (
                      <>
                        <Key className="w-4 h-4" />
                        修改密码
                      </>
                    )}
                  </button>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <Toast 
            message={toast.message} 
            type={toast.type} 
            onClose={() => setToast(null)} 
          />
        )}
      </AnimatePresence>
    </div>
  );
}

import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  PieChart, Pie, Cell, LineChart, Line
} from 'recharts';

const COLORS = ['#667eea', '#764ba2', '#f093fb', '#f5576c', '#4facfe', '#00f2fe'];

function App() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [data, setData] = useState(null);
  const [activeTab, setActiveTab] = useState('overview');
  
  // 登录相关状态
  const [sessions, setSessions] = useState([]);
  const [selectedSession, setSelectedSession] = useState('');
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [loginUrl, setLoginUrl] = useState('');
  const [creatingSession, setCreatingSession] = useState(false);
  const [currentSession, setCurrentSession] = useState(null);
  const [waitingForLogin, setWaitingForLogin] = useState(false);

  // 加载所有会话
  const loadSessions = async () => {
    try {
      const response = await axios.get('/api/auth/sessions');
      setSessions(response.data.sessions);
    } catch (err) {
      console.error('Failed to load sessions:', err);
    }
  };

  useEffect(() => {
    loadSessions();
    const interval = setInterval(loadSessions, 10000); // 每10秒刷新
    return () => clearInterval(interval);
  }, []);

  const handleCrawl = async () => {
    if (!url.trim()) {
      setError('请输入有效的URL');
      return;
    }

    setLoading(true);
    setError(null);
    setData(null);

    try {
      const payload = { url };
      // 如果选择了会话，使用认证爬取
      if (selectedSession) {
        payload.sessionId = selectedSession;
        payload.useAuth = true;
      }
      
      const response = await axios.post('/api/crawl', payload);
      setData(response.data);
    } catch (err) {
      setError(err.response?.data?.message || err.message || '爬取失败');
    } finally {
      setLoading(false);
    }
  };

  // 创建登录会话
  const handleCreateSession = async () => {
    if (!loginUrl.trim()) {
      setError('请输入登录页面URL');
      return;
    }

    setCreatingSession(true);
    setError(null);

    try {
      const response = await axios.post('/api/auth/session', { url: loginUrl });
      setCurrentSession(response.data);
      setWaitingForLogin(true);
      loadSessions();
    } catch (err) {
      setError(err.response?.data?.message || err.message || '创建会话失败');
    } finally {
      setCreatingSession(false);
    }
  };

  // 确认登录完成
  const handleConfirmLogin = async () => {
    if (!currentSession?.sessionId) return;

    setLoading(true);
    try {
      await axios.post(`/api/auth/session/${currentSession.sessionId}/confirm`);
      setWaitingForLogin(false);
      setShowLoginModal(false);
      setCurrentSession(null);
      setLoginUrl('');
      loadSessions();
      alert('登录状态已保存！现在可以使用此会话爬取需要登录的页面。');
    } catch (err) {
      setError(err.response?.data?.message || err.message || '确认登录失败');
    } finally {
      setLoading(false);
    }
  };

  // 删除会话
  const handleDeleteSession = async (sessionId) => {
    try {
      await axios.delete(`/api/auth/session/${sessionId}`);
      if (selectedSession === sessionId) {
        setSelectedSession('');
      }
      loadSessions();
    } catch (err) {
      setError('删除会话失败');
    }
  };

  const renderOverview = () => {
    if (!data) return null;

    const stats = data.statistics;
    const headingData = Object.entries(stats.headings).map(([key, value]) => ({
      name: key.toUpperCase(),
      count: value
    }));

    const tagData = [
      { name: '链接', count: stats.links },
      { name: '图片', count: stats.images },
      { name: '脚本', count: stats.scripts },
      { name: '样式表', count: stats.stylesheets },
      { name: '段落', count: stats.paragraphs },
      { name: '表格', count: stats.tables }
    ];

    return (
      <div>
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-value">{stats.totalTags.toLocaleString()}</div>
            <div className="stat-label">总标签数</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{stats.links.toLocaleString()}</div>
            <div className="stat-label">链接数</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{stats.images.toLocaleString()}</div>
            <div className="stat-label">图片数</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{stats.textAnalysis?.wordCount.toLocaleString() || 0}</div>
            <div className="stat-label">总词数</div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))', gap: '20px' }}>
          <div className="card">
            <div className="card-title">页面信息</div>
            <table className="data-table">
              <tbody>
                <tr>
                  <td><strong>标题</strong></td>
                  <td>{data.title || 'N/A'}</td>
                </tr>
                <tr>
                  <td><strong>URL</strong></td>
                  <td style={{ wordBreak: 'break-all' }}>{data.url}</td>
                </tr>
                <tr>
                  <td><strong>描述</strong></td>
                  <td>{data.description || 'N/A'}</td>
                </tr>
                <tr>
                  <td><strong>关键词</strong></td>
                  <td>{data.keywords || 'N/A'}</td>
                </tr>
                <tr>
                  <td><strong>爬取时间</strong></td>
                  <td>{new Date(data.timestamp).toLocaleString()}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="card">
            <div className="card-title">文本分析</div>
            <table className="data-table">
              <tbody>
                <tr>
                  <td><strong>总字符数</strong></td>
                  <td>{stats.textAnalysis?.charCount.toLocaleString() || 0}</td>
                </tr>
                <tr>
                  <td><strong>总词数</strong></td>
                  <td>{stats.textAnalysis?.wordCount.toLocaleString() || 0}</td>
                </tr>
                <tr>
                  <td><strong>平均每段词数</strong></td>
                  <td>{stats.textAnalysis?.avgWordsPerParagraph || 0}</td>
                </tr>
                <tr>
                  <td><strong>段落数</strong></td>
                  <td>{stats.paragraphs.toLocaleString()}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-title">标签分布</div>
          <div className="chart-container">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={tagData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="count" fill="#667eea" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-title">标题层级分布</div>
          <div className="chart-container">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={headingData}
                  cx="50%"
                  cy="50%"
                  labelLine={false}
                  label={({ name, count }) => `${name}: ${count}`}
                  outerRadius={100}
                  fill="#8884d8"
                  dataKey="count"
                >
                  {headingData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    );
  };

  const renderLinks = () => {
    if (!data?.extracted?.links) return null;
    const { links } = data.extracted;
    const externalLinks = links.filter(l => l.isExternal);
    const internalLinks = links.filter(l => !l.isExternal);

    return (
      <div>
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-value">{links.length}</div>
            <div className="stat-label">总链接数</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{externalLinks.length}</div>
            <div className="stat-label">外部链接</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{internalLinks.length}</div>
            <div className="stat-label">内部链接</div>
          </div>
        </div>

        <div className="card">
          <div className="card-title">链接列表 (显示前100个)</div>
          <div className="content-section">
            {links.map((link, index) => (
              <div key={index} className="link-item">
                <span className="link-external">{link.isExternal ? '🔗' : '🔗'}</span>
                <a href={link.href} target="_blank" rel="noopener noreferrer" style={{ color: '#667eea' }}>
                  {link.text || link.href}
                </a>
                {link.isExternal && <span style={{ fontSize: '0.8rem', color: '#999' }}>(外部)</span>}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const renderImages = () => {
    if (!data?.extracted?.images) return null;
    const { images } = data.extracted;

    return (
      <div>
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-value">{images.length}</div>
            <div className="stat-label">图片总数</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{images.filter(img => img.alt).length}</div>
            <div className="stat-label">有Alt文本</div>
          </div>
        </div>

        <div className="card">
          <div className="card-title">图片列表 (显示前50个)</div>
          <div className="image-grid">
            {images.map((img, index) => (
              <div key={index} className="image-item">
                <img 
                  src={img.src} 
                  alt={img.alt}
                  onError={(e) => {
                    e.target.src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="150" height="120"><rect fill="%23ddd" width="150" height="120"/><text fill="%23999" x="50%" y="50%" text-anchor="middle">No Image</text></svg>';
                  }}
                />
                <p title={img.alt}>{img.alt || '无描述'}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const renderHeadings = () => {
    if (!data?.extracted?.headings) return null;
    const { headings } = data.extracted;

    return (
      <div>
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-value">{headings.length}</div>
            <div className="stat-label">标题总数</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{headings.filter(h => h.level === 'h1').length}</div>
            <div className="stat-label">H1标题</div>
          </div>
        </div>

        <div className="card">
          <div className="card-title">标题结构</div>
          <div className="content-section">
            {headings.map((heading, index) => (
              <div key={index} className="heading-item">
                <span className={`heading-tag heading-${heading.level}`}>
                  {heading.level.toUpperCase()}
                </span>
                <span>{heading.text}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const renderParagraphs = () => {
    if (!data?.extracted?.paragraphs) return null;
    const { paragraphs } = data.extracted;

    return (
      <div>
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-value">{paragraphs.length}</div>
            <div className="stat-label">段落数</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{Math.round(paragraphs.reduce((a, b) => a + b.length, 0) / paragraphs.length)}</div>
            <div className="stat-label">平均长度</div>
          </div>
        </div>

        <div className="card">
          <div className="card-title">段落内容 (显示前30个)</div>
          <div className="content-section">
            {paragraphs.map((para, index) => (
              <div key={index} className="paragraph-item">
                {para}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const renderWordAnalysis = () => {
    if (!data?.statistics?.topWords) return null;
    const { topWords } = data.statistics;

    const chartData = topWords.slice(0, 15).map(item => ({
      word: item.word,
      count: item.count
    }));

    return (
      <div>
        <div className="card">
          <div className="card-title">词频统计 (Top 20)</div>
          <div className="word-cloud">
            {topWords.map((item, index) => (
              <span key={index} className="word-tag">
                {item.word}
                <span className="word-count">{item.count}</span>
              </span>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="card-title">词频分布图</div>
          <div className="chart-container">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis type="number" />
                <YAxis dataKey="word" type="category" width={100} />
                <Tooltip />
                <Bar dataKey="count" fill="#764ba2" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    );
  };

  const renderTables = () => {
    if (!data?.extracted?.tables) return null;
    const { tables } = data.extracted;

    if (tables.length === 0) {
      return (
        <div className="empty-state">
          <div className="empty-state-icon">📊</div>
          <p>该页面没有找到表格数据</p>
        </div>
      );
    }

    return (
      <div>
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-value">{tables.length}</div>
            <div className="stat-label">表格数</div>
          </div>
        </div>

        {tables.map((table, tableIndex) => (
          <div key={tableIndex} className="card">
            <div className="card-title">表格 #{tableIndex + 1}</div>
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <tbody>
                  {table.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      {row.map((cell, cellIndex) => (
                        <td key={cellIndex}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    );
  };

  const renderRawData = () => {
    if (!data) return null;

    return (
      <div className="card">
        <div className="card-title">原始数据 (JSON)</div>
        <pre className="raw-data">{JSON.stringify(data, null, 2)}</pre>
      </div>
    );
  };

  const tabs = [
    { id: 'overview', label: '概览' },
    { id: 'links', label: '链接' },
    { id: 'images', label: '图片' },
    { id: 'headings', label: '标题' },
    { id: 'paragraphs', label: '段落' },
    { id: 'words', label: '词频' },
    { id: 'tables', label: '表格' },
    { id: 'raw', label: '原始数据' }
  ];

  return (
    <div className="container">
      <div className="header">
        <h1>🕷️ Web Crawler</h1>
        <p>跨域网页爬虫数据分析工具 - 支持登录认证</p>
      </div>

      {/* 会话管理卡片 */}
      <div className="card">
        <div className="card-title">🔐 登录会话管理</div>
        <div style={{ marginBottom: '16px' }}>
          <button 
            className="btn btn-primary" 
            onClick={() => setShowLoginModal(true)}
            style={{ marginRight: '10px' }}
          >
            创建新登录会话
          </button>
          <span style={{ color: '#666', fontSize: '0.9rem' }}>
            已保存会话: {sessions.filter(s => s.isLoggedIn).length} 个
          </span>
        </div>

        {sessions.filter(s => s.isLoggedIn).length > 0 && (
          <div style={{ marginTop: '12px' }}>
            <label style={{ display: 'block', marginBottom: '8px', fontWeight: 500 }}>
              选择登录会话（用于爬取需要登录的页面）:
            </label>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <select 
                value={selectedSession} 
                onChange={(e) => setSelectedSession(e.target.value)}
                style={{
                  flex: 1,
                  padding: '10px',
                  borderRadius: '8px',
                  border: '2px solid #e0e0e0',
                  fontSize: '0.95rem'
                }}
              >
                <option value="">不使用登录会话</option>
                {sessions.filter(s => s.isLoggedIn).map(session => (
                  <option key={session.sessionId} value={session.sessionId}>
                    {new URL(session.url).hostname} - {new Date(session.loggedInAt).toLocaleString()}
                  </option>
                ))}
              </select>
              {selectedSession && (
                <button 
                  className="btn btn-secondary"
                  onClick={() => handleDeleteSession(selectedSession)}
                >
                  删除
                </button>
              )}
            </div>
            {selectedSession && (
              <div style={{ marginTop: '8px', color: '#667eea', fontSize: '0.85rem' }}>
                ✅ 已选择会话，爬取时将使用登录状态
              </div>
            )}
          </div>
        )}
      </div>

      {/* 登录模态框 */}
      {showLoginModal && (
        <div style={{
          position: 'fixed',
          top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000
        }}>
          <div style={{
            background: 'white',
            borderRadius: '12px',
            padding: '24px',
            maxWidth: '500px',
            width: '90%',
            maxHeight: '80vh',
            overflow: 'auto'
          }}>
            <h3 style={{ marginBottom: '16px' }}>创建登录会话</h3>
            
            {!waitingForLogin ? (
              <>
                <p style={{ color: '#666', marginBottom: '16px', lineHeight: 1.6 }}>
                  1. 输入目标网站的登录页面URL<br/>
                  2. 点击"打开登录页面"<br/>
                  3. 在弹出的浏览器窗口中完成登录<br/>
                  4. 返回此页面点击"确认已登录"
                </p>
                <div className="input-group" style={{ flexDirection: 'column' }}>
                  <input
                    type="text"
                    className="input-field"
                    placeholder="https://example.com/login"
                    value={loginUrl}
                    onChange={(e) => setLoginUrl(e.target.value)}
                  />
                </div>
                <div style={{ display: 'flex', gap: '10px', marginTop: '16px' }}>
                  <button 
                    className="btn btn-primary" 
                    onClick={handleCreateSession}
                    disabled={creatingSession}
                    style={{ flex: 1 }}
                  >
                    {creatingSession ? '创建中...' : '打开登录页面'}
                  </button>
                  <button 
                    className="btn btn-secondary" 
                    onClick={() => {
                      setShowLoginModal(false);
                      setLoginUrl('');
                      setCurrentSession(null);
                    }}
                  >
                    取消
                  </button>
                </div>
              </>
            ) : (
              <>
                <div style={{ textAlign: 'center', padding: '20px' }}>
                  <div className="spinner" style={{ marginBottom: '16px' }}></div>
                  <p style={{ fontSize: '1.1rem', marginBottom: '12px' }}>
                    请在打开的浏览器窗口中完成登录
                  </p>
                  <p style={{ color: '#666', fontSize: '0.9rem' }}>
                    登录页面: {loginUrl}
                  </p>
                </div>
                <div style={{ display: 'flex', gap: '10px', marginTop: '16px' }}>
                  <button 
                    className="btn btn-primary" 
                    onClick={handleConfirmLogin}
                    disabled={loading}
                    style={{ flex: 1 }}
                  >
                    {loading ? '保存中...' : '✅ 确认已登录'}
                  </button>
                  <button 
                    className="btn btn-secondary" 
                    onClick={() => {
                      setWaitingForLogin(false);
                      setCurrentSession(null);
                    }}
                  >
                    返回
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-title">输入目标网址</div>
        <div className="input-group">
          <input
            type="text"
            className="input-field"
            placeholder="https://example.com"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyPress={(e) => e.key === 'Enter' && handleCrawl()}
          />
          <button 
            className="btn btn-primary" 
            onClick={handleCrawl}
            disabled={loading}
          >
            {loading ? '爬取中...' : selectedSession ? '使用登录状态爬取' : '开始爬取'}
          </button>
        </div>
        
        {error && (
          <div className="error-message">
            <strong>错误:</strong> {error}
          </div>
        )}

        {loading && (
          <div className="loading">
            <div className="spinner"></div>
            <p>正在爬取网页数据，请稍候...</p>
          </div>
        )}
      </div>

      {data && (
        <>
          <div className="tabs">
            {tabs.map(tab => (
              <button
                key={tab.id}
                className={`tab ${activeTab === tab.id ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === 'overview' && renderOverview()}
          {activeTab === 'links' && renderLinks()}
          {activeTab === 'images' && renderImages()}
          {activeTab === 'headings' && renderHeadings()}
          {activeTab === 'paragraphs' && renderParagraphs()}
          {activeTab === 'words' && renderWordAnalysis()}
          {activeTab === 'tables' && renderTables()}
          {activeTab === 'raw' && renderRawData()}
        </>
      )}

      {!data && !loading && (
        <div className="empty-state">
          <div className="empty-state-icon">🌐</div>
          <h3>准备开始</h3>
          <p>输入网址并点击"开始爬取"来分析网页数据</p>
        </div>
      )}
    </div>
  );
}

export default App;

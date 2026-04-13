import express from 'express';
import cors from 'cors';
import axios from 'axios';
import * as cheerio from 'cheerio';
import browserManager from './browser-manager.js';

const app = express();
const PORT = 3001;

app.use(cors());
app.use(express.json());

// ==================== 登录管理 API ====================

// 创建登录会话 - 打开浏览器让用户登录
app.post('/api/auth/session', async (req, res) => {
  try {
    const { url } = req.body;
    
    if (!url) {
      return res.status(400).json({ error: 'URL is required' });
    }

    console.log(`Creating auth session for: ${url}`);
    const result = await browserManager.createSession(url);
    res.json(result);
  } catch (error) {
    console.error('Create session error:', error.message);
    res.status(500).json({
      error: 'Failed to create session',
      message: error.message
    });
  }
});

// 获取会话状态
app.get('/api/auth/session/:sessionId', async (req, res) => {
  try {
    const { sessionId } = req.params;
    const status = await browserManager.getSessionStatus(sessionId);
    
    if (!status) {
      return res.status(404).json({ error: 'Session not found or expired' });
    }
    
    res.json(status);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 确认登录完成
app.post('/api/auth/session/:sessionId/confirm', async (req, res) => {
  try {
    const { sessionId } = req.params;
    const result = await browserManager.confirmLogin(sessionId);
    res.json(result);
  } catch (error) {
    console.error('Confirm login error:', error.message);
    res.status(500).json({
      error: 'Failed to confirm login',
      message: error.message
    });
  }
});

// 获取所有会话
app.get('/api/auth/sessions', (req, res) => {
  const sessions = browserManager.getAllSessions();
  res.json({ sessions });
});

// 删除会话
app.delete('/api/auth/session/:sessionId', async (req, res) => {
  try {
    const { sessionId } = req.params;
    const deleted = await browserManager.deleteSession(sessionId);
    
    if (deleted) {
      res.json({ message: 'Session deleted successfully' });
    } else {
      res.status(404).json({ error: 'Session not found' });
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==================== 爬虫 API ====================

// 解析HTML内容的辅助函数
function parseHTML(html, url, selectors = {}) {
  const $ = cheerio.load(html);

  // 提取基础信息
  const result = {
    url,
    title: $('title').text().trim(),
    description: $('meta[name="description"]').attr('content') || '',
    keywords: $('meta[name="keywords"]').attr('content') || '',
    timestamp: new Date().toISOString(),
    statistics: {},
    extracted: {}
  };

  // 统计标签数量
  result.statistics = {
    totalTags: $('*').length,
    links: $('a').length,
    images: $('img').length,
    scripts: $('script').length,
    stylesheets: $('link[rel="stylesheet"]').length,
    headings: {
      h1: $('h1').length,
      h2: $('h2').length,
      h3: $('h3').length,
      h4: $('h4').length,
      h5: $('h5').length,
      h6: $('h6').length
    },
    paragraphs: $('p').length,
    divs: $('div').length,
    spans: $('span').length,
    tables: $('table').length,
    forms: $('form').length,
    inputs: $('input').length,
    buttons: $('button').length
  };

  // 提取所有链接
  const links = [];
  $('a').each((i, el) => {
    const href = $(el).attr('href');
    const text = $(el).text().trim();
    if (href && !href.startsWith('#') && !href.startsWith('javascript:')) {
      links.push({
        href,
        text: text.substring(0, 100),
        isExternal: href.startsWith('http') && !href.includes(new URL(url).hostname)
      });
    }
  });
  result.extracted.links = links.slice(0, 100);

  // 提取所有图片
  const images = [];
  $('img').each((i, el) => {
    const src = $(el).attr('src');
    const alt = $(el).attr('alt') || '';
    if (src) {
      images.push({
        src: src.startsWith('http') ? src : new URL(src, url).href,
        alt: alt.substring(0, 100)
      });
    }
  });
  result.extracted.images = images.slice(0, 50);

  // 提取所有标题
  const headings = [];
  $('h1, h2, h3, h4, h5, h6').each((i, el) => {
    headings.push({
      level: el.tagName.toLowerCase(),
      text: $(el).text().trim().substring(0, 200)
    });
  });
  result.extracted.headings = headings;

  // 提取段落文本
  const paragraphs = [];
  $('p').each((i, el) => {
    const text = $(el).text().trim();
    if (text.length > 20) {
      paragraphs.push(text.substring(0, 300));
    }
  });
  result.extracted.paragraphs = paragraphs.slice(0, 30);

  // 提取表格数据
  const tables = [];
  $('table').each((i, table) => {
    const tableData = [];
    $(table).find('tr').each((j, row) => {
      const rowData = [];
      $(row).find('td, th').each((k, cell) => {
        rowData.push($(cell).text().trim());
      });
      if (rowData.length > 0) {
        tableData.push(rowData);
      }
    });
    if (tableData.length > 0) {
      tables.push(tableData);
    }
  });
  result.extracted.tables = tables.slice(0, 5);

  // 自定义选择器提取
  if (selectors && Object.keys(selectors).length > 0) {
    result.extracted.custom = {};
    for (const [key, selector] of Object.entries(selectors)) {
      const elements = [];
      $(selector).each((i, el) => {
        elements.push({
          text: $(el).text().trim().substring(0, 500),
          html: $(el).html().substring(0, 500)
        });
      });
      result.extracted.custom[key] = elements;
    }
  }

  // 文本分析
  const allText = $('body').text();
  const wordCount = allText.split(/\s+/).filter(w => w.length > 0).length;
  const charCount = allText.length;
  
  result.statistics.textAnalysis = {
    wordCount,
    charCount,
    avgWordsPerParagraph: paragraphs.length > 0 ? Math.round(wordCount / paragraphs.length) : 0
  };

  // 分析最常用的词
  const wordFreq = {};
  allText.toLowerCase()
    .replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 2)
    .forEach(word => {
      wordFreq[word] = (wordFreq[word] || 0) + 1;
    });
  
  result.statistics.topWords = Object.entries(wordFreq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([word, count]) => ({ word, count }));

  return result;
}

// 爬虫API - 支持使用会话（登录状态）
app.post('/api/crawl', async (req, res) => {
  try {
    const { url, selectors = {}, sessionId, useAuth = false } = req.body;
    
    if (!url) {
      return res.status(400).json({ error: 'URL is required' });
    }

    console.log(`Crawling: ${url}${sessionId ? ' with session: ' + sessionId : ''}`);

    let html;
    let pageTitle;
    let finalUrl;

    // 如果使用认证会话
    if (useAuth && sessionId) {
      try {
        const crawlResult = await browserManager.crawlWithSession(sessionId, url, selectors);
        html = crawlResult.html;
        pageTitle = crawlResult.title;
        finalUrl = crawlResult.url;
      } catch (error) {
        return res.status(500).json({
          error: 'Failed to crawl with session',
          message: error.message
        });
      }
    } else {
      // 普通爬取（无登录）
      const response = await axios.get(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
          'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
          'Cache-Control': 'no-cache'
        },
        timeout: 30000,
        maxRedirects: 5
      });

      html = response.data;
      finalUrl = url;
    }

    // 解析HTML内容
    const result = parseHTML(html, finalUrl || url, selectors);
    
    // 添加会话信息
    if (sessionId) {
      result.sessionId = sessionId;
      result.usedAuth = true;
    }

    res.json(result);
  } catch (error) {
    console.error('Crawl error:', error.message);
    res.status(500).json({
      error: 'Failed to crawl the URL',
      message: error.message,
      details: error.response ? {
        status: error.response.status,
        statusText: error.response.statusText
      } : null
    });
  }
});

// 批量爬虫API
app.post('/api/crawl-batch', async (req, res) => {
  try {
    const { urls, selectors } = req.body;
    
    if (!urls || !Array.isArray(urls) || urls.length === 0) {
      return res.status(400).json({ error: 'URLs array is required' });
    }

    const results = [];
    const errors = [];

    for (const url of urls.slice(0, 5)) { // 限制最多5个URL
      try {
        const response = await axios.post(`http://localhost:${PORT}/api/crawl`, {
          url,
          selectors
        });
        results.push(response.data);
      } catch (err) {
        errors.push({ url, error: err.message });
      }
    }

    res.json({ results, errors, total: urls.length, success: results.length });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 健康检查
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});

import puppeteer from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
import { v4 as uuidv4 } from 'uuid';
import { exec } from 'child_process';
import { promisify } from 'util';
import os from 'os';

const execAsync = promisify(exec);

// 使用 stealth 插件避免被检测
puppeteer.use(StealthPlugin());

// 存储浏览器会话
const sessions = new Map();

// 查找系统 Chrome 路径
async function findChrome() {
  const platform = os.platform();
  
  if (platform === 'win32') {
    // Windows 常见 Chrome 路径
    const possiblePaths = [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      process.env.LOCALAPPDATA + '\\Google\\Chrome\\Application\\chrome.exe',
      process.env.PROGRAMFILES + '\\Google\\Chrome\\Application\\chrome.exe',
      process.env['PROGRAMFILES(X86)'] + '\\Google\\Chrome\\Application\\chrome.exe'
    ];
    
    for (const path of possiblePaths) {
      try {
        await execAsync(`"${path}" --version`);
        return path;
      } catch (e) {
        continue;
      }
    }
  } else if (platform === 'darwin') {
    // macOS
    return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  } else {
    // Linux
    try {
      const { stdout } = await execAsync('which google-chrome || which chromium-browser || which chromium');
      return stdout.trim();
    } catch (e) {
      return null;
    }
  }
  return null;
}

class BrowserManager {
  constructor() {
    this.sessions = sessions;
    this.chromePath = null;
  }

  // 获取 Chrome 路径
  async getChromePath() {
    if (!this.chromePath) {
      this.chromePath = await findChrome();
      if (this.chromePath) {
        console.log('找到 Chrome 路径:', this.chromePath);
      } else {
        console.warn('未找到系统 Chrome，将尝试使用 Puppeteer 内置浏览器');
      }
    }
    return this.chromePath;
  }

  // 创建新的浏览器会话
  async createSession(url) {
    const sessionId = uuidv4();
    
    try {
      const chromePath = await this.getChromePath();
      
      const launchOptions = {
        headless: false, // 显示浏览器窗口，让用户可以登录
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-accelerated-2d-canvas',
          '--disable-gpu',
          '--window-size=1280,800'
        ],
        defaultViewport: { width: 1280, height: 800 }
      };
      
      // 如果找到系统 Chrome，使用它
      if (chromePath) {
        launchOptions.executablePath = chromePath;
      }
      
      const browser = await puppeteer.launch(launchOptions);

      const page = await browser.newPage();
      
      // 设置用户代理
      await page.setUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      );

      // 导航到目标URL
      await page.goto(url, { 
        waitUntil: 'networkidle2',
        timeout: 60000 
      });

      // 存储会话
      this.sessions.set(sessionId, {
        browser,
        page,
        url,
        createdAt: new Date(),
        isLoggedIn: false,
        cookies: null
      });

      return {
        sessionId,
        url,
        message: '浏览器已打开，请在浏览器中完成登录，然后点击"确认已登录"按钮'
      };
    } catch (error) {
      throw new Error(`创建会话失败: ${error.message}`);
    }
  }

  // 获取会话状态
  async getSessionStatus(sessionId) {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return null;
    }

    try {
      // 检查页面是否仍然打开
      const pages = await session.browser.pages();
      const isPageOpen = pages.includes(session.page);
      
      if (!isPageOpen) {
        this.sessions.delete(sessionId);
        return null;
      }

      const currentUrl = session.page.url();
      const cookies = await session.page.cookies();
      
      return {
        sessionId,
        url: session.url,
        currentUrl,
        isLoggedIn: session.isLoggedIn,
        cookieCount: cookies.length,
        createdAt: session.createdAt
      };
    } catch (error) {
      return null;
    }
  }

  // 确认登录完成
  async confirmLogin(sessionId) {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error('会话不存在或已过期');
    }

    try {
      // 获取当前页面的 cookies
      const cookies = await session.page.cookies();
      
      // 获取 localStorage 数据
      const localStorage = await session.page.evaluate(() => {
        const data = {};
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          data[key] = localStorage.getItem(key);
        }
        return data;
      });

      // 获取 sessionStorage 数据
      const sessionStorage = await session.page.evaluate(() => {
        const data = {};
        for (let i = 0; i < sessionStorage.length; i++) {
          const key = sessionStorage.key(i);
          data[key] = sessionStorage.getItem(key);
        }
        return data;
      });

      // 更新会话状态
      session.isLoggedIn = true;
      session.cookies = cookies;
      session.localStorage = localStorage;
      session.sessionStorage = sessionStorage;
      session.loggedInAt = new Date();
      session.currentUrl = session.page.url();

      // 关闭浏览器窗口（保留会话数据用于后续爬取）
      await session.browser.close();
      session.browser = null;
      session.page = null;

      return {
        sessionId,
        isLoggedIn: true,
        cookieCount: cookies.length,
        localStorageKeys: Object.keys(localStorage).length,
        sessionStorageKeys: Object.keys(sessionStorage).length,
        currentUrl: session.currentUrl,
        message: '登录状态已保存，可以开始爬取需要登录的页面'
      };
    } catch (error) {
      throw new Error(`确认登录失败: ${error.message}`);
    }
  }

  // 使用会话爬取页面
  async crawlWithSession(sessionId, targetUrl, selectors = {}) {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error('会话不存在或已过期');
    }

    if (!session.isLoggedIn) {
      throw new Error('会话尚未完成登录，请先确认登录');
    }

    let browser;
    let page;

    try {
      const chromePath = await this.getChromePath();
      
      const launchOptions = {
        headless: true, // 后台运行
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage'
        ]
      };
      
      // 如果找到系统 Chrome，使用它
      if (chromePath) {
        launchOptions.executablePath = chromePath;
      }
      
      // 启动新的浏览器实例
      browser = await puppeteer.launch(launchOptions);

      page = await browser.newPage();

      // 设置用户代理
      await page.setUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      );

      // 恢复 cookies
      if (session.cookies && session.cookies.length > 0) {
        await page.setCookie(...session.cookies);
      }

      // 导航到目标页面
      await page.goto(targetUrl, {
        waitUntil: 'networkidle2',
        timeout: 60000
      });

      // 恢复 localStorage
      if (session.localStorage && Object.keys(session.localStorage).length > 0) {
        await page.evaluate((data) => {
          Object.entries(data).forEach(([key, value]) => {
            localStorage.setItem(key, value);
          });
        }, session.localStorage);
      }

      // 恢复 sessionStorage
      if (session.sessionStorage && Object.keys(session.sessionStorage).length > 0) {
        await page.evaluate((data) => {
          Object.entries(data).forEach(([key, value]) => {
            sessionStorage.setItem(key, value);
          });
        }, session.sessionStorage);
      }

      // 等待页面完全加载
      await page.waitForTimeout(3000);

      // 获取页面内容
      const html = await page.content();
      const title = await page.title();
      const url = page.url();

      // 关闭浏览器
      await browser.close();

      return {
        html,
        title,
        url,
        sessionId,
        crawledAt: new Date().toISOString()
      };
    } catch (error) {
      if (browser) {
        await browser.close();
      }
      throw new Error(`爬取失败: ${error.message}`);
    }
  }

  // 获取所有会话
  getAllSessions() {
    const result = [];
    for (const [sessionId, session] of this.sessions) {
      result.push({
        sessionId,
        url: session.url,
        isLoggedIn: session.isLoggedIn,
        createdAt: session.createdAt,
        loggedInAt: session.loggedInAt,
        currentUrl: session.currentUrl
      });
    }
    return result;
  }

  // 删除会话
  async deleteSession(sessionId) {
    const session = this.sessions.get(sessionId);
    if (session) {
      if (session.browser) {
        await session.browser.close();
      }
      this.sessions.delete(sessionId);
      return true;
    }
    return false;
  }

  // 清理过期会话（超过2小时的会话）
  cleanupExpiredSessions() {
    const now = new Date();
    const maxAge = 2 * 60 * 60 * 1000; // 2小时

    for (const [sessionId, session] of this.sessions) {
      const age = now - session.createdAt;
      if (age > maxAge) {
        if (session.browser) {
          session.browser.close();
        }
        this.sessions.delete(sessionId);
      }
    }
  }
}

// 定期清理过期会话
const manager = new BrowserManager();
setInterval(() => manager.cleanupExpiredSessions(), 30 * 60 * 1000); // 每30分钟清理一次

export default manager;

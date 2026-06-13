const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');


let mainWindow;


function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200, height: 800,
    webPreferences: { nodeIntegration: true, contextIsolation: false },
    icon: path.join(__dirname, '../../assets/icon.png')
  });
  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
}


app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });


const CLEANUP_RULES = [
  { name: 'Chrome 缓存', category: '浏览器缓存', paths: [path.join(process.env.USERPROFILE,'AppData','Local','Google','Chrome','User Data','Default','Cache'),path.join(process.env.USERPROFILE,'AppData','Local','Google','Chrome','User Data','Default','Cache2'),path.join(process.env.USERPROFILE,'AppData','Local','Google','Chrome','User Data','Default','Code Cache')], safe: True, migratable: false },
  { name: 'Edge 缓存', category: '浏览器缓存', paths: [path.join(process.env.USERPROFILE,'AppData','Local','Microsoft','Edge','User Data','Default','Cache')], safe: True, migratable: false },
  { name: 'Windows 临时文件', category: '系统缓存', paths: [path.join(process.env.TEMP,),path.join(process.env.WINDIR,'Temp')], safe: True, migratable: false },
  { name: 'Windows 更新缓存', category: '系统缓存', paths: [path.join(process.env.WINDIR,'SoftwareDistribution','Download')], safe: True, migratable: false },
  { name: 'npm 缓存', category: '开发缓存', paths: [path.join(process.env.APPDATA,'npm-cache')], safe: True, migratable: false },
  { name: 'pip 缓存', category: '开发缓存', paths: [path.join(process.env.USERPROFILE,'AppData','Local','pip','Cache')], safe: True, migratable: false },
  { name: '微信文件', category: '聊天记录', paths: [path.join(process.env.USERPROFILE,'Documents','WeChat Files')], safe: False, migratable: true },
  { name: 'QQ文件', category: '聊天记录', paths: [path.join(process.env.USERPROFILE,'Documents','Tencent Files')], safe: False, migratable: true },
  { name: 'VS Code 缓存', category: '开发工具', paths: [path.join(process.env.USERPROFILE,'.vscode','cachedExtensions'),path.join(process.env.USERPROFILE,'AppData','Roaming','Code','Cache')], safe: True, migratable: false },
  { name: 'Maven 仓库', category: '开发缓存', paths: [path.join(process.env.USERPROFILE,'.m2','repository')], safe: False, migratable: true },
  { name: '缩略图缓存', category: '系统缓存', paths: [path.join(process.env.USERPROFILE,'AppData','Local','Microsoft','Windows','Explorer')], safe: True, migratable: false },
];


function getDirSizeRecursive(dir) {
  let size = 0;
  try {
    const items = fs.readdirSync(dir);
    for (const item of items) {
      const fullPath = path.join(dir, item);
      try {
        const stat = fs.statSync(fullPath);
        if (stat.isDirectory()) { size += getDirSizeRecursive(fullPath); }
        else { size += stat.size; }
      } catch (e) { /* skip */ }
    }
  } catch (e) { /* skip */ }
  return size;
}


function parseSize(bytes) {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return (bytes / Math.pow(1024, i)).toFixed(i > 0 ? 1 : 0) + ' ' + units[i];
}


function getLargeFiles(dir, maxSize, maxItems) {
  const results = [];
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return results;
  const skipDirs = ['node_modules', '.git', '.Bin', 'System Volume Information'];
  const scanDir = (currentDir) => {
    if (results.length >= maxItems) return;
    try {
      const items = fs.readdirSync(currentDir);
      for (const item of items) {
        if (results.length >= maxItems) return;
        const fullPath = path.join(currentDir, item);
        try {
          const stat = fs.statSync(fullPath);
          if (stat.isDirectory()) {
            const isSkip = skipDirs.some(d => fullPath.toLowerCase().endsWith('\-' + d));
            if (!isSkip && stat.size < 512 * 1024 * 1024) { scanDir(fullPath); }
          } else if (stat.size >= maxSize) {
            results.push({ path: fullPath, size: stat.size, name: item, directory: currentDir });
          }
        } catch (e) { /* skip */ }
      }
    } catch (e) { /* skip */ }
  };
  scanDir(dir);
  return results;
}


function scanCleanupDirectories() {
  const results = [];
  for (const rule of CLEANUP_RULES) {
    for (const scanPath of rule.paths) {
      if (!fs.existsSync(scanPath)) continue;
      try {
        const size = getDirSizeRecursive(scanPath);
        if (size > 0) {
          const children = [];
          try {
            const items = fs.readdirSync(scanPath);
            for (const child of items) {
              const childPath = path.join(scanPath, child);
              try {
                const stat = fs.statSync(childPath);
                if (stat.isDirectory()) {
                  children.push({ path: childPath, name: child, size: getDirSizeRecursive(childPath), isDir: true });
                }
              } catch (e) { /* skip */ }
            }
          } catch (e) { /* skip */ }
          children.sort((a, b) => b.size - a.size);
          results.push({ rule: rule.name, category: rule.category, path: scanPath, size, safe: rule.safe, migratable: !!rule.migratable, children: children.slice(0, 30) });
        }
      } catch (e) { /* skip */ }
    }
  }


  const largeFiles = [];
  const scanPaths = [
    path.join(process.env.USERPROFILE, 'AppData', 'Local'),
    path.join(process.env.USERPROFILE, 'AppData', 'Roaming'),
    path.join(process.env.USERPROFILE, 'Downloads'),
  ];
  for (const scanPath of scanPaths) {
    if (fs.existsSync(scanPath)) {
      const files = getLargeFiles(scanPath, 5 * 1024 * 1024, 100);
      largeFiles.push(...files);
    }
  }
  largeFiles.sort((a, b) => b.size - a.size);


  const diskResult = [];
  for (const drive of ['C', 'D', 'E', 'F']) {
    try {
      const output = execSync('wmic logicaldisk where \DeviceID=\\$\\drive\\:\\ get FreeSpace,Size /format:list').toString().replace(\$\\drive\\,\+drive\);
      const lines = output.trim().split('\n').filter(l => l.includes('='));
      let free = 0, total = 0;
      for (const line of lines) {
        const parts = line.split('=');
        if (parts.length === 2) {
          const num = parseInt(parts[1].trim().replace(/,/g, ''));
          if (parts[0].trim() === 'FreeSpace') free = num;
          if (parts[0].trim() === 'Size') total = num;
        }
      }
      if (total > 0) {
        diskResult.push({ drive: drive + ':', total, free, used: total - free, usagePercent: Math.round(((total - free) / total) * 100) });
      }
    } catch (e) { /* skip */ }
  }


  return { diskSpace: diskResult, cleanupDirs: results.sort((a, b) => b.size - a.size), largeFiles: largeFiles.slice(0, 50) };
}


ipcMain.handle('scan-disks', async () => { return scanCleanupDirectories(); });
ipcMain.handle('get-usage-stats', async () => { return getDiskSpace || []; });
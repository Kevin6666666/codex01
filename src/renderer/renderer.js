const { ipcRenderer } = require('electron');

function formatSize(bytes) {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return (bytes / Math.pow(1024, i)).toFixed(i > 0 ? 1 : 0) + ' ' + units[i];
}

function showToast(message, type = 'success') {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.className = 'fixed bottom-6 right-6 px-6 py-3 rounded-lg shadow-lg transform transition-all duration-300';
  const bgColor = type === 'success' ? 'bg-success' : type === 'danger' ? 'bg-danger' : 'bg-warning';
  toast.classList.add(bgColor);
  toast.classList.remove('translate-y-20');
  setTimeout(() => { toast.classList.add('translate-y-20'); }, 3000);
}

function renderDiskOverview(disks) {
  const container = document.getElementById('diskOverview');
  container.innerHTML = disks.map(disk => {
    const barColor = disk.usagePercent > 90 ? 'bg-danger' : disk.usagePercent > 70 ? 'bg-warning' : 'bg-success';
    return '<div class='bg-dark rounded-xl p-6'>' +
      '<div class='flex items-center justify-between mb-3'>' +
        '<span class='text-2xl font-bold'>' + ' + disk.drive + '</span>' +
        '<span class='text-sm text-gray-400'>' + '已使用 ' + disk.usagePercent + '%'</span>' +
      '</div>' +
      '<div class='w-full bg-gray-700 rounded-full h-3'><div class=' + barColor + ' style='width: ' + disk.usagePercent + '%></div></div>' +
      '<div class='flex justify-between mt-2 text-xs text-gray-400'>' +
        '<span>已用 ' + formatSize(disk.used) + '</span>' +
        '<span>总计 ' + formatSize(disk.total) + '</span>' +
      '</div></div>'
  }).join('');
}

function renderCategoryCard(item, index) {
  const safeBadge = item.safe ? 'bg-success/20 text-success' : 'bg-warning/20 text-warning';
  const safeText = item.safe ? '安全' : '需谨慎';
  const mt = item.migratable ? '<span class='bg-primary/20 text-primary category-badge'>可迁移</span>' : '';
  return '<div class='bg-dark rounded-xl p-5 hover:bg-gray-800 transition'>' +
    '<div class='flex items-start justify-between mb-3'>' +
      '<div>' +
        '<h3 class='font-semibold text-lg'>' + item.rule + '</h3>' +
        '<div class='flex gap-2 mt-1'>' +
          '<span class='bg-gray-600 text-gray-300 category-badge'>' + item.category + '</span>' +
          '<span class=' + safeBadge + ' category-badge>' + safeText + '</span>' +
          ' + mt + '
        '</div>' +
      '</div>' +
      '<div class='text-right'>' +
        '<div class='text-2xl font-bold text-primary'>' + formatSize(item.size) + '</div>' +
        '<button class='clean-btn mt-2 bg-danger/20 hover:bg-danger text-white px-3 py-1 rounded text-sm transition' data-index=' + index + '>' + '清理'</button>' +
        ' + (item.migratable ? '<button class='migrate-btn ml-2 bg-primary/20 hover:bg-primary text-white px-3 py-1 rounded text-sm transition' data-index=' + index + '>' + '迁移'</button>' : '') + '
      '</div>' +
    '</div>' +
    '<div class='space-y-2'>' +
      ' + item.children.slice(0, 10).map(c => '<div class='file-item flex items-center justify-between text-sm'>' +
        '<span class='text-gray-300 truncate'>' + c.name + '</span>' +
        '<span class='text-primary'>' + formatSize(c.size) + '</span>' +
      '</div>').join('') + '
      '<p class='text-xs text-gray-500 mt-2'>' + (item.children.length > 10 ? '还有 ' + (item.children.length - 10) + ' 项...' : '共 ' + item.children.length + ' 项') + '</p>'
    '</div></div>'
}

function renderLargeFiles(files) {
  const container = document.getElementById('tab-largefiles');
  if (files.length === 0) {
    container.innerHTML = '<div class='text-center py-12 text-gray-400'>暂无超过 5MB 的大文件</div>';
    return;
  }
  container.innerHTML = files.map((file, i) => {
    return '<div class='file-item bg-dark rounded-lg p-4 flex items-center justify-between'>' +
      '<div class='flex-1'>' +
        '<div class='font-medium'>' + file.name + '</div>' +
        '<div class='text-xs text-gray-400 mt-1'>' + file.directory + '</div>' +
      '</div>' +
      '<div class='flex items-center gap-4'>' +
        '<span class='text-lg font-bold text-primary'>' + formatSize(file.size) + '</span>' +
        '<button class='delete-btn bg-danger/20 hover:bg-danger text-white px-3 py-1 rounded text-sm transition' data-index=' + i + '>' + '删除'</button>' +
      '</div></div>'
  }).join('');
}

function renderMigratableDirs(dirs) {
  const container = document.getElementById('tab-migratable');
  const migratable = dirs.filter(d => d.migratable && d.size > 0);
  if (migratable.length === 0) {
    container.innerHTML = '<div class='text-center py-12 text-gray-400'>暂无可迁移的文件</div>';
    return;
  }
  container.innerHTML = migratable.map((item, i) => {
    return '<div class='bg-dark rounded-xl p-5 hover:bg-gray-800 transition'>' +
      '<div class='flex items-center justify-between'>' +
        '<div>' +
          '<h3 class='font-semibold text-lg'>' + item.rule + '</h3>' +
          '<p class='text-xs text-gray-400 mt-1'>' + item.path + '</p>' +
        '</div>' +
        '<div class='text-right'>' +
          '<div class='text-2xl font-bold text-primary'>' + formatSize(item.size) + '</div>' +
          '<button class='migrate-btn mt-2 bg-primary hover:bg-blue-600 text-white px-4 py-2 rounded text-sm transition' data-index=' + i + '>' + '迁移到 D 盘'</button>' +
        '</div></div>'
  }).join('');
}

document.getElementById('scanBtn').addEventListener('click', async () => {
  const btn = document.getElementById('scanBtn');
  btn.disabled = true;
  btn.textContent = '扫描中...';
  document.getElementById('progressSection').classList.remove('hidden');
  document.getElementById('resultsSection').classList.add('hidden');
  let progress = 0;
  const progressInterval = setInterval(() => {
    progress = Math.min(progress + Math.random() * 15, 90);
    document.getElementById('progressBar').style.width = progress + '%';
    document.getElementById('progressPercent').textContent = Math.round(progress) + '%';
  }, 200);
  try {
    const result = await ipcRenderer.invoke('scan-disks');
    clearInterval(progressInterval);
    document.getElementById('progressBar').style.width = '100%';
    document.getElementById('progressPercent').textContent = '100%';
    setTimeout(() => {
      document.getElementById('progressSection').classList.add('hidden');
      document.getElementById('resultsSection').classList.remove('hidden');
      renderDiskOverview(result.diskSpace);
      const totalSize = result.cleanupDirs.reduce((sum, d) => sum + d.size, 0);
      document.getElementById('statsCards').innerHTML =
        '<div class='bg-dark rounded-xl p-6 text-center'><div class='text-3xl font-bold text-primary'>' + formatSize(totalSize) + '</div><div class='text-sm text-gray-400 mt-1'>可清理总计</div></div>' +
        '<div class='bg-dark rounded-xl p-6 text-center'><div class='text-3xl font-bold text-success'>' + result.largeFiles.length + '</div><div class='text-sm text-gray-400 mt-1'>大文件数量</div></div>' +
        '<div class='bg-dark rounded-xl p-6 text-center'><div class='text-3xl font-bold text-warning'>' + result.cleanupDirs.filter(d => d.migratable).length + '</div><div class='text-sm text-gray-400 mt-1'>可迁移项</div></div>' +
        '<div class='bg-dark rounded-xl p-6 text-center'><div class='text-3xl font-bold text-danger'>' + result.cleanupDirs.filter(d => !d.safe).length + '</div><div class='text-sm text-gray-400 mt-1'>需谨慎清理</div></div>'
      document.getElementById('tab-cleanup').innerHTML = result.cleanupDirs.map((item, i) => renderCategoryCard(item, i)).join('');
      renderLargeFiles(result.largeFiles);
      renderMigratableDirs(result.cleanupDirs);
      showToast('扫描完成！找到 ' + formatSize(totalSize) + ' 可清理空间');
    }, 500);
  } catch (err) {
    clearInterval(progressInterval);
    document.getElementById('progressSection').classList.add('hidden');
    showToast('扫描失败: ' + err.message, 'danger');
  }
  btn.disabled = false;
  btn.textContent = '开始扫描';
});

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => { b.classList.remove('bg-primary', 'text-white'); b.classList.add('bg-dark', 'text-gray-400'); });
    btn.classList.remove('bg-dark', 'text-gray-400');
    btn.classList.add('bg-primary', 'text-white');
    const tab = btn.dataset.tab;
    document.getElementById('tab-cleanup').classList.add('hidden');
    document.getElementById('tab-largefiles').classList.add('hidden');
    document.getElementById('tab-migratable').classList.add('hidden');
    document.getElementById('tab-' + tab).classList.remove('hidden');
  });
});

document.addEventListener('click', (e) => {
  if (e.target.classList.contains('clean-btn')) showToast('已加入清理列表');
  if (e.target.classList.contains('delete-btn')) showToast('已加入删除列表');
  if (e.target.classList.contains('migrate-btn')) showToast('已加入迁移列表');
});
(function () {
  'use strict';

  var DEFAULT_COLS = [
    { id: 'todo', title: '待处理' },
    { id: 'doing', title: '进行中' },
    { id: 'review', title: '测试/评审' },
    { id: 'done', title: '已完成' }
  ];

  var doc = createEmpty();
  var session = null;
  var selectedDiffIndex = 0;

  var titleEl = document.getElementById('board-title');
  var metaEl = document.getElementById('board-meta');
  var rootEl = document.getElementById('app-root');
  var statusEl = document.getElementById('status-bar');
  var syncBtn = document.getElementById('sync-btn');
  var tabBtns = Array.prototype.slice.call(document.querySelectorAll('.tab-btn'));

  function createEmpty() {
    return {
      schemaVersion: 1,
      title: '云效研发看板',
      activeTab: 'kanban',
      updatedAt: Date.now(),
      projectId: null,
      columns: DEFAULT_COLS.map(function (c) {
        return { id: c.id, title: c.title, items: [] };
      }),
      diffs: [],
      pipelineRun: null
    };
  }

  function parseDoc(text) {
    if (!text || !text.trim()) return createEmpty();
    try {
      var parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object') return createEmpty();
      var base = createEmpty();
      base.title = typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : base.title;
      base.activeTab = parsed.activeTab === 'diff' || parsed.activeTab === 'dag' ? parsed.activeTab : 'kanban';
      base.updatedAt = typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now();
      base.projectId = typeof parsed.projectId === 'string' ? parsed.projectId : null;
      if (Array.isArray(parsed.columns)) {
        var byId = {};
        parsed.columns.forEach(function (col) {
          if (col && col.id && Array.isArray(col.items)) byId[col.id] = col.items;
        });
        base.columns = DEFAULT_COLS.map(function (c) {
          return { id: c.id, title: c.title, items: byId[c.id] || [] };
        });
      }
      base.diffs = Array.isArray(parsed.diffs) ? parsed.diffs : [];
      base.pipelineRun = parsed.pipelineRun && typeof parsed.pipelineRun === 'object' ? parsed.pipelineRun : null;
      return base;
    } catch (_err) {
      return createEmpty();
    }
  }

  function showStatus(msg) {
    if (!msg) {
      statusEl.classList.add('hidden');
      statusEl.textContent = '';
      return;
    }
    statusEl.textContent = msg;
    statusEl.classList.remove('hidden');
  }

  function persist() {
    doc.updatedAt = Date.now();
    if (session && !session.readOnly) {
      session.change(JSON.stringify(doc, null, 2) + '\n');
    }
  }

  function classifyColumn(statusName) {
    var s = String(statusName || '').toLowerCase();
    if (/已完成|完成|已关闭|关闭|已解决|已发布|已修复|done|closed|resolved|fixed/.test(s)) return 'done';
    if (/测试|验收|评审|审查|review|testing|verify/.test(s)) return 'review';
    if (/进行中|开发中|处理中|修复中|doing|progress|active/.test(s)) return 'doing';
    return 'todo';
  }

  function moveItem(itemId, fromIdx, toIdx) {
    if (toIdx < 0 || toIdx >= doc.columns.length) return;
    var fromCol = doc.columns[fromIdx];
    var toCol = doc.columns[toIdx];
    var found = null;
    fromCol.items = fromCol.items.filter(function (it) {
      if (it.id === itemId) {
        found = it;
        return false;
      }
      return true;
    });
    if (!found) return;
    found.statusName = toCol.title;
    toCol.items.unshift(found);
    persist();
    render();
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function renderKanban() {
    var grid = el('div', 'kanban-grid');
    doc.columns.forEach(function (col, colIdx) {
      var colBox = el('section', 'kanban-col');
      var header = el('div', 'col-header');
      header.appendChild(el('span', '', col.title));
      header.appendChild(el('span', 'meta', String(col.items.length)));
      colBox.appendChild(header);

      col.items.forEach(function (item) {
        var card = el('article', 'card');
        var top = el('div', 'card-top');
        top.appendChild(el('span', 'serial', item.serialNumber || item.id));
        var actions = el('div', 'card-actions');
        if (colIdx > 0) {
          var prevBtn = el('button', 'mini-btn', '←');
          prevBtn.type = 'button';
          prevBtn.title = '移至' + doc.columns[colIdx - 1].title;
          prevBtn.addEventListener('click', function () {
            moveItem(item.id, colIdx, colIdx - 1);
          });
          actions.appendChild(prevBtn);
        }
        if (colIdx < doc.columns.length - 1) {
          var nextBtn = el('button', 'mini-btn', '→');
          nextBtn.type = 'button';
          nextBtn.title = '移至' + doc.columns[colIdx + 1].title;
          nextBtn.addEventListener('click', function () {
            moveItem(item.id, colIdx, colIdx + 1);
          });
          actions.appendChild(nextBtn);
        }
        top.appendChild(actions);
        card.appendChild(top);
        card.appendChild(el('div', '', item.subject || '(无标题)'));
        if (item.assignedToName) {
          card.appendChild(el('div', 'meta', '负责人：' + item.assignedToName));
        }
        colBox.appendChild(card);
      });

      grid.appendChild(colBox);
    });
    return grid;
  }

  function parseSideBySide(patch) {
    var rows = [];
    var lines = String(patch || '').split(/\r?\n/);
    var oldLn = 0;
    var newLn = 0;
    var pendingDels = [];
    var pendingAdds = [];

    function flushPairs() {
      var count = Math.max(pendingDels.length, pendingAdds.length);
      for (var i = 0; i < count; i += 1) {
        rows.push({
          left: pendingDels[i] || null,
          right: pendingAdds[i] || null
        });
      }
      pendingDels = [];
      pendingAdds = [];
    }

    lines.forEach(function (line) {
      var hunk = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
      if (hunk) {
        flushPairs();
        oldLn = parseInt(hunk[1], 10);
        newLn = parseInt(hunk[2], 10);
        rows.push({ hunk: line });
        return;
      }
      if (line.indexOf('+++') === 0 || line.indexOf('---') === 0) return;
      if (line.indexOf('-') === 0) {
        pendingDels.push({ ln: oldLn++, text: line.slice(1) });
      } else if (line.indexOf('+') === 0) {
        pendingAdds.push({ ln: newLn++, text: line.slice(1) });
      } else {
        flushPairs();
        rows.push({
          left: { ln: oldLn++, text: line.indexOf(' ') === 0 ? line.slice(1) : line, ctx: true },
          right: { ln: newLn++, text: line.indexOf(' ') === 0 ? line.slice(1) : line, ctx: true }
        });
      }
    });
    flushPairs();
    return rows;
  }

  function renderDiff() {
    if (!doc.diffs || doc.diffs.length === 0) {
      return el('div', 'empty-box', '暂无 Diff 快照。点击右上角「同步云效实时数据」或从插件导出。');
    }
    if (selectedDiffIndex >= doc.diffs.length) selectedDiffIndex = 0;
    var layout = el('div', 'diff-layout');
    var list = el('div', 'file-list');
    doc.diffs.forEach(function (file, idx) {
      var btn = el('button', 'file-item' + (idx === selectedDiffIndex ? ' active' : ''), file.newPath || file.oldPath || ('文件 ' + (idx + 1)));
      btn.type = 'button';
      btn.addEventListener('click', function () {
        selectedDiffIndex = idx;
        render();
      });
      list.appendChild(btn);
    });
    layout.appendChild(list);

    var wrap = el('div', 'diff-table-wrap');
    var table = el('table', 'diff-table');
    var tbody = document.createElement('tbody');
    var active = doc.diffs[selectedDiffIndex];
    var rows = parseSideBySide(active.diff || '');
    rows.forEach(function (r) {
      var tr = document.createElement('tr');
      if (r.hunk) {
        var hunkTd = el('td', 'meta', r.hunk);
        hunkTd.colSpan = 4;
        tr.appendChild(hunkTd);
        tbody.appendChild(tr);
        return;
      }
      tr.appendChild(el('td', 'diff-ln', r.left ? String(r.left.ln) : ''));
      tr.appendChild(el('td', r.left && !r.left.ctx ? 'diff-del' : '', r.left ? r.left.text : ''));
      tr.appendChild(el('td', 'diff-ln', r.right ? String(r.right.ln) : ''));
      tr.appendChild(el('td', r.right && !r.right.ctx ? 'diff-add' : '', r.right ? r.right.text : ''));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    layout.appendChild(wrap);
    return layout;
  }

  function renderDag() {
    var run = doc.pipelineRun;
    if (!run || !Array.isArray(run.stages) || run.stages.length === 0) {
      return el('div', 'empty-box', '暂无流水线 DAG 数据。点击右上角「同步云效实时数据」加载最近一次运行。');
    }
    var container = el('div', '');
    var summary = el('div', 'meta', run.pipelineName + ' #' + run.runId + ' · ' + run.status + (run.branch ? ' · ' + run.branch : ''));
    summary.style.marginBottom = '10px';
    container.appendChild(summary);

    var wrap = el('div', 'dag-wrap');
    run.stages.forEach(function (stage, idx) {
      if (idx > 0) wrap.appendChild(el('div', 'dag-arrow', '→'));
      var box = el('div', 'dag-stage');
      var header = el('div', 'col-header');
      header.appendChild(el('span', '', stage.name));
      header.appendChild(el('span', 'meta', stage.status));
      box.appendChild(header);
      (stage.jobs || []).forEach(function (job) {
        var st = String(job.status || '').toUpperCase();
        var cls = 'job-node';
        if (st === 'SUCCESS') cls += ' status-success';
        else if (/FAIL|ERROR/.test(st)) cls += ' status-fail';
        else if (/WAIT|MANUAL|INIT/.test(st)) cls += ' status-wait';
        var node = el('div', cls);
        node.appendChild(el('div', '', job.name));
        node.appendChild(el('div', 'meta', job.status));
        box.appendChild(node);
      });
      wrap.appendChild(box);
    });
    container.appendChild(wrap);
    return container;
  }

  function render() {
    titleEl.textContent = doc.title || '云效研发看板';
    var totalCards = doc.columns.reduce(function (acc, c) {
      return acc + c.items.length;
    }, 0);
    metaEl.textContent = '工作项 ' + totalCards + ' · Diff ' + doc.diffs.length + (doc.updatedAt ? ' · 更新于 ' + new Date(doc.updatedAt).toLocaleTimeString() : '');

    tabBtns.forEach(function (btn) {
      if (btn.getAttribute('data-tab') === doc.activeTab) btn.classList.add('active');
      else btn.classList.remove('active');
    });

    while (rootEl.firstChild) rootEl.removeChild(rootEl.firstChild);
    if (doc.activeTab === 'diff') rootEl.appendChild(renderDiff());
    else if (doc.activeTab === 'dag') rootEl.appendChild(renderDag());
    else rootEl.appendChild(renderKanban());
  }

  tabBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var target = btn.getAttribute('data-tab');
      if (!target) return;
      doc.activeTab = target;
      persist();
      render();
    });
  });

  syncBtn.addEventListener('click', async function () {
    if (!window.orca || !window.orca.plugin || !window.orca.plugin.request) {
      showStatus('当前环境无法连接到云效 worker。');
      return;
    }
    syncBtn.disabled = true;
    showStatus('正在从云效同步工作项、最新 PR Diff 与流水线 DAG…');
    try {
      var prefs = window.orca.storage ? await window.orca.storage.get('yunxiao.prefs').catch(function () { return null; }) : null;
      var projectId = doc.projectId || (prefs && prefs.projectId) || null;
      if (projectId) {
        doc.projectId = projectId;
        var wiRes = await window.orca.plugin.request('yunxiao.searchWorkitems', {
          projectId: projectId,
          category: (prefs && prefs.category) || 'Req',
          preset: 'all',
          statusIds: [],
          search: '',
          orderBy: 'gmtCreate',
          sort: 'desc',
          page: 1,
          perPage: 40
        });
        if (wiRes && wiRes.ok && wiRes.data && Array.isArray(wiRes.data.items)) {
          var buckets = { todo: [], doing: [], review: [], done: [] };
          wiRes.data.items.forEach(function (wi) {
            var cid = classifyColumn(wi.statusName);
            buckets[cid].push({
              id: wi.id,
              serialNumber: wi.serialNumber,
              subject: wi.subject,
              statusName: wi.statusName,
              assignedToName: wi.assignedToName || null,
              priority: wi.priority || null,
              webUrl: wi.webUrl || null
            });
          });
          doc.columns = DEFAULT_COLS.map(function (c) {
            return { id: c.id, title: c.title, items: buckets[c.id] };
          });
        }
      }

      var prRes = await window.orca.plugin.request('codeup.listChangeRequests', {
        repoId: (prefs && prefs.codeupRepoId) || null,
        state: 'opened',
        role: 'all',
        search: '',
        page: 1,
        perPage: 1
      });
      if (prRes && prRes.ok && prRes.data && prRes.data.items && prRes.data.items[0]) {
        var topPr = prRes.data.items[0];
        var detailRes = await window.orca.plugin.request('codeup.getChangeRequestDetail', {
          repoId: topPr.projectId,
          localId: topPr.localId
        });
        if (detailRes && detailRes.ok && detailRes.data && Array.isArray(detailRes.data.diffs)) {
          doc.diffs = detailRes.data.diffs.slice(0, 20);
        }
      }

      var runRes = await window.orca.plugin.request('flow.listPipelineRuns', {
        pipelineId: (prefs && prefs.flowPipelineId) || null,
        status: 'all',
        page: 1,
        perPage: 1
      });
      if (runRes && runRes.ok && runRes.data && runRes.data.items && runRes.data.items[0]) {
        var topRun = runRes.data.items[0];
        var runDetail = await window.orca.plugin.request('flow.getPipelineRunDetail', {
          pipelineId: topRun.pipelineId,
          runId: topRun.runId
        });
        if (runDetail && runDetail.ok && runDetail.data) {
          doc.pipelineRun = {
            pipelineId: runDetail.data.pipelineId,
            pipelineName: runDetail.data.pipelineName || runDetail.data.pipelineId,
            runId: runDetail.data.runId,
            status: runDetail.data.status,
            branch: runDetail.data.branch || null,
            stages: runDetail.data.stages || []
          };
        }
      }

      persist();
      render();
      showStatus('已同步最新云效数据并写入看板文件。');
    } catch (err) {
      showStatus('同步失败：' + (err && err.message ? err.message : String(err)));
    } finally {
      syncBtn.disabled = false;
    }
  });

  async function init() {
    render();
    if (window.orca && window.orca.document && typeof window.orca.document.session === 'function') {
      session = await window.orca.document.session();
      doc = parseDoc(session.value);
      session.onReplace(function (next) {
        doc = parseDoc(next);
        render();
      });
      render();
    }
    if (window.orca && typeof window.orca.on === 'function') {
      window.orca.on('theme', function (theme) {
        document.documentElement.classList.toggle('light', theme && theme.colorScheme === 'light');
      });
    }
  }

  void init();
})();

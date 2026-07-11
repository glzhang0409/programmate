// 航辅导 - 智能编程辅导系统 JavaScript
// ==================== 全局变量 ====================

const API_PREFIX = '/api';

const KNOWLEDGE_POINTS = [
    '数组', '队列', '栈', '链表', '哈希表', '散列表', '堆', '优先队列',
    '树', '二叉树', '二叉搜索树', 'AVL', '红黑树', 'B树', '字典树', 'Trie',
    '图', 'DFS', 'BFS', '最短路', '最小生成树', '拓扑排序',
    '排序', '查找', '动态规划', '贪心', '回溯', '递归'
];

const WEEKLY_KNOWLEDGE_GROUPS = [
    { week: '第1-5周', topics: ['数组', '链表', '查找'] },
    { week: '第6周', topics: ['栈'] },
    { week: '第7周', topics: ['队列', '优先队列', '堆'] },
    { week: '第8-10周', topics: ['树', '二叉树', '二叉搜索树', 'AVL', '堆'] },
    { week: '第11-13周', topics: ['图', 'DFS', 'BFS', '最小生成树', '最短路'] },
    { week: '第14周', topics: ['查找', 'B树', '哈希表', '散列表'] },
    { week: '第15-16周', topics: ['排序', '堆'] },
    { week: '测试专区', topics: ['真实星链问题'] }
];

// ==================== 测试知识点：真实星链问题（固定题目） ====================
const STARLINK_PROBLEM_CONTENT = `## 真实星链问题 —— 分布式并行排序

---

### 【题目背景】

在类似"星链"的低轨卫星互联网场景中，系统面临着极端的并发业务挑战。假设现有一个由 $S = 10{,}000$ 颗卫星组成的分布式网络，全球有 $N = 1{,}000{,}000$ 个用户并发发起网络接入和带宽申请请求。系统需要对这些请求进行 **全局优先级排序**，以实现合理的并发调度。

---

### 【题目描述】

每个卫星节点 $i$ 初始接收到由其覆盖范围内的用户发来的请求列表 $L_i$（每个节点的列表长度不一，但全网总请求数为 $N$）。每个请求由以下数据结构表示：

\`\`\`java
class Request {
    String userId;     // 用户ID
    int priority;      // 业务优先级 (1-100，数值越大优先级越高，如紧急救援为100，普通浏览为10)
    long timestamp;    // 请求发起的精确时间戳
    int satId;         // 当前接入的卫星ID
}
\`\`\`

#### 排序规则（业务逻辑）

1. **首先**按照 \`priority\` **降序**排序（高优先级优先）。
2. 如果优先级相同，则按照 \`timestamp\` **升序**排序（先到先得）。

#### 已知场景特征

- **局部接近有序：** 由于单颗卫星接入的请求通常是按时间顺序到达的，且同一区域的用户优先级分布有一定规律，因此单颗卫星内部的请求列表 $L_i$ 是 **"接近有序"** 的。
- **星间链路瓶颈：** 卫星与卫星之间、卫星与地面站之间的网络带宽有限，需要极力避免将所有 100 万条数据集中发送到同一个中心节点进行单机排序（会造成网络拥塞和内存溢出）。

---

### 【你的任务】

假设最终有 $K = 50$ 个地面分布式计算中心来共同处理排好序的数据。

> **请设计一种分布式并行排序算法，完成这百万级请求的全局排序。**
`;

// ==================== 作业模式数据 ====================
// 作业模式标记
let homeworkMode = false;       // 是否处于作业模式
let isPushMode = false;          // 是否处于题目推送模式
let pushProblems = [];           // 推送模式题目列表（由 init_push_session 返回）
let currentPushProblemIdx = 0;   // 推送模式当前题目索引
const GUIDANCE_MODULE_TYPES = ['思路', '框架', '伪代码', '核心语句'];
const PUSH_CHAIN_MODULE_TYPES = ['框架', '伪代码', '核心语句'];
let pushCurrentAvailableModules = new Set(); // 当前推送题自带的题库标准模块
let currentHomeworkId = '';      // 当前作业ID，如 'homework0'
let currentHomeworkProblemIdx = 0; // 当前题目索引
let homeworkHasPregenModules = false; // 当前作业题是否有预生成的教学资产
let currentCategory = 'knowledge'; // 当前选择页分类（已隐藏作业，仅保留知识点）

// 作业数据从 homework_data.js 中加载（HOMEWORK_DATA 全局变量）

let selectedTopic = null;
let sessionId = null;
let currentDifficulty = '简单';
let currentModel = 'loopcoder40b';
let currentLeftType = '题目';
let currentRightType = null;
let monacoEditorReady = false;
let problemContent = '';

// 代码诊断状态 - 用于控制代码优化按钮
let diagnosisHasErrors = true; // 默认有错误，诊断通过后设为false

// 代码提交正确状态 - 用于控制诊断/反例/优化按钮
let codeIsCorrect = false;

// 右侧模块生成锁定状态 - 代码诊断/反例/代码优化/复杂度分析互斥
let isRightModuleGenerating = false;
let currentRightGeneratingType = null;
let rightModuleGenerationToken = 0;
let rightModuleEditorChangeDisposable = null;
let rightModuleLastObservedCode = '';
let rightModuleServerClearTimer = null;
let rightModuleResultCache = {
    level1: null,
    '反例': null,
    level3: null,
    '复杂度': null
};
const RIGHT_MODULE_STALE_ERROR = 'RIGHT_MODULE_STALE_CODE';

// 模块生成锁定状态
let isModuleGenerating = false;
let currentGeneratingModule = null;

// 多窗口管理变量
const MAX_PANELS = 5;
let floatingPanels = new Map(); // panelId -> { id, icon, title, content, position, isMinimized, isMaximized, preMaximizePosition, zIndex }
let panelZIndexCounter = 1000; // 用于管理窗口层级
let activePanelId = null; // 当前激活（最前面）的窗口ID

// 拖拽和调整大小状态（每个窗口独立）
let dragState = { isDragging: false, panelId: null, offset: { x: 0, y: 0 } };
let resizeState = { isResizing: false, panelId: null, direction: '', initialSize: { width: 0, height: 0 }, initialPos: { x: 0, y: 0, left: 0, top: 0 } };

// 兼容旧变量（部分代码可能还在使用）
let floatingPanelVisible = false;
let currentPanelId = null;
let minimizedPanels = [];

// 流式请求管理 - 防止面板内容串台
let activeAbortControllers = new Map(); // panelId -> AbortController
let panelContentReady = new Map(); // panelId -> boolean (内容是否已生成完毕)
let panelStreamBuffers = new Map(); // panelId -> { fullText, type, completed } 每个面板独立的流式缓冲区
let panelIdByType = new Map(); // type(title) -> panelId 记录每个模块类型对应的面板ID

// 追问悬浮小人对应的模块类型列表（这些模块使用悬浮小人追问，不显示内联追问按钮）
const AVATAR_FOLLOWUP_MODULES = ['思路', '框架', '伪代码', '核心语句'];

// 当前登录学生信息
let currentStudentInfo = null;
let currentEvaluationMode = 'ai';
let currentProblemMeta = { has_test_cases: false, test_case_count: 0, evaluation_mode: 'ai' };

function updateEvaluationModeControl(meta = {}) {
    currentProblemMeta = {
        ...currentProblemMeta,
        ...meta
    };
    const select = document.getElementById('evaluation-mode-select');
    if (!select) return;

    const testcaseOption = select.querySelector('option[value="testcase"]');
    const hasTestCases = !!currentProblemMeta.has_test_cases;
    if (testcaseOption) {
        testcaseOption.disabled = !hasTestCases;
        testcaseOption.textContent = hasTestCases
            ? `测试点评测${currentProblemMeta.test_case_count ? ` (${currentProblemMeta.test_case_count})` : ''}`
            : '测试点评测（暂不可用）';
    }

    const preferredMode = hasTestCases
        ? (currentProblemMeta.evaluation_mode || 'testcase')
        : 'ai';
    currentEvaluationMode = preferredMode === 'testcase' && hasTestCases ? 'testcase' : 'ai';
    select.value = currentEvaluationMode;
}

function syncCurrentModelFromSession(model) {
    if (!model) return;
    const selector = document.getElementById('model-selector');
    if (selector && selector.querySelector(`option[value="${model}"]`)) {
        currentModel = model;
        selector.value = model;
        selector.className = 'model-selector ' + model;
    }
}

async function refreshEvaluationModeFromSession() {
    try {
        const resp = await fetch(`${API_PREFIX}/xiaohang/get_session_status`, {
            credentials: 'include'
        });
        if (!resp.ok) return;
        const data = await resp.json();
        updateEvaluationModeControl(data);
        syncCurrentModelFromSession(data.model);
    } catch (err) {
        console.warn('刷新评测方式失败:', err);
    }
}

/**
 * 从 URL 中提取 cgtoken 并发送给后端验证，自动识别学生身份
 */
function verifyCgToken() {
    const urlParams = new URLSearchParams(window.location.search);
    const cgtoken = urlParams.get('cgtoken');
    if (!cgtoken) return;

    fetch(`${API_PREFIX}/auth/verify_token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ cgtoken: cgtoken })
    })
    .then(res => res.json())
    .then(data => {
        if (data.student_id) {
            currentStudentInfo = data;
            console.log('学生认证成功:', data.student_id);
        } else {
            console.warn('cgtoken 验证失败:', data.error);
        }
    })
    .catch(err => {
        console.error('cgtoken 验证请求失败:', err);
    });
}

// ==================== 页面初始化 ====================

document.addEventListener('DOMContentLoaded', function() {
    // ---- 希冀平台 cgtoken 鉴权 ----
    verifyCgToken();

    const backHomeBtn = document.getElementById('back-home-btn');
    const evaluationModeSelect = document.getElementById('evaluation-mode-select');
    if (evaluationModeSelect) {
        evaluationModeSelect.addEventListener('change', (e) => {
            currentEvaluationMode = e.target.value;
        });
        updateEvaluationModeControl();
    }
    if (backHomeBtn) {
        const urlParams = new URLSearchParams(window.location.search);
        const cgtoken = urlParams.get('cgtoken');
        const labtoken = urlParams.get('labtoken');
        let href = 'https://judge.buaa.edu.cn/vdir/hfdindex';
        const params = [];
        if (cgtoken) params.push('cgtoken=' + cgtoken);
        if (labtoken) params.push('labtoken=' + labtoken);
        if (params.length) href += '?' + params.join('&');
        // 将真实首页链接同步到入口页面的返回按钮
        const entranceBackBtn = document.getElementById('entrance-back-home-btn');
        if (entranceBackBtn) entranceBackBtn.href = href;
        // 点击"返回主页"时进入入口选择页面，而非直接跳转外部链接
        backHomeBtn.addEventListener('click', function(e) {
            e.preventDefault();
            document.getElementById('selection-page').classList.add('hidden');
            document.getElementById('entrance-page').classList.remove('hidden');
        });
    }

    initKnowledgeGrid();
    initMermaid();

    // 支持重复点击相同难度重新出题
    // 思路：下拉展开时临时清除选中项，这样无论选哪个都会触发 change
    const diffSel = document.getElementById('difficulty-selector');
    if (diffSel) {
        let savedValue = diffSel.value;
        diffSel.addEventListener('mousedown', function() {
            savedValue = this.value;
            this.selectedIndex = -1;  // 清除选中，确保 change 一定触发
        });
        diffSel.addEventListener('change', function() {
            savedValue = this.value;
            // onchange 在 HTML 上已绑定，会自动调用 onDifficultyChange
        });
        diffSel.addEventListener('blur', function() {
            // 如果用户点开下拉后没选就关闭了，恢复原来的值
            if (this.selectedIndex === -1) {
                this.value = savedValue;
            }
        });
    }

    // 返回选择页面按钮
    const backBtn = document.getElementById('back-selection-page');
    if (backBtn) {
        backBtn.addEventListener('click', backToSelectionPage);
    }
});

// 进入知识点练习模式（从入口页面）
function enterKnowledgeMode() {
    isPushMode = false;
    unlockPushLanguageSelector();
    const badge = document.getElementById('push-mode-badge');
    if (badge) badge.classList.add('hidden');
    document.getElementById('entrance-page').classList.add('hidden');
    document.getElementById('selection-page').classList.remove('hidden');
}

function lockPushLanguageToC(resetCode = true) {
    const selector = document.getElementById('language-selector');
    if (!selector) return;
    selector.value = 'c';
    const cOption = selector.querySelector('option[value="c"]');
    if (cOption) cOption.textContent = 'C 语言（推送固定）';
    selector.disabled = true;
    selector.title = '题目推送模式使用 C 语言题库，测试点评测使用 C 编译器';
    if (monacoEditorReady && typeof MonacoEditorManager !== 'undefined') {
        MonacoEditorManager.setLanguage('c');
    }
    if (resetCode) {
        setEditorCode(getDefaultCode('c'));
    }
}

function unlockPushLanguageSelector() {
    const selector = document.getElementById('language-selector');
    if (!selector) return;
    const cOption = selector.querySelector('option[value="c"]');
    if (cOption) cOption.textContent = 'C 语言';
    selector.disabled = false;
    selector.title = '';
}

function normalizeGuidanceModuleList(modules) {
    if (!Array.isArray(modules)) return [];
    return modules.filter(name => GUIDANCE_MODULE_TYPES.includes(name));
}

function setPushAvailableModules(modules) {
    pushCurrentAvailableModules = new Set(normalizeGuidanceModuleList(modules));
}

function markPushAvailableModulesReady(modules = Array.from(pushCurrentAvailableModules)) {
    const available = new Set(normalizeGuidanceModuleList(modules));
    if (available.size === 0) return;

    available.forEach(name => {
        pregeneratedModules.add(name);
        updateModuleButtonStatus(name, 'ready');
    });

    if (available.has('思路')) {
        analysisGenerated = true;
        bgAnalysisStarted = true;
        bgAnalysisCompleted = true;
        bgAnalysisText = '[pregenerated]';
    }
    if (available.has('框架')) {
        frameworkGenerated = true;
    }
    if (available.has('核心语句')) {
        bgCoreStarted = true;
        bgCoreCompleted = true;
        bgCoreText = '[pregenerated]';
    }
    if (PUSH_CHAIN_MODULE_TYPES.every(name => available.has(name))) {
        pregenerateStarted = true;
    }
}

function triggerPushBackgroundChain() {
    markPushAvailableModulesReady();

    if (GUIDANCE_MODULE_TYPES.every(name => pushCurrentAvailableModules.has(name))) {
        console.log('[推送模式] 当前题已有完整题库标准教学资产，跳过后台AI链');
        return;
    }

    if (pushCurrentAvailableModules.has('思路')) {
        console.log('[推送模式] 已有题库智能审题，仅生成缺失的后续模块');
        triggerPregenerateFramework();
    } else {
        console.log('[推送模式] 无完整题库模块，仅生成缺失的提示模块，不生成正确答案');
        bgGenerateAnalysis();
    }
}

// 进入题目推送模式：跳过知识点选择，根据全量代码诊断结果推送多道定制题目
async function enterPushMode() {
    // ── 1. 立即显示做题界面 ──
    document.getElementById('entrance-page').classList.add('hidden');
    document.getElementById('practice-page').classList.add('active');
    document.body.classList.add('practice-mode');
    if (typeof initResizers === 'function') initResizers();
    updateEvaluationModeControl({ evaluation_mode: 'ai', has_test_cases: false, test_case_count: 0 });
    restoreKnowledgeDifficultySelector();
    initMonacoEditor();

    const display = document.getElementById('left-content-display');
    display.innerHTML = '<p class="loading" style="text-align:center;padding:40px;">正在分析代码诊断结果，生成个性化推送题目...</p>';

    // ── 2. 调用后端初始化推送会话 ──
    let data;
    try {
        const resp = await fetch(`${API_PREFIX}/push/init_push_session`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include'
        });
        data = await resp.json();

        if (!resp.ok) {
            const code = data.error_code || '';
            if (code === 'NO_STUDENT') {
                display.innerHTML = '<p style="text-align:center;color:#e74c3c;padding:40px 20px;">⚠️ 未找到学生信息，请检查登录状态或 cgtoken</p>';
            } else {
                display.innerHTML = `<p style="text-align:center;color:#e74c3c;padding:40px 20px;">⚠️ ${data.error || '初始化推送会话失败，请重试'}</p>`;
            }
            return;
        }
    } catch (err) {
        console.error('[PushMode] 网络错误:', err);
        display.innerHTML = '<p style="text-align:center;color:#e74c3c;padding:40px 20px;">⚠️ 网络错误，请重试</p>';
        return;
    }

    // ── 3. 保存多题列表，标记推送模式 ──
    sessionId = data.session_id;
    isPushMode = true;
    pushProblems = data.problems || [];
    currentPushProblemIdx = 0;
    pushCurrentAvailableModules.clear();
    lockPushLanguageToC(true);

    const badge = document.getElementById('push-mode-badge');
    if (badge) badge.classList.remove('hidden');

    // 异常提示
    const hint = data.error_hint;
    if (hint === 'NO_DIAGNOSIS') {
        console.warn('[PushMode] 暂无该学生的代码诊断结果，已回退到默认题目');
    } else if (hint === 'NO_TOPICS') {
        console.warn('[PushMode] 诊断中未发现明确薄弱知识点，已回退到默认题目');
    }

    if (pushProblems.length === 0) {
        display.innerHTML = '<p style="color:#e74c3c;text-align:center;padding:40px;">暂无可推送的题目，请联系教师</p>';
        return;
    }

    // ── 4. 设置题目导航选择器（替换难度下拉） ──
    setupPushDifficultySelector();

    // ── 5. 加载第一道题 ──
    await loadPushProblem(0);
}

// 设置推送模式题目选择器（替换难度下拉框）
function setupPushDifficultySelector() {
    const selector = document.getElementById('difficulty-selector');
    if (!selector) return;

    selector.innerHTML = '';
    pushProblems.forEach((prob, idx) => {
        const opt = document.createElement('option');
        opt.value = idx;
        opt.textContent = `第${idx + 1}题 · ${prob.knowledge_point || ''}`;
        selector.appendChild(opt);
    });
    selector.value = currentPushProblemIdx;
    selector.className = 'difficulty-selector 简单';

    selector.onchange = function() {
        const newIdx = Number.parseInt(this.value, 10);
        switchPushProblem(newIdx);
    };
}

// 加载指定序号的推送题目（切换题目时的渲染逻辑）
async function loadPushProblem(idx) {
    if (!pushProblems || !Number.isInteger(idx) || idx < 0 || idx >= pushProblems.length) return false;

    const previousIdx = currentPushProblemIdx;
    const previousProblemContent = problemContent;
    const problem = pushProblems[idx];
    const display = document.getElementById('left-content-display');

    try {
        // 先同步后端当前题（含测试点、模块缓存和评测模式），成功后再渲染前端题面
        await selectPushProblemOnBackend(idx);
        await refreshEvaluationModeFromSession();
    } catch (e) {
        console.error('[推送模式] 题目切换失败:', e);
        currentPushProblemIdx = previousIdx;
        problemContent = previousProblemContent;
        const selector = document.getElementById('difficulty-selector');
        if (selector) selector.value = previousIdx;
        if (!previousProblemContent && display) {
            display.innerHTML = '<p style="text-align:center;color:#e74c3c;padding:40px 20px;">题目切换失败，请重试</p>';
        }
        alert('题目切换失败，请重试');
        return false;
    }

    currentPushProblemIdx = idx;
    const selector = document.getElementById('difficulty-selector');
    if (selector) selector.value = idx;

    // 构建推荐原因横幅
    const kp = problem.knowledge_point || '';
    const reason = problem.reason || '';
    const reasonBanner = reason
        ? `<div class="push-reason-banner">` +
          `<span class="push-reason-icon">📊</span>` +
          `<span class="push-reason-text">${escapeHtml(reason)}</span>` +
          `<span class="push-kp-tag">${escapeHtml(kp)}</span>` +
          `</div>`
        : '';

    // 渲染题目内容
    problemContent = problem.problem || '';
    display.innerHTML = reasonBanner + renderMarkdown(problemContent);
    highlightCode(display);

    if (typeof setActiveLeftButton === 'function') setActiveLeftButton('题目');
    currentLeftType = '题目';
    return true;
}

// 通知后端切换当前推送题目，并根据是否有预生成模块决定后台处理方式
async function selectPushProblemOnBackend(idx) {
    const resp = await fetch(`${API_PREFIX}/push/select_push_problem`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ problem_index: idx })
    });
    const result = await resp.json().catch(() => ({}));

    if (!resp.ok || !result.success) {
        throw new Error(result.error || '题目切换失败');
    }

    const fallbackModules = pushProblems[idx] ? pushProblems[idx].available_modules : [];
    const availableModules = normalizeGuidanceModuleList(result.available_modules || fallbackModules);
    setPushAvailableModules(availableModules);
    if (pushProblems[idx]) pushProblems[idx].available_modules = availableModules;
    triggerPushBackgroundChain();

    return result;
}

// 切换推送题目（与 switchHomeworkProblem 逻辑一致，完整清理后加载新题）
async function switchPushProblem(newIdx) {
    if (!pushProblems || !Number.isInteger(newIdx) || newIdx < 0 || newIdx >= pushProblems.length) return;

    // 1. 中止所有正在进行的流式请求
    for (const [, controller] of activeAbortControllers) {
        try { controller.abort(); } catch(e) {}
    }
    activeAbortControllers.clear();

    // 2. 关闭所有浮动面板
    const allPanelIds = Array.from(floatingPanels.keys());
    for (const panelId of allPanelIds) {
        const panelEl = document.getElementById(`floating-panel-${panelId}`);
        if (panelEl) panelEl.remove();
    }
    floatingPanels.clear();
    panelIdByType.clear();
    panelStreamBuffers.clear();
    panelContentReady.clear();
    currentPanelId = null;
    activePanelId = null;
    floatingPanelVisible = false;
    panelZIndexCounter = 1000;

    // 3. 清理最小化气泡、追问小窗、悬浮小人
    if (typeof renderBubbles === 'function') renderBubbles();
    if (typeof closeFollowupChat === 'function') closeFollowupChat();
    if (typeof hideFloatingAvatar === 'function') hideFloatingAvatar();
    if (typeof followupChatHistory !== 'undefined') followupChatHistory = {};
    if (typeof currentGuidanceType !== 'undefined') currentGuidanceType = null;

    // 4. 解锁模块按钮
    isModuleGenerating = false;
    currentGeneratingModule = null;
    isRightModuleGenerating = false;
    currentRightGeneratingType = null;
    if (typeof unlockModuleButtons === 'function') unlockModuleButtons();

    // 5. 重置预生成状态
    pregenerateStarted = false;
    pregeneratedModules.clear();
    pregeneratingModule = null;
    analysisGenerated = false;
    frameworkGenerated = false;
    homeworkHasPregenModules = false;
    resetBackgroundCache();

    // 6. 清理 Mermaid 残留
    if (typeof cleanupMermaidErrors === 'function') cleanupMermaidErrors();

    // 7. 清空编辑器
    const lang = document.getElementById('language-selector').value;
    setEditorCode(getDefaultCode(lang));
    if (typeof MonacoEditorManager !== 'undefined' && MonacoEditorManager.clearDiagnosisMarkers) {
        MonacoEditorManager.clearDiagnosisMarkers();
    }
    diagnosisHasErrors = true;
    codeIsCorrect = false;

    // 8. 清空右侧内容
    document.getElementById('right-content-display').innerHTML =
        '<p style="color: #8899aa; text-align: center;">点击上方按钮获取提示或分析结果</p>';
    currentRightType = null;
    document.querySelectorAll('.right-toolbar-left .toolbar-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    if (typeof updateRightButtonsAfterSubmit === 'function') updateRightButtonsAfterSubmit();

    // 9. 加载新题目（同步后端状态，渲染内容）
    await loadPushProblem(newIdx);
}

// 返回选择页面
function backToSelectionPage() {
    // 清理所有浮动面板
    const allPanelIds = Array.from(floatingPanels.keys());
    for (const panelId of allPanelIds) {
        const panelEl = document.getElementById(`floating-panel-${panelId}`);
        if (panelEl) panelEl.remove();
    }
    floatingPanels.clear();
    panelIdByType.clear();
    panelStreamBuffers.clear();
    panelContentReady.clear();
    currentPanelId = null;
    activePanelId = null;
    floatingPanelVisible = false;
    panelZIndexCounter = 1000;

    // 清理最小化气泡
    if (typeof renderBubbles === 'function') renderBubbles();

    // 关闭追问小窗和悬浮小人
    if (typeof closeFollowupChat === 'function') closeFollowupChat();
    if (typeof hideFloatingAvatar === 'function') hideFloatingAvatar();
    if (typeof followupChatHistory !== 'undefined') followupChatHistory = {};
    if (typeof currentGuidanceType !== 'undefined') currentGuidanceType = null;

    // 清理 Mermaid 残留
    cleanupMermaidErrors();

    // 重置页面状态
    document.body.classList.remove('practice-mode');
    document.getElementById('practice-page').classList.remove('active');

    // 推送模式：返回入口选择页面；知识点/作业模式：返回选择页面
    if (isPushMode) {
        isPushMode = false;
        const badge = document.getElementById('push-mode-badge');
        if (badge) badge.classList.add('hidden');
        document.getElementById('entrance-page').classList.remove('hidden');
    } else {
        document.getElementById('selection-page').classList.remove('hidden');
    }

    // 重置作业模式状态
    homeworkMode = false;
    currentHomeworkId = '';
    currentHomeworkProblemIdx = 0;

    // 重置推送模式状态，恢复难度选择器
    pushProblems = [];
    currentPushProblemIdx = 0;
    pushCurrentAvailableModules.clear();
    unlockPushLanguageSelector();
    restoreKnowledgeDifficultySelector();

    // 重置其他状态
    sessionId = null;
    problemContent = '';
    diagnosisHasErrors = true;
    codeIsCorrect = false;
    isModuleGenerating = false;
    currentGeneratingModule = null;
    isRightModuleGenerating = false;
    currentRightGeneratingType = null;
    pregenerateStarted = false;
    pregeneratedModules.clear();
    pregeneratingModule = null;
    analysisGenerated = false;
    frameworkGenerated = false;
    resetBackgroundCache();

    // 重新渲染知识点网格
    initKnowledgeGrid();

    // 恢复导航栏分类按钮的选中状态
    document.querySelectorAll('[id^="cat-btn-"]').forEach(btn => btn.classList.remove('selected'));
    const activeBtn = document.getElementById('cat-btn-' + currentCategory);
    if (activeBtn) activeBtn.classList.add('selected');
}

function initKnowledgeGrid() {
    function renderItem(title, count){
        const htmlString = `<button
                        style="height: 66px; overflow: hidden; display: flex;flex-direction: row; align-items: center; gap: 12px; background-color: #FBFCFD; border-radius: 16px; padding: 0px 8px; border: 1px solid #E8EAED; cursor: pointer;">
                        <svg width="44" height="44" viewBox="0 0 44 44" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <path
                                d="M38.9 19.5C37.8 19.5 36.9 20.4 36.9 21.5V33.4C36.9 34.8 35.7 36 34.3 36H9.6C8.2 36 7 34.8 7 33.4V9.6C7 8.2 8.2 7 9.6 7H22.4C23.5 7 24.4 6.1 24.4 5C24.4 3.9 23.5 3 22.4 3H9.6C6 3 3 6 3 9.6V33.4C3 37 6 40 9.6 40H34.3C37.9 40 40.9 37 40.9 33.4V21.5C40.9 20.4 40 19.5 38.9 19.5Z"
                                fill="#333333" />
                            <path d="M14 30L21 28L16 23L14 30Z" fill="#333333" />
                            <path d="M22.9999 26L40.9999 8L35.9999 3L17.9999 21L22.9999 26Z" fill="#333333" />
                        </svg>

                        <div style="display: flex; flex-direction: column; overflow: hidden; flex: 1;">
                            <span
                                style="font-size: 16px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left;"
                                title="${title}">${title}</span>
                            <div style="display: none; flex-direction: row; align-items: center; overflow: hidden; ">
                                <svg width="12" height="12" viewBox="0 0 12 12" fill="none"
                                    xmlns="http://www.w3.org/2000/svg">
                                    <path
                                        d="M10 10.5V9.5C10 8.96957 9.78929 8.46086 9.41421 8.08579C9.03914 7.71071 8.53043 7.5 8 7.5H4C3.46957 7.5 2.96086 7.71071 2.58579 8.08579C2.21071 8.46086 2 8.96957 2 9.5V10.5"
                                        stroke="#555555" stroke-linecap="round" stroke-linejoin="round" />
                                    <path
                                        d="M6 5.5C7.10457 5.5 8 4.60457 8 3.5C8 2.39543 7.10457 1.5 6 1.5C4.89543 1.5 4 2.39543 4 3.5C4 4.60457 4.89543 5.5 6 5.5Z"
                                        stroke="#555555" stroke-linecap="round" stroke-linejoin="round" />
                                </svg>
                                <span style="margin-left: 6px;font-size: 10px; color: #555555;">${count} 人学习</span>
                            </div>
                        </div>
                        <div
                            style="height: 28px; display: none; justify-content: center; align-items: center; padding: 0px 10px; background-color: #85C5FF; border-radius: 28px; font-size:  16px; color: #FFFFFF;">
                            开始学习
                        </div>
                    </button>`;
        const parser = new DOMParser();
        const doc = parser.parseFromString(htmlString, 'text/html');
        return doc.body.firstChild;
    }

    function renderWeekSection(group, isOpen = false) {
        const wrapper = document.createElement('div');
        wrapper.className = 'week-group';

        const header = document.createElement('button');
        header.className = 'week-group-header';
        header.type = 'button';
        header.innerHTML = `
            <div class="week-group-title">${group.week}</div>
            <div class="week-group-subtitle">推荐知识点：${group.topics.join('、')}</div>
            <div class="week-group-toggle">${isOpen ? '−' : '+'}</div>
        `;

        const body = document.createElement('div');
        body.className = 'week-group-body' + (isOpen ? ' open' : '');

        group.topics.forEach(topic => {
            const btn = renderItem(topic, 512);
            btn.className = 'knowledge-grid-button knowledge-choice-btn';
            btn.onclick = () => selectKnowledge(topic, btn);
            body.appendChild(btn);
        });

        header.onclick = () => {
            const open = body.classList.toggle('open');
            const toggle = header.querySelector('.week-group-toggle');
            if (toggle) toggle.textContent = open ? '−' : '+';
        };

        wrapper.appendChild(header);
        wrapper.appendChild(body);
        return wrapper;
    }

    const grid = document.getElementById('knowledge-grid');
    grid.innerHTML = '';

    if (currentCategory === 'knowledge') {
        // 知识点模式：按教学周分组展示推荐知识点
        WEEKLY_KNOWLEDGE_GROUPS.forEach((group, index) => {
            grid.appendChild(renderWeekSection(group, index === 0));
        });
    } else if (currentCategory.startsWith('homework')) {
        // 作业模式 - 显示题目列表
        const hwData = HOMEWORK_DATA[currentCategory];
        if (hwData) {
            hwData.problems.forEach((prob, idx) => {
                const btn = renderItem(prob.title, 512);
                btn.className = 'knowledge-grid-button knowledge-choice-btn';
                btn.onclick = () => selectHomeworkProblem(currentCategory, idx, btn);
                grid.appendChild(btn);
            });
        }
    }
}

// 切换选择页分类（知识点 / 作业）
function switchCategory(category) {
    currentCategory = category;
    // 更新左侧按钮样式
    document.querySelectorAll('[id^="cat-btn-"]').forEach(btn => btn.classList.remove('selected'));
    const activeBtn = document.getElementById('cat-btn-' + category);
    if (activeBtn) activeBtn.classList.add('selected');
    // 重新渲染右侧网格
    initKnowledgeGrid();
}

// 选择作业题目
async function selectHomeworkProblem(homeworkId, problemIdx, btn) {
    // 取消之前的选择
    document.querySelectorAll('.knowledge-btn').forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
    
    homeworkMode = true;
    currentHomeworkId = homeworkId;
    currentHomeworkProblemIdx = problemIdx;
    
    const hwData = HOMEWORK_DATA[homeworkId];
    const problem = hwData.problems[problemIdx];
    
    // 初始化作业会话
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/init_homework_session`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ homework_id: hwData.name })
        });
        
        const data = await response.json();
        if (response.ok) {
            sessionId = data.session_id;
            await enterHomeworkPracticePage(problem);
        } else {
            alert(data.error || '初始化失败');
        }
    } catch (error) {
        console.error('Error:', error);
        alert('网络错误，请重试');
    }
}

// 进入作业练习页面
async function enterHomeworkPracticePage(problem) {
    document.body.classList.add('practice-mode');
    document.getElementById('selection-page').classList.add('hidden');
    document.getElementById('practice-page').classList.add('active');
    
    // 初始化分割线
    if (typeof initResizers === 'function') initResizers();
    
    // 初始化Monaco编辑器
    initMonacoEditor();
    
    // 替换难度选择器为题目选择器
    setupHomeworkDifficultySelector();
    
    // 显示当前题目
    showHomeworkProblem(problem);
    
    // 将题目存入Redis，等待完成以确定是否有预生成内容
    await storeHomeworkProblemToBackend(problem);
}

// 设置作业模式的题目选择器（替换难度选择器）
function setupHomeworkDifficultySelector() {
    const selector = document.getElementById('difficulty-selector');
    if (!selector) return;
    
    const hwData = HOMEWORK_DATA[currentHomeworkId];
    if (!hwData) return;
    
    // 清空并重新填充选项
    selector.innerHTML = '';
    hwData.problems.forEach((prob, idx) => {
        const opt = document.createElement('option');
        opt.value = idx;
        opt.textContent = `第${idx + 1}题`;
        selector.appendChild(opt);
    });
    selector.value = currentHomeworkProblemIdx;
    
    // 修改样式
    selector.className = 'difficulty-selector 简单';
    
    // 替换onchange事件
    selector.onchange = function() {
        const newIdx = parseInt(this.value);
        switchHomeworkProblem(newIdx);
    };
}

// 切换作业题目
async function switchHomeworkProblem(newIdx) {
    const hwData = HOMEWORK_DATA[currentHomeworkId];
    if (!hwData || newIdx < 0 || newIdx >= hwData.problems.length) return;
    
    currentHomeworkProblemIdx = newIdx;
    const problem = hwData.problems[newIdx];
    
    // 全面清理状态（类似onDifficultyChange）
    // 1. 中止所有正在进行的流式请求
    for (const [panelId, controller] of activeAbortControllers) {
        try { controller.abort(); } catch(e) {}
    }
    activeAbortControllers.clear();
    
    // 2. 关闭所有浮动面板
    const allPanelIds = Array.from(floatingPanels.keys());
    for (const panelId of allPanelIds) {
        const panelEl = document.getElementById(`floating-panel-${panelId}`);
        if (panelEl) panelEl.remove();
    }
    floatingPanels.clear();
    panelIdByType.clear();
    panelStreamBuffers.clear();
    panelContentReady.clear();
    currentPanelId = null;
    activePanelId = null;
    floatingPanelVisible = false;
    panelZIndexCounter = 1000;
    
    // 3. 清理最小化气泡
    if (typeof renderBubbles === 'function') renderBubbles();
    
    // 4. 关闭追问小窗和悬浮小人
    if (typeof closeFollowupChat === 'function') closeFollowupChat();
    if (typeof hideFloatingAvatar === 'function') hideFloatingAvatar();
    if (typeof followupChatHistory !== 'undefined') followupChatHistory = {};
    if (typeof currentGuidanceType !== 'undefined') currentGuidanceType = null;
    
    // 5. 解锁模块按钮
    isModuleGenerating = false;
    currentGeneratingModule = null;
    isRightModuleGenerating = false;
    currentRightGeneratingType = null;
    if (typeof unlockModuleButtons === 'function') unlockModuleButtons();
    
    // 6. 重置预生成状态
    pregenerateStarted = false;
    pregeneratedModules.clear();
    pregeneratingModule = null;
    analysisGenerated = false;
    frameworkGenerated = false;
    homeworkHasPregenModules = false;
    resetBackgroundCache();
    
    // 7. 清理 Mermaid 残留
    if (typeof cleanupMermaidErrors === 'function') cleanupMermaidErrors();
    
    // 8. 清空编辑器
    const lang = document.getElementById('language-selector').value;
    setEditorCode(getDefaultCode(lang));
    if (typeof MonacoEditorManager !== 'undefined' && MonacoEditorManager.clearDiagnosisMarkers) {
        MonacoEditorManager.clearDiagnosisMarkers();
    }
    diagnosisHasErrors = true;
    codeIsCorrect = false;
    
    // 9. 清空右侧内容并重置右侧按钮状态
    document.getElementById('right-content-display').innerHTML = 
        '<p style="color: #8899aa; text-align: center;">点击上方按钮获取提示或分析结果</p>';
    currentRightType = null;
    document.querySelectorAll('.right-toolbar-left .toolbar-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    if (typeof updateRightButtonsAfterSubmit === 'function') updateRightButtonsAfterSubmit();
    
    // 10. 重置左侧按钮状态
    if (typeof setActiveLeftButton === 'function') setActiveLeftButton('题目');
    currentLeftType = '题目';
    
    // 11. 清空旧的 problemContent 防止残留
    problemContent = '';
    
    // 12. 先将新题目存入后端（同步等待，确保后端清除旧模块缓存后再继续）
    await storeHomeworkProblemToBackend(problem);
    
    // 13. 显示新题目
    showHomeworkProblem(problem);
}

// 显示作业题目
function showHomeworkProblem(problem) {
    const display = document.getElementById('left-content-display');
    problemContent = problem.description;
    display.innerHTML = renderMarkdown(problemContent);
    highlightCode(display);
}

// 将作业题目存入后端Redis（轻量级，不生成标准答案，立即返回）
async function storeHomeworkProblemToBackend(problem) {
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/switch_homework_problem`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
                problem_text: problem.description,
                homework_key: currentHomeworkId,
                problem_index: currentHomeworkProblemIdx,
                title: problem.title
            })
        });
        const result = await response.json();
        console.log('[作业模式-调试] switch_homework_problem 响应:', JSON.stringify(result));
        console.log('[作业模式-调试] response.ok:', response.ok, 'status:', response.status);
        console.log('[作业模式-调试] has_modules:', result && result.has_modules);
        homeworkHasPregenModules = !!(result && result.has_modules);

        if (homeworkHasPregenModules) {
            // 有预生成教学资产，直接标记所有前置条件和后台生成状态为已完成
            // 防止任何代码路径触发LoopCoder API调用
            analysisGenerated = true;
            frameworkGenerated = true;
            bgAnalysisStarted = true;
            bgAnalysisCompleted = true;
            bgAnalysisText = '[pregenerated]';
            bgCoreStarted = true;
            bgCoreCompleted = true;
            bgCoreText = '[pregenerated]';
            pregenerateStarted = true;
            pregeneratedModules.add('思路');
            pregeneratedModules.add('框架');
            pregeneratedModules.add('伪代码');
            pregeneratedModules.add('核心语句');
            // 更新按钮状态为已就绪（绿色徽标）
            ['思路', '框架', '伪代码', '核心语句'].forEach(t => updateModuleButtonStatus(t, 'ready'));
            console.log('[作业模式] 检测到预生成教学资产，四大模块可直接使用，所有后台AI链已禁止');
        } else {
            // 无预生成内容，走原有后台自动预生成链（智能审题 → 代码框架）
            triggerBackgroundChain();
        }
    } catch (e) {
        console.error('存储作业题目失败:', e);
    }
}

// 作业模式提交代码 - 使用测试用例判定
async function submitCodeHomework() {
    const code = getEditorCode().trim();
    if (!code || code === getDefaultCode('c').trim() || code === getDefaultCode('python').trim()) {
        alert('请先编写代码！');
        return;
    }
    
    const hwData = HOMEWORK_DATA[currentHomeworkId];
    if (!hwData) return;
    const problem = hwData.problems[currentHomeworkProblemIdx];
    if (!problem) return;
    
    const display = document.getElementById('right-content-display');
    display.innerHTML = '<p class="loading">正在评测中...</p>';
    
    // 清除右侧按钮激活状态
    document.querySelectorAll('.right-toolbar-left .toolbar-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/submit_code_homework`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
                code: code,
                test_cases: problem.testCases
            })
        });
        
        const result = await response.json();
        
        if (result.result === 'error') {
            display.innerHTML = `<p style="color: #e74c3c; text-align: center;">${result.message}</p>`;
            return;
        }
        
        // 渲染测试结果
        display.innerHTML = renderHomeworkResult(result);
        
        // 更新状态
        codeIsCorrect = result.all_passed;
        if (typeof updateRightButtonsAfterSubmit === 'function') updateRightButtonsAfterSubmit();
        
    } catch (error) {
        console.error('Error:', error);
        display.innerHTML = '<p style="color: #e74c3c; text-align: center;">提交失败，请重试</p>';
    }
}

// 渲染作业模式测试结果
function renderHomeworkResult(result) {
    const { passed, total, all_passed, results } = result;
    const percentage = Math.round((passed / total) * 100);
    
    let icon, title, bgGradient, borderColor, titleColor, iconBg;
    
    if (all_passed) {
        icon = '🎉';
        title = '恭喜，全部通过！';
        bgGradient = 'linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)';
        borderColor = '#86efac';
        titleColor = '#166534';
        iconBg = 'rgba(34, 197, 94, 0.1)';
    } else if (passed > 0) {
        icon = '⚠️';
        title = `通过 ${percentage}% 测试点（${passed}/${total}）`;
        bgGradient = 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)';
        borderColor = '#fcd34d';
        titleColor = '#92400e';
        iconBg = 'rgba(245, 158, 11, 0.1)';
    } else {
        icon = '❌';
        title = `未通过任何测试点（0/${total}）`;
        bgGradient = 'linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%)';
        borderColor = '#fca5a5';
        titleColor = '#991b1b';
        iconBg = 'rgba(239, 68, 68, 0.1)';
    }
    
    // 构建测试点详情（不显示测试数据）
    let detailHtml = '<div style="margin-top:16px;text-align:left;">';
    results.forEach(r => {
        const statusIcon = r.passed ? '✅' : '❌';
        const statusText = r.passed ? '通过' : (r.reason || '未通过');
        const statusColor = r.passed ? '#166534' : '#991b1b';
        const statusBg = r.passed ? '#dcfce7' : '#fee2e2';
        detailHtml += `<div style="display:flex;align-items:center;gap:8px;padding:6px 12px;margin:4px 0;border-radius:8px;background:${statusBg};">
            <span>${statusIcon}</span>
            <span style="color:${statusColor};font-size:13px;font-weight:500;">测试点 ${r.index}：${statusText}</span>
        </div>`;
    });
    detailHtml += '</div>';
    
    return `
    <div style="display:flex;align-items:center;justify-content:center;min-height:160px;padding:24px;">
        <div style="background:${bgGradient};border:2px solid ${borderColor};border-radius:16px;padding:32px 40px;text-align:center;max-width:520px;width:100%;box-shadow:0 4px 16px rgba(0,0,0,0.06);">
            <div style="width:64px;height:64px;border-radius:50%;background:${iconBg};display:flex;align-items:center;justify-content:center;margin:0 auto 16px;font-size:32px;">${icon}</div>
            <div style="font-size:22px;font-weight:700;color:${titleColor};margin-bottom:8px;">${title}</div>
            ${detailHtml}
        </div>
    </div>`;
}

function initMermaid() {
    if (typeof mermaid !== 'undefined') {
        mermaid.initialize({
            startOnLoad: false,
            theme: 'default',
            securityLevel: 'loose',
            flowchart: {
                useMaxWidth: true,
                htmlLabels: true,
                curve: 'basis',
                padding: 15
            },
            themeVariables: {
                fontSize: '14px'
            }
        });
        console.log('Mermaid initialized');
    }
}

// Mermaid渲染ID全局计数器，确保ID唯一
let mermaidRenderCounter = 0;

// 清理 Mermaid 渲染失败后残留在 document body 中的错误 SVG 元素
// Mermaid v10 在 render() 失败时会将带有 "Syntax error" 的 SVG 直接插入 body
function cleanupMermaidErrors() {
    document.querySelectorAll('body > #d2, body > [id^="d"], body > svg[aria-roledescription="error"]').forEach(el => el.remove());
    // 清理所有 body 直接子级中包含 "Syntax error" 文本的 SVG
    document.querySelectorAll('body > svg').forEach(svg => {
        if (svg.textContent && svg.textContent.includes('Syntax error')) {
            svg.remove();
        }
    });
    // 清理 Mermaid 可能创建的临时容器 div
    document.querySelectorAll('body > div[id^="dmermaid-"], body > div[id^="dfmermaid-"]').forEach(el => el.remove());
}

// Mermaid图表渲染函数
async function renderMermaidDiagrams(container) {
    if (typeof mermaid === 'undefined') {
        console.warn('Mermaid 库未加载');
        return;
    }
    
    // 查找所有 mermaid 代码块
    const mermaidBlocks = container.querySelectorAll('pre code.language-mermaid');
    
    for (let i = 0; i < mermaidBlocks.length; i++) {
        const block = mermaidBlocks[i];
        let code = block.textContent;
        const pre = block.parentElement;
        
        // 预处理Mermaid代码
        code = preprocessMermaidCode(code);
        
        // 创建可视化区域包装器
        const visualSection = document.createElement('div');
        visualSection.className = 'visualization-section';
        
        // 创建标题
        const titleDiv = document.createElement('div');
        titleDiv.className = 'visualization-section-title';
        titleDiv.innerHTML = '📊 可视化拆解';
        visualSection.appendChild(titleDiv);
        
        // 创建响应式Mermaid容器 - 宽度为容器的3/5
        const mermaidDiv = document.createElement('div');
        mermaidDiv.className = 'mermaid-responsive-container';
        
        try {
            const id = `mermaid-${Date.now()}-${i}-${mermaidRenderCounter++}`;
            const { svg } = await mermaid.render(id, code);
            mermaidDiv.innerHTML = svg;
        } catch (error) {
            console.warn('Mermaid 首次渲染失败，尝试激进清理后重试:', error.message || error);
            cleanupMermaidErrors();
            // 重试：更激进地清理特殊字符
            try {
                let retryCode = aggressiveMermaidSanitize(code);
                const retryId = `mermaid-retry-${Date.now()}-${i}-${mermaidRenderCounter++}`;
                const { svg } = await mermaid.render(retryId, retryCode);
                mermaidDiv.innerHTML = svg;
            } catch (retryError) {
                console.error('Mermaid 重试渲染也失败:', retryError);
                mermaidDiv.innerHTML = `<p style="color: #e74c3c; margin-bottom: 10px;">⚠️ 图表渲染失败</p>`;
                mermaidDiv.innerHTML += `<pre style="text-align: left; background: #f5f5f5; padding: 15px; border-radius: 8px; overflow-x: auto;"><code>${code}</code></pre>`;
            }
        } finally {
            cleanupMermaidErrors();
        }
        
        visualSection.appendChild(mermaidDiv);
        pre.parentNode.replaceChild(visualSection, pre);
    }
    
    // 同时处理直接的 mermaid 类 div
    const mermaidDivs = container.querySelectorAll('.mermaid:not(.mermaid-diagram):not(.mermaid-responsive-container)');
    for (let i = 0; i < mermaidDivs.length; i++) {
        const div = mermaidDivs[i];
        let code = preprocessMermaidCode(div.textContent);
        
        // 创建可视化区域包装器
        const visualSection = document.createElement('div');
        visualSection.className = 'visualization-section';
        
        // 创建标题
        const titleDiv = document.createElement('div');
        titleDiv.className = 'visualization-section-title';
        titleDiv.innerHTML = '📊 可视化拆解';
        visualSection.appendChild(titleDiv);
        
        // 创建响应式Mermaid容器
        const mermaidContainer = document.createElement('div');
        mermaidContainer.className = 'mermaid-responsive-container';
        
        try {
            const id = `mermaid-div-${Date.now()}-${i}-${mermaidRenderCounter++}`;
            const { svg } = await mermaid.render(id, code);
            mermaidContainer.innerHTML = svg;
        } catch (error) {
            console.warn('Mermaid div 首次渲染失败，尝试重试:', error.message || error);
            cleanupMermaidErrors();
            try {
                let retryCode = aggressiveMermaidSanitize(code);
                const retryId = `mermaid-div-retry-${Date.now()}-${i}-${mermaidRenderCounter++}`;
                const { svg } = await mermaid.render(retryId, retryCode);
                mermaidContainer.innerHTML = svg;
            } catch (retryError) {
                console.error('Mermaid div 重试也失败:', retryError);
                mermaidContainer.innerHTML = `<span style="color: #64748b;">📊 图表加载失败</span>`;
            }
        } finally {
            cleanupMermaidErrors();
        }
        
        visualSection.appendChild(mermaidContainer);
        div.parentNode.replaceChild(visualSection, div);
    }
}

// 预处理Mermaid代码，修复常见语法问题
function preprocessMermaidCode(code) {
    let processed = code.trim();
    
    // 【关键修复】先将单行代码格式化为多行
    if (processed.split('\n').length <= 2) {
        let firstArrowFound = false;
        processed = processed.replace(/\s+(--[->])/g, (match, arrow) => {
            if (!firstArrowFound) {
                firstArrowFound = true;
                return ' ' + arrow;
            }
            return '\n    ' + arrow;
        });
        
        if (processed.split('\n').length <= 2) {
            processed = processed.replace(/\s+([A-Z])\[/g, '\n    $1[');
            processed = processed.replace(/\s+([A-Z])\{/g, '\n    $1{');
        }
    }
    
    // 移除可能导致问题的特殊字符（中文引号等）
    processed = processed.replace(/[""'']/g, '');
    
    // 【核心修复】使用 Mermaid 的双引号语法 ["..."] 包裹节点文本
    // 这是 Mermaid 官方支持的转义方式，可以安全处理所有特殊字符
    processed = wrapNodeTextWithQuotes(processed);
    
    // 确保 style/classDef/class 语句在独立行（修复 AI 将其与节点定义放在同一行的问题）
    {
        const splitLines = [];
        processed.split('\n').forEach(line => {
            const m = line.match(/^(\s*\S.*?)\s{2,}((style|classDef|class)\s+\w.*)$/i);
            if (m) {
                splitLines.push(m[1]);
                splitLines.push(m[2]);
            } else {
                splitLines.push(line);
            }
        });
        processed = splitLines.join('\n');
    }

    // 修复未闭合的箭头标签 |xxx 但没有 |
    let lines = processed.split('\n');
    lines = lines.map(line => {
        if (!line.trim() || line.trim().startsWith('%%')) return line;
        let pipeCount = (line.match(/\|/g) || []).length;
        if (pipeCount % 2 === 1) {
            line = line + '|';
        }
        return line;
    });
    processed = lines.join('\n');
    
    return processed;
}

// 使用 Mermaid 双引号语法包裹节点文本，安全处理所有特殊字符
// 将 A[text] 转为 A["text"]，将 B{text} 转为 B{"text"}，将 C{{text}} 转为 C{{"text"}}
// 同时处理箭头标签 |text| 中的特殊字符
function wrapNodeTextWithQuotes(code) {
    let lines = code.split('\n');
    lines = lines.map(line => {
        let trimmed = line.trim();
        // 跳过空行、注释、声明行、end、subgraph、style/classDef 行
        if (!trimmed || trimmed.startsWith('%%') || 
            /^\s*(flowchart|graph)\s/i.test(trimmed) ||
            trimmed === 'end' ||
            /^\s*style\s/i.test(trimmed) ||
            /^\s*classDef\s/i.test(trimmed) ||
            /^\s*class\s/i.test(trimmed)) {
            return line;
        }
        
        // 处理 subgraph 行 - subgraph 名称不需要引号包裹（Mermaid 原生支持中文 subgraph 名称）
        if (/^\s*subgraph\s/.test(line)) {
            return line;
        }
        
        // 处理箭头标签 |text| 中的特殊字符 - 替换为安全字符
        line = line.replace(/\|([^|]+)\|/g, (match, content) => {
            let safe = content;
            safe = safe.replace(/\(/g, '（').replace(/\)/g, '）');
            safe = safe.replace(/\[/g, '【').replace(/\]/g, '】');
            safe = safe.replace(/\{/g, '｛').replace(/\}/g, '｝');
            safe = safe.replace(/"/g, '').replace(/'/g, '');
            safe = safe.replace(/\?/g, '');
            return '|' + safe + '|';
        });
        
        // 处理方括号节点 ID[text] → ID["text"]（已经是 ["..."] 的跳过）
        line = wrapBracketNodes(line);
        
        // 处理双花括号菱形节点 ID{{text}} → ID{{"text"}}
        line = line.replace(/(\w)\{\{([^}]*)\}\}/g, (match, prefix, content) => {
            if (content.startsWith('"') && content.endsWith('"')) return match;
            let safe = sanitizeNodeText(content);
            return prefix + '{{"' + safe + '"}}';
        });
        
        // 处理单花括号菱形节点 ID{text} → ID{"text"}（排除已处理的双花括号）
        line = line.replace(/(\w)\{([^{}]*)\}(?!\})/g, (match, prefix, content) => {
            if (content.startsWith('"') && content.endsWith('"')) return match;
            let safe = sanitizeNodeText(content);
            return prefix + '{"' + safe + '"}';
        });
        
        // 处理圆括号节点 ID(text) → ID("text")
        line = line.replace(/(\w)\(([^()]*)\)(?!\))/g, (match, prefix, content) => {
            if (content.startsWith('"') && content.endsWith('"')) return match;
            // 排除箭头标签中的内容（不应该出现在这里，但以防万一）
            let safe = sanitizeNodeText(content);
            return prefix + '("' + safe + '")';
        });
        
        // 处理双圆括号节点 ID((text)) → ID(("text"))
        line = line.replace(/(\w)\(\(([^()]*)\)\)/g, (match, prefix, content) => {
            if (content.startsWith('"') && content.endsWith('"')) return match;
            let safe = sanitizeNodeText(content);
            return prefix + '(("' + safe + '"))';
        });
        
        return line;
    });
    return lines.join('\n');
}

// 清理节点文本中的危险字符（用于双引号包裹内的文本）
function sanitizeNodeText(text) {
    let safe = text.trim();
    // 移除已有的引号（双引号在 ["..."] 内会破坏语法）
    safe = safe.replace(/"/g, '').replace(/'/g, '');
    // 替换方括号为中文方括号（] 在 ["..."] 内可能被误判为闭合符）
    safe = safe.replace(/\[/g, '【').replace(/\]/g, '】');
    // 替换圆括号为中文圆括号（() 是 Mermaid 节点形状分隔符，在文本中会导致解析错误）
    safe = safe.replace(/\(/g, '（').replace(/\)/g, '）');
    // 替换花括号为中文花括号（{} 是 Mermaid 菱形节点分隔符）
    safe = safe.replace(/\{/g, '｛').replace(/\}/g, '｝');
    // 移除问号（Mermaid 中可能导致问题）
    safe = safe.replace(/\?/g, '');
    return safe;
}

// 智能处理方括号节点：扫描行，找到 ID[...] 并包裹为 ID["..."]
function wrapBracketNodes(line) {
    let result = '';
    let i = 0;
    while (i < line.length) {
        if (line[i] === '[') {
            // 检查前面是否有节点ID
            let hasNodeId = i > 0 && /[\w]/.test(line[i - 1]);
            if (!hasNodeId && i > 0) {
                let j = i - 1;
                while (j >= 0 && /[\w]/.test(line[j])) j--;
                hasNodeId = j < i - 1;
            }

            if (hasNodeId) {
                // 找到最后一个 ] 作为闭合（在箭头或管道符之前）
                let lastBracket = -1;
                let depth = 0;
                for (let k = i + 1; k < line.length; k++) {
                    if (line[k] === '[') depth++;
                    if (line[k] === ']') {
                        if (depth > 0) { depth--; } 
                        else { lastBracket = k; }
                    }
                    if (line[k] === '-' && k + 1 < line.length && line[k + 1] === '-') break;
                    if (line[k] === '|') break;
                }
                
                // 如果没找到闭合括号，尝试找行尾最后一个 ]
                if (lastBracket === -1) {
                    for (let k = line.length - 1; k > i; k--) {
                        if (line[k] === ']') { lastBracket = k; break; }
                    }
                }
                
                // 如果还是没找到，添加闭合括号
                if (lastBracket === -1) {
                    let content = line.substring(i + 1);
                    let safe = sanitizeNodeText(content);
                    result += '["' + safe + '"]';
                    i = line.length;
                    continue;
                }

                let content = line.substring(i + 1, lastBracket);
                // 如果已经是 ["..."] 格式，跳过
                if (content.startsWith('"') && content.endsWith('"')) {
                    result += '[' + content + ']';
                } else {
                    let safe = sanitizeNodeText(content);
                    result += '["' + safe + '"]';
                }
                i = lastBracket + 1;
                continue;
            }
        }
        result += line[i];
        i++;
    }
    return result;
}

// fixUnclosedBrackets 和 fixParenthesesInNodes 已被 wrapNodeTextWithQuotes 替代

// 激进清理 Mermaid 代码 - 当首次渲染失败时使用
// 移除所有可能导致问题的特殊字符，只保留纯文本
function aggressiveMermaidSanitize(code) {
    let lines = code.split('\n');
    lines = lines.map(line => {
        let trimmed = line.trim();
        // 跳过声明行、空行、end、subgraph、style 等
        if (!trimmed || trimmed.startsWith('%%') || 
            /^\s*(flowchart|graph|stateDiagram|sequenceDiagram)\s/i.test(trimmed) ||
            trimmed === 'end' ||
            /^\s*(style|classDef|class|subgraph)\s/i.test(trimmed)) {
            return line;
        }
        
        // 对节点文本内容做激进清理：移除所有括号、逗号、特殊符号
        // 处理 ["..."] 格式
        line = line.replace(/\["([^"]*)"\]/g, (match, content) => {
            let safe = content.replace(/[()（）\[\]【】{}\{\}｛｝<>,，;；:：!！\?？#@$%^&*+=~`|\\\/]/g, ' ').replace(/\s+/g, ' ').trim();
            return '["' + safe + '"]';
        });
        // 处理 {{"..."}} 格式
        line = line.replace(/\{\{"([^"]*)"\}\}/g, (match, content) => {
            let safe = content.replace(/[()（）\[\]【】{}\{\}｛｝<>,，;；:：!！\?？#@$%^&*+=~`|\\\/]/g, ' ').replace(/\s+/g, ' ').trim();
            return '{{"' + safe + '"}}';
        });
        // 处理 {"..."} 格式
        line = line.replace(/\{"([^"]*)"\}/g, (match, content) => {
            let safe = content.replace(/[()（）\[\]【】{}\{\}｛｝<>,，;；:：!！\?？#@$%^&*+=~`|\\\/]/g, ' ').replace(/\s+/g, ' ').trim();
            return '{"' + safe + '"}';
        });
        // 处理箭头标签
        line = line.replace(/\|([^|]+)\|/g, (match, content) => {
            let safe = content.replace(/[()（）\[\]【】{}\{\}｛｝<>,，;；\?？]/g, ' ').replace(/\s+/g, ' ').trim();
            return '|' + safe + '|';
        });
        
        return line;
    });
    return lines.join('\n');
}

// ==================== 知识点选择 ====================

async function selectKnowledge(point, btn) {
    // 取消之前的选择
    document.querySelectorAll('.knowledge-choice-btn').forEach(b => b.classList.remove('selected'));
    
    // 选中当前
    btn.classList.add('selected');
    selectedTopic = point;
    
    // 退出作业模式
    homeworkMode = false;
    currentHomeworkId = '';
    currentHomeworkProblemIdx = 0;
    
    // === 测试知识点：真实星链问题 —— 固定题目，不走API生成 ===
    if (point === '真实星链问题') {
        try {
            const resp = await fetch(`${API_PREFIX}/xiaohang/init_session`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ topics: [point] })
            });
            const d = await resp.json();
            if (resp.ok) sessionId = d.session_id;
        } catch (e) { console.warn('测试知识点：会话初始化失败', e); }

        document.getElementById('selection-page').classList.add('hidden');
        document.getElementById('practice-page').classList.add('active');
        updateEvaluationModeControl({ evaluation_mode: 'ai', has_test_cases: false, test_case_count: 0 });
        restoreKnowledgeDifficultySelector();
        initMonacoEditor();

        const display = document.getElementById('left-content-display');
        problemContent = STARLINK_PROBLEM_CONTENT;
        display.innerHTML = renderMarkdown(problemContent);
        highlightCode(display);
        renderMath(display);

        // 将固定题目存入后端Redis，使智能审题等模块可用
        try {
            await fetch(`${API_PREFIX}/xiaohang/set_custom_problem`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ problem_text: STARLINK_PROBLEM_CONTENT })
            });
        } catch (e) { console.warn('测试知识点：题目存储失败', e); }
        return;
    }

    // 初始化会话并进入练习页面
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/init_session`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ topics: [point] })
        });
        
        const data = await response.json();
        if (response.ok) {
            sessionId = data.session_id;
            enterPracticePage();
        } else {
            alert(data.error || '初始化失败');
        }
    } catch (error) {
        console.error('Error:', error);
        alert('网络错误，请重试');
    }
}

function enterPracticePage() {
    document.getElementById('selection-page').classList.add('hidden');
    document.getElementById('practice-page').classList.add('active');
    updateEvaluationModeControl({ evaluation_mode: 'ai', has_test_cases: false, test_case_count: 0 });
    
    // 恢复难度选择器为知识点模式
    restoreKnowledgeDifficultySelector();
    
    // 初始化Monaco编辑器
    initMonacoEditor();
    
    // 生成第一道题目
    generateProblem();
}

// 恢复知识点模式的难度选择器
function restoreKnowledgeDifficultySelector() {
    const selector = document.getElementById('difficulty-selector');
    if (!selector) return;
    
    selector.innerHTML = '';
    ['简单', '中等', '困难'].forEach(d => {
        const opt = document.createElement('option');
        opt.value = d;
        opt.textContent = d;
        selector.appendChild(opt);
    });
    selector.value = currentDifficulty;
    selector.className = 'difficulty-selector ' + currentDifficulty;
    selector.onchange = function() {
        onDifficultyChange(this.value);
    };
}

// ==================== Monaco编辑器 ====================

async function initMonacoEditor() {
    try {
        await MonacoEditorManager.init('monaco-editor-container', {
            language: 'c',
            theme: 'vs',  // 使用白色主题
            fontSize: 14,
            minimap: false,
            glyphMargin: true,
            initialCode: getDefaultCode('c')
        });
        monacoEditorReady = true;
        bindRightModuleEditorChangeWatcher();
    } catch (error) {
        console.error('Monaco Editor 初始化失败:', error);
        fallbackToTextarea();
    }
}

function getDefaultCode(lang) {
    const templates = {
        c: `#include <stdio.h>

int main() {
    // 在这里编写你的代码
    
    return 0;
}`,
        python: `# 在这里编写你的Python代码

def main():
    pass

if __name__ == "__main__":
    main()`
    };
    return templates[lang] || templates.c;
}

function fallbackToTextarea() {
    const container = document.getElementById('monaco-editor-container');
    container.innerHTML = `<textarea id="code-editor-fallback" style="width:100%;height:100%;background:#fff;color:#333;border:none;padding:15px;font-family:Consolas,monospace;font-size:14px;resize:none;">${getDefaultCode('c')}</textarea>`;
    monacoEditorReady = false;
    const fallback = document.getElementById('code-editor-fallback');
    if (fallback) fallback.addEventListener('input', handleEditorCodeChanged);
    syncRightModuleCodeSnapshot();
}

function getEditorCode() {
    if (monacoEditorReady && typeof MonacoEditorManager !== 'undefined') {
        return MonacoEditorManager.getCode();
    }
    const fallback = document.getElementById('code-editor-fallback');
    return fallback ? fallback.value : '';
}

function setEditorCode(code) {
    if (monacoEditorReady && typeof MonacoEditorManager !== 'undefined') {
        MonacoEditorManager.setCode(code);
    } else {
        const fallback = document.getElementById('code-editor-fallback');
        if (fallback) {
            fallback.value = code;
            handleEditorCodeChanged();
        }
    }
}

function handleLanguageChange(lang) {
    if (isPushMode && lang !== 'c') {
        lockPushLanguageToC(true);
        alert('题目推送模式仅支持 C 语言，请使用 C 代码提交。');
        return;
    }

    // 先更新Monaco编辑器的语言
    if (monacoEditorReady && typeof MonacoEditorManager !== 'undefined') {
        MonacoEditorManager.setLanguage(lang);
    }
    // 然后设置对应语言的默认代码模板
    const newCode = getDefaultCode(lang);
    setEditorCode(newCode);
    
    // 通知后端语言变更（存入session）
    if (sessionId) {
        fetch(`${API_PREFIX}/xiaohang/change_language`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ language: getBackendLanguage() })
        }).catch(err => console.error('语言切换通知失败:', err));
    }
}

// 获取后端使用的语言标识（c -> C, python -> Python）
function getBackendLanguage() {
    if (isPushMode) return 'C';
    const lang = document.getElementById('language-selector').value;
    const langMap = { 'c': 'C', 'python': 'Python' };
    return langMap[lang] || 'C';
}

function toggleTheme() {
    if (monacoEditorReady && typeof MonacoEditorManager !== 'undefined') {
        MonacoEditorManager.toggleTheme();
    }
}

function clearEditor() {
    const code = getEditorCode().trim();
    if (code && !confirm('确定要清空代码吗？')) return;
    const lang = document.getElementById('language-selector').value;
    setEditorCode(getDefaultCode(lang));
    clearRightModuleGeneratedState({ clearDisplay: true, clearServer: true });
}


// ==================== 题目生成 ====================

async function generateProblem() {
    const display = document.getElementById('left-content-display');
    display.innerHTML = '<p class="loading">正在生成题目...</p>';
    clearRightModuleGeneratedState({ clearDisplay: true, clearServer: true });
    
    // 重置左侧按钮状态
    setActiveLeftButton('题目');
    currentLeftType = '题目';
    
    // 重置预生成状态
    pregenerateStarted = false;
    pregeneratedModules.clear();
    pregeneratingModule = null;
    analysisGenerated = false;
    frameworkGenerated = false;
    resetBackgroundCache();
    
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/generate_problem`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include'
        });
        
        if (!response.ok) throw new Error('生成题目失败');
        
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullText = '';
        
        display.innerHTML = '';
        
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            
            fullText += decoder.decode(value);
            display.innerHTML = renderMarkdown(fullText);
        }
        
        problemContent = fullText;
        highlightCode(display);
        await refreshEvaluationModeFromSession();
        // 题目生成完成，启动后台自动预生成链
        triggerBackgroundChain();
        
    } catch (error) {
        console.error('Error:', error);
        display.innerHTML = '<p style="color: #e74c3c;">生成题目失败，请重试</p>';
    }
}

// ==================== 左侧内容切换 ====================

// 需要互斥锁定的模块类型
const LOCKABLE_MODULES = ['思路', '框架', '伪代码', '核心语句'];

// 预生成状态跟踪
let pregenerateStarted = false;  // 是否已启动预生成
let pregeneratedModules = new Set();  // 已预生成完成的模块
let pregeneratingModule = null;  // 当前正在预生成的模块
let analysisGenerated = false;  // 智能审题是否已生成完成
let frameworkGenerated = false;  // 代码框架是否已生成（用于控制伪代码/代码补全的前置条件）

// 后台自动预生成缓存（无需用户点击，在题目/模块完成后自动触发）
let bgAnalysisText = null;       // 智能审题后台预生成内容
let bgAnalysisCompleted = false; // 智能审题是否完成
let bgAnalysisStarted = false;   // 智能审题是否已开始
let bgAnswerText = null;         // 正确答案后台预生成内容
let bgAnswerCompleted = false;   // 正确答案是否完成
let bgAnswerStarted = false;     // 正确答案是否已开始
let bgCoreText = null;           // 代码补全后台预生成内容
let bgCoreCompleted = false;     // 代码补全是否完成
let bgCoreStarted = false;       // 代码补全是否已开始

// 锁定模块按钮
function lockModuleButtons(currentType) {
    isModuleGenerating = true;
    currentGeneratingModule = currentType;
    
    // 禁用所有可锁定模块的按钮
    document.querySelectorAll('.left-toolbar-buttons .toolbar-btn').forEach(btn => {
        const btnType = btn.dataset.type;
        if (LOCKABLE_MODULES.includes(btnType) && btnType !== currentType) {
            btn.disabled = true;
            btn.classList.add('disabled');
            btn.style.opacity = '0.5';
            btn.style.cursor = 'not-allowed';
        }
    });
}

// 解锁模块按钮
function unlockModuleButtons() {
    isModuleGenerating = false;
    currentGeneratingModule = null;
    
    // 启用所有模块按钮
    document.querySelectorAll('.left-toolbar-buttons .toolbar-btn').forEach(btn => {
        btn.disabled = false;
        btn.classList.remove('disabled');
        btn.style.opacity = '';
        btn.style.cursor = '';
    });
}

function showContent(type) {
    // 检查是否有模块正在生成（仅对智能审题的流式生成做锁定）
    if (isModuleGenerating && type === '思路' && currentGeneratingModule === '思路') {
        alert('智能审题正在生成中，请稍候');
        return;
    }
    
    // 框架、伪代码、核心语句、正确答案 必须先等智能审题完成
    if (['框架', '伪代码', '核心语句', '正确答案'].includes(type) && !analysisGenerated) {
        if (bgAnalysisStarted) {
            alert('智能审题正在后台生成中，请稍候后再点击');
        } else {
            alert('请先点击「智能审题」生成分析内容');
        }
        return;
    }
    
    // 伪代码、核心语句 必须先点击代码框架
    if (['伪代码', '核心语句'].includes(type) && !frameworkGenerated) {
        alert('请先点击「代码框架」完成框架分解');
        return;
    }
    
    // 切换模块时关闭追问小窗（但不隐藏小人，等新模块加载完再决定）
    closeFollowupChat();
    // 如果切换到非悬浮小人模块，隐藏小人
    if (!AVATAR_FOLLOWUP_MODULES.includes(type)) {
        hideFloatingAvatar();
    }
    
    setActiveLeftButton(type);
    currentLeftType = type;
    
    // 题目描述显示在左侧面板
    if (type === '题目') {
        // 不关闭浮动窗口，只是切换左侧内容
        const display = document.getElementById('left-content-display');
        if (problemContent) {
            display.innerHTML = renderMarkdown(problemContent);
            highlightCode(display);
        } else {
            generateProblem();
        }
        return;
    }
    
    // 其他内容显示在浮动窗口
    const typeConfig = {
        '思路': { icon: '💭', title: '智能审题' },
        '框架': { icon: '🏗️', title: '代码框架' },
        '伪代码': { icon: '📋', title: '伪代码' },
        '核心语句': { icon: '🔑', title: '代码补全' },
        '正确答案': { icon: '✅', title: '正确答案' }
    };
    
    const config = typeConfig[type] || { icon: '📝', title: type };
    
    // 检查该模块是否已经有面板（已生成或正在生成）
    const existingPanelId = panelIdByType.get(config.title);
    const existingPanelData = existingPanelId ? floatingPanels.get(existingPanelId) : null;
    
    if (existingPanelData) {
        // 检查内容是否已生成完成
        const buffer = panelStreamBuffers.get(existingPanelId);
        const isCompleted = buffer ? buffer.completed : true;
        
        if (isCompleted) {
            // 内容已生成完成，直接恢复显示（不弹确认框）
            if (existingPanelData.isClosed) {
                // 面板被关闭过但内容还在，恢复显示
                restoreFromClosed(existingPanelId);
            } else if (existingPanelData.isMinimized) {
                // 面板被最小化，恢复显示
                restoreFromMinimized(existingPanelId);
            } else {
                // 面板仍然可见，置顶显示
                bringPanelToFront(existingPanelId);
            }
            currentPanelId = existingPanelId;
            return;
        } else {
            // 内容还在生成中，直接显示
            if (existingPanelData.isMinimized) {
                restoreFromMinimized(existingPanelId);
            } else {
                bringPanelToFront(existingPanelId);
            }
            currentPanelId = existingPanelId;
            return;
        }
    }
    
    openFloatingPanel(config.icon, config.title);
    
    // 记录该模块类型对应的面板ID
    panelIdByType.set(config.title, currentPanelId);
    
    // 作业模式：有预生成教学资产时，四大模块直接从后端加载，无需AI生成
    if (homeworkMode && homeworkHasPregenModules && ['思路', '框架', '伪代码', '核心语句'].includes(type)) {
        console.log(`[作业模式] 直接加载预生成内容: ${type}, homeworkMode=${homeworkMode}, flag=${homeworkHasPregenModules}`);
        // 初始化面板缓冲区
        panelStreamBuffers.set(currentPanelId, { fullText: '', type: type, completed: false, waiting: false });
        currentGuidanceType = type;
        loadPregeneratedToPanel(type, currentPanelId);
        // 显示悬浮小人
        if (AVATAR_FOLLOWUP_MODULES.includes(type) && typeof showFloatingAvatar === 'function') {
            showFloatingAvatar(type);
        }
        return;
    }
    
    if (type === '思路') {
        if (bgAnalysisCompleted && bgAnalysisText) {
            if (bgAnalysisText === '[pregenerated]') {
                // 推送模式/作业模式预生成内容存储在服务端，从 Redis 缓存加载
                getPregeneratedContent('思路');
            } else {
                // 后台已预生成完成，直接加载本地缓存内容
                loadBgContentToPanel('思路', currentPanelId);
            }
        } else if (bgAnalysisStarted) {
            // 后台正在生成，显示等待态，待完成后自动刷新
            const display = getFloatingPanelContent();
            if (display) display.innerHTML = '<p class="loading">正在生成智能审题，请稍候...</p>';
            panelStreamBuffers.set(currentPanelId, { fullText: '', type: '思路', completed: false, waitingForBg: true });
            currentGuidanceType = '思路';
        } else {
            // 未启动后台生成（兜底），执行原有流式生成
            getGuidanceToFloatingWithPregenerate(type);
        }
    } else if (type === '正确答案') {
        if (!homeworkMode && bgAnswerCompleted && bgAnswerText) {
            // 后台已预生成完成（知识点模式），直接加载
            loadBgContentToPanel('正确答案', currentPanelId);
        } else if (!homeworkMode && bgAnswerStarted && !bgAnswerCompleted) {
            // 后台正在生成，显示等待态
            const display = getFloatingPanelContent();
            if (display) display.innerHTML = '<p class="loading">正在获取正确答案，请稍候...</p>';
            panelStreamBuffers.set(currentPanelId, { fullText: '', type: '正确答案', completed: false, waitingForBg: true });
            currentGuidanceType = '正确答案';
        } else {
            // 作业模式或未启动后台生成，使用原有逻辑
            getCorrectAnswerToFloating();
        }
    } else if (['框架', '伪代码', '核心语句'].includes(type)) {
        if (type === '框架' || type === '伪代码' || pregeneratedModules.has(type)) {
            // 框架、伪代码：优先使用预生成内容
            getPregeneratedContent(type);
        } else if (type === '核心语句' && bgCoreCompleted && bgCoreText) {
            // 代码补全：后台已预生成完成，直接加载
            loadBgContentToPanel('核心语句', currentPanelId);
        } else if (type === '核心语句' && bgCoreStarted && !bgCoreCompleted) {
            // 代码补全：后台正在生成，显示等待态
            const display = getFloatingPanelContent();
            if (display) display.innerHTML = '<p class="loading">正在生成代码补全，请稍候...</p>';
            panelStreamBuffers.set(currentPanelId, { fullText: '', type: '核心语句', completed: false, waitingForBg: true });
            currentGuidanceType = '核心语句';
            if (AVATAR_FOLLOWUP_MODULES.includes('核心语句') && typeof showFloatingAvatar === 'function') {
                showFloatingAvatar('核心语句');
            }
        } else {
            // 伪代码/核心语句（未后台预生成）：基于最新框架分解重新生成
            regenerateModuleWithLeafNodes(type === '伪代码' ? '伪代码' : '核心语句');
            return;
        }
    } else {
        getGuidanceToFloating(type);
    }
}

// 智能审题生成完成后，触发后台预生成框架、伪代码、核心语句
async function triggerPregenerate() {
    if (pregenerateStarted) return;
    pregenerateStarted = true;
    pregeneratedModules.clear();
    pregeneratingModule = null;
    
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/pregenerate_all`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include'
        });
        
        if (!response.ok) {
            console.error('预生成请求失败');
            return;
        }
        
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            
            buffer += decoder.decode(value);
            const lines = buffer.split('\n');
            buffer = lines.pop(); // 保留不完整的行
            
            for (const line of lines) {
                if (!line.trim()) continue;
                try {
                    const msg = JSON.parse(line);
                    if (msg.status === 'generating') {
                        pregeneratingModule = msg.module;
                        console.log(`[预生成] 正在生成: ${msg.module}`);
                    } else if (msg.status === 'done') {
                        pregeneratedModules.add(msg.module);
                        pregeneratingModule = null;
                        console.log(`[预生成] 完成: ${msg.module}`);
                        // 如果有面板正在等待这个模块，刷新它
                        refreshWaitingPanel(msg.module);
                    } else if (msg.status === 'all_done') {
                        console.log('[预生成] 全部完成');
                    } else if (msg.status === 'error') {
                        console.error('[预生成] 错误:', msg.message);
                    }
                } catch (e) {
                    // 忽略解析错误
                }
            }
        }
    } catch (error) {
        console.error('预生成出错:', error);
    }
}

// ==================== 后台自动预生成链 ====================

// 清空后台预生成缓存（切换题目/模型时调用）
function resetBackgroundCache() {
    bgAnalysisText = null;
    bgAnalysisCompleted = false;
    bgAnalysisStarted = false;
    bgAnswerText = null;
    bgAnswerCompleted = false;
    bgAnswerStarted = false;
    bgCoreText = null;
    bgCoreCompleted = false;
    bgCoreStarted = false;
    resetAllModuleButtonStatuses();
}

// 更新左侧工具栏模块按钮的状态徽标
// status: 'ready'(绿点·已就绪) | 'loading'(橙点·生成中) | 'default'(无徽标)
function updateModuleButtonStatus(type, status) {
    const btn = document.querySelector(`.left-toolbar-buttons .toolbar-btn[data-type="${type}"]`);
    if (!btn) return;
    const existing = btn.querySelector('.btn-status-badge');
    if (existing) existing.remove();
    if (status === 'default') return;
    const badge = document.createElement('span');
    badge.className = `btn-status-badge btn-status-${status}`;
    badge.title = status === 'ready' ? '已就绪，点击即现' : '后台生成中...';
    btn.appendChild(badge);
}

// 重置所有模块按钮徽标（切换题目/模型时调用）
function resetAllModuleButtonStatuses() {
    ['思路', '框架', '伪代码', '核心语句'].forEach(t => updateModuleButtonStatus(t, 'default'));
}

// 启动后台自动预生成链
// 知识点模式：正确答案 & 智能审题 同时并行启动 → 代码框架
// 作业模式：智能审题 → 代码框架
function triggerBackgroundChain() {
    if (isPushMode) {
        triggerPushBackgroundChain();
        return;
    }

    // 作业模式有预生成教学资产时，跳过所有后台AI生成
    if (homeworkMode && homeworkHasPregenModules) {
        console.log('[后台预生成] 已有预生成教学资产，跳过后台AI链');
        return;
    }
    if (homeworkMode) {
        bgGenerateAnalysis();
    } else {
        bgGenerateAnswer();   // 不 await，并行启动
        bgGenerateAnalysis(); // 同时开始，不等答案完成
    }
}

// 后台生成正确答案（知识点模式）
async function bgGenerateAnswer() {
    if (bgAnswerStarted) return;
    bgAnswerStarted = true;
    console.log('[后台预生成] 开始生成正确答案...');
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/get_correct_answer`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include'
        });
        if (!response.ok) throw new Error('后台生成正确答案失败');
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullText = '';
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            fullText += decoder.decode(value);
            bgAnswerText = fullText;
        }
        bgAnswerText = fullText;
        bgAnswerCompleted = true;
        console.log('[后台预生成] 正确答案完成');
        refreshWaitingBgPanel('正确答案');
    } catch (error) {
        console.error('[后台预生成] 正确答案失败:', error);
        bgAnswerStarted = false;
    }
}

// 后台生成智能审题（两种模式通用）
async function bgGenerateAnalysis() {
    if (bgAnalysisStarted) return;
    bgAnalysisStarted = true;
    updateModuleButtonStatus('思路', 'loading');
    console.log('[后台预生成] 开始生成智能审题...');
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/get_guidance`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ type: '思路' })
        });
        if (!response.ok) throw new Error('后台生成智能审题失败');
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullText = '';
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            fullText += decoder.decode(value);
            bgAnalysisText = fullText;
            refreshWaitingBgPanel('思路');
        }
        bgAnalysisText = fullText;
        bgAnalysisCompleted = true;
        analysisGenerated = true;
        updateModuleButtonStatus('思路', 'ready');
        console.log('[后台预生成] 智能审题完成');
        refreshWaitingBgPanel('思路');
        triggerPregenerateFramework();
    } catch (error) {
        console.error('[后台预生成] 智能审题失败:', error);
        bgAnalysisStarted = false;
        updateModuleButtonStatus('思路', 'default');
    }
}

// 后台生成代码补全（伪代码完成后自动触发）
async function bgGenerateCore() {
    if (bgCoreStarted) return;
    bgCoreStarted = true;
    updateModuleButtonStatus('核心语句', 'loading');
    console.log('[后台预生成] 开始生成代码补全...');
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/regenerate_with_leaf_nodes`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ module: '核心语句' })
        });
        if (!response.ok) throw new Error('后台生成代码补全失败');
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullText = '';
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            fullText += decoder.decode(value);
            bgCoreText = fullText;
            refreshWaitingBgPanel('核心语句');
        }
        bgCoreText = fullText;
        bgCoreCompleted = true;
        updateModuleButtonStatus('核心语句', 'ready');
        console.log('[后台预生成] 代码补全完成');
        refreshWaitingBgPanel('核心语句');
    } catch (error) {
        console.error('[后台预生成] 代码补全失败:', error);
        bgCoreStarted = false;
        updateModuleButtonStatus('核心语句', 'default');
    }
}

// 刷新正在等待后台预生成内容的面板（流式和完成时均调用）
async function refreshWaitingBgPanel(type) {
    const titleMap = { '思路': '智能审题', '正确答案': '正确答案', '核心语句': '代码补全' };
    const title = titleMap[type];
    if (!title) return;

    const panelId = panelIdByType.get(title);
    if (!panelId) return;

    const buffer = panelStreamBuffers.get(panelId);
    if (!buffer || !buffer.waitingForBg) return;

    const panelEl = document.getElementById(`floating-panel-${panelId}`);
    const contentEl = panelEl ? panelEl.querySelector('.floating-panel-content') : null;
    if (!contentEl) return;

    const textMap = { '思路': bgAnalysisText, '正确答案': bgAnswerText, '核心语句': bgCoreText };
    const completedMap = { '思路': bgAnalysisCompleted, '正确答案': bgAnswerCompleted, '核心语句': bgCoreCompleted };
    const text = textMap[type] || '';
    const completed = completedMap[type];

    buffer.fullText = text;

    if (completed) {
        buffer.completed = true;
        buffer.waitingForBg = false;
        await _renderBgContentToDisplay(type, text, contentEl, panelId);
        showFollowUpInput(contentEl);
        saveCurrentPanelState();
    } else if (text) {
        // 实时流式预览：已到达的内容片段直接渲染，不等完成
        contentEl.innerHTML = renderMarkdown(text);
        highlightCode(contentEl);
        // 底部显示流式生成指示条
        const indicator = contentEl.querySelector('.stream-indicator');
        if (!indicator) {
            const bar = document.createElement('div');
            bar.className = 'stream-indicator';
            bar.style.cssText = 'margin-top:12px;padding:6px 10px;background:#fffbeb;border:1px solid #fcd34d;border-radius:6px;font-size:12px;color:#92400e;display:flex;align-items:center;gap:6px;';
            bar.innerHTML = '<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#f59e0b;animation:badge-pulse 1.2s ease-in-out infinite;"></span>正在生成中...';
            contentEl.appendChild(bar);
        }
    } else {
        contentEl.innerHTML = '<p class="loading">正在生成内容，请稍候...</p>';
    }
}

// 将后台预生成的内容渲染到面板中（点击时或等待完成时调用）
async function loadBgContentToPanel(type, targetPanelId) {
    const getTargetDisplay = () => {
        const panelEl = document.getElementById(`floating-panel-${targetPanelId}`);
        return panelEl ? panelEl.querySelector('.floating-panel-content') : null;
    };
    const display = getTargetDisplay();
    if (!display) return;

    const textMap = { '思路': bgAnalysisText, '正确答案': bgAnswerText, '核心语句': bgCoreText };
    const text = textMap[type];
    if (!text) return;

    display.innerHTML = '<p class="loading">正在渲染内容...</p>';
    panelStreamBuffers.set(targetPanelId, { fullText: text, type: type, completed: true, waitingForBg: false });
    currentGuidanceType = type;

    const finalDisplay = getTargetDisplay();
    if (finalDisplay) {
        await _renderBgContentToDisplay(type, text, finalDisplay, targetPanelId);
        showFollowUpInput(finalDisplay);
        saveCurrentPanelState();
    }
}

// 内部：根据模块类型渲染后台内容到指定 DOM 元素
async function _renderBgContentToDisplay(type, text, contentEl, panelId) {
    if (type === '思路') {
        if (AVATAR_FOLLOWUP_MODULES.includes('思路') && typeof showFloatingAvatar === 'function') {
            showFloatingAvatar('思路');
        }
        await renderAnalysisContent(text, contentEl);
    } else if (type === '正确答案') {
        contentEl.innerHTML = renderMarkdown(text);
        highlightCode(contentEl);
        addAnswerCopyButton(contentEl, text);
    } else if (type === '核心语句') {
        contentEl.innerHTML = renderMarkdown(text);
        highlightCode(contentEl);
        highlightTodoMarkers(contentEl);
    }
}

// 预生成框架/伪代码/代码补全（智能审题完成后触发）
async function triggerPregenerateFramework() {
    if (pregenerateStarted) return;
    pregenerateStarted = true;
    pregeneratedModules.clear();
    pregeneratingModule = null;

    updateModuleButtonStatus('框架', 'loading');
    updateModuleButtonStatus('伪代码', 'loading');
    updateModuleButtonStatus('核心语句', 'loading');
    console.log('[预生成] 开始预生成代码框架/伪代码/代码补全...');
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/pregenerate_all`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ modules: ['框架', '伪代码', '核心语句'] })
        });
        if (!response.ok) {
            console.error('模块预生成请求失败');
            return;
        }
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value);
            const lines = buffer.split('\n');
            buffer = lines.pop();
            for (const line of lines) {
                if (!line.trim()) continue;
                try {
                    const msg = JSON.parse(line);
                    if (msg.status === 'generating') {
                        pregeneratingModule = msg.module;
                        console.log(`[预生成] 正在生成: ${msg.module}`);
                    } else if (msg.status === 'done') {
                        pregeneratedModules.add(msg.module);
                        pregeneratingModule = null;
                        console.log(`[预生成] 完成: ${msg.module}`);
                        if (msg.module === '框架') {
                            updateModuleButtonStatus('框架', 'ready');
                            frameworkGenerated = true;
                        } else if (msg.module === '伪代码') {
                            updateModuleButtonStatus('伪代码', 'ready');
                        } else if (msg.module === '核心语句') {
                            updateModuleButtonStatus('核心语句', 'ready');
                            bgCoreCompleted = true;
                        }
                        refreshWaitingPanel(msg.module);
                    } else if (msg.status === 'all_done') {
                        console.log('[预生成] 模块预生成完成');
                    } else if (msg.status === 'error') {
                        console.error('[预生成] 错误:', msg.message);
                    }
                } catch (e) {}
            }
        }
    } catch (error) {
        console.error('模块预生成出错:', error);
        updateModuleButtonStatus('框架', 'default');
        updateModuleButtonStatus('伪代码', 'default');
        updateModuleButtonStatus('核心语句', 'default');
    }
}

// 刷新正在等待预生成内容的面板
function refreshWaitingPanel(moduleType) {
    const typeToTitle = {
        '框架': '代码框架',
        '伪代码': '伪代码',
        '核心语句': '代码补全'
    };
    const title = typeToTitle[moduleType];
    if (!title) return;
    
    const panelId = panelIdByType.get(title);
    if (!panelId) return;
    
    // 找到面板，如果它还在显示"等待中"状态，则加载内容
    const panelData = floatingPanels.get(panelId);
    if (!panelData) return;
    
    const buffer = panelStreamBuffers.get(panelId);
    if (buffer && buffer.waiting) {
        // 面板正在等待，现在加载内容
        buffer.waiting = false;
        loadPregeneratedToPanel(moduleType, panelId);
    }
}

// 获取预生成的内容并显示到浮动面板
async function getPregeneratedContent(type) {
    const display = getFloatingPanelContent();
    if (!display) return;
    const targetPanelId = currentPanelId;
    
    // 初始化缓冲区
    panelStreamBuffers.set(targetPanelId, { fullText: '', type: type, completed: false, waiting: false });
    currentGuidanceType = type;
    
    // 检查是否已预生成完成
    if (pregeneratedModules.has(type)) {
        // 已完成，直接加载
        await loadPregeneratedToPanel(type, targetPanelId);
    } else {
        // 还没完成，显示等待状态
        const moduleNames = { '框架': '代码框架', '伪代码': '伪代码', '核心语句': '代码补全' };
        const waitingFor = pregeneratingModule ? `正在生成「${pregeneratingModule === type ? moduleNames[type] || type : pregeneratingModule}」` : '等待预生成';
        display.innerHTML = `<p class="loading">${waitingFor}，请稍候...</p>`;
        
        // 标记为等待状态
        const buffer = panelStreamBuffers.get(targetPanelId);
        if (buffer) buffer.waiting = true;
    }
}

// 从后端加载预生成内容到面板
async function loadPregeneratedToPanel(type, targetPanelId) {
    // 获取目标面板的内容元素
    const getTargetDisplay = () => {
        const panelEl = document.getElementById(`floating-panel-${targetPanelId}`);
        return panelEl ? panelEl.querySelector('.floating-panel-content') : null;
    };
    
    const display = getTargetDisplay();
    if (display && currentPanelId === targetPanelId) {
        display.innerHTML = '<p class="loading">正在加载内容...</p>';
    }
    
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/get_pregenerated`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ type })
        });
        
        if (!response.ok) throw new Error('获取内容失败');
        
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullText = '';
        
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            fullText += decoder.decode(value);
        }
        
        // 更新缓冲区
        const buffer = panelStreamBuffers.get(targetPanelId);
        if (buffer) {
            buffer.fullText = fullText;
            buffer.completed = true;
        }
        
        // 渲染内容
        const finalDisplay = getTargetDisplay();
        if (finalDisplay && currentPanelId === targetPanelId) {
            if (type === '思路') {
                await renderAnalysisContent(fullText, finalDisplay);
            } else if (type === '框架') {
                await renderFrameworkToFloating(fullText, finalDisplay);
            } else if (type === '伪代码') {
                await renderCodeAnalysisContent(fullText, finalDisplay);
            } else if (type === '核心语句') {
                finalDisplay.innerHTML = renderMarkdown(fullText);
                highlightCode(finalDisplay);
                highlightTodoMarkers(finalDisplay);
            } else {
                finalDisplay.innerHTML = renderMarkdown(fullText);
                highlightCode(finalDisplay);
            }
            showFollowUpInput(finalDisplay);
            saveCurrentPanelState();
        } else {
            // 面板已被切走，保存内容到panelData
            const panelData = floatingPanels.get(targetPanelId);
            if (panelData) {
                const tempDiv = document.createElement('div');
                tempDiv.className = 'markdown-body';
                tempDiv.innerHTML = renderMarkdown(fullText);
                highlightCode(tempDiv);
                panelData.content = tempDiv.innerHTML;
            }
        }
    } catch (error) {
        console.error('Error loading pregenerated:', error);
        const errorDisplay = getTargetDisplay();
        if (currentPanelId === targetPanelId && errorDisplay) {
            errorDisplay.innerHTML = '<p style="color: #e74c3c;">加载内容失败，请重试</p>';
        }
        const buffer = panelStreamBuffers.get(targetPanelId);
        if (buffer) buffer.completed = true;
    }
}

// 智能审题专用：流式生成 + 完成后触发预生成
async function getGuidanceToFloatingWithPregenerate(type) {
    const targetPanelId = currentPanelId;
    
    // 获取目标面板的内容元素
    const getTargetDisplay = () => {
        const panelEl = document.getElementById(`floating-panel-${targetPanelId}`);
        return panelEl ? panelEl.querySelector('.floating-panel-content') : null;
    };
    
    const display = getTargetDisplay();
    if (!display) return;
    display.innerHTML = '<p class="loading">正在生成内容...</p>';
    
    panelStreamBuffers.set(targetPanelId, { fullText: '', type: type, completed: false });
    currentGuidanceType = type;
    
    if (LOCKABLE_MODULES.includes(type)) {
        lockModuleButtons(type);
    }
    
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/get_guidance`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ type })
        });
        
        if (!response.ok) throw new Error('获取内容失败');
        
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullText = '';
        
        const currentDisplay = getTargetDisplay();
        if (currentDisplay && currentPanelId === targetPanelId) {
            currentDisplay.innerHTML = '';
        }
        
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            
            fullText += decoder.decode(value);
            
            const buffer = panelStreamBuffers.get(targetPanelId);
            if (buffer) buffer.fullText = fullText;
            
            const streamDisplay = getTargetDisplay();
            if (streamDisplay && currentPanelId === targetPanelId) {
                streamDisplay.innerHTML = renderMarkdown(fullText);
                highlightCode(streamDisplay);
            }
        }
        
        const buffer = panelStreamBuffers.get(targetPanelId);
        if (buffer) buffer.completed = true;
        
        const finalDisplay = getTargetDisplay();
        if (finalDisplay && currentPanelId === targetPanelId) {
            if (type === '思路') {
                await renderAnalysisContent(fullText, finalDisplay);
            } else {
                await renderMermaidDiagrams(finalDisplay);
            }
            showFollowUpInput(finalDisplay);
            saveCurrentPanelState();
        } else {
            // 面板已被切走，保存内容到panelData
            const panelData = floatingPanels.get(targetPanelId);
            if (panelData) {
                const tempDiv = document.createElement('div');
                tempDiv.className = 'markdown-body';
                tempDiv.innerHTML = renderMarkdown(fullText);
                highlightCode(tempDiv);
                panelData.content = tempDiv.innerHTML;
            }
        }
        
        // 智能审题完成，标记并触发框架预生成
        analysisGenerated = true;
        triggerPregenerateFramework();
        
    } catch (error) {
        console.error('Error:', error);
        const errorDisplay = getTargetDisplay();
        if (errorDisplay && currentPanelId === targetPanelId) {
            errorDisplay.innerHTML = '<p style="color: #e74c3c;">获取内容失败，请重试</p>';
        } else {
            const panelData = floatingPanels.get(targetPanelId);
            if (panelData) {
                panelData.content = '<p style="color: #e74c3c;">获取内容失败，请重试</p>';
            }
        }
        const buffer = panelStreamBuffers.get(targetPanelId);
        if (buffer) buffer.completed = true;
    } finally {
        if (LOCKABLE_MODULES.includes(type)) {
            unlockModuleButtons();
        }
    }
}

// 获取模块显示名称
function getModuleDisplayName(type) {
    const names = {
        '思路': '智能审题',
        '框架': '代码框架',
        '伪代码': '伪代码',
        '核心语句': '代码补全'
    };
    return names[type] || type;
}

function setActiveLeftButton(type) {
    document.querySelectorAll('.left-toolbar-buttons .toolbar-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.type === type);
    });
}

async function getGuidanceToFloating(type) {
    const display = getFloatingPanelContent();
    if (!display) return;
    display.innerHTML = '<p class="loading">正在生成内容...</p>';
    
    // 记录本次请求对应的面板ID
    const targetPanelId = currentPanelId;
    
    // 初始化该面板的流式缓冲区
    panelStreamBuffers.set(targetPanelId, { fullText: '', type: type, completed: false });
    
    // 设置当前辅导类型（用于追问）
    currentGuidanceType = type;
    
    // 如果是可锁定模块，锁定其他按钮
    if (LOCKABLE_MODULES.includes(type)) {
        lockModuleButtons(type);
    }
    
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/get_guidance`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ type })
        });
        
        if (!response.ok) throw new Error('获取内容失败');
        
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullText = '';
        
        // 获取目标面板的内容元素
        const getTargetDisplay = () => {
            const panelEl = document.getElementById(`floating-panel-${targetPanelId}`);
            return panelEl ? panelEl.querySelector('.floating-panel-content') : null;
        };
        
        // 只有当前面板可见时才清空DOM
        const targetDisplay = getTargetDisplay();
        if (targetDisplay && currentPanelId === targetPanelId) {
            targetDisplay.innerHTML = '';
        }
        
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            
            fullText += decoder.decode(value);
            
            // 更新缓冲区
            const buffer = panelStreamBuffers.get(targetPanelId);
            if (buffer) buffer.fullText = fullText;
            
            // 只有当前显示的面板是目标面板时，才更新DOM
            const currentDisplay = getTargetDisplay();
            if (currentDisplay && currentPanelId === targetPanelId) {
                if (type === '框架') {
                    currentDisplay.innerHTML = '<p class="loading">正在生成代码框架...</p>' +
                        '<div style="margin-top:12px;padding:12px;background:#f8fafc;border-radius:8px;font-size:13px;color:#64748b;max-height:200px;overflow-y:auto;white-space:pre-wrap;word-break:break-all;">' +
                        fullText.substring(Math.max(0, fullText.length - 300)) + '</div>';
                } else {
                    currentDisplay.innerHTML = renderMarkdown(fullText);
                    highlightCode(currentDisplay);
                }
            }
        }
        
        // 标记流式完成
        const buffer = panelStreamBuffers.get(targetPanelId);
        if (buffer) buffer.completed = true;
        
        // 只有当前面板可见时才做最终渲染
        const finalDisplay = getTargetDisplay();
        if (finalDisplay && currentPanelId === targetPanelId) {
            if (type === '框架') {
                await renderFrameworkToFloating(fullText, finalDisplay);
            } else if (type === '思路') {
                await renderAnalysisContent(fullText, finalDisplay);
            } else if (type === '伪代码') {
                await renderCodeAnalysisContent(fullText, finalDisplay);
            } else if (type === '核心语句') {
                finalDisplay.innerHTML = renderMarkdown(fullText);
                highlightCode(finalDisplay);
                highlightTodoMarkers(finalDisplay);
            } else {
                await renderMermaidDiagrams(finalDisplay);
            }
            showFollowUpInput(finalDisplay);
            saveCurrentPanelState();
        } else {
            // 面板已被切走，保存内容到panelData
            const panelData = floatingPanels.get(targetPanelId);
            if (panelData) {
                const tempDiv = document.createElement('div');
                tempDiv.className = 'markdown-body';
                if (type === '框架') {
                    tempDiv.innerHTML = '<p>代码框架已生成，点击查看</p>';
                } else {
                    tempDiv.innerHTML = renderMarkdown(fullText);
                    highlightCode(tempDiv);
                }
                panelData.content = tempDiv.innerHTML;
            }
        }
        
    } catch (error) {
        console.error('Error:', error);
        const errorDisplay = document.getElementById(`floating-panel-${targetPanelId}`)?.querySelector('.floating-panel-content');
        if (errorDisplay && currentPanelId === targetPanelId) {
            errorDisplay.innerHTML = '<p style="color: #e74c3c;">获取内容失败，请重试</p>';
        } else {
            const panelData = floatingPanels.get(targetPanelId);
            if (panelData) {
                panelData.content = '<p style="color: #e74c3c;">获取内容失败，请重试</p>';
            }
        }
        const buffer = panelStreamBuffers.get(targetPanelId);
        if (buffer) buffer.completed = true;
    } finally {
        if (LOCKABLE_MODULES.includes(type)) {
            unlockModuleButtons();
        }
    }
}

// 渲染智能审题内容 - 带背景区分
async function renderAnalysisContent(text, container) {
    let html = renderMarkdown(text);
    container.innerHTML = html;
    highlightCode(container);
    
    // 应用背景区分
    applyAnalysisSections(container);
    
    // 移除非黄色/蓝色背景的引导性问题（保留 guiding-question 和 final-question，移除 think-prompt 及后续多余问题）
    removeExtraQuestions(container);
    
    // 渲染Mermaid图表
    await renderMermaidDiagrams(container);
}

// 移除智能审题中多余的问题，只保留黄色(guiding-question)和蓝色(final-question)背景的问题
function removeExtraQuestions(container) {
    // 移除所有 think-prompt 元素（紫色背景）
    container.querySelectorAll('.think-prompt').forEach(el => el.remove());
    
    // 找到最后一个 guiding-question 或 final-question
    const keepQuestions = container.querySelectorAll('.guiding-question, .final-question');
    if (keepQuestions.length === 0) return;
    
    const lastKeep = keepQuestions[keepQuestions.length - 1];
    
    // 移除最后一个保留问题之后的所有问句段落（以？或?结尾的<p>）
    let sibling = lastKeep.nextElementSibling;
    while (sibling) {
        const next = sibling.nextElementSibling;
        const text = sibling.textContent.trim();
        // 移除以问号结尾的段落或包含引导性问句特征的段落
        if (sibling.tagName === 'P' && (text.endsWith('？') || text.endsWith('?'))) {
            sibling.remove();
        }
        // 移除残留的 think-prompt
        if (sibling.classList && sibling.classList.contains('think-prompt')) {
            sibling.remove();
        }
        sibling = next;
    }
    
    // 同样处理被包裹在 section 容器内的多余问题
    container.querySelectorAll('.analysis-section, .decompose-section, .ipo-section, .visualization-section').forEach(section => {
        section.querySelectorAll('.think-prompt').forEach(el => el.remove());
        
        const sectionKeepQuestions = section.querySelectorAll('.guiding-question, .final-question');
        if (sectionKeepQuestions.length === 0) return;
        
        const lastSectionKeep = sectionKeepQuestions[sectionKeepQuestions.length - 1];
        let sib = lastSectionKeep.nextElementSibling;
        while (sib) {
            const nextSib = sib.nextElementSibling;
            const sibText = sib.textContent.trim();
            if (sib.tagName === 'P' && (sibText.endsWith('？') || sibText.endsWith('?'))) {
                sib.remove();
            }
            sib = nextSib;
        }
    });
}

// 渲染代码分析内容 - 带背景区分
async function renderCodeAnalysisContent(text, container) {
    let html = renderMarkdown(text);
    container.innerHTML = html;
    highlightCode(container);
    
    // 美化伪代码块
    renderPseudocodeBlocks(container);
    
    // 应用背景区分
    applyCodeAnalysisSections(container);
    
    // 渲染Mermaid图表
    await renderMermaidDiagrams(container);
}

// 包装特定部分的辅助函数（保留用于兼容）
function wrapSection(html, keywords, sectionClass, titleText) {
    return html; // 现在使用DOM操作方式，此函数保留但不做处理
}

// 后处理内容 - 为不同模块添加背景区分（基于DOM操作）
function postProcessContent(container, type) {
    // 根据类型应用不同的样式
    if (type === '思路') {
        applyAnalysisSections(container);
    } else if (type === '伪代码') {
        applyCodeAnalysisSections(container);
    }
}

// 应用智能审题模块的背景区分
function applyAnalysisSections(container) {
    const headers = container.querySelectorAll('h1, h2, h3, h4, h5, h6');
    
    headers.forEach(header => {
        const text = header.textContent.toLowerCase();
        let sectionClass = '';
        let titleIcon = '';
        
        if (text.includes('分析') || text.includes('审题') || text.includes('理解')) {
            sectionClass = 'analysis-section';
            titleIcon = '🔍';
        } else if (text.includes('拆解') || text.includes('分解') || text.includes('子问题')) {
            sectionClass = 'decompose-section';
            titleIcon = '🧩';
        } else if (text.includes('ispo') || text.includes('ipo') || text.includes('输入') || text.includes('输出') || text.includes('处理') || text.includes('存储')) {
            sectionClass = 'ipo-section';
            titleIcon = '📊';
        } else if (text.includes('可视化') || text.includes('流程图') || text.includes('图解')) {
            sectionClass = 'visualization-section';
            titleIcon = '📈';
        }
        
        if (sectionClass) {
            wrapHeaderSection(header, sectionClass, titleIcon);
        }
    });
}

// 应用代码分析模块的背景区分
function applyCodeAnalysisSections(container) {
    const headers = container.querySelectorAll('h1, h2, h3, h4, h5, h6');
    
    headers.forEach(header => {
        const text = header.textContent.toLowerCase();
        let sectionClass = '';
        let titleIcon = '';
        
        if (text.includes('伪代码') || text.includes('算法') || text.includes('步骤')) {
            sectionClass = 'pseudocode-section';
            titleIcon = '📝';
        } else if (text.includes('解释') || text.includes('说明') || text.includes('详解')) {
            sectionClass = 'pseudocode-explain-section';
            titleIcon = '💡';
        }
        
        if (sectionClass) {
            wrapHeaderSection(header, sectionClass, titleIcon);
        }
    });
}

// 包装标题及其后续内容
function wrapHeaderSection(header, sectionClass, titleIcon) {
    // 获取标题级别
    const level = parseInt(header.tagName.charAt(1));
    
    // 收集该标题后的所有内容，直到遇到同级或更高级标题
    const elements = [];
    let sibling = header.nextElementSibling;
    
    while (sibling) {
        // 检查是否是同级或更高级标题
        if (sibling.tagName && sibling.tagName.match(/^H[1-6]$/i)) {
            const siblingLevel = parseInt(sibling.tagName.charAt(1));
            if (siblingLevel <= level) {
                break;
            }
        }
        elements.push(sibling);
        sibling = sibling.nextElementSibling;
    }
    
    // 创建包装器
    const wrapper = document.createElement('div');
    wrapper.className = sectionClass;
    
    // 添加图标到标题
    if (titleIcon && !header.textContent.includes(titleIcon)) {
        header.innerHTML = titleIcon + ' ' + header.innerHTML;
    }
    
    // 插入包装器
    header.parentNode.insertBefore(wrapper, header);
    wrapper.appendChild(header);
    
    // 移动后续元素到包装器
    elements.forEach(el => {
        wrapper.appendChild(el);
    });
}

async function getCorrectAnswerToFloating() {
    const display = getFloatingPanelContent();
    if (!display) return;
    
    // 记录本次请求对应的面板ID
    const targetPanelId = currentPanelId;
    
    // 设置当前辅导类型（用于追问）
    currentGuidanceType = '正确答案';
    
    // 作业模式：直接从本地数据显示参考答案，不调用AI
    if (homeworkMode && currentHomeworkId && HOMEWORK_DATA[currentHomeworkId]) {
        const hwData = HOMEWORK_DATA[currentHomeworkId];
        const problem = hwData.problems[currentHomeworkProblemIdx];
        if (problem && problem.referenceAnswer) {
            const fullText = '## ✅ 参考答案\n\n' + problem.referenceAnswer;
            panelStreamBuffers.set(targetPanelId, { fullText: fullText, type: '正确答案', completed: true });
            display.innerHTML = renderMarkdown(fullText);
            highlightCode(display);
            addAnswerCopyButton(display, fullText);
            showFollowUpInput(display);
            saveCurrentPanelState();
            return;
        }
    }
    
    // 非作业模式：走原有AI生成逻辑
    display.innerHTML = '<p class="loading">正在获取正确答案...</p>';
    
    // 初始化缓冲区
    panelStreamBuffers.set(targetPanelId, { fullText: '', type: '正确答案', completed: false });
    
    // 获取目标面板的内容元素
    const getTargetDisplay = () => {
        const panelEl = document.getElementById(`floating-panel-${targetPanelId}`);
        return panelEl ? panelEl.querySelector('.floating-panel-content') : null;
    };
    
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/get_correct_answer`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include'
        });
        
        if (!response.ok) throw new Error('获取答案失败');
        
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullText = '';
        
        const targetDisplay = getTargetDisplay();
        if (targetDisplay && currentPanelId === targetPanelId) {
            targetDisplay.innerHTML = '';
        }
        
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            
            fullText += decoder.decode(value);
            
            const buffer = panelStreamBuffers.get(targetPanelId);
            if (buffer) buffer.fullText = fullText;
            
            const currentDisplay = getTargetDisplay();
            if (currentDisplay && currentPanelId === targetPanelId) {
                currentDisplay.innerHTML = renderMarkdown(fullText);
                highlightCode(currentDisplay);
            }
        }
        
        const buffer = panelStreamBuffers.get(targetPanelId);
        if (buffer) buffer.completed = true;
        
        const finalDisplay = getTargetDisplay();
        if (finalDisplay && currentPanelId === targetPanelId) {
            addAnswerCopyButton(finalDisplay, fullText);
            showFollowUpInput(finalDisplay);
            saveCurrentPanelState();
        } else {
            const panelData = floatingPanels.get(targetPanelId);
            if (panelData) {
                const tempDiv = document.createElement('div');
                tempDiv.innerHTML = renderMarkdown(fullText);
                highlightCode(tempDiv);
                panelData.content = tempDiv.innerHTML;
            }
        }
        
    } catch (error) {
        console.error('Error:', error);
        const errorDisplay = getTargetDisplay();
        if (errorDisplay && currentPanelId === targetPanelId) {
            errorDisplay.innerHTML = '<p style="color: #e74c3c;">获取答案失败，请重试</p>';
        }
        const buffer = panelStreamBuffers.get(targetPanelId);
        if (buffer) buffer.completed = true;
    }
}

// 为正确答案添加复制按钮
function addAnswerCopyButton(container, fullText) {
    // 创建答案区域包装器
    const wrapper = document.createElement('div');
    wrapper.className = 'answer-section';
    wrapper.style.position = 'relative';
    
    // 创建复制按钮
    const copyBtn = document.createElement('button');
    copyBtn.className = 'answer-copy-btn';
    copyBtn.innerHTML = '📋 复制完整代码';
    copyBtn.onclick = function() {
        // 提取所有代码块的内容
        const codeBlocks = container.querySelectorAll('pre code');
        let allCode = '';
        codeBlocks.forEach((block, index) => {
            if (index > 0) allCode += '\n\n';
            allCode += block.textContent;
        });
        
        // 如果没有代码块，复制全部文本
        if (!allCode) {
            allCode = fullText;
        }
        
        copyToClipboard(allCode, copyBtn, '📋 复制完整代码', '✅ 已复制');
    };
    
    // 将现有内容移入包装器
    while (container.firstChild) {
        wrapper.appendChild(container.firstChild);
    }
    
    // 添加复制按钮和包装器
    wrapper.insertBefore(copyBtn, wrapper.firstChild);
    container.appendChild(wrapper);
}

// 保留原有函数用于左侧面板（仅题目描述使用）
async function getGuidance(type) {
    const display = document.getElementById('left-content-display');
    display.innerHTML = '<p class="loading">正在生成内容...</p>';
    
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/get_guidance`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ type })
        });
        
        if (!response.ok) throw new Error('获取内容失败');
        
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullText = '';
        
        display.innerHTML = '';
        
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            
            fullText += decoder.decode(value);
            
            if (type === '框架') {
                display.innerHTML = '<p class="loading">正在生成代码框架...</p>' +
                    '<div style="margin-top:12px;padding:12px;background:#f8fafc;border-radius:8px;font-size:13px;color:#64748b;max-height:200px;overflow-y:auto;white-space:pre-wrap;word-break:break-all;">' +
                    fullText.substring(Math.max(0, fullText.length - 300)) + '</div>';
            } else {
                display.innerHTML = renderMarkdown(fullText);
                highlightCode(display);
            }
        }
        
        if (type === '框架') {
            await renderFramework(fullText, display);
        }
        
    } catch (error) {
        console.error('Error:', error);
        display.innerHTML = '<p style="color: #e74c3c;">获取内容失败，请重试</p>';
    }
}

async function getCorrectAnswer() {
    const display = document.getElementById('left-content-display');
    display.innerHTML = '<p class="loading">正在获取正确答案...</p>';
    
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/get_correct_answer`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include'
        });
        
        if (!response.ok) throw new Error('获取答案失败');
        
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullText = '';
        
        display.innerHTML = '';
        
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            
            fullText += decoder.decode(value);
            display.innerHTML = renderMarkdown(fullText);
            highlightCode(display);
        }
        
    } catch (error) {
        console.error('Error:', error);
        display.innerHTML = '<p style="color: #e74c3c;">获取答案失败，请重试</p>';
    }
}


// ==================== 右侧内容切换 ====================

// 右侧可锁定的模块类型
const RIGHT_LOCKABLE_MODULES = ['level1', '反例', 'level3', '复杂度'];

// 锁定右侧模块按钮
function lockRightModuleButtons(currentType) {
    isRightModuleGenerating = true;
    currentRightGeneratingType = currentType;
    
    document.querySelectorAll('.right-toolbar-left .toolbar-btn').forEach(btn => {
        const btnType = btn.dataset.type;
        if (RIGHT_LOCKABLE_MODULES.includes(btnType) && btnType !== currentType) {
            btn.disabled = true;
            btn.classList.add('disabled');
            btn.style.opacity = '0.5';
            btn.style.cursor = 'not-allowed';
            btn.style.pointerEvents = 'none';
        }
    });
}

// 解锁右侧模块按钮（恢复到正确的状态）
function unlockRightModuleButtons() {
    isRightModuleGenerating = false;
    currentRightGeneratingType = null;
    
    document.querySelectorAll('.right-toolbar-left .toolbar-btn').forEach(btn => {
        const btnType = btn.dataset.type;
        if (!RIGHT_LOCKABLE_MODULES.includes(btnType)) return;
        
        // 代码诊断和反例：如果代码已判定正确则保持禁用
        if ((btnType === 'level1' || btnType === '反例') && codeIsCorrect) {
            btn.disabled = true;
            btn.classList.add('disabled');
            btn.style.opacity = '0.5';
            btn.style.cursor = 'not-allowed';
            btn.style.pointerEvents = 'none';
            return;
        }
        
        // 代码优化：需要代码正确才能使用
        if (btnType === 'level3') {
            if (codeIsCorrect) {
                btn.disabled = false;
                btn.classList.remove('disabled');
                btn.style.opacity = '';
                btn.style.cursor = '';
                btn.style.pointerEvents = '';
            } else {
                btn.disabled = true;
                btn.classList.add('disabled');
                btn.style.opacity = '0.5';
                btn.style.cursor = 'not-allowed';
                btn.style.pointerEvents = 'none';
            }
            return;
        }
        
        // 复杂度分析：始终可用
        btn.disabled = false;
        btn.classList.remove('disabled');
        btn.style.opacity = '';
        btn.style.cursor = '';
        btn.style.pointerEvents = '';
    });
}

// 更新右侧按钮状态（代码提交正确/错误后调用）
function updateRightButtonsAfterSubmit() {
    const diagBtn = document.querySelector('.right-toolbar-left .toolbar-btn[data-type="level1"]');
    const counterBtn = document.querySelector('.right-toolbar-left .toolbar-btn[data-type="反例"]');
    const optimizeBtn = document.getElementById('optimize-btn');
    
    if (codeIsCorrect) {
        // 禁用代码诊断和反例
        [diagBtn, counterBtn].forEach(btn => {
            if (btn) {
                btn.disabled = true;
                btn.classList.add('disabled');
                btn.style.opacity = '0.5';
                btn.style.cursor = 'not-allowed';
                btn.style.pointerEvents = 'none';
            }
        });
        // 开放代码优化
        if (optimizeBtn) {
            optimizeBtn.disabled = false;
            optimizeBtn.classList.remove('disabled');
            optimizeBtn.style.opacity = '';
            optimizeBtn.style.cursor = '';
            optimizeBtn.style.pointerEvents = '';
        }
    } else {
        // 恢复代码诊断和反例
        [diagBtn, counterBtn].forEach(btn => {
            if (btn) {
                btn.disabled = false;
                btn.classList.remove('disabled');
                btn.style.opacity = '';
                btn.style.cursor = '';
                btn.style.pointerEvents = '';
            }
        });
        // 代码优化保持禁用（需要诊断通过）
        if (optimizeBtn) {
            optimizeBtn.disabled = true;
            optimizeBtn.classList.add('disabled');
            optimizeBtn.style.opacity = '0.5';
            optimizeBtn.style.cursor = 'not-allowed';
            optimizeBtn.style.pointerEvents = 'none';
        }
    }
}

function getRightCacheableCode() {
    return getEditorCode().trim();
}

function isDefaultEditorCode(code) {
    const normalized = String(code || '').trim();
    return normalized === getDefaultCode('c').trim() || normalized === getDefaultCode('python').trim();
}

function isValidRightModuleCode(code) {
    const normalized = String(code || '').trim();
    return !!normalized && !isDefaultEditorCode(normalized);
}

function getRightModuleCacheKey(code = getRightCacheableCode()) {
    return JSON.stringify({
        sessionId: sessionId || '',
        problem: problemContent || '',
        mode: isPushMode ? 'push' : (homeworkMode ? 'homework' : 'knowledge'),
        pushIndex: isPushMode ? currentPushProblemIdx : '',
        homework: homeworkMode ? `${currentHomeworkId}:${currentHomeworkProblemIdx}` : '',
        language: getBackendLanguage(),
        model: currentModel || '',
        code: String(code || '').trim()
    });
}

function getRightModuleCache(type, code = getRightCacheableCode()) {
    const entry = rightModuleResultCache[type];
    if (!entry) return null;
    return entry.cacheKey === getRightModuleCacheKey(code) ? entry : null;
}

function setRightModuleCache(type, code, payload = {}) {
    if (!Object.prototype.hasOwnProperty.call(rightModuleResultCache, type)) return;
    rightModuleResultCache[type] = {
        ...payload,
        cacheKey: getRightModuleCacheKey(code),
        code: String(code || '').trim(),
        cachedAt: Date.now()
    };
}

function resetRightModuleCaches() {
    rightModuleResultCache = {
        level1: null,
        '反例': null,
        level3: null,
        '复杂度': null
    };
}

function scheduleRightModuleServerCacheClear() {
    if (!sessionId) return;
    if (rightModuleServerClearTimer) window.clearTimeout(rightModuleServerClearTimer);
    rightModuleServerClearTimer = window.setTimeout(() => {
        rightModuleServerClearTimer = null;
        fetch(`${API_PREFIX}/xiaohang/clear_right_cache`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({})
        }).catch(err => console.warn('清理右侧模块后端缓存失败:', err));
    }, 400);
}

function closeRightModuleModals() {
    if (typeof closeDiagnosisReportModal === 'function') closeDiagnosisReportModal();
    if (typeof closeCounterexampleModal === 'function') closeCounterexampleModal();
    if (typeof closeOptimizationModal === 'function') closeOptimizationModal();
    if (typeof closeComplexityModal === 'function') closeComplexityModal();
}

function clearRightModuleGeneratedState(options = {}) {
    const {
        clearDisplay = true,
        clearServer = false,
        resetCorrectState = true,
        invalidateGeneration = true
    } = options;

    if (invalidateGeneration) rightModuleGenerationToken += 1;
    resetRightModuleCaches();
    currentDiagnosisVisualText = '';
    currentDiagnosisVisualActive = 'syntax';
    currentCounterexampleData = null;
    currentComplexityData = null;
    currentComplexityActive = 'time';
    currentOptimizationData = null;
    currentOptimizationActive = 'time';
    diagnosisHasErrors = true;
    if (resetCorrectState) codeIsCorrect = false;

    if (typeof MonacoEditorManager !== 'undefined' && MonacoEditorManager.clearDiagnosisMarkers) {
        MonacoEditorManager.clearDiagnosisMarkers();
    }
    closeRightModuleModals();

    const display = document.getElementById('right-content-display');
    if (clearDisplay && display) {
        display.innerHTML = '<p style="color: #8899aa; text-align: center;">代码已修改，请重新点击上方按钮生成提示或分析结果</p>';
    }

    currentRightType = null;
    document.querySelectorAll('.right-toolbar-left .toolbar-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    isRightModuleGenerating = false;
    currentRightGeneratingType = null;
    updateRightButtonsAfterSubmit();

    if (clearServer) scheduleRightModuleServerCacheClear();
}

function syncRightModuleCodeSnapshot() {
    rightModuleLastObservedCode = getRightCacheableCode();
}

function handleEditorCodeChanged() {
    const nextCode = getRightCacheableCode();
    if (nextCode === rightModuleLastObservedCode) return;
    rightModuleLastObservedCode = nextCode;
    clearRightModuleGeneratedState({ clearDisplay: true, clearServer: true });
}

function bindRightModuleEditorChangeWatcher() {
    if (rightModuleEditorChangeDisposable && rightModuleEditorChangeDisposable.dispose) {
        rightModuleEditorChangeDisposable.dispose();
    }
    rightModuleEditorChangeDisposable = null;
    syncRightModuleCodeSnapshot();

    if (monacoEditorReady && typeof MonacoEditorManager !== 'undefined' && MonacoEditorManager.getEditor) {
        const editor = MonacoEditorManager.getEditor();
        if (editor && editor.onDidChangeModelContent) {
            rightModuleEditorChangeDisposable = editor.onDidChangeModelContent(handleEditorCodeChanged);
        }
    }
}

function isRightModuleGenerationCurrent(code, token) {
    return token === rightModuleGenerationToken && getRightCacheableCode() === String(code || '').trim();
}

function isRightModuleStaleError(error) {
    return error && error.message === RIGHT_MODULE_STALE_ERROR;
}

function assertRightModuleGenerationCurrent(code, token, reader = null) {
    if (isRightModuleGenerationCurrent(code, token)) return true;
    if (reader && reader.cancel) {
        try { reader.cancel(); } catch (e) { /* ignore */ }
    }
    throw new Error(RIGHT_MODULE_STALE_ERROR);
}

function unlockRightModuleButtonsIfCurrent(code, token) {
    if (isRightModuleGenerationCurrent(code, token)) {
        unlockRightModuleButtons();
    }
}

function renderCachedRightModule(type, entry) {
    const display = document.getElementById('right-content-display');
    if (!display || !entry) return false;

    if (type === 'level1') {
        const rawText = entry.rawText || '';
        updateOptimizeButtonState(rawText);
        applyDiagnosisToEditor(rawText);
        currentDiagnosisVisualActive = entry.activeKey || currentDiagnosisVisualActive || 'syntax';
        display.innerHTML = renderDiagnosisVisual(rawText, currentDiagnosisVisualActive);
        highlightCode(display);
        return true;
    }

    if (type === '反例') {
        currentCounterexampleData = entry.data;
        display.innerHTML = renderCounterexampleVisual(currentCounterexampleData);
        highlightCode(display);
        return true;
    }

    if (type === 'level3') {
        currentOptimizationData = entry.data;
        currentOptimizationActive = entry.activeKey || currentOptimizationActive || 'time';
        display.innerHTML = renderOptimizationVisual(currentOptimizationData, currentOptimizationActive);
        return true;
    }

    if (type === '复杂度') {
        currentComplexityData = entry.data;
        currentComplexityActive = entry.activeKey || currentComplexityActive || 'time';
        display.innerHTML = renderComplexityVisual(currentComplexityData, currentComplexityActive);
        highlightCode(display);
        return true;
    }

    return false;
}

function inferComplexityLevel(complexity) {
    const text = String(complexity || '').toLowerCase().replace(/\s+/g, '');
    if (!text || text.includes('?')) return 'unknown';
    if (/o\((1|c|constant)\)/.test(text)) return 'constant';
    if (text.includes('nlogn') || (text.includes('n') && text.includes('log'))) return 'linearithmic';
    if (text.includes('log')) return 'logarithmic';
    if (/n\^?3|n\*n\*n/.test(text)) return 'cubic';
    if (/n\^?2|n\*n/.test(text)) return 'quadratic';
    if (/2\^n|exp/.test(text)) return 'exponential';
    if (text.includes('n')) return 'linear';
    return 'unknown';
}

function buildComplexityFromOptimization(optimization) {
    if (!optimization || optimization.status === 'failed') return null;

    const time = optimization.time || {};
    const space = optimization.space || {};
    const current = optimization.current || {};

    const buildSide = (source, key, label) => {
        const complexity = String(source.current || current[key] || 'O(?)');
        const optimalText = source.isOptimal === false && source.optimal
            ? `可优化到 ${source.optimal}`
            : '当前维度已接近最优';
        return {
            complexity,
            level: inferComplexityLevel(complexity),
            reason: String(source.reason || `${label}复杂度来自代码优化分析。`),
            steps: [
                `${label}当前为 ${complexity}`,
                optimalText,
                '该结果由代码优化模块同步生成'
            ],
            keyLines: Array.isArray(source.keyLines) ? source.keyLines : [],
            isOptimal: typeof source.isOptimal === 'boolean' ? source.isOptimal : null
        };
    };

    return normalizeComplexity({
        status: 'ok',
        summary: String(optimization.summary || '已从代码优化模块同步复杂度分析。'),
        time: buildSide(time, 'time', '时间'),
        space: buildSide(space, 'space', '空间'),
        constraints: {
            inputSize: '题目约束未明确',
            fits: optimization.isFullyOptimal === true ? true : null,
            reason: optimization.isFullyOptimal === true
                ? '代码优化分析认为当前时间和空间复杂度已经达到常见最优。'
                : '代码优化分析已给出当前复杂度，是否满足全部约束仍需结合题面判断。'
        }
    });
}

function showRightContent(type) {
    // 检查右侧模块是否正在生成
    if (isRightModuleGenerating && RIGHT_LOCKABLE_MODULES.includes(type) && type !== currentRightGeneratingType) {
        const typeNames = { 'level1': '代码诊断', '反例': '反例', 'level3': '代码优化', '复杂度': '复杂度分析' };
        alert(`请等待「${typeNames[currentRightGeneratingType] || currentRightGeneratingType}」生成完成后再操作`);
        return;
    }
    
    // 代码正确后，诊断和反例不可用
    if ((type === 'level1' || type === '反例') && codeIsCorrect) {
        alert('代码已判定正确，无需使用此功能');
        return;
    }
    
    // 代码优化需要代码正确才能使用
    if (type === 'level3' && !codeIsCorrect) {
        alert('请先提交代码并获得正确判定后，才能使用代码优化功能');
        return;
    }

    if (RIGHT_LOCKABLE_MODULES.includes(type)) {
        const code = getRightCacheableCode();
        if (!isValidRightModuleCode(code)) {
            alert('请先编写代码！');
            return;
        }

        const cached = getRightModuleCache(type, code);
        if (cached) {
            setActiveRightButton(type);
            currentRightType = type;
            renderCachedRightModule(type, cached);
            return;
        }
    }
    
    setActiveRightButton(type);
    currentRightType = type;
    
    if (type === 'level1') {
        getHint(1);
    } else if (type === 'level3') {
        analyzeOptimization();
    } else if (type === '反例') {
        generateCounterexample();
    } else if (type === '复杂度') {
        analyzeComplexity();
    }
}

function setActiveRightButton(type) {
    document.querySelectorAll('.right-toolbar-left .toolbar-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.type === type);
    });
}

async function getHint(level) {
    const code = getEditorCode().trim();
    if (!code || code === getDefaultCode('c').trim() || code === getDefaultCode('python').trim()) {
        alert('请先编写代码！');
        return;
    }

    // GLM 免费接口请求频率较低，代码诊断改用单次完整诊断，避免四路并发触发 429。
    if (level === 1) {
        const cached = getRightModuleCache('level1', code);
        if (cached) {
            renderCachedRightModule('level1', cached);
            return;
        }
        if (currentModel === 'glm') {
            return getHintSingleDiagnosis(code);
        }
        return getHintParallelDiagnosis(code);
    }

    // 其他 Level（如 Level 3 代码优化）保持原有单次调用
    const display = document.getElementById('right-content-display');
    const levelNames = { 1: '代码诊断', 3: '代码优化' };
    display.innerHTML = `<p class="loading">正在生成${levelNames[level] || 'Level ' + level}...</p>`;

    const lockType = level === 1 ? 'level1' : 'level3';
    const generationToken = rightModuleGenerationToken;
    lockRightModuleButtons(lockType);

    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/get_hint`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ level, code })
        });

        if (!response.ok) throw new Error('获取提示失败');

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullText = '';

        display.innerHTML = '';

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            assertRightModuleGenerationCurrent(code, generationToken, reader);
            fullText += decoder.decode(value);
            display.innerHTML = renderMarkdown(fullText);
            highlightCode(display);
        }

    } catch (error) {
        if (isRightModuleStaleError(error)) return;
        console.error('Error:', error);
        display.innerHTML = '<p style="color: #e74c3c;">获取提示失败，请重试</p>';
    } finally {
        unlockRightModuleButtonsIfCurrent(code, generationToken);
    }
}

// ==================== 代码诊断 ====================

const DIAGNOSIS_VISUAL_TYPES = [
    {
        key: 'syntax',
        index: '1',
        cn: '语法错误',
        en: 'Syntax Error',
        icon: '</>',
        rgb: '239, 68, 68',
        description: '编译器无法解析源代码，程序在生成可执行文件前就会停止。',
        causes: ['缺少分号、括号或引号不成对', '关键字、变量名或函数名拼写错误', '声明、类型或语句结构不符合语言规范', 'Python 中缩进层级不一致'],
        example: '#include <stdio.h>\n\nint main() {\n    printf("hello")\n    return 0;\n}',
        advice: ['先查看编译器报错的第一处行号', '检查相邻几行的括号、分号和引号', '把代码缩小到最小可编译片段后逐步恢复']
    },
    {
        key: 'runtime',
        index: '2',
        cn: '运行时错误',
        en: 'Runtime Error',
        icon: '!',
        rgb: '245, 158, 11',
        description: '代码可以通过编译，但运行过程中崩溃、异常退出或访问非法资源。',
        causes: ['数组越界或访问空指针、野指针', '除以零、递归过深或栈溢出', '动态内存分配失败后继续使用', '输入格式与读取方式不匹配'],
        example: 'int a[3] = {1, 2, 3};\nprintf("%d", a[3]);',
        advice: ['检查所有数组下标是否在合法范围内', '对除数、指针和分配结果做保护判断', '用最小边界输入复现崩溃位置']
    },
    {
        key: 'logic',
        index: '3',
        cn: '逻辑错误',
        en: 'Logic Error',
        icon: 'IF',
        rgb: '37, 99, 235',
        description: '程序能正常运行，但输出结果和题目要求不一致。',
        causes: ['循环边界多一次或少一次', '条件判断方向写反', '变量初始化或更新位置错误', '算法思路与题目约束不匹配'],
        example: 'for (int i = 0; i <= n; i++) {\n    sum += nums[i];\n}',
        advice: ['手动跟踪一组最小样例的变量变化', '重点检查循环起点、终点和状态更新顺序', '把题目要求拆成输入、存储、处理、输出逐项对照']
    },
    {
        key: 'semantic',
        index: '4',
        cn: '语义错误',
        en: 'Semantic Error',
        icon: '∴',
        rgb: '124, 58, 237',
        description: '代码写法可能合法，但实际含义和程序员想表达的意图不一致。',
        causes: ['赋值与比较混淆', '函数参数含义理解错误', '取地址、指针或数组语义误用', '运算符优先级或隐式类型转换误解'],
        example: 'int x;\nscanf("%d", x);',
        advice: ['逐个确认表达式实际含义，而不是只看代码表面', '核对库函数参数要求和返回值含义', '对容易混淆的语言特性写一个小样例验证']
    }
];

let currentDiagnosisVisualText = '';
let currentDiagnosisVisualActive = 'syntax';
let currentCounterexampleData = null;
let currentComplexityData = null;
let currentComplexityActive = 'time';
let currentOptimizationData = null;
let currentOptimizationActive = 'time';

function getDiagnosisVisualType(key) {
    return DIAGNOSIS_VISUAL_TYPES.find(item => item.key === key) || DIAGNOSIS_VISUAL_TYPES[0];
}

function escapeHtml(value) {
    return String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function extractDiagnosisMarkers(diagnosisText) {
    let allMarkers = [];
    const markerBlockRegex = /```diagnosis-markers\s*\n?([\s\S]*?)```/g;
    let blockMatch;
    while ((blockMatch = markerBlockRegex.exec(diagnosisText || '')) !== null) {
        try {
            const parsed = JSON.parse(blockMatch[1].trim());
            if (Array.isArray(parsed)) allMarkers = allMarkers.concat(parsed);
        } catch (e) { /* 单块解析失败不影响其他块 */ }
    }

    if (allMarkers.length === 0) {
        const jsonRegex = /```json\s*\n([\s\S]*?)\n\s*```/g;
        let lastMatch = null;
        let m;
        while ((m = jsonRegex.exec(diagnosisText || '')) !== null) { lastMatch = m; }
        if (lastMatch) {
            try {
                const parsed = JSON.parse(lastMatch[1].trim());
                if (Array.isArray(parsed)) allMarkers = parsed;
            } catch (e) { /* ignore */ }
        }
    }

    if (allMarkers.length === 0) {
        const match = (diagnosisText || '').match(/\[\s*\{[\s\S]*?"type"\s*:\s*"(syntax|runtime|logic|semantic)"[\s\S]*?\}\s*\]/);
        if (match) {
            try {
                const parsed = JSON.parse(match[0]);
                if (Array.isArray(parsed)) allMarkers = parsed;
            } catch (e) { /* ignore */ }
        }
    }

    return allMarkers;
}

function matchDiagnosisHeadingKey(line) {
    const raw = String(line || '').trim();
    if (!raw) return null;

    const withoutMarkdown = raw.replace(/^#{1,6}\s*/, '');
    const hasMarkdownHeading = withoutMarkdown !== raw;
    const hasIndexPrefix = /^[1-4]/.test(withoutMarkdown) || /^[①②③④]/.test(withoutMarkdown);
    const hasHeadingSignal = hasMarkdownHeading || hasIndexPrefix;
    if (!hasHeadingSignal) return null;

    const matched = DIAGNOSIS_VISUAL_TYPES.find(item =>
        withoutMarkdown.includes(item.cn) || withoutMarkdown.includes(item.en)
    );
    return matched ? matched.key : null;
}

function getDiagnosisSections(diagnosisText) {
    const cleanText = stripDiagnosisJson(diagnosisText || '');
    const lines = cleanText.split('\n');
    const headings = [];
    let offset = 0;

    for (const line of lines) {
        const key = matchDiagnosisHeadingKey(line);
        if (key) headings.push({ key, index: offset });
        offset += line.length + 1;
    }

    const sections = {};
    for (let i = 0; i < headings.length; i++) {
        const current = headings[i];
        const next = headings.find((item, idx) => idx > i && item.key !== current.key);
        let endIndex = next ? next.index : cleanText.length;
        ['\n## 🤔 思考问题', '\n## 思考问题', '\n### 思考问题'].forEach(stopToken => {
            const stopIndex = cleanText.indexOf(stopToken, current.index);
            if (stopIndex >= 0 && stopIndex < endIndex) endIndex = stopIndex;
        });
        if (!sections[current.key]) {
            sections[current.key] = cleanText.slice(current.index, endIndex).trim();
        }
    }

    return sections;
}

function extractDiagnosisSection(diagnosisText, key) {
    const sections = getDiagnosisSections(diagnosisText);
    return sections[key] || '';
}

function getDiagnosisSectionStatus(markers, key, sectionText) {
    const count = markers.filter(marker => marker && marker.type === key).length;
    if (count > 0) return `${count}`;
    if (isDiagnosisSectionClear(sectionText, key)) return '0';
    return '...';
}

function getNoErrorMessage(key) {
    const item = getDiagnosisVisualType(key);
    return `没有发现${item.cn}`;
}

function isDiagnosisSectionClear(sectionText, key = null) {
    const text = sectionText || '';
    if (!text.trim()) return false;

    const resultLine = text.match(/判断结果\s*[:：]\s*([^\n]+)/);
    if (resultLine) {
        const value = resultLine[1].trim();
        const hasErrorResult = value.includes('有错误');
        const hasClearResult = /(没有|未发现|无|不存在)/.test(value);
        if (hasErrorResult) return false;
        if (hasClearResult) return true;
    }

    const genericClear = text.includes('未发现问题') ||
        text.includes('未发现该错误') ||
        text.includes('没有发现该错误') ||
        text.includes('没有该类错误') ||
        text.includes('不存在该类错误');
    if (genericClear) return true;

    const keys = key ? [key] : DIAGNOSIS_VISUAL_TYPES.map(item => item.key);
    return keys.some(typeKey => {
        const cn = getDiagnosisVisualType(typeKey).cn;
        const patterns = [
            new RegExp(`没有发现(?:该类|此类|明显的|确定的)?${cn}`),
            new RegExp(`未发现(?:该类|此类|明显的|确定的)?${cn}`),
            new RegExp(`没有(?:该类|此类|明显的|确定的)?${cn}`),
            new RegExp(`无(?:该类|此类|明显的|确定的)?${cn}`),
            new RegExp(`不存在(?:该类|此类|明显的|确定的)?${cn}`),
            new RegExp(`不会(?:发生|出现|有)?${cn}`),
        ];
        return patterns.some(pattern => pattern.test(text));
    });
}

function renderDiagnosisVisual(diagnosisText, activeKey = currentDiagnosisVisualActive, options = {}) {
    currentDiagnosisVisualText = diagnosisText || '';
    currentDiagnosisVisualActive = activeKey;
    const isModal = !!options.isModal;
    const markers = extractDiagnosisMarkers(currentDiagnosisVisualText);
    const tabs = DIAGNOSIS_VISUAL_TYPES.map(item => {
        const section = extractDiagnosisSection(currentDiagnosisVisualText, item.key);
        const count = getDiagnosisSectionStatus(markers, item.key, section);
        return `
            <button class="diagnosis-tab ${item.key === activeKey ? 'active' : ''}"
                    style="--tab-rgb:${item.rgb};"
                    onclick="switchDiagnosisVisualTab('${item.key}')"
                    type="button">
                <span>${item.cn}</span>
                <span class="diagnosis-tab-count">${count}</span>
            </button>`;
    }).join('');

    return `
        <div class="diagnosis-visual-shell">
            <div class="diagnosis-visual-top">
                <div>
                    <h2 class="diagnosis-visual-title">代码诊断报告</h2>
                    <div class="diagnosis-visual-subtitle">按错误类型切换查看，放大后也可以继续切换四类错误。</div>
                </div>
                ${isModal ? '' : '<button class="diagnosis-expand-btn diagnosis-report-expand-btn" onclick="openDiagnosisReportModal()" type="button">放大</button>'}
            </div>
            <div class="diagnosis-tabs" role="tablist">${tabs}</div>
            ${renderDiagnosisCard(activeKey, currentDiagnosisVisualText)}
        </div>`;
}

function renderDiagnosisCard(key, diagnosisText) {
    const item = getDiagnosisVisualType(key);
    const markers = extractDiagnosisMarkers(diagnosisText || '');
    const sectionText = extractDiagnosisSection(diagnosisText || '', key);
    const relatedMarkers = markers.filter(marker => marker && marker.type === key);
    const isClear = relatedMarkers.length === 0 && isDiagnosisSectionClear(sectionText, key);
    const liveText = sectionText || `暂未收到${item.cn}的诊断内容`;
    const relatedLines = markers
        .filter(marker => marker && marker.type === key && marker.startLine)
        .map(marker => marker.endLine && marker.endLine !== marker.startLine ? `${marker.startLine}-${marker.endLine}` : `${marker.startLine}`);
    const lineSummary = relatedLines.length ? `关联行：${[...new Set(relatedLines)].join('、')}` : '暂未定位到具体行';

    if (isClear) {
        const clearMessage = getNoErrorMessage(key);
        return `
        <article class="diagnosis-card diagnosis-card--${item.key} diagnosis-card--clear">
            <div class="diagnosis-card-inner">
                <div class="diagnosis-card-header">
                    <div class="diagnosis-card-heading">
                        <div class="diagnosis-icon">✓</div>
                        <div class="diagnosis-title-group">
                            <h3 class="diagnosis-title-cn">${item.cn}</h3>
                            <div class="diagnosis-title-en">${item.en}</div>
                        </div>
                    </div>
                </div>
                <div class="diagnosis-summary diagnosis-summary-clear">
                    <strong>${clearMessage}</strong><br>
                    当前诊断未确认该类错误。
                </div>
                <section class="diagnosis-info-block wide diagnosis-clear-state">
                    <div class="diagnosis-info-title">本次诊断结果</div>
                    <div class="diagnosis-clear-message">
                        <div>${clearMessage}</div>
                        <div>错误行号：无</div>
                        <div>修改意见：无需针对${item.cn}修改。</div>
                    </div>
                </section>
            </div>
        </article>`;
    }

    return `
        <article class="diagnosis-card diagnosis-card--${item.key}">
            <div class="diagnosis-card-inner">
                <div class="diagnosis-card-header">
                    <div class="diagnosis-card-heading">
                        <div class="diagnosis-icon">${escapeHtml(item.icon)}</div>
                        <div class="diagnosis-title-group">
                            <h3 class="diagnosis-title-cn">${item.cn}</h3>
                            <div class="diagnosis-title-en">${item.en}</div>
                        </div>
                    </div>
                </div>
                <div class="diagnosis-summary">${item.description}<br><strong>${lineSummary}</strong></div>
                <div class="diagnosis-card-grid">
                    <section class="diagnosis-info-block">
                        <div class="diagnosis-info-title">可能原因</div>
                        <ul>${item.causes.map(text => `<li>${escapeHtml(text)}</li>`).join('')}</ul>
                    </section>
                    <section class="diagnosis-info-block">
                        <div class="diagnosis-info-title">修复建议</div>
                        <ul>${item.advice.map(text => `<li>${escapeHtml(text)}</li>`).join('')}</ul>
                    </section>
                    <section class="diagnosis-info-block wide">
                        <div class="diagnosis-info-title">示例代码片段</div>
                        <pre class="diagnosis-example"><code>${escapeHtml(item.example)}</code></pre>
                    </section>
                    <section class="diagnosis-info-block wide">
                        <div class="diagnosis-info-title">本次诊断</div>
                        <div class="diagnosis-live-content">${renderMarkdown(liveText)}</div>
                    </section>
                </div>
            </div>
        </article>`;
}

function switchDiagnosisVisualTab(key) {
    const display = document.getElementById('right-content-display');
    currentDiagnosisVisualActive = key;
    if (display) {
        display.innerHTML = renderDiagnosisVisual(currentDiagnosisVisualText, key);
        highlightCode(display);
    }

    const modalPanel = document.querySelector('#diagnosis-modal-overlay.active .diagnosis-modal-panel');
    if (modalPanel) {
        modalPanel.innerHTML = renderDiagnosisModalContent();
        highlightCode(modalPanel);
    }
}

function ensureDiagnosisModalRoot() {
    let modal = document.getElementById('diagnosis-modal-overlay');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'diagnosis-modal-overlay';
        modal.className = 'diagnosis-modal-overlay';
        modal.addEventListener('click', event => {
            if (event.target === modal) closeDiagnosisReportModal();
        });
        document.body.appendChild(modal);
    }
    return modal;
}

function renderDiagnosisModalContent() {
    return `
            <div class="diagnosis-modal-header">
                <button class="diagnosis-modal-close" onclick="closeDiagnosisReportModal()" type="button">关闭</button>
            </div>
            ${renderDiagnosisVisual(currentDiagnosisVisualText, currentDiagnosisVisualActive, { isModal: true })}`;
}

function openDiagnosisReportModal() {
    const modal = ensureDiagnosisModalRoot();
    modal.innerHTML = `
        <div class="diagnosis-modal-panel" role="dialog" aria-modal="true" aria-label="代码诊断报告">
            ${renderDiagnosisModalContent()}
        </div>`;
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
    highlightCode(modal);
}

function closeDiagnosisReportModal() {
    const modal = document.getElementById('diagnosis-modal-overlay');
    if (modal) {
        modal.classList.remove('active');
        modal.innerHTML = '';
    }
    document.body.style.overflow = '';
}

async function getHintSingleDiagnosis(code) {
    const display = document.getElementById('right-content-display');
    display.innerHTML = '<p class="loading">正在生成代码诊断...</p>';
    const generationToken = rightModuleGenerationToken;
    lockRightModuleButtons('level1');

    let fullText = '';
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/get_hint`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ level: 1, code })
        });

        if (!response.ok) throw new Error('代码诊断失败');

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        display.innerHTML = '';

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            assertRightModuleGenerationCurrent(code, generationToken, reader);
            fullText += decoder.decode(value);
            display.innerHTML = renderMarkdown(stripDiagnosisJson(fullText));
            highlightCode(display);
        }

        assertRightModuleGenerationCurrent(code, generationToken);
        updateOptimizeButtonState(fullText);
        applyDiagnosisToEditor(fullText);
        setRightModuleCache('level1', code, { rawText: fullText, activeKey: currentDiagnosisVisualActive });
        display.innerHTML = renderDiagnosisVisual(fullText);
        highlightCode(display);

        fetch(`${API_PREFIX}/xiaohang/save_diagnosis`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ diagnosis: fullText })
        }).catch(e => console.warn('保存诊断结果失败:', e));

    } catch (error) {
        if (isRightModuleStaleError(error)) return;
        console.error('代码诊断失败:', error);
        display.innerHTML = '<p style="color:#e74c3c;">代码诊断失败，请稍后重试</p>';
    } finally {
        unlockRightModuleButtonsIfCurrent(code, generationToken);
    }
}

async function getHintParallelDiagnosis(code) {
    const display = document.getElementById('right-content-display');
    const generationToken = rightModuleGenerationToken;
    lockRightModuleButtons('level1');

    const dimensions = [
        { key: 'syntax',   index: '1️⃣', name: '语法错误 (Syntax Error)',   criteria: '编译阶段直接报错，程序无法生成可执行文件' },
        { key: 'runtime',  index: '2️⃣', name: '运行时错误 (Runtime Error)', criteria: '编译通过，但运行时程序崩溃或异常终止' },
        { key: 'logic',    index: '3️⃣', name: '逻辑错误 (Logic Error)',     criteria: '程序正常运行不崩溃，但输出结果与题目要求不一致' },
        { key: 'semantic', index: '4️⃣', name: '语义错误 (Semantic Error)',  criteria: '代码写法合法，但实际含义与程序员意图不符' },
    ];

    // 初始化显示骨架
    display.innerHTML = `
        <div id="diagnosis-report">
            <h2>🔬 代码诊断报告</h2>
            ${dimensions.map(d => `
                <div id="diag-section-${d.key}" class="diagnosis-section">
                    <h3>${d.index} ${d.name}</h3>
                    <blockquote>判定依据：${d.criteria}</blockquote>
                    <div id="diag-content-${d.key}"><p class="loading">诊断中...</p></div>
                </div>
            `).join('')}
        </div>`;

    // 每个维度的流式文本缓存
    const dimTexts = {};
    dimensions.forEach(d => { dimTexts[d.key] = ''; });

    // 并行发起 4 个请求
    const streamPromises = dimensions.map(dim => streamDimension(dim.key, code, dimTexts, generationToken));

    try {
        await Promise.all(streamPromises);
    } catch (error) {
        if (isRightModuleStaleError(error)) return;
        console.error('并行诊断出错:', error);
    }

    if (!isRightModuleGenerationCurrent(code, generationToken)) return;
    // 全部完成后：合并四个维度的文本，进行后处理
    const mergedText = buildMergedDiagnosisText(dimensions, dimTexts);
    updateOptimizeButtonState(mergedText);
    applyDiagnosisToEditor(mergedText);
    setRightModuleCache('level1', code, { rawText: mergedText, activeKey: currentDiagnosisVisualActive });

    // 后台保存合并诊断结果到 Redis（供 Level 2/3 使用，不阻塞 UI）
    fetch(`${API_PREFIX}/xiaohang/save_diagnosis`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ diagnosis: mergedText })
    }).catch(e => console.warn('保存诊断结果失败:', e));

    // 最终渲染：切换到可视化卡片
    display.innerHTML = renderDiagnosisVisual(mergedText);
    highlightCode(display);

    unlockRightModuleButtonsIfCurrent(code, generationToken);
}

// 流式读取单个维度的诊断结果
async function streamDimension(dimensionKey, code, dimTexts, generationToken) {
    const contentEl = document.getElementById(`diag-content-${dimensionKey}`);
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/diagnose_dimension`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ code, dimension: dimensionKey })
        });

        if (!response.ok) throw new Error(`维度 ${dimensionKey} 请求失败`);

        const reader = response.body.getReader();
        const decoder = new TextDecoder();

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            assertRightModuleGenerationCurrent(code, generationToken, reader);
            dimTexts[dimensionKey] += decoder.decode(value);
            if (contentEl) {
                // 实时渲染该维度（去掉 JSON 标记块以免干扰阅读）
                contentEl.innerHTML = renderMarkdown(stripDiagnosisJson(dimTexts[dimensionKey]));
                highlightCode(contentEl);
            }
        }

        // 流结束：标记完成
        if (contentEl && !dimTexts[dimensionKey].trim()) {
            contentEl.innerHTML = '<p>✅ 未发现问题</p>';
        }

    } catch (error) {
        if (isRightModuleStaleError(error)) throw error;
        console.error(`维度 ${dimensionKey} 诊断失败:`, error);
        if (contentEl) {
            contentEl.innerHTML = '<p style="color:#e74c3c;">此维度诊断失败，请重试</p>';
        }
        dimTexts[dimensionKey] = `✅ 未发现问题`;
    }
}

// 将四个维度的文本合并成与原单次调用兼容的格式（供 updateOptimizeButtonState / applyDiagnosisToEditor 使用）
function buildMergedDiagnosisText(dimensions, dimTexts) {
    let merged = '## 🔬 代码诊断报告\n\n';
    for (const d of dimensions) {
        merged += `### ${d.index} ${d.name}\n> 判定依据：${d.criteria}\n\n`;
        merged += (dimTexts[d.key] || '✅ 未发现问题') + '\n\n';
    }
    return merged;
}

// 根据诊断结果更新代码优化按钮状态
function updateOptimizeButtonState(diagnosisText) {
    const optimizeBtn = document.getElementById('optimize-btn');
    if (!optimizeBtn) return;

    // 检查四个维度是否都是"未发现问题"
    let allClear = true;

    for (const item of DIAGNOSIS_VISUAL_TYPES) {
        const sectionContent = extractDiagnosisSection(diagnosisText, item.key);
        if (!sectionContent) {
            // 如果找不到该维度，保守认为有错误
            allClear = false;
            break;
        }

        if (!isDiagnosisSectionClear(sectionContent, item.key)) {
            allClear = false;
            break;
        }
    }
    
    diagnosisHasErrors = !allClear;
    
    if (allClear) {
        optimizeBtn.classList.remove('disabled');
        optimizeBtn.style.opacity = '';
        optimizeBtn.style.cursor = '';
        optimizeBtn.style.pointerEvents = '';
    } else {
        optimizeBtn.classList.add('disabled');
        optimizeBtn.style.opacity = '0.5';
        optimizeBtn.style.cursor = 'not-allowed';
        optimizeBtn.style.pointerEvents = 'none';
    }
}

// 从诊断结果中提取JSON标记并应用到编辑器（支持多个 diagnosis-markers 块合并）
function applyDiagnosisToEditor(diagnosisText) {
    // 先清除之前的诊断标记
    if (typeof MonacoEditorManager !== 'undefined' && MonacoEditorManager.clearDiagnosisMarkers) {
        MonacoEditorManager.clearDiagnosisMarkers();
    }

    let allMarkers = [];

    // 格式1: 提取所有 ```diagnosis-markers ... ``` 块（支持并行多块合并）
    const markerBlockRegex = /```diagnosis-markers\s*\n?([\s\S]*?)```/g;
    let blockMatch;
    while ((blockMatch = markerBlockRegex.exec(diagnosisText)) !== null) {
        try {
            const parsed = JSON.parse(blockMatch[1].trim());
            if (Array.isArray(parsed)) allMarkers = allMarkers.concat(parsed);
        } catch (e) { /* 单块解析失败不影响其他块 */ }
    }

    // 格式2: 兜底 — 最后一个 ```json ... ``` 块
    if (allMarkers.length === 0) {
        const jsonRegex = /```json\s*\n([\s\S]*?)\n\s*```/g;
        let lastMatch = null;
        let m;
        while ((m = jsonRegex.exec(diagnosisText)) !== null) { lastMatch = m; }
        if (lastMatch) {
            try {
                const parsed = JSON.parse(lastMatch[1].trim());
                if (Array.isArray(parsed)) allMarkers = parsed;
            } catch (e) { /* ignore */ }
        }
    }

    // 格式3: 兜底 — 直接找包含 type 字段的 JSON 数组
    if (allMarkers.length === 0) {
        const match4 = diagnosisText.match(/\[\s*\{[\s\S]*?"type"\s*:\s*"(syntax|runtime|logic|semantic)"[\s\S]*?\}\s*\]/);
        if (match4) {
            try {
                const parsed = JSON.parse(match4[0]);
                if (Array.isArray(parsed)) allMarkers = parsed;
            } catch (e) { /* ignore */ }
        }
    }

    if (allMarkers.length === 0) {
        console.log('诊断结果：无错误标记');
        return;
    }

    // 兼容两种字段名: startLine/endLine 或 line/endLine
    const validMarkers = allMarkers.filter(m => {
        const lineNum = m.startLine || m.line;
        return m && typeof lineNum === 'number' && lineNum > 0 && m.type && m.message;
    }).map(m => ({
        startLine: m.startLine || m.line,
        endLine: m.endLine || m.startLine || m.line,
        type: m.type,
        message: m.message
    }));

    if (validMarkers.length > 0 && typeof MonacoEditorManager !== 'undefined' && MonacoEditorManager.setDiagnosisMarkers) {
        MonacoEditorManager.setDiagnosisMarkers(validMarkers);
        console.log(`已在编辑器中标记 ${validMarkers.length} 个诊断问题`);
    }
}

// 从诊断文本中移除JSON标记块（不展示给学生）
function stripDiagnosisJson(text) {
    // 移除 ```diagnosis-markers ... ``` 块
    let result = text.replace(/```diagnosis-markers[\s\S]*?```/g, '');
    
    // 也移除最后一个 ```json ... ``` 块（如果包含诊断标记）
    const lastJsonStart = result.lastIndexOf('```json');
    if (lastJsonStart !== -1) {
        const lastJsonEnd = result.indexOf('```', lastJsonStart + 7);
        if (lastJsonEnd !== -1) {
            const jsonContent = result.substring(lastJsonStart, lastJsonEnd + 3);
            if (jsonContent.includes('"type"') && (jsonContent.includes('"syntax"') || jsonContent.includes('"runtime"') || jsonContent.includes('"logic"') || jsonContent.includes('"semantic"'))) {
                const before = result.substring(0, lastJsonStart).replace(/\n+$/, '');
                const after = result.substring(lastJsonEnd + 3).replace(/^\n+/, '');
                result = before + (after ? '\n' + after : '');
            }
        }
    }
    
    return result.replace(/\n{3,}/g, '\n\n');
}

async function generateCounterexample() {
    const code = getEditorCode().trim();
    if (!code || code === getDefaultCode('c').trim() || code === getDefaultCode('python').trim()) {
        alert('请先编写代码！');
        return;
    }

    const cached = getRightModuleCache('反例', code);
    if (cached) {
        renderCachedRightModule('反例', cached);
        return;
    }
    
    const display = document.getElementById('right-content-display');
    display.innerHTML = '<p class="loading">正在构造反例...</p>';
    
    const generationToken = rightModuleGenerationToken;
    lockRightModuleButtons('反例');
    
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/generate_counterexample`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ code })
        });
        
        if (!response.ok) throw new Error('生成反例失败');
        
        const fullText = await streamResponse(response, display, {
            liveRenderer: () => '<p class="loading">正在构造最小反例，模型较慢时会多等待一会...</p>',
            shouldContinue: () => isRightModuleGenerationCurrent(code, generationToken)
        });
        assertRightModuleGenerationCurrent(code, generationToken);
        const counterexample = parseCounterexampleResponse(fullText);
        currentCounterexampleData = counterexample;
        setRightModuleCache('反例', code, { data: counterexample });
        display.innerHTML = renderCounterexampleVisual(counterexample);
        highlightCode(display);
        
    } catch (error) {
        if (isRightModuleStaleError(error)) return;
        console.error('Error:', error);
        display.innerHTML = '<p style="color: #e74c3c;">生成反例失败，请重试</p>';
    } finally {
        unlockRightModuleButtonsIfCurrent(code, generationToken);
    }
}

function parseCounterexampleResponse(text) {
    const raw = String(text || '').trim();
    let jsonText = raw;
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
    if (fenced) jsonText = fenced[1].trim();

    if (!jsonText.startsWith('{')) {
        const start = jsonText.indexOf('{');
        const end = jsonText.lastIndexOf('}');
        if (start >= 0 && end > start) jsonText = jsonText.slice(start, end + 1);
    }

    try {
        const parsed = JSON.parse(jsonText);
        return normalizeCounterexample(parsed);
    } catch (error) {
        return normalizeCounterexample({
            status: 'failed',
            type: 'unknown',
            title: '反例生成失败',
            canRun: false,
            input: '',
            expectedOutput: '',
            actualOutput: '',
            errorLine: null,
            reason: '模型返回内容无法解析为结构化反例，请重新生成。',
            trace: [],
            fixHint: '先查看代码诊断结果，再重新生成反例。'
        });
    }
}

function normalizeCounterexample(data) {
    const allowedTypes = ['syntax', 'runtime', 'logic', 'semantic', 'unknown'];
    const status = data && data.status === 'failed' ? 'failed' : 'ok';
    const type = allowedTypes.includes(data && data.type) ? data.type : (status === 'failed' ? 'unknown' : 'logic');
    const trace = Array.isArray(data && data.trace) ? data.trace.filter(Boolean).slice(0, 4) : [];
    return {
        status,
        type,
        title: String((data && data.title) || (status === 'failed' ? '反例生成失败' : (type === 'syntax' ? '无法生成输入反例' : '最小反例'))),
        canRun: status === 'ok' && !!(data && data.canRun),
        input: status === 'ok' ? String((data && data.input) || '') : '',
        expectedOutput: status === 'ok' ? String((data && data.expectedOutput) || '') : '',
        actualOutput: status === 'ok' ? String((data && data.actualOutput) || '') : '',
        errorLine: status === 'ok' && Number.isFinite(Number(data && data.errorLine)) ? Number(data.errorLine) : null,
        reason: String((data && data.reason) || (status === 'failed' ? '模型未返回有效结构化反例。' : '该反例暴露了当前代码的问题。')),
        trace: status === 'ok' ? trace : [],
        fixHint: String((data && data.fixHint) || (status === 'failed' ? '请先运行代码诊断，确认主要错误类型后重新生成反例。' : '检查相关错误行并做局部修正。'))
    };
}

function renderCounterexampleVisual(data, options = {}) {
    if (data.status === 'failed') return renderCounterexampleFailed(data, options);

    const typeMeta = data.type === 'unknown'
        ? { cn: '未生成', rgb: '100, 116, 139' }
        : getDiagnosisVisualType(data.type);
    const isModal = !!options.isModal;
    const lineText = data.errorLine ? `第 ${data.errorLine} 行` : '未定位到具体行';
    const canRunLabel = data.canRun ? '可运行反例' : '无法进入运行阶段';
    const traceItems = data.trace.length
        ? data.trace.map((item, index) => `<li><span>${index + 1}</span>${escapeHtml(item)}</li>`).join('')
        : '<li><span>1</span>暂无执行轨迹</li>';

    const inputBlock = data.canRun
        ? `<section class="counterexample-io-card">
                <div class="counterexample-card-title">输入</div>
                <pre><code>${escapeHtml(data.input || '无输入')}</code></pre>
           </section>`
        : `<section class="counterexample-io-card counterexample-blocked">
                <div class="counterexample-card-title">输入反例</div>
                <div class="counterexample-blocked-text">代码无法编译，暂不能构造运行输入。</div>
           </section>`;

    return `
        <div class="counterexample-shell" style="--counter-rgb:${typeMeta.rgb};">
            <div class="counterexample-header">
                <div>
                    <div class="counterexample-kicker">🎯 ${escapeHtml(canRunLabel)}</div>
                    <h2>${escapeHtml(data.title)}</h2>
                </div>
                <div class="counterexample-actions">
                    <div class="counterexample-badge">${escapeHtml(typeMeta.cn)}</div>
                    ${isModal ? '' : '<button class="counterexample-expand-btn" onclick="openCounterexampleModal()" type="button">放大</button>'}
                </div>
            </div>

            <div class="counterexample-summary">
                <strong>${escapeHtml(lineText)}</strong>
                <span>${escapeHtml(data.reason)}</span>
            </div>

            <div class="counterexample-grid">
                ${inputBlock}
                <section class="counterexample-io-card">
                    <div class="counterexample-card-title">期望输出</div>
                    <pre><code>${escapeHtml(data.expectedOutput || (data.canRun ? '无' : '无'))}</code></pre>
                </section>
                <section class="counterexample-io-card">
                    <div class="counterexample-card-title">学生结果</div>
                    <pre><code>${escapeHtml(data.actualOutput || '无法可靠推断')}</code></pre>
                </section>
            </div>

            <section class="counterexample-trace">
                <div class="counterexample-card-title">最小触发过程</div>
                <ol>${traceItems}</ol>
            </section>

            <section class="counterexample-fix">
                <div class="counterexample-card-title">修复方向</div>
                <div>${escapeHtml(data.fixHint)}</div>
            </section>
        </div>`;
}

function renderCounterexampleFailed(data, options = {}) {
    const isModal = !!options.isModal;
    return `
        <div class="counterexample-shell counterexample-shell--failed" style="--counter-rgb:100, 116, 139;">
            <div class="counterexample-header">
                <div>
                    <div class="counterexample-kicker">🎯 未生成反例</div>
                    <h2>${escapeHtml(data.title || '反例生成失败')}</h2>
                </div>
                <div class="counterexample-actions">
                    <div class="counterexample-badge">未生成</div>
                    ${isModal ? '' : '<button class="counterexample-expand-btn" onclick="openCounterexampleModal()" type="button">放大</button>'}
                </div>
            </div>
            <div class="counterexample-summary counterexample-summary--failed">
                <strong>未生成</strong>
                <span>${escapeHtml(data.reason || '模型未返回有效结构化反例。')}</span>
            </div>
            <section class="counterexample-fix">
                <div class="counterexample-card-title">建议</div>
                <div>${escapeHtml(data.fixHint || '请先运行代码诊断，确认主要错误类型后重新生成反例。')}</div>
            </section>
        </div>`;
}

function ensureCounterexampleModalRoot() {
    let modal = document.getElementById('counterexample-modal-overlay');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'counterexample-modal-overlay';
        modal.className = 'diagnosis-modal-overlay counterexample-modal-overlay';
        modal.addEventListener('click', event => {
            if (event.target === modal) closeCounterexampleModal();
        });
        document.body.appendChild(modal);
    }
    return modal;
}

function openCounterexampleModal() {
    if (!currentCounterexampleData) return;
    const modal = ensureCounterexampleModalRoot();
    modal.innerHTML = `
        <div class="diagnosis-modal-panel counterexample-modal-panel" role="dialog" aria-modal="true" aria-label="最小反例">
            <div class="diagnosis-modal-header">
                <button class="diagnosis-modal-close" onclick="closeCounterexampleModal()" type="button">关闭</button>
            </div>
            ${renderCounterexampleVisual(currentCounterexampleData, { isModal: true })}
        </div>`;
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
    highlightCode(modal);
}

function closeCounterexampleModal() {
    const modal = document.getElementById('counterexample-modal-overlay');
    if (modal) {
        modal.classList.remove('active');
        modal.innerHTML = '';
    }
    document.body.style.overflow = '';
}

async function analyzeOptimization() {
    const code = getEditorCode().trim();
    if (!code || code === getDefaultCode('c').trim() || code === getDefaultCode('python').trim()) {
        alert('请先编写代码！');
        return;
    }

    const cached = getRightModuleCache('level3', code);
    if (cached) {
        renderCachedRightModule('level3', cached);
        return;
    }

    const display = document.getElementById('right-content-display');
    display.innerHTML = '<p class="loading">正在分析代码优化...</p>';

    const generationToken = rightModuleGenerationToken;
    lockRightModuleButtons('level3');

    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/analyze_optimization`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ code })
        });

        if (!response.ok) throw new Error('优化分析失败');

        const fullText = await streamResponse(response, display, {
            liveRenderer: () => '<p class="loading">正在判断时间复杂度和空间复杂度是否最优，模型较慢时会多等待一会...</p>',
            shouldContinue: () => isRightModuleGenerationCurrent(code, generationToken)
        });
        assertRightModuleGenerationCurrent(code, generationToken);
        const optimization = parseOptimizationResponse(fullText);
        currentOptimizationData = optimization;
        currentOptimizationActive = 'time';
        setRightModuleCache('level3', code, { data: optimization, activeKey: currentOptimizationActive });

        const complexityFromOptimization = buildComplexityFromOptimization(optimization);
        if (complexityFromOptimization) {
            currentComplexityData = complexityFromOptimization;
            currentComplexityActive = 'time';
            setRightModuleCache('复杂度', code, { data: complexityFromOptimization, activeKey: currentComplexityActive });
        }

        display.innerHTML = renderOptimizationVisual(optimization);

    } catch (error) {
        if (isRightModuleStaleError(error)) return;
        console.error('Error:', error);
        display.innerHTML = '<p style="color: #e74c3c;">代码优化分析失败，请重试</p>';
    } finally {
        unlockRightModuleButtonsIfCurrent(code, generationToken);
    }
}

const OPTIMIZATION_VISUAL_TYPES = [
    { key: 'time', cn: '时间复杂度', en: 'Time Complexity', icon: 'T', rgb: '37, 99, 235' },
    { key: 'space', cn: '空间复杂度', en: 'Space Complexity', icon: 'S', rgb: '16, 185, 129' }
];

function getOptimizationVisualType(key) {
    return OPTIMIZATION_VISUAL_TYPES.find(item => item.key === key) || OPTIMIZATION_VISUAL_TYPES[0];
}

function parseOptimizationResponse(text) {
    const raw = String(text || '').trim();
    let jsonText = raw;
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
    if (fenced) jsonText = fenced[1].trim();

    if (!jsonText.startsWith('{')) {
        const start = jsonText.indexOf('{');
        const end = jsonText.lastIndexOf('}');
        if (start >= 0 && end > start) jsonText = jsonText.slice(start, end + 1);
    }

    try {
        return normalizeOptimization(JSON.parse(jsonText));
    } catch (error) {
        return normalizeOptimization({
            status: 'failed',
            summary: '模型返回内容无法解析为结构化优化分析，请重新分析。'
        });
    }
}

function normalizeOptimizationSide(data, fallbackLabel) {
    const source = data && typeof data === 'object' ? data : {};
    const keyLines = Array.isArray(source.keyLines)
        ? source.keyLines
            .map(line => Number(line))
            .filter(line => Number.isFinite(line) && line > 0)
            .filter((line, index, list) => list.indexOf(line) === index)
            .slice(0, 8)
        : [];

    return {
        isOptimal: typeof source.isOptimal === 'boolean' ? source.isOptimal : false,
        current: String(source.current || 'O(?)'),
        optimal: String(source.optimal || source.current || 'O(?)'),
        reason: String(source.reason || `${fallbackLabel}优化判断不足。`),
        keyLines
    };
}

function normalizeOptimizationSuggestion(item) {
    const source = item && typeof item === 'object' ? item : {};
    const keyLines = Array.isArray(source.keyLines)
        ? source.keyLines
            .map(line => Number(line))
            .filter(line => Number.isFinite(line) && line > 0)
            .filter((line, index, list) => list.indexOf(line) === index)
            .slice(0, 8)
        : [];
    return {
        title: String(source.title || '优化建议'),
        impact: String(source.impact || '复杂度影响未明确'),
        tradeoff: String(source.tradeoff || '无明显取舍'),
        keyLines,
        reason: String(source.reason || '该位置可能存在可优化空间。'),
        codeSnippet: String(source.codeSnippet || '')
    };
}

function normalizeOptimization(data) {
    const source = data && typeof data === 'object' ? data : {};
    if (source.status === 'failed') {
        return {
            status: 'failed',
            summary: String(source.summary || source.reason || '模型未返回有效结构化优化分析。'),
            isFullyOptimal: false,
            current: { time: 'O(?)', space: 'O(?)' },
            optimal: { time: 'O(?)', space: 'O(?)' },
            time: null,
            space: null,
            suggestions: []
        };
    }

    const time = normalizeOptimizationSide(source.time, '时间复杂度');
    const space = normalizeOptimizationSide(source.space, '空间复杂度');
    const current = source.current && typeof source.current === 'object' ? source.current : {};
    const optimal = source.optimal && typeof source.optimal === 'object' ? source.optimal : {};
    const isFullyOptimal = typeof source.isFullyOptimal === 'boolean'
        ? source.isFullyOptimal || (time.isOptimal && space.isOptimal)
        : (time.isOptimal && space.isOptimal);
    const suggestions = isFullyOptimal
        ? []
        : (Array.isArray(source.suggestions) ? source.suggestions.map(normalizeOptimizationSuggestion).slice(0, 2) : []);

    return {
        status: 'ok',
        summary: isFullyOptimal ? '复杂度已经最优，无需优化' : String(source.summary || '当前代码仍有复杂度优化空间。'),
        isFullyOptimal,
        current: {
            time: String(current.time || time.current),
            space: String(current.space || space.current)
        },
        optimal: {
            time: String(optimal.time || time.optimal),
            space: String(optimal.space || space.optimal)
        },
        time,
        space,
        suggestions
    };
}

function renderOptimizationVisual(data, activeKey = currentOptimizationActive, options = {}) {
    currentOptimizationData = data;
    currentOptimizationActive = activeKey === 'space' ? 'space' : 'time';
    const isModal = !!options.isModal;

    if (!data || data.status === 'failed') {
        return renderOptimizationFailed(data || {}, options);
    }

    const activeMeta = getOptimizationVisualType(currentOptimizationActive);
    const statusLabel = data.isFullyOptimal
        ? '复杂度已最优'
        : (!data.time.isOptimal && !data.space.isOptimal ? '时间/空间可优化' : (!data.time.isOptimal ? '时间可优化' : '空间可优化'));
    const tabs = OPTIMIZATION_VISUAL_TYPES.map(item => {
        const metric = data[item.key] || {};
        const value = metric.isOptimal ? metric.current : `${metric.current} → ${metric.optimal}`;
        return `
            <button class="optimization-tab ${item.key === currentOptimizationActive ? 'active' : ''}"
                    style="--optimization-rgb:${item.rgb};"
                    onclick="switchOptimizationTab('${item.key}')"
                    type="button">
                <span>${item.cn}</span>
                <span class="optimization-tab-value">${escapeHtml(value)}</span>
            </button>`;
    }).join('');

    return `
        <div class="optimization-shell ${data.isFullyOptimal ? 'optimization-shell--optimal' : ''}" style="--optimization-rgb:${activeMeta.rgb};">
            <div class="optimization-top">
                <div>
                    <div class="optimization-kicker">代码优化</div>
                    <h2 class="optimization-title">复杂度优化报告</h2>
                    <div class="optimization-subtitle">${escapeHtml(data.summary)}</div>
                </div>
                <div class="optimization-actions">
                    <div class="optimization-status">${escapeHtml(statusLabel)}</div>
                    ${isModal ? '' : '<button class="optimization-expand-btn" onclick="openOptimizationModal()" type="button">放大</button>'}
                </div>
            </div>
            <div class="optimization-tabs" role="tablist">${tabs}</div>
            <div class="optimization-overview">
                <span>当前：时间 ${escapeHtml(data.current.time)} / 空间 ${escapeHtml(data.current.space)}</span>
                <strong>${data.isFullyOptimal ? '无需优化' : '目标最优'}</strong>
                <span>最优：时间 ${escapeHtml(data.optimal.time)} / 空间 ${escapeHtml(data.optimal.space)}</span>
            </div>
            ${renderOptimizationMetricCard(currentOptimizationActive, data)}
        </div>`;
}

function renderOptimizationMetricCard(key, data) {
    const meta = getOptimizationVisualType(key);
    const metric = normalizeOptimizationSide(data[key], meta.cn);
    const lineBadges = metric.keyLines.length
        ? metric.keyLines.map(line => `<span>第 ${line} 行</span>`).join('')
        : '<span>未定位到关键行</span>';
    const suggestionList = data.isFullyOptimal || metric.isOptimal
        ? ''
        : renderOptimizationSuggestions(data.suggestions);

    return `
        <article class="optimization-card">
            <div class="optimization-card-header">
                <div class="optimization-icon">${meta.icon}</div>
                <div>
                    <h3>${meta.cn}</h3>
                    <div>${meta.en}</div>
                </div>
                <div class="optimization-score ${metric.isOptimal ? 'optimal' : ''}">
                    ${metric.isOptimal ? '已最优' : '可优化'}
                </div>
            </div>

            <div class="optimization-compare-grid">
                <section>
                    <div>当前复杂度</div>
                    <strong>${escapeHtml(metric.current)}</strong>
                </section>
                <section>
                    <div>最优复杂度</div>
                    <strong>${escapeHtml(metric.optimal)}</strong>
                </section>
            </div>

            <div class="optimization-summary">${escapeHtml(metric.reason)}</div>

            <div class="optimization-info-grid">
                <section class="optimization-info-block">
                    <div class="optimization-info-title">关键行</div>
                    <div class="optimization-lines">${lineBadges}</div>
                </section>
                <section class="optimization-info-block">
                    <div class="optimization-info-title">${metric.isOptimal ? '结论' : '必要说明'}</div>
                    <div class="optimization-note">${metric.isOptimal ? '该维度已经达到当前题目的最优复杂度，无需针对该维度优化。' : '该维度仍存在优化空间，请优先关注复杂度变化和取舍。'}</div>
                </section>
            </div>

            ${suggestionList}
        </article>`;
}

function renderOptimizationSuggestions(suggestions) {
    if (!suggestions || suggestions.length === 0) {
        return `
            <section class="optimization-suggestions">
                <div class="optimization-info-title">优化建议</div>
                <div class="optimization-note">模型未给出可靠局部代码片段，请根据上方复杂度原因调整算法思路。</div>
            </section>`;
    }

    return `
        <section class="optimization-suggestions">
            <div class="optimization-info-title">优化建议</div>
            <div class="optimization-suggestion-list">
                ${suggestions.map(item => `
                    <article class="optimization-suggestion-item">
                        <h4>${escapeHtml(item.title)}</h4>
                        <div class="optimization-suggestion-meta">${escapeHtml(item.impact)}</div>
                        <p>${escapeHtml(item.reason)}</p>
                        ${item.keyLines.length ? `<div class="optimization-lines optimization-suggestion-lines">${item.keyLines.map(line => `<span>第 ${line} 行</span>`).join('')}</div>` : ''}
                        <div class="optimization-tradeoff">${escapeHtml(item.tradeoff)}</div>
                        ${item.codeSnippet ? `<pre><code>${escapeHtml(item.codeSnippet)}</code></pre>` : ''}
                    </article>
                `).join('')}
            </div>
        </section>`;
}

function renderOptimizationFailed(data, options = {}) {
    const isModal = !!options.isModal;
    return `
        <div class="optimization-shell optimization-shell--failed" style="--optimization-rgb:100, 116, 139;">
            <div class="optimization-top">
                <div>
                    <div class="optimization-kicker">代码优化</div>
                    <h2 class="optimization-title">未完成优化分析</h2>
                    <div class="optimization-subtitle">${escapeHtml(data.summary || '模型未返回有效结构化优化分析。')}</div>
                </div>
                ${isModal ? '' : '<button class="optimization-expand-btn" onclick="openOptimizationModal()" type="button">放大</button>'}
            </div>
            <div class="optimization-overview optimization-overview--failed">
                <strong>建议</strong>
                <span>请检查模型接口是否返回完整 JSON，或稍后重新分析。</span>
            </div>
        </div>`;
}

function switchOptimizationTab(key) {
    if (!currentOptimizationData) return;
    currentOptimizationActive = key === 'space' ? 'space' : 'time';

    const display = document.getElementById('right-content-display');
    if (display) {
        display.innerHTML = renderOptimizationVisual(currentOptimizationData, currentOptimizationActive);
    }

    const modalPanel = document.querySelector('#optimization-modal-overlay.active .diagnosis-modal-panel');
    if (modalPanel) {
        modalPanel.innerHTML = renderOptimizationModalContent();
    }
}

function ensureOptimizationModalRoot() {
    let modal = document.getElementById('optimization-modal-overlay');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'optimization-modal-overlay';
        modal.className = 'diagnosis-modal-overlay optimization-modal-overlay';
        modal.addEventListener('click', event => {
            if (event.target === modal) closeOptimizationModal();
        });
        document.body.appendChild(modal);
    }
    return modal;
}

function renderOptimizationModalContent() {
    return `
        <div class="diagnosis-modal-header">
            <button class="diagnosis-modal-close" onclick="closeOptimizationModal()" type="button">关闭</button>
        </div>
        ${renderOptimizationVisual(currentOptimizationData, currentOptimizationActive, { isModal: true })}`;
}

function openOptimizationModal() {
    if (!currentOptimizationData) return;
    const modal = ensureOptimizationModalRoot();
    modal.innerHTML = `
        <div class="diagnosis-modal-panel optimization-modal-panel" role="dialog" aria-modal="true" aria-label="代码优化报告">
            ${renderOptimizationModalContent()}
        </div>`;
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
    highlightCode(modal);
}

function closeOptimizationModal() {
    const modal = document.getElementById('optimization-modal-overlay');
    if (modal) {
        modal.classList.remove('active');
        modal.innerHTML = '';
    }
    document.body.style.overflow = '';
}

async function analyzeComplexity() {
    const code = getEditorCode().trim();
    if (!code || code === getDefaultCode('c').trim() || code === getDefaultCode('python').trim()) {
        alert('请先编写代码！');
        return;
    }

    const cached = getRightModuleCache('复杂度', code);
    if (cached) {
        renderCachedRightModule('复杂度', cached);
        return;
    }
    
    const display = document.getElementById('right-content-display');
    display.innerHTML = '<p class="loading">正在分析复杂度...</p>';
    
    const generationToken = rightModuleGenerationToken;
    lockRightModuleButtons('复杂度');

    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/analyze_complexity`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ code })
        });
        
        if (!response.ok) throw new Error('分析失败');
        
        const fullText = await streamResponse(response, display, {
            liveRenderer: () => '<p class="loading">正在分析时间复杂度和空间复杂度，模型较慢时会多等待一会...</p>',
            shouldContinue: () => isRightModuleGenerationCurrent(code, generationToken)
        });
        assertRightModuleGenerationCurrent(code, generationToken);
        const complexity = parseComplexityResponse(fullText);
        currentComplexityData = complexity;
        currentComplexityActive = 'time';
        setRightModuleCache('复杂度', code, { data: complexity, activeKey: currentComplexityActive });
        display.innerHTML = renderComplexityVisual(complexity);
        
    } catch (error) {
        if (isRightModuleStaleError(error)) return;
        console.error('Error:', error);
        display.innerHTML = '<p style="color: #e74c3c;">分析失败，请重试</p>';
    } finally {
        unlockRightModuleButtonsIfCurrent(code, generationToken);
    }
}

const COMPLEXITY_VISUAL_TYPES = [
    { key: 'time', cn: '时间复杂度', en: 'Time Complexity', icon: 'T', rgb: '245, 158, 11' },
    { key: 'space', cn: '空间复杂度', en: 'Space Complexity', icon: 'S', rgb: '16, 185, 129' }
];

function getComplexityVisualType(key) {
    return COMPLEXITY_VISUAL_TYPES.find(item => item.key === key) || COMPLEXITY_VISUAL_TYPES[0];
}

function parseComplexityResponse(text) {
    const raw = String(text || '').trim();
    let jsonText = raw;
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
    if (fenced) jsonText = fenced[1].trim();

    if (!jsonText.startsWith('{')) {
        const start = jsonText.indexOf('{');
        const end = jsonText.lastIndexOf('}');
        if (start >= 0 && end > start) jsonText = jsonText.slice(start, end + 1);
    }

    try {
        return normalizeComplexity(JSON.parse(jsonText));
    } catch (error) {
        return normalizeComplexity({
            status: 'failed',
            summary: '模型返回内容无法解析为结构化复杂度分析，请重新分析。'
        });
    }
}

function normalizeComplexitySide(data, fallbackLabel) {
    const source = data && typeof data === 'object' ? data : {};
    const steps = Array.isArray(source.steps) ? source.steps.filter(Boolean).slice(0, 4) : [];
    const keyLines = Array.isArray(source.keyLines)
        ? source.keyLines
            .map(line => Number(line))
            .filter(line => Number.isFinite(line) && line > 0)
            .filter((line, index, list) => list.indexOf(line) === index)
            .slice(0, 8)
        : [];
    const allowedLevels = ['constant', 'logarithmic', 'linear', 'linearithmic', 'quadratic', 'cubic', 'exponential', 'unknown'];
    const level = allowedLevels.includes(source.level) ? source.level : 'unknown';
    const isOptimal = typeof source.isOptimal === 'boolean' ? source.isOptimal : null;

    return {
        complexity: String(source.complexity || 'O(?)'),
        level,
        reason: String(source.reason || `${fallbackLabel}暂未可靠判断。`),
        steps,
        keyLines,
        isOptimal
    };
}

function normalizeComplexity(data) {
    const source = data && typeof data === 'object' ? data : {};
    if (source.status === 'failed') {
        return {
            status: 'failed',
            summary: String(source.summary || source.reason || '模型未返回有效结构化复杂度分析。'),
            time: null,
            space: null,
            constraints: {
                inputSize: '无法判断',
                fits: null,
                reason: '请重新分析复杂度。'
            }
        };
    }

    const constraints = source.constraints && typeof source.constraints === 'object' ? source.constraints : {};
    return {
        status: 'ok',
        summary: String(source.summary || '已完成时间复杂度和空间复杂度分析。'),
        time: normalizeComplexitySide(source.time, '时间复杂度'),
        space: normalizeComplexitySide(source.space, '空间复杂度'),
        constraints: {
            inputSize: String(constraints.inputSize || '题目约束未明确'),
            fits: typeof constraints.fits === 'boolean' ? constraints.fits : null,
            reason: String(constraints.reason || '未能从题面明确判断是否满足约束。')
        }
    };
}

function getComplexityLevelLabel(level) {
    const labels = {
        constant: '常数级',
        logarithmic: '对数级',
        linear: '线性级',
        linearithmic: '线性对数级',
        quadratic: '平方级',
        cubic: '立方级',
        exponential: '指数级',
        unknown: '未知'
    };
    return labels[level] || labels.unknown;
}

function getComplexityFitLabel(fits) {
    if (fits === true) return '通常可通过';
    if (fits === false) return '可能超限';
    return '约束未明确';
}

function getComplexityOptimalLabel(isOptimal) {
    if (isOptimal === true) return '较优';
    if (isOptimal === false) return '可改进';
    return '未判断';
}

function renderComplexityVisual(data, activeKey = currentComplexityActive, options = {}) {
    currentComplexityData = data;
    currentComplexityActive = activeKey === 'space' ? 'space' : 'time';
    const isModal = !!options.isModal;

    if (!data || data.status === 'failed') {
        return renderComplexityFailed(data || {}, options);
    }

    const activeMeta = getComplexityVisualType(currentComplexityActive);
    const tabs = COMPLEXITY_VISUAL_TYPES.map(item => {
        const metric = data[item.key] || {};
        return `
            <button class="complexity-tab ${item.key === currentComplexityActive ? 'active' : ''}"
                    style="--complexity-rgb:${item.rgb};"
                    onclick="switchComplexityTab('${item.key}')"
                    type="button">
                <span>${item.cn}</span>
                <span class="complexity-tab-value">${escapeHtml(metric.complexity || 'O(?)')}</span>
            </button>`;
    }).join('');

    return `
        <div class="complexity-visual-shell" style="--complexity-rgb:${activeMeta.rgb};">
            <div class="complexity-visual-top">
                <div>
                    <div class="complexity-kicker">复杂度分析</div>
                    <h2 class="complexity-title">时间 / 空间复杂度</h2>
                    <div class="complexity-subtitle">${escapeHtml(data.summary)}</div>
                </div>
                ${isModal ? '' : '<button class="complexity-expand-btn" onclick="openComplexityModal()" type="button">放大</button>'}
            </div>
            <div class="complexity-tabs" role="tablist">${tabs}</div>
            <div class="complexity-overview">
                <span>题目规模：${escapeHtml(data.constraints.inputSize)}</span>
                <strong>${escapeHtml(getComplexityFitLabel(data.constraints.fits))}</strong>
                <span>${escapeHtml(data.constraints.reason)}</span>
            </div>
            ${renderComplexityMetricCard(currentComplexityActive, data[currentComplexityActive], data.constraints)}
        </div>`;
}

function renderComplexityMetricCard(key, metric, constraints) {
    const meta = getComplexityVisualType(key);
    const safeMetric = normalizeComplexitySide(metric, meta.cn);
    const lineBadges = safeMetric.keyLines.length
        ? safeMetric.keyLines.map(line => `<span>第 ${line} 行</span>`).join('')
        : '<span>未定位到关键行</span>';
    const steps = safeMetric.steps.length
        ? safeMetric.steps.map((step, index) => `<li><span>${index + 1}</span>${escapeHtml(step)}</li>`).join('')
        : '<li><span>1</span>暂无可视化推导步骤</li>';

    return `
        <article class="complexity-card">
            <div class="complexity-card-header">
                <div class="complexity-icon">${meta.icon}</div>
                <div>
                    <h3>${meta.cn}</h3>
                    <div>${meta.en}</div>
                </div>
                <div class="complexity-score">${escapeHtml(safeMetric.complexity)}</div>
            </div>

            <div class="complexity-pill-row">
                <span class="complexity-pill">${escapeHtml(getComplexityLevelLabel(safeMetric.level))}</span>
                <span class="complexity-pill">${escapeHtml(getComplexityOptimalLabel(safeMetric.isOptimal))}</span>
                <span class="complexity-pill">${escapeHtml(getComplexityFitLabel(constraints && constraints.fits))}</span>
            </div>

            <div class="complexity-summary">${escapeHtml(safeMetric.reason)}</div>

            <div class="complexity-card-grid">
                <section class="complexity-info-block">
                    <div class="complexity-info-title">关键行</div>
                    <div class="complexity-lines">${lineBadges}</div>
                </section>
                <section class="complexity-info-block">
                    <div class="complexity-info-title">推导过程</div>
                    <ol class="complexity-steps">${steps}</ol>
                </section>
            </div>
        </article>`;
}

function renderComplexityFailed(data, options = {}) {
    const isModal = !!options.isModal;
    return `
        <div class="complexity-visual-shell complexity-visual-shell--failed" style="--complexity-rgb:100, 116, 139;">
            <div class="complexity-visual-top">
                <div>
                    <div class="complexity-kicker">复杂度分析</div>
                    <h2 class="complexity-title">未完成分析</h2>
                    <div class="complexity-subtitle">${escapeHtml(data.summary || '模型未返回有效结构化复杂度分析。')}</div>
                </div>
                ${isModal ? '' : '<button class="complexity-expand-btn" onclick="openComplexityModal()" type="button">放大</button>'}
            </div>
            <div class="complexity-overview complexity-overview--failed">
                <strong>建议</strong>
                <span>请检查模型接口是否返回完整 JSON，或稍后重新分析。</span>
            </div>
        </div>`;
}

function switchComplexityTab(key) {
    if (!currentComplexityData) return;
    currentComplexityActive = key === 'space' ? 'space' : 'time';

    const display = document.getElementById('right-content-display');
    if (display) {
        display.innerHTML = renderComplexityVisual(currentComplexityData, currentComplexityActive);
    }

    const modalPanel = document.querySelector('#complexity-modal-overlay.active .diagnosis-modal-panel');
    if (modalPanel) {
        modalPanel.innerHTML = renderComplexityModalContent();
    }
}

function ensureComplexityModalRoot() {
    let modal = document.getElementById('complexity-modal-overlay');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'complexity-modal-overlay';
        modal.className = 'diagnosis-modal-overlay complexity-modal-overlay';
        modal.addEventListener('click', event => {
            if (event.target === modal) closeComplexityModal();
        });
        document.body.appendChild(modal);
    }
    return modal;
}

function renderComplexityModalContent() {
    return `
        <div class="diagnosis-modal-header">
            <button class="diagnosis-modal-close" onclick="closeComplexityModal()" type="button">关闭</button>
        </div>
        ${renderComplexityVisual(currentComplexityData, currentComplexityActive, { isModal: true })}`;
}

function openComplexityModal() {
    if (!currentComplexityData) return;
    const modal = ensureComplexityModalRoot();
    modal.innerHTML = `
        <div class="diagnosis-modal-panel complexity-modal-panel" role="dialog" aria-modal="true" aria-label="复杂度分析">
            ${renderComplexityModalContent()}
        </div>`;
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
}

function closeComplexityModal() {
    const modal = document.getElementById('complexity-modal-overlay');
    if (modal) {
        modal.classList.remove('active');
        modal.innerHTML = '';
    }
    document.body.style.overflow = '';
}

// 复杂度分析报告可视化增强
function applyComplexityReportStyle(container) {
    const headers = container.querySelectorAll('h2, h3');
    
    // 定义各节的配置
    const sectionConfigs = [
        { keywords: ['代码结构分析', '代码结构'], cls: 'structure', icon: '🔍' },
        { keywords: ['时间复杂度'], cls: 'time', icon: '⏱️' },
        { keywords: ['空间复杂度'], cls: 'space', icon: '💾' },
        { keywords: ['题目要求对比', '题目要求'], cls: 'compare', icon: '📊' }
    ];
    
    // 找到报告标题 (h2)
    let reportTitle = null;
    headers.forEach(h => {
        if (h.tagName === 'H2' && h.textContent.includes('复杂度分析报告')) {
            reportTitle = h;
        }
    });
    
    if (!reportTitle) return;
    
    // 创建报告容器
    const reportDiv = document.createElement('div');
    reportDiv.className = 'complexity-report';
    
    // 创建报告头部
    const headerDiv = document.createElement('div');
    headerDiv.className = 'complexity-report-header';
    headerDiv.textContent = '⏱️ 复杂度分析报告';
    reportDiv.appendChild(headerDiv);
    
    // 收集所有 h3 节
    const h3List = [];
    headers.forEach(h => {
        if (h.tagName === 'H3') {
            h3List.push(h);
        }
    });
    
    // 为每个 h3 节创建卡片
    h3List.forEach(h3 => {
        const text = h3.textContent;
        let config = null;
        for (const cfg of sectionConfigs) {
            if (cfg.keywords.some(kw => text.includes(kw))) {
                config = cfg;
                break;
            }
        }
        if (!config) return;
        
        // 收集 h3 后面的内容直到下一个 h2/h3
        const contentElements = [];
        let sibling = h3.nextElementSibling;
        while (sibling) {
            if (sibling.tagName && /^H[23]$/i.test(sibling.tagName)) break;
            contentElements.push(sibling);
            sibling = sibling.nextElementSibling;
        }
        
        // 创建卡片
        const section = document.createElement('div');
        section.className = `complexity-section ${config.cls}`;
        
        const sectionHeader = document.createElement('div');
        sectionHeader.className = 'complexity-section-header';
        sectionHeader.innerHTML = `${config.icon} ${text.replace(/^\d+\.\s*/, '')}`;
        section.appendChild(sectionHeader);
        
        const sectionBody = document.createElement('div');
        sectionBody.className = 'complexity-section-body';
        contentElements.forEach(el => {
            sectionBody.appendChild(el.cloneNode(true));
        });
        section.appendChild(sectionBody);
        
        reportDiv.appendChild(section);
    });
    
    // 替换原始内容
    // 移除从 reportTitle 开始的所有原始元素
    const elementsToRemove = [reportTitle];
    let next = reportTitle.nextElementSibling;
    while (next) {
        elementsToRemove.push(next);
        next = next.nextElementSibling;
    }
    
    elementsToRemove.forEach(el => el.remove());
    container.appendChild(reportDiv);
    
    // 重新渲染数学公式
    renderMath(container);
}

async function streamResponse(response, display, options = {}) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let fullText = '';
    const liveRenderer = options.liveRenderer || (text => renderMarkdown(text));
    const shouldContinue = typeof options.shouldContinue === 'function' ? options.shouldContinue : null;
    const timeoutMs = options.timeoutMs || 0;
    const idleTimeoutMs = options.idleTimeoutMs || 0;
    const startedAt = Date.now();
    
    display.innerHTML = '';
    
    while (true) {
        if (shouldContinue && !shouldContinue()) {
            try { await reader.cancel(); } catch (e) { /* ignore */ }
            throw new Error(RIGHT_MODULE_STALE_ERROR);
        }

        if (timeoutMs && Date.now() - startedAt > timeoutMs) {
            try { await reader.cancel(); } catch (e) { /* ignore */ }
            throw new Error('STREAM_TIMEOUT');
        }

        const readPromise = reader.read();
        let timeoutHandle = null;
        const timeoutPromise = idleTimeoutMs
            ? new Promise((_, reject) => {
                timeoutHandle = window.setTimeout(() => reject(new Error('STREAM_TIMEOUT')), idleTimeoutMs);
            })
            : null;
        let chunk;
        try {
            chunk = timeoutPromise
                ? await Promise.race([readPromise, timeoutPromise])
                : await readPromise;
        } finally {
            if (timeoutHandle) window.clearTimeout(timeoutHandle);
        }
        const { done, value } = chunk;
        if (done) break;
        if (shouldContinue && !shouldContinue()) {
            try { await reader.cancel(); } catch (e) { /* ignore */ }
            throw new Error(RIGHT_MODULE_STALE_ERROR);
        }
        
        fullText += decoder.decode(value);
        display.innerHTML = liveRenderer(fullText);
        highlightCode(display);
    }

    return fullText;
}


// ==================== 代码提交 ====================

async function submitCode() {
    // 作业模式使用测试用例判定
    if (homeworkMode) {
        return submitCodeHomework();
    }
    if (currentEvaluationMode === 'testcase') {
        return submitCodeByTestcases();
    }
    
    const code = getEditorCode().trim();
    if (!code || code === getDefaultCode('c').trim() || code === getDefaultCode('python').trim()) {
        alert('请先编写代码！');
        return;
    }
    
    const display = document.getElementById('right-content-display');
    display.innerHTML = '<p class="loading">正在判定中...</p>';
    
    // 清除右侧按钮激活状态
    document.querySelectorAll('.right-toolbar-left .toolbar-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/submit_code`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ code })
        });
        
        if (!response.ok) throw new Error('提交失败');
        
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullText = '';
        
        display.innerHTML = '';
        
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            fullText += decoder.decode(value);
            display.innerHTML = renderSubmitResult(fullText);
        }
        
        // 最终渲染
        display.innerHTML = renderSubmitResult(fullText);
        checkAndUpdateDifficulty(fullText);
        
        // 判断是否正确 — 与后端逻辑一致
        const trimmed = fullText.trim();
        const isCorrect = trimmed.includes('✅') && trimmed.includes('正确') && !trimmed.includes('部分正确');
        codeIsCorrect = isCorrect;
        
        // 更新右侧按钮状态
        updateRightButtonsAfterSubmit();
        
    } catch (error) {
        console.error('Error:', error);
        display.innerHTML = '<p style="color: #e74c3c; text-align: center;">提交失败，请重试</p>';
    }
}

async function submitCodeByTestcases() {
    const code = getEditorCode().trim();
    if (!code || code === getDefaultCode('c').trim() || code === getDefaultCode('python').trim()) {
        alert('请先编写代码！');
        return;
    }

    const display = document.getElementById('right-content-display');
    display.innerHTML = '<p class="loading">正在进行测试点评测...</p>';
    document.querySelectorAll('.right-toolbar-left .toolbar-btn').forEach(btn => {
        btn.classList.remove('active');
    });

    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/submit_code_testcase`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ code })
        });

        const result = await response.json();
        if (!response.ok || result.result === 'error') {
            display.innerHTML = `<p style="color: #e74c3c; text-align: center;">${result.message || '测试点评测失败'}</p>`;
            return;
        }

        display.innerHTML = renderHomeworkResult(result);
        codeIsCorrect = !!result.all_passed;
        if (codeIsCorrect) checkAndUpdateDifficulty('✅ 正确');
        updateRightButtonsAfterSubmit();
    } catch (error) {
        console.error('Error:', error);
        display.innerHTML = '<p style="color: #e74c3c; text-align: center;">提交失败，请重试</p>';
    }
}

// 渲染提交代码的判定结果 - 可视化卡片样式
function renderSubmitResult(text) {
    const trimmed = text.trim();
    let icon = '⏳';
    let title = '判定中...';
    let bgGradient = 'linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%)';
    let borderColor = '#93c5fd';
    let titleColor = '#1e40af';
    let iconBg = 'rgba(59, 130, 246, 0.1)';

    if (trimmed.includes('✅') && trimmed.includes('正确') && !trimmed.includes('部分正确')) {
        icon = '✅';
        title = '完全正确';
        bgGradient = 'linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)';
        borderColor = '#86efac';
        titleColor = '#166534';
        iconBg = 'rgba(34, 197, 94, 0.1)';
    } else if (trimmed.includes('⚠️') || trimmed.includes('部分正确')) {
        icon = '⚠️';
        title = '部分正确';
        bgGradient = 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)';
        borderColor = '#fcd34d';
        titleColor = '#92400e';
        iconBg = 'rgba(245, 158, 11, 0.1)';
    } else if (trimmed.includes('❌') || trimmed.includes('错误')) {
        icon = '❌';
        title = '不正确';
        bgGradient = 'linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%)';
        borderColor = '#fca5a5';
        titleColor = '#991b1b';
        iconBg = 'rgba(239, 68, 68, 0.1)';
    }

    // 提取详细说明（去掉emoji和"正确"/"错误"等关键词后的内容）
    let detail = trimmed.replace(/[✅⚠️❌]/g, '').trim();

    return `
    <div style="display:flex;align-items:center;justify-content:center;min-height:160px;padding:24px;">
        <div style="background:${bgGradient};border:2px solid ${borderColor};border-radius:16px;padding:32px 40px;text-align:center;max-width:480px;width:100%;box-shadow:0 4px 16px rgba(0,0,0,0.06);">
            <div style="width:64px;height:64px;border-radius:50%;background:${iconBg};display:flex;align-items:center;justify-content:center;margin:0 auto 16px;font-size:32px;">${icon}</div>
            <div style="font-size:22px;font-weight:700;color:${titleColor};margin-bottom:8px;">${title}</div>
            <div style="font-size:14px;color:#64748b;line-height:1.6;">${detail}</div>
        </div>
    </div>`;
}



function checkAndUpdateDifficulty(text) {
    const selector = document.getElementById('difficulty-selector');
    
    if (text.includes('恭喜！你已掌握简单难度') || text.includes('现在进入中等难度')) {
        currentDifficulty = '中等';
    } else if (text.includes('太棒了！你已掌握中等难度') || text.includes('现在挑战困难难度')) {
        currentDifficulty = '困难';
    }
    
    if (selector) {
        selector.value = currentDifficulty;
        selector.className = 'difficulty-selector ' + currentDifficulty;
    }
}


// ==================== 难度切换 ====================

async function onDifficultyChange(newDifficulty) {
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/change_difficulty`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ difficulty: newDifficulty })
        });
        
        if (!response.ok) throw new Error('切换难度失败');
        
        currentDifficulty = newDifficulty;
        const selector = document.getElementById('difficulty-selector');
        selector.className = 'difficulty-selector ' + newDifficulty;
        
        // ====== 全面清理所有模块状态 ======
        
        // 1. 中止所有正在进行的流式请求
        for (const [panelId, controller] of activeAbortControllers) {
            try { controller.abort(); } catch(e) {}
        }
        activeAbortControllers.clear();
        
        // 2. 关闭所有浮动面板
        const allPanelIds = Array.from(floatingPanels.keys());
        for (const panelId of allPanelIds) {
            const panelEl = document.getElementById(`floating-panel-${panelId}`);
            if (panelEl) panelEl.remove();
        }
        floatingPanels.clear();
        panelIdByType.clear();
        panelStreamBuffers.clear();
        panelContentReady.clear();
        currentPanelId = null;
        activePanelId = null;
        floatingPanelVisible = false;
        panelZIndexCounter = 1000;
        
        // 3. 清理最小化气泡
        renderBubbles();
        
        // 4. 关闭追问小窗和悬浮小人
        closeFollowupChat();
        hideFloatingAvatar();
        followupChatHistory = {};
        currentGuidanceType = null;
        
        // 5. 解锁模块按钮
        isModuleGenerating = false;
        currentGeneratingModule = null;
        isRightModuleGenerating = false;
        currentRightGeneratingType = null;
        unlockModuleButtons();
        
        // 6. 重置预生成状态
        pregenerateStarted = false;
        pregeneratedModules.clear();
        pregeneratingModule = null;
        analysisGenerated = false;
        frameworkGenerated = false;
        resetBackgroundCache();
        
        // 7. 清理 Mermaid 残留
        if (typeof cleanupMermaidErrors === 'function') {
            cleanupMermaidErrors();
        }
        
        // 8. 清空编辑器
        const lang = document.getElementById('language-selector').value;
        setEditorCode(getDefaultCode(lang));
        if (typeof MonacoEditorManager !== 'undefined' && MonacoEditorManager.clearDiagnosisMarkers) {
            MonacoEditorManager.clearDiagnosisMarkers();
        }
        diagnosisHasErrors = true;
        codeIsCorrect = false;
        
        // 9. 清空右侧内容
        document.getElementById('right-content-display').innerHTML = 
            '<p style="color: #8899aa; text-align: center;">点击上方按钮获取提示或分析结果</p>';
        updateRightButtonsAfterSubmit();
        
        // 10. 生成新题目
        generateProblem();
        
    } catch (error) {
        console.error('Error:', error);
        alert('切换难度失败，请重试');
        // 恢复选择器
        const selector = document.getElementById('difficulty-selector');
        selector.value = currentDifficulty;
        selector.className = 'difficulty-selector ' + currentDifficulty;
    }
}

// ==================== 模型切换 ====================

async function onModelChange(newModel) {
    if (newModel === currentModel) return;
    
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/change_model`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ model: newModel })
        });
        
        if (!response.ok) throw new Error('切换模型失败');
        
        currentModel = newModel;
        const selector = document.getElementById('model-selector');
        selector.className = 'model-selector ' + newModel;
        
        // 切换模型后，清理前端缓存并关闭已生成面板；推送题优先恢复题库标准模块
        if (problemContent) {
            // 1. 中止所有进行中的请求
            for (const [, controller] of activeAbortControllers) {
                try { controller.abort(); } catch(e) {}
            }
            activeAbortControllers.clear();
            
            // 2. 关闭所有浮动面板
            for (const panelId of Array.from(floatingPanels.keys())) {
                const panelEl = document.getElementById(`floating-panel-${panelId}`);
                if (panelEl) panelEl.remove();
            }
            floatingPanels.clear();
            panelIdByType.clear();
            panelStreamBuffers.clear();
            panelContentReady.clear();
            currentPanelId = null;
            activePanelId = null;
            floatingPanelVisible = false;
            panelZIndexCounter = 1000;
            renderBubbles();
            closeFollowupChat();
            hideFloatingAvatar();
            followupChatHistory = {};
            currentGuidanceType = null;
            isModuleGenerating = false;
            currentGeneratingModule = null;
            unlockModuleButtons();
            
            // 3. 重置预生成状态和后台缓存
            pregenerateStarted = false;
            pregeneratedModules.clear();
            pregeneratingModule = null;
            analysisGenerated = false;
            frameworkGenerated = false;
            resetBackgroundCache();
            
            // 4. 按当前模式恢复题库模块或启动缺失内容生成
            triggerBackgroundChain();
        }
        
    } catch (error) {
        console.error('Error:', error);
        alert('切换模型失败，请重试');
        const selector = document.getElementById('model-selector');
        selector.value = currentModel;
        selector.className = 'model-selector ' + currentModel;
    }
}

// ==================== 历史记录 ====================

let historyCurrentPage = 1;
let historyTotalPages = 1;
let historyTopicFilter = '';

function showHistoryRecords() {
    historyCurrentPage = 1;
    historyTopicFilter = '';

    const modal = document.createElement('div');
    modal.id = 'history-modal';
    modal.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.7);display:flex;justify-content:center;align-items:center;z-index:1000;';

    modal.innerHTML = `
        <div style="background:#fff;border-radius:15px;width:900px;max-width:95%;max-height:85vh;display:flex;flex-direction:column;box-shadow:0 20px 60px rgba(0,0,0,0.3);">
            <div style="padding:16px 20px;border-bottom:1px solid #eee;display:flex;justify-content:space-between;align-items:center;">
                <h3 style="color:#2563EB;margin:0;font-size:18px;">📋 答题历史记录</h3>
                <div style="display:flex;align-items:center;gap:10px;">
                    <select id="history-topic-filter" onchange="filterHistoryByTopic(this.value)" style="padding:6px 12px;border:1px solid #ddd;border-radius:6px;font-size:13px;">
                        <option value="">全部知识点</option>
                    </select>
                    <button onclick="closeHistoryModal()" style="background:none;border:none;color:#999;font-size:24px;cursor:pointer;line-height:1;">&times;</button>
                </div>
            </div>
            <div id="history-content" style="flex:1;overflow-y:auto;padding:16px 20px;">
                <p style="text-align:center;color:#888;padding:40px;">加载中...</p>
            </div>
            <div id="history-pagination" style="padding:12px 20px;border-top:1px solid #eee;display:flex;justify-content:center;align-items:center;gap:10px;"></div>
        </div>
    `;

    document.body.appendChild(modal);
    modal.addEventListener('click', function(e) { if (e.target === modal) closeHistoryModal(); });

    const topicSelect = document.getElementById('history-topic-filter');
    KNOWLEDGE_POINTS.forEach(function(kp) {
        const opt = document.createElement('option');
        opt.value = kp; opt.textContent = kp;
        topicSelect.appendChild(opt);
    });

    loadHistoryRecords();
}

function closeHistoryModal() {
    const modal = document.getElementById('history-modal');
    if (modal) modal.remove();
}

function filterHistoryByTopic(topic) {
    historyTopicFilter = topic;
    historyCurrentPage = 1;
    loadHistoryRecords();
}

async function loadHistoryRecords() {
    const content = document.getElementById('history-content');
    if (!content) return;
    content.innerHTML = '<p style="text-align:center;color:#888;padding:40px;">加载中...</p>';

    try {
        let url = `${API_PREFIX}/records/history?page=` + historyCurrentPage + '&per_page=10';
        if (historyTopicFilter) url += '&topic=' + encodeURIComponent(historyTopicFilter);

        const resp = await fetch(url, { credentials: 'include' });
        const data = await resp.json();
        historyTotalPages = data.pages || 1;

        if (!data.records || data.records.length === 0) {
            content.innerHTML = '<div style="text-align:center;padding:60px 20px;color:#999;"><div style="font-size:48px;margin-bottom:16px;">📝</div><p style="font-size:16px;margin-bottom:8px;">暂无答题记录</p><p style="font-size:13px;">提交代码后，答题记录会自动保存在这里</p></div>';
            document.getElementById('history-pagination').innerHTML = '';
            return;
        }

        let html = '';
        data.records.forEach(function(r) {
            const statusIcon = r.is_correct ? '✅' : '❌';
            const statusColor = r.is_correct ? '#27ae60' : '#e74c3c';
            const statusText = r.is_correct ? '正确' : '错误';
            const diffColors = { '简单': '#27ae60', '中等': '#f39c12', '困难': '#e74c3c' };
            const diffColor = diffColors[r.difficulty] || '#888';
            let problemSummary = (r.problem_text || '').replace(/[#*`\n]/g, ' ').trim();
            if (problemSummary.length > 80) problemSummary = problemSummary.substring(0, 80) + '...';

            const codeEscaped = escapeHtmlForHistory(r.submitted_code || '无');
            const problemHtml = renderMarkdown(r.problem_text || '无');
            const diagnosisHtml = renderMarkdown(r.diagnosis_result || '无');

            html += '<div style="border:1px solid #eee;border-radius:10px;margin-bottom:12px;overflow:hidden;transition:box-shadow 0.2s;" onmouseover="this.style.boxShadow=\'0 4px 12px rgba(0,0,0,0.1)\'" onmouseout="this.style.boxShadow=\'none\'">';
            html += '<div style="padding:14px 16px;display:flex;align-items:center;justify-content:space-between;cursor:pointer;" onclick="toggleHistoryDetail(' + r.id + ')">';
            html += '<div style="flex:1;min-width:0;">';
            html += '<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">';
            html += '<span style="font-size:16px;">' + statusIcon + '</span>';
            html += '<span style="color:' + statusColor + ';font-weight:600;font-size:13px;">' + statusText + '</span>';
            html += '<span style="background:' + diffColor + ';color:#fff;padding:2px 8px;border-radius:4px;font-size:11px;">' + (r.difficulty || '未知') + '</span>';
            html += '<span style="background:#f0f0f0;color:#666;padding:2px 8px;border-radius:4px;font-size:11px;">' + (r.topic || '未分类') + '</span>';
            html += '<span style="background:#e8f4ff;color:#2563EB;padding:2px 8px;border-radius:4px;font-size:11px;">' + (r.language || 'C') + '</span>';
            html += '</div>';
            html += '<div style="color:#555;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escapeHtmlForHistory(problemSummary) + '</div>';
            html += '</div>';
            html += '<div style="color:#aaa;font-size:12px;white-space:nowrap;margin-left:12px;">' + r.created_at + '</div>';
            html += '</div>';
            html += '<div id="history-detail-' + r.id + '" style="display:none;border-top:1px solid #f0f0f0;padding:16px;background:#fafafa;">';
            html += '<div style="margin-bottom:12px;"><div style="font-weight:600;color:#333;margin-bottom:6px;font-size:13px;">📄 题目内容</div><div class="markdown-body" style="background:#fff;padding:12px;border-radius:8px;border:1px solid #eee;font-size:13px;max-height:200px;overflow-y:auto;">' + problemHtml + '</div></div>';
            html += '<div style="margin-bottom:12px;"><div style="font-weight:600;color:#333;margin-bottom:6px;font-size:13px;">💻 提交代码</div><pre style="background:#1e1e1e;color:#d4d4d4;padding:12px;border-radius:8px;font-size:12px;overflow-x:auto;max-height:250px;overflow-y:auto;margin:0;"><code>' + codeEscaped + '</code></pre></div>';
            html += '<div><div style="font-weight:600;color:#333;margin-bottom:6px;font-size:13px;">📊 诊断结果</div><div class="markdown-body" style="background:#fff;padding:12px;border-radius:8px;border:1px solid #eee;font-size:13px;max-height:200px;overflow-y:auto;">' + diagnosisHtml + '</div></div>';
            html += '</div></div>';
        });

        content.innerHTML = html;
        renderHistoryPagination(data.page, data.pages, data.total);

    } catch (err) {
        console.error('加载历史记录失败:', err);
        content.innerHTML = '<p style="text-align:center;color:#e74c3c;padding:40px;">加载失败，请重试</p>';
    }
}

function toggleHistoryDetail(id) {
    const detail = document.getElementById('history-detail-' + id);
    if (detail) {
        detail.style.display = detail.style.display === 'none' ? 'block' : 'none';
        if (detail.style.display === 'block') highlightCode(detail);
    }
}

function escapeHtmlForHistory(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function renderHistoryPagination(current, total, totalRecords) {
    const container = document.getElementById('history-pagination');
    if (!container) return;
    if (total <= 1) {
        container.innerHTML = '<span style="color:#999;font-size:12px;">共 ' + totalRecords + ' 条记录</span>';
        return;
    }
    let html = '<span style="color:#999;font-size:12px;margin-right:10px;">共 ' + totalRecords + ' 条</span>';
    if (current > 1) {
        html += '<button onclick="goHistoryPage(' + (current - 1) + ')" style="padding:4px 10px;border:1px solid #ddd;border-radius:4px;background:#fff;cursor:pointer;font-size:12px;">上一页</button>';
    }
    html += '<span style="font-size:13px;color:#555;margin:0 8px;">' + current + ' / ' + total + '</span>';
    if (current < total) {
        html += '<button onclick="goHistoryPage(' + (current + 1) + ')" style="padding:4px 10px;border:1px solid #ddd;border-radius:4px;background:#fff;cursor:pointer;font-size:12px;">下一页</button>';
    }
    container.innerHTML = html;
}

function goHistoryPage(page) {
    if (page < 1 || page > historyTotalPages) return;
    historyCurrentPage = page;
    loadHistoryRecords();
}

// ==================== 知识点总结 ====================

function showKnowledgeSummary() {
    const modal = document.createElement('div');
    modal.id = 'summary-modal';
    modal.style.cssText = `
        position: fixed; top: 0; left: 0; width: 100%; height: 100%;
        background: rgba(0,0,0,0.7); display: flex; justify-content: center;
        align-items: center; z-index: 1000;
    `;
    
    modal.innerHTML = `
        <div style="background: #1a2a4a; border-radius: 15px; width: 600px; max-width: 90%; max-height: 80vh; display: flex; flex-direction: column; border: 1px solid rgba(79, 172, 254, 0.3);">
            <div style="padding: 20px; border-bottom: 1px solid rgba(79, 172, 254, 0.2); display: flex; justify-content: space-between; align-items: center;">
                <h3 style="color: #4facfe; margin: 0;">📖 知识点总结</h3>
                <button onclick="closeSummaryModal()" style="background: none; border: none; color: #8899aa; font-size: 24px; cursor: pointer;">&times;</button>
            </div>
            <div style="padding: 20px;">
                <div style="background: rgba(79, 172, 254, 0.1); padding: 15px; border-radius: 10px; margin-bottom: 20px;">
                    <strong style="color: #4facfe;">当前知识点：</strong>
                    <span style="background: linear-gradient(135deg, #4facfe 0%, #00f2fe 100%); color: #0a1628; padding: 5px 15px; border-radius: 15px; margin-left: 10px; font-weight: bold;">${selectedTopic}</span>
                </div>
                <div style="margin-bottom: 15px;">
                    <label style="display: block; margin-bottom: 10px; color: #b8c5d6;">💭 你想了解什么？（可选）</label>
                    <textarea id="summary-question" placeholder="例如：这个知识点的核心概念是什么？有什么常见应用场景？" 
                        style="width: 100%; min-height: 80px; padding: 12px; background: rgba(255,255,255,0.05); border: 1px solid rgba(79, 172, 254, 0.3); border-radius: 8px; color: #e0e6ed; font-size: 14px; resize: vertical;"></textarea>
                </div>
                <button onclick="requestKnowledgeSummary()" style="width: 100%; padding: 12px; background: linear-gradient(135deg, #9b59b6 0%, #8e44ad 100%); color: white; border: none; border-radius: 8px; font-weight: bold; cursor: pointer;">
                    🔍 生成学习总结
                </button>
            </div>
            <div id="summary-response" style="padding: 0 20px 20px; max-height: 300px; overflow-y: auto;"></div>
        </div>
    `;
    
    document.body.appendChild(modal);
}

function closeSummaryModal() {
    const modal = document.getElementById('summary-modal');
    if (modal) modal.remove();
}

async function requestKnowledgeSummary() {
    const question = document.getElementById('summary-question').value.trim();
    const responseDiv = document.getElementById('summary-response');
    
    responseDiv.innerHTML = '<p class="loading">正在生成总结...</p>';
    
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/knowledge_seeking`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ question })
        });
        
        if (!response.ok) throw new Error('获取总结失败');
        
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullText = '';
        
        responseDiv.innerHTML = '<div class="markdown-body" style="background: rgba(255,255,255,0.03); padding: 15px; border-radius: 10px;"></div>';
        const contentDiv = responseDiv.firstChild;
        
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            
            fullText += decoder.decode(value);
            contentDiv.innerHTML = renderMarkdown(fullText);
            highlightCode(contentDiv);
        }
        
    } catch (error) {
        console.error('Error:', error);
        responseDiv.innerHTML = '<p style="color: #e74c3c;">获取总结失败，请重试</p>';
    }
}


// ==================== 框架渲染 ====================

async function renderFramework(text, container) {
    try {
        let jsonStr = null;
        
        // 尝试提取JSON
        const jsonMatch = text.match(/```json\s*([\s\S]*?)\s*```/);
        if (jsonMatch) {
            jsonStr = jsonMatch[1].trim();
        } else {
            const firstBrace = text.indexOf('{');
            const lastBrace = text.lastIndexOf('}');
            if (firstBrace !== -1 && lastBrace > firstBrace) {
                jsonStr = text.substring(firstBrace, lastBrace + 1);
            }
        }
        
        if (jsonStr) {
            const data = JSON.parse(jsonStr);
            if (data && data.parentProblem) {
                renderSimpleFramework(data, container);
                return;
            }
        }
        
        // 降级显示
        container.innerHTML = renderMarkdown(text);
        highlightCode(container);
        await renderMermaidDiagrams(container);
        
    } catch (error) {
        console.error('框架渲染失败:', error);
        container.innerHTML = renderMarkdown(text);
        highlightCode(container);
        try { await renderMermaidDiagrams(container); } catch(e) {}
    }
}

// 浮动窗口专用的框架渲染 - 交互式卡片版本
async function renderFrameworkToFloating(text, container) {
    try {
        let jsonStr = null;
        
        const jsonMatch = text.match(/```json\s*([\s\S]*?)\s*```/);
        if (jsonMatch) {
            jsonStr = jsonMatch[1].trim();
        } else {
            const firstBrace = text.indexOf('{');
            const lastBrace = text.lastIndexOf('}');
            if (firstBrace !== -1 && lastBrace > firstBrace) {
                jsonStr = text.substring(firstBrace, lastBrace + 1);
            }
        }
        
        if (jsonStr) {
            const data = JSON.parse(jsonStr);
            if (data && data.parentProblem) {
                renderInteractiveFramework(data, container);
                frameworkGenerated = true;
                return;
            }
        }
        
        // 降级：以Markdown方式渲染非JSON格式的框架内容
        container.innerHTML = renderMarkdown(text);
        highlightCode(container);
        await renderMermaidDiagrams(container);
        
    } catch (error) {
        console.error('框架渲染失败:', error);
        // 降级：以Markdown方式渲染
        container.innerHTML = renderMarkdown(text);
        highlightCode(container);
        try { await renderMermaidDiagrams(container); } catch(e) {}
    }
}

// ==================== 交互式框架系统 ====================
const FrameworkSystem = {
    cards: [],
    completedCount: 0,
    totalCount: 0,
    
    controlTypes: {
        sequence: { icon: '📋', name: '顺序结构', color: '#3498db' },
        selection: { icon: '🔀', name: '选择结构', color: '#e74c3c' },
        loop: { icon: '🔄', name: '循环结构', color: '#27ae60' }
    },
    
    // 层级颜色（HSL 亮度递增）
    getLayerColor(layer) {
        const lightness = [40, 50, 60, 70, 80, 88];
        const l = lightness[Math.min(layer, 5)];
        return `hsl(217, 91%, ${l}%)`;
    },
    
    getLayerTextColor(layer) {
        return layer <= 2 ? '#ffffff' : '#1e293b';
    },
    
    generateCardId() {
        return 'fc_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    },
    
    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    },
    
    reset() {
        this.cards = [];
        this.completedCount = 0;
        this.totalCount = 0;
    },
    
    recalculateCounts() {
        let total = 0;
        let completed = 0;
        this.cards.forEach(card => {
            if (card.isLeaf) {
                total++;
                if (card.completed) completed++;
            }
        });
        this.totalCount = total;
        this.completedCount = completed;
        
        // 更新进度显示
        const progressEl = document.getElementById('framework-progress');
        if (progressEl) {
            // ORIGINAL: progressEl.textContent = `${completed}/${total} 模块`;
            progressEl.textContent = `共 ${total} 个 模块`;
        }
    }
};

// 渲染交互式框架
function renderInteractiveFramework(data, container) {
    FrameworkSystem.reset();
    
    const cardId = FrameworkSystem.generateCardId();
    const cardData = {
        id: cardId,
        parentId: null,  // 根节点没有父节点
        layer: parseInt(data.level) || 0,
        name: data.parentProblem || '主问题',
        description: '',  // 根节点描述
        controlType: 'sequence',
        ipo: data.overallIPO || {},
        subProblems: data.subProblems || [],
        needsFurtherDecomposition: true,  // 根节点默认需要分解
        completed: false,
        isLeaf: !(data.subProblems && data.subProblems.length > 0)  // 如果有子问题则不是叶子节点
    };
    
    FrameworkSystem.cards.push(cardData);
    
    let html = `
    <div class="framework-container" style="padding: 0;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; padding: 12px 16px; background: #f8fafc; border-radius: 10px;">
            <span style="font-size: 14px; color: #64748b;">📊 进度：<strong id="framework-progress" style="color: #2563EB;">共 1 个 模块</strong></span>
            <div style="display: flex; gap: 8px; align-items: center;">
                <span style="display: inline-flex; align-items: center; gap: 4px; padding: 4px 10px; background: rgba(52,152,219,0.12); border: 1px solid rgba(52,152,219,0.3); border-radius: 6px; font-size: 12px; color: #3498db; font-weight: 600;">📋 顺序结构</span>
                <span style="display: inline-flex; align-items: center; gap: 4px; padding: 4px 10px; background: rgba(39,174,96,0.12); border: 1px solid rgba(39,174,96,0.3); border-radius: 6px; font-size: 12px; color: #27ae60; font-weight: 600;">🔄 循环结构</span>
                <span style="display: inline-flex; align-items: center; gap: 4px; padding: 4px 10px; background: rgba(231,76,60,0.12); border: 1px solid rgba(231,76,60,0.3); border-radius: 6px; font-size: 12px; color: #e74c3c; font-weight: 600;">🔀 选择结构</span>
            </div>
            <div style="display: flex; gap: 8px;">
                <button onclick="collapseAllFrameworkCards()" style="padding: 6px 12px; background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 6px; cursor: pointer; font-size: 12px;">📁 全部折叠</button>
                <button onclick="expandAllFrameworkCards()" style="padding: 6px 12px; background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 6px; cursor: pointer; font-size: 12px;">📂 全部展开</button>
                <button onclick="exportFrameworkCode()" style="padding: 6px 12px; background: #2563EB; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 12px;">📋 代码导出</button>
            </div>
        </div>
        <div id="framework-cards-container">
            ${createFrameworkCardHtml(cardData)}
        </div>
    </div>
    `;
    
    container.innerHTML = html;
    
    // 渲染主卡片的 Mermaid 图
    renderFrameworkMermaid(cardId, cardData);
    
    // 如果有子问题，自动渲染子卡片（第一层分解结果）
    if (data.subProblems && data.subProblems.length > 0) {
        // 更新主卡片状态为"已分解"
        const gate = document.getElementById(`fgate-${cardId}`);
        const status = document.getElementById(`fstatus-${cardId}`);
        if (gate) gate.style.display = 'none';
        if (status) {
            status.textContent = '📂 已分解';
            status.style.background = 'rgba(255,255,255,0.3)';
        }
        cardData.isLeaf = false;
        
        // L0分解到L1时，在原有子模块基础上，前面插入"全局定义模块"，后面追加"main函数模块"
        const rootLayer = parseInt(data.level) || 0;
        const childLayer = rootLayer + 1;
        let enrichedSubProblems = data.subProblems;
        if (rootLayer === 0) {
            const globalDefModule = {
                name: '全局定义模块',
                description: '包含头文件引用（如 #include<stdio.h>）、宏定义（如 #define N 100）、全局变量声明等',
                controlType: 'sequence',
                ipo: {
                    input: '无外部输入',
                    storage: '全局常量、宏定义、全局变量',
                    process: '声明和定义程序所需的头文件、宏和全局变量',
                    output: '为后续模块提供全局可用的定义和声明'
                },
                needsFurtherDecomposition: false,
                codeHint: '可以考虑使用 #include 引入标准库头文件，使用 #define 定义常量，声明全局变量等'
            };
            const mainFuncModule = {
                name: 'main函数模块',
                description: '程序的主入口函数 int main()，负责组织调用各功能模块、控制程序整体执行流程',
                controlType: 'sequence',
                ipo: {
                    input: '程序启动',
                    storage: 'main函数内的局部变量',
                    process: '按顺序调用各功能模块，组织程序整体执行流程',
                    output: '程序执行结果，return 0'
                },
                needsFurtherDecomposition: false,
                codeHint: '可以考虑在 main 函数中按顺序调用各功能模块，组织输入、处理、输出的整体流程'
            };
            enrichedSubProblems = [globalDefModule, ...data.subProblems, mainFuncModule];
        }
        
        // 渲染子卡片
        renderFrameworkSubCards(cardId, enrichedSubProblems, childLayer);
    }
    
    FrameworkSystem.recalculateCounts();
    
    // 初始渲染完成后同步叶子节点到后端
    syncLeafNodesToBackend();
}

// 创建框架卡片 HTML
function createFrameworkCardHtml(cardData) {
    const ctrl = FrameworkSystem.controlTypes[cardData.controlType] || FrameworkSystem.controlTypes.sequence;
    const layerColor = FrameworkSystem.getLayerColor(cardData.layer);
    const textColor = FrameworkSystem.getLayerTextColor(cardData.layer);
    
    return `
    <div class="framework-card" id="fcard-${cardData.id}" data-layer="${cardData.layer}" style="margin-bottom: 12px; background: #fff; border-radius: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.06); border: 1px solid #e2e8f0; overflow: hidden;">
        
        <!-- 卡片头部 -->
        <div class="fcard-header" onclick="toggleFrameworkCard('${cardData.id}')" style="display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; background: ${layerColor}; color: ${textColor}; cursor: pointer;">
            <div style="display: flex; align-items: center; gap: 10px;">
                <span style="font-size: 10px; font-weight: 700; padding: 2px 8px; background: rgba(255,255,255,0.25); border-radius: 4px;">L${cardData.layer}</span>
                <span style="font-weight: 600; font-size: 14px;">${FrameworkSystem.escapeHtml(cardData.name)}</span>
                <span style="font-size: 12px; padding: 2px 8px; background: rgba(255,255,255,0.2); border-radius: 10px;">${ctrl.icon} ${ctrl.name}</span>
            </div>
            <div style="display: flex; align-items: center; gap: 8px;">
                <span class="fcard-status" id="fstatus-${cardData.id}" style="font-size: 12px; padding: 3px 10px; background: rgba(255,255,255,0.2); border-radius: 10px;">待处理</span>
                <span class="fcard-toggle" id="ftoggle-${cardData.id}" style="font-size: 14px;">▼</span>
            </div>
        </div>
        
        <!-- 卡片内容 -->
        <div class="fcard-body" id="fbody-${cardData.id}" style="padding: 16px;">
            <!-- Mermaid 图 -->
            <div id="fmermaid-${cardData.id}" style="background: #f8fafc; border-radius: 10px; padding: 16px; margin-bottom: 12px; min-height: 80px; display: flex; align-items: center; justify-content: center;">
                <span style="color: #94a3b8; font-size: 13px;">⏳ 生成逻辑图中...</span>
            </div>
            
            <!-- ISPO 信息 -->
            ${cardData.ipo && (cardData.ipo.input || cardData.ipo.storage || cardData.ipo.process || cardData.ipo.output) ? `
            <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 12px;">
                <div style="background: rgba(52, 152, 219, 0.1); padding: 10px; border-radius: 8px; border-left: 3px solid #3498db;">
                    <div style="font-size: 11px; font-weight: 600; color: #3498db; margin-bottom: 4px;">📥 输入</div>
                    <div style="font-size: 12px; color: #334155;">${FrameworkSystem.escapeHtml(cardData.ipo.input || '-')}</div>
                </div>
                <div style="background: rgba(156, 39, 176, 0.1); padding: 10px; border-radius: 8px; border-left: 3px solid #9c27b0;">
                    <div style="font-size: 11px; font-weight: 600; color: #9c27b0; margin-bottom: 4px;">💾 存储</div>
                    <div style="font-size: 12px; color: #334155;">${FrameworkSystem.escapeHtml(cardData.ipo.storage || '-')}</div>
                </div>
                <div style="background: rgba(245, 158, 11, 0.1); padding: 10px; border-radius: 8px; border-left: 3px solid #f59e0b;">
                    <div style="font-size: 11px; font-weight: 600; color: #f59e0b; margin-bottom: 4px;">⚙️ 处理</div>
                    <div style="font-size: 12px; color: #334155;">${FrameworkSystem.escapeHtml(cardData.ipo.process || '-')}</div>
                </div>
                <div style="background: rgba(34, 197, 94, 0.1); padding: 10px; border-radius: 8px; border-left: 3px solid #22c55e;">
                    <div style="font-size: 11px; font-weight: 600; color: #22c55e; margin-bottom: 4px;">📤 输出</div>
                    <div style="font-size: 12px; color: #334155;">${FrameworkSystem.escapeHtml(cardData.ipo.output || '-')}</div>
                </div>
            </div>
            ` : ''}
            
            <!-- 交互决策区 -->
            <div class="fcard-gate" id="fgate-${cardData.id}" style="background: #f8fafc; border-radius: 10px; padding: 16px; text-align: center; border: 1px dashed #e2e8f0;">
                <div style="font-size: 14px; color: #334155; margin-bottom: 12px;">你要继续分解 <strong style="color: #2563EB;">${FrameworkSystem.escapeHtml(cardData.name)}</strong> 的代码吗？</div>
                <div style="display: flex; justify-content: center; gap: 12px;">
                    <!-- ORIGINAL: 基于上述逻辑结构，你能写出...的代码吗？ -->
                    <!-- COMMENTED OUT:
                    <button onclick="markFrameworkCanWrite('${cardData.id}')" style="padding: 10px 24px; background: #22c55e; color: white; border: none; border-radius: 8px; font-weight: 600; cursor: pointer;">✅ 能，我可以写</button>
                    -->
                    <button onclick="continueFrameworkDecompose('${cardData.id}')" style="padding: 10px 24px; background: white; color: #f59e0b; border: 2px solid #f59e0b; border-radius: 8px; font-weight: 600; cursor: pointer;">🔍 不能，继续分解</button>
                </div>
            </div>
            
            <!-- 代码输入区 -->
            <div class="fcard-code" id="fcode-${cardData.id}" style="display: none; margin-top: 12px;">
                <textarea id="fcodeinput-${cardData.id}" style="width: 100%; min-height: 100px; padding: 12px; background: #1e293b; color: #e2e8f0; border: 1px solid #334155; border-radius: 8px; font-family: Consolas, Monaco, monospace; font-size: 13px; resize: vertical;" placeholder="// 在这里写出该模块的代码..."></textarea>
                <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px;">
                    <button onclick="cancelFrameworkCode('${cardData.id}')" style="padding: 8px 16px; background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 6px; cursor: pointer;">取消</button>
                    <button onclick="confirmFrameworkCode('${cardData.id}')" style="padding: 8px 16px; background: #22c55e; color: white; border: none; border-radius: 6px; font-weight: 600; cursor: pointer;">✓ 确认完成</button>
                </div>
            </div>
            
            <!-- 子卡片容器 -->
            <div id="fsub-${cardData.id}"></div>
        </div>
        
        <!-- 完成摘要 -->
        <div class="fcard-completed" id="fcompleted-${cardData.id}" style="display: none; padding: 12px 16px; background: rgba(34, 197, 94, 0.08); border-top: 1px solid rgba(34, 197, 94, 0.2); color: #22c55e; font-size: 13px;">
            ✅ 模块已就绪 - 代码已编写
        </div>
    </div>
    `;
}

// ==================== 框架交互函数 ====================

// 渲染 Mermaid 图
async function renderFrameworkMermaid(cardId, cardData) {
    const container = document.getElementById(`fmermaid-${cardId}`);
    if (!container || typeof mermaid === 'undefined') {
        if (container) {
            container.innerHTML = `<span style="color: #64748b; font-size: 13px;">📊 ${cardData.name}</span>`;
        }
        return;
    }
    
    const subProblems = cardData.subProblems || [];
    let mermaidCode = '';
    
    if (subProblems.length === 0) {
        mermaidCode = `graph LR\n    A["📋 ${sanitizeMermaidText(cardData.name)}"]\n    style A fill:#e0f2fe,stroke:#3b82f6,stroke-width:2px`;
    } else {
        mermaidCode = 'graph LR\n';
        subProblems.forEach((sub, index) => {
            const nodeId = String.fromCharCode(65 + index);
            const nextId = String.fromCharCode(65 + index + 1);
            const ctrl = FrameworkSystem.controlTypes[sub.controlType] || FrameworkSystem.controlTypes.sequence;
            const name = sanitizeMermaidText(sub.name || `步骤${index + 1}`);
            
            mermaidCode += `    ${nodeId}["${ctrl.icon} ${name}"]\n`;
            if (index < subProblems.length - 1) {
                mermaidCode += `    ${nodeId} --> ${nextId}\n`;
            }
            
            const colors = { sequence: '#e0f2fe,#3b82f6', selection: '#fef3c7,#f59e0b', loop: '#dcfce7,#22c55e' };
            const [fill, stroke] = (colors[sub.controlType] || colors.sequence).split(',');
            mermaidCode += `    style ${nodeId} fill:${fill},stroke:${stroke},stroke-width:2px\n`;
        });
    }
    
    try {
        const id = `fmermaid-render-${cardId}-${Date.now()}`;
        const { svg } = await mermaid.render(id, mermaidCode);
        container.innerHTML = svg;
    } catch (error) {
        console.error('Mermaid 渲染失败:', error);
        container.innerHTML = `<span style="color: #64748b; font-size: 13px;">📊 ${cardData.name}</span>`;
    } finally {
        cleanupMermaidErrors();
    }
}

function sanitizeMermaidText(text) {
    if (!text) return '';
    return text.replace(/["\[\]{}()<>]/g, '').replace(/\n/g, ' ').substring(0, 25);
}

// 格式化语句提示文本
function formatCodeHint(text) {
    if (!text) return '';
    
    // 转义 HTML 特殊字符
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// 格式化语句提示用于 textarea（不需要 HTML 转义）
function formatCodeHintForTextarea(text) {
    if (!text) return '';
    return text.trim();
}

// 折叠/展开卡片
function toggleFrameworkCard(cardId) {
    const body = document.getElementById(`fbody-${cardId}`);
    const toggle = document.getElementById(`ftoggle-${cardId}`);
    const completed = document.getElementById(`fcompleted-${cardId}`);
    
    if (body.style.display === 'none') {
        body.style.display = 'block';
        if (completed) completed.style.display = 'none';
        toggle.textContent = '▼';
    } else {
        body.style.display = 'none';
        const cardData = FrameworkSystem.cards.find(c => c.id === cardId);
        if (cardData && cardData.completed && completed) {
            completed.style.display = 'block';
        }
        toggle.textContent = '▶';
    }
}

// 全部折叠
function collapseAllFrameworkCards() {
    FrameworkSystem.cards.forEach(card => {
        const body = document.getElementById(`fbody-${card.id}`);
        const toggle = document.getElementById(`ftoggle-${card.id}`);
        const completed = document.getElementById(`fcompleted-${card.id}`);
        if (body) {
            body.style.display = 'none';
            if (toggle) toggle.textContent = '▶';
            if (card.completed && completed) completed.style.display = 'block';
        }
    });
}

// 全部展开
function expandAllFrameworkCards() {
    FrameworkSystem.cards.forEach(card => {
        const body = document.getElementById(`fbody-${card.id}`);
        const toggle = document.getElementById(`ftoggle-${card.id}`);
        const completed = document.getElementById(`fcompleted-${card.id}`);
        if (body) {
            body.style.display = 'block';
            if (toggle) toggle.textContent = '▼';
            if (completed) completed.style.display = 'none';
        }
    });
}

// 代码导出 - 将所有已编写的代码导出到右侧编辑器
function exportFrameworkCode() {
    const codeBlocks = [];
    
    // 按层级排序卡片
    const sortedCards = [...FrameworkSystem.cards].sort((a, b) => {
        if (a.layer !== b.layer) return a.layer - b.layer;
        return FrameworkSystem.cards.indexOf(a) - FrameworkSystem.cards.indexOf(b);
    });
    
    sortedCards.forEach(card => {
        const textarea = document.getElementById(`fcodeinput-${card.id}`);
        if (textarea && textarea.value.trim()) {
            const code = textarea.value.trim();
            
            codeBlocks.push(`// ==================================================`);
            codeBlocks.push(`// 模块: ${card.name}`);
            codeBlocks.push(`// 层级: L${card.layer}`);
            codeBlocks.push(`// ==================================================`);
            codeBlocks.push(code);
            codeBlocks.push('');
        }
    });
    
    if (codeBlocks.length === 0) {
        alert('⚠️ 暂无已编写的代码内容');
        return;
    }
    
    const exportContent = codeBlocks.join('\n');
    
    // 导出到右侧 Monaco 编辑器
    setEditorCode(exportContent);
    
    // 按钮反馈
    const btn = event ? event.target : null;
    if (btn) {
        const originalText = btn.textContent;
        btn.textContent = '✅ 已导出到编辑器';
        btn.style.background = '#22c55e';
        setTimeout(() => {
            btn.textContent = originalText;
            btn.style.background = '#2563EB';
        }, 2000);
    }
}

// 切换语句建议显示/隐藏
function toggleCodeHint(cardId) {
    const hintDiv = document.getElementById(`fhint-${cardId}`);
    const btn = document.getElementById(`fhintbtn-${cardId}`);
    if (hintDiv && btn) {
        if (hintDiv.style.display === 'none') {
            hintDiv.style.display = 'block';
            btn.style.background = '#2563eb';
        } else {
            hintDiv.style.display = 'none';
            btn.style.background = '#3b82f6';
        }
    }
}

// 标记为"能写出代码"
function markFrameworkCanWrite(cardId) {
    const gate = document.getElementById(`fgate-${cardId}`);
    const codeArea = document.getElementById(`fcode-${cardId}`);
    
    if (gate) gate.style.display = 'none';
    if (codeArea) {
        codeArea.style.display = 'block';
        const textarea = document.getElementById(`fcodeinput-${cardId}`);
        if (textarea) textarea.focus();
    }
}

// 取消代码输入
function cancelFrameworkCode(cardId) {
    const gate = document.getElementById(`fgate-${cardId}`);
    const codeArea = document.getElementById(`fcode-${cardId}`);
    
    if (gate) gate.style.display = 'block';
    if (codeArea) codeArea.style.display = 'none';
}

// 确认代码完成
function confirmFrameworkCode(cardId) {
    const cardData = FrameworkSystem.cards.find(c => c.id === cardId);
    if (!cardData) return;
    
    cardData.completed = true;
    
    const header = document.querySelector(`#fcard-${cardId} .fcard-header`);
    const status = document.getElementById(`fstatus-${cardId}`);
    const body = document.getElementById(`fbody-${cardId}`);
    const completed = document.getElementById(`fcompleted-${cardId}`);
    const toggle = document.getElementById(`ftoggle-${cardId}`);
    
    if (header) header.style.background = '#22c55e';
    if (status) {
        status.textContent = '✅ 已完成';
        status.style.background = 'rgba(255,255,255,0.3)';
    }
    if (body) body.style.display = 'none';
    if (completed) completed.style.display = 'block';
    if (toggle) toggle.textContent = '▶';
    
    FrameworkSystem.recalculateCounts();
    checkFrameworkAllCompleted();
}

// 继续分解
async function continueFrameworkDecompose(cardId) {
    const cardData = FrameworkSystem.cards.find(c => c.id === cardId);
    if (!cardData) return;
    
    const subContainer = document.getElementById(`fsub-${cardId}`);
    const gate = document.getElementById(`fgate-${cardId}`);
    const status = document.getElementById(`fstatus-${cardId}`);
    
    if (gate) gate.style.display = 'none';
    
    // 标记为非叶子节点
    cardData.isLeaf = false;
    if (status) {
        status.textContent = '📂 已分解';
        status.style.background = 'rgba(255,255,255,0.3)';
    }
    
    // 如果已有子问题，直接渲染
    if (cardData.subProblems && cardData.subProblems.length > 0) {
        renderFrameworkSubCards(cardId, cardData.subProblems, cardData.layer + 1);
        return;
    }
    
    // 显示加载状态
    subContainer.innerHTML = '<div style="padding: 20px; text-align: center; color: #64748b;"><span style="display: inline-block; width: 20px; height: 20px; border: 2px solid #e2e8f0; border-top-color: #3b82f6; border-radius: 50%; animation: spin 0.8s linear infinite;"></span> 正在分解子模块...</div>';
    
    // 构建分解历史路径（从根节点到当前节点）
    const decompositionPath = buildDecompositionPath(cardId);
    
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/decompose_problem`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
                level: cardData.layer + 1,
                parentProblem: cardData.name,
                parentDescription: cardData.description || '',
                parentIpo: cardData.ipo || {},
                parentControlType: cardData.controlType || 'sequence',
                decompositionPath: decompositionPath
            })
        });
        
        if (!response.ok) throw new Error('分解请求失败');
        
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullText = '';
        
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            fullText += decoder.decode(value);
        }
        
        const data = parseFrameworkResponse(fullText);
        if (data && data.subProblems && data.subProblems.length > 0) {
            cardData.subProblems = data.subProblems;
            renderFrameworkSubCards(cardId, data.subProblems, cardData.layer + 1);
            // 分解完成后自动同步叶子节点并重新生成伪代码和代码补全
            autoSyncAfterDecompose();
        } else {
            subContainer.innerHTML = '<div style="padding: 16px; text-align: center; color: #64748b; background: #f8fafc; border-radius: 8px;">该模块已足够简单，无需继续分解</div>';
        }
    } catch (error) {
        console.error('分解失败:', error);
        subContainer.innerHTML = `<div style="padding: 16px; text-align: center; color: #ef4444;">分解失败，请重试 <button onclick="continueFrameworkDecompose('${cardId}')" style="margin-left: 8px; padding: 4px 12px; cursor: pointer;">重试</button></div>`;
    }
}

// 构建从根节点到当前节点的分解路径
function buildDecompositionPath(cardId) {
    const path = [];
    let currentCard = FrameworkSystem.cards.find(c => c.id === cardId);
    
    while (currentCard) {
        path.unshift({
            name: currentCard.name,
            description: currentCard.description || '',
            controlType: currentCard.controlType || 'sequence',
            ipo: currentCard.ipo || {},
            layer: currentCard.layer
        });
        
        if (currentCard.parentId) {
            currentCard = FrameworkSystem.cards.find(c => c.id === currentCard.parentId);
        } else {
            break;
        }
    }
    
    return path;
}

function parseFrameworkResponse(text) {
    try {
        const jsonMatch = text.match(/```json\s*([\s\S]*?)\s*```/);
        let jsonStr = null;
        
        if (jsonMatch) {
            jsonStr = jsonMatch[1].trim();
        } else {
            const firstBrace = text.indexOf('{');
            const lastBrace = text.lastIndexOf('}');
            if (firstBrace !== -1 && lastBrace > firstBrace) {
                jsonStr = text.substring(firstBrace, lastBrace + 1);
            }
        }
        
        if (jsonStr) return JSON.parse(jsonStr);
    } catch (error) {
        console.error('JSON 解析失败:', error);
    }
    return null;
}

// 渲染子卡片
function renderFrameworkSubCards(parentCardId, subProblems, layer) {
    const container = document.getElementById(`fsub-${parentCardId}`);
    if (!container) return;
    
    container.innerHTML = '';
    
    subProblems.forEach((sub, index) => {
        const cardId = FrameworkSystem.generateCardId();
        const cardData = {
            id: cardId,
            parentId: parentCardId,
            layer: layer,
            name: sub.name || `子模块 ${index + 1}`,
            description: sub.description || '',
            controlType: sub.controlType || 'sequence',
            ipo: sub.ipo ? { input: sub.ipo.input || '', storage: sub.ipo.storage || '待定义', process: sub.ipo.process || '', output: sub.ipo.output || '' } : {},
            subProblems: [],
            needsFurtherDecomposition: sub.needsFurtherDecomposition !== false,
            codeHint: sub.codeHint || '',
            completed: false,
            isLeaf: true
        };
        
        FrameworkSystem.cards.push(cardData);
        
        setTimeout(() => {
            const cardHtml = createFrameworkSubCardHtml(cardData);
            container.insertAdjacentHTML('beforeend', cardHtml);
            renderFrameworkMermaid(cardId, cardData);
        }, index * 100);
    });
    
    FrameworkSystem.recalculateCounts();
}

// 创建子卡片 HTML
function createFrameworkSubCardHtml(cardData) {
    const ctrl = FrameworkSystem.controlTypes[cardData.controlType] || FrameworkSystem.controlTypes.sequence;
    const layerColor = FrameworkSystem.getLayerColor(cardData.layer);
    const textColor = FrameworkSystem.getLayerTextColor(cardData.layer);
    
    // 语句建议改为可折叠按钮
    const codeHintHtml = cardData.codeHint ? `
        <div style="margin-top: 12px;">
            <button onclick="toggleCodeHint('${cardData.id}')" id="fhintbtn-${cardData.id}" style="padding: 8px 16px; background: #3b82f6; color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 12px; font-weight: 500;">💡 语句建议</button>
            <div id="fhint-${cardData.id}" style="display: none; margin-top: 8px; background: #f0f9ff; padding: 12px; border-radius: 8px; border-left: 3px solid #3b82f6;">
                <div style="font-size: 13px; color: #1e40af; line-height: 1.6;">${formatCodeHint(cardData.codeHint)}</div>
            </div>
        </div>
    ` : '';
    
    const gateHtml = cardData.needsFurtherDecomposition ? `
        <div class="fcard-gate" id="fgate-${cardData.id}" style="background: #f8fafc; border-radius: 10px; padding: 14px; text-align: center; border: 1px dashed #e2e8f0;">
            <div style="font-size: 13px; color: #334155; margin-bottom: 10px;">你要继续分解 <strong style="color: #2563EB;">${FrameworkSystem.escapeHtml(cardData.name)}</strong> 的代码吗？</div>
            <div style="display: flex; justify-content: center; gap: 10px;">
                <!-- ORIGINAL: 你能写出...的代码吗？ -->
                <!-- COMMENTED OUT:
                <button onclick="markFrameworkCanWrite('${cardData.id}')" style="padding: 8px 20px; background: #22c55e; color: white; border: none; border-radius: 6px; font-weight: 600; cursor: pointer; font-size: 13px;">✅ 能</button>
                -->
                <button onclick="continueFrameworkDecompose('${cardData.id}')" style="padding: 8px 20px; background: white; color: #f59e0b; border: 2px solid #f59e0b; border-radius: 6px; font-weight: 600; cursor: pointer; font-size: 13px;">🔍 继续分解</button>
            </div>
        </div>
    ` : `
        <div class="fcard-gate" id="fgate-${cardData.id}" style="background: #f0fdf4; border-radius: 10px; padding: 14px; text-align: center; border: 1px solid #bbf7d0;">
            <!-- ORIGINAL: ✨ 该模块已足够简单，可以直接编写代码 -->
            <div style="font-size: 13px; color: #166534; margin-bottom: 10px;">该模块已足够简单，无需分解</div>
            <!-- COMMENTED OUT:
            <button onclick="markFrameworkCanWrite('${cardData.id}')" style="padding: 8px 20px; background: #22c55e; color: white; border: none; border-radius: 6px; font-weight: 600; cursor: pointer; font-size: 13px;">✅ 开始编写</button>
            -->
            ${codeHintHtml}
        </div>
    `;
    
    return `
    <div class="framework-card" id="fcard-${cardData.id}" data-layer="${cardData.layer}" style="margin-top: 12px; background: #fff; border-radius: 10px; box-shadow: 0 1px 4px rgba(0,0,0,0.05); border: 1px solid #e2e8f0; overflow: hidden;">
        <div class="fcard-header" onclick="toggleFrameworkCard('${cardData.id}')" style="display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: ${layerColor}; color: ${textColor}; cursor: pointer;">
            <div style="display: flex; align-items: center; gap: 8px;">
                <span style="font-size: 10px; font-weight: 700; padding: 2px 6px; background: rgba(255,255,255,0.25); border-radius: 4px;">L${cardData.layer}</span>
                <span style="font-weight: 600; font-size: 13px;">${FrameworkSystem.escapeHtml(cardData.name)}</span>
                <span style="font-size: 11px; padding: 2px 6px; background: rgba(255,255,255,0.2); border-radius: 8px;">${ctrl.icon}</span>
            </div>
            <div style="display: flex; align-items: center; gap: 6px;">
                <span class="fcard-status" id="fstatus-${cardData.id}" style="font-size: 11px; padding: 2px 8px; background: rgba(255,255,255,0.2); border-radius: 8px;">待处理</span>
                <span class="fcard-toggle" id="ftoggle-${cardData.id}" style="font-size: 12px;">▶</span>
            </div>
        </div>
        <div class="fcard-body" id="fbody-${cardData.id}" style="padding: 14px; display: none;">
            ${cardData.description ? `<p style="color: #64748b; margin-bottom: 12px; font-size: 13px;">${FrameworkSystem.escapeHtml(cardData.description)}</p>` : ''}
            <div id="fmermaid-${cardData.id}" style="background: #f8fafc; border-radius: 8px; padding: 12px; margin-bottom: 12px; min-height: 60px; display: flex; align-items: center; justify-content: center;">
                <span style="color: #94a3b8; font-size: 12px;">⏳ 加载中...</span>
            </div>
            ${gateHtml}
            <div class="fcard-code" id="fcode-${cardData.id}" style="display: none; margin-top: 12px;">
                <textarea id="fcodeinput-${cardData.id}" style="width: 100%; min-height: 80px; padding: 10px; background: #1e293b; color: #e2e8f0; border: 1px solid #334155; border-radius: 6px; font-family: Consolas, Monaco, monospace; font-size: 12px; resize: vertical; white-space: pre-wrap;" placeholder="// 在这里写出该模块的代码..."></textarea>
                <div style="display: flex; justify-content: flex-end; gap: 6px; margin-top: 6px;">
                    <button onclick="cancelFrameworkCode('${cardData.id}')" style="padding: 6px 12px; background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 4px; cursor: pointer; font-size: 12px;">取消</button>
                    <button onclick="confirmFrameworkCode('${cardData.id}')" style="padding: 6px 12px; background: #22c55e; color: white; border: none; border-radius: 4px; font-weight: 600; cursor: pointer; font-size: 12px;">✓ 确认</button>
                </div>
            </div>
            <div id="fsub-${cardData.id}"></div>
        </div>
        <div class="fcard-completed" id="fcompleted-${cardData.id}" style="display: none; padding: 10px 14px; background: rgba(34, 197, 94, 0.08); border-top: 1px solid rgba(34, 197, 94, 0.2); color: #22c55e; font-size: 12px;">✅ 模块已就绪</div>
    </div>
    `;
}

// 检查是否全部完成
function checkFrameworkAllCompleted() {
    if (FrameworkSystem.completedCount >= FrameworkSystem.totalCount && FrameworkSystem.totalCount > 0) {
        const container = document.getElementById('framework-cards-container');
        if (container) {
            container.insertAdjacentHTML('beforeend', `
                <div style="text-align: center; padding: 24px; background: linear-gradient(135deg, #dcfce7 0%, #bbf7d0 100%); border-radius: 12px; margin-top: 16px;">
                    <div style="font-size: 36px; margin-bottom: 8px;">🎉</div>
                    <div style="font-size: 16px; font-weight: 600; color: #166534; margin-bottom: 4px;">太棒了！所有模块已完成</div>
                    <div style="color: #15803d; font-size: 13px;">你已经成功分解并实现了整个问题</div>
                </div>
            `);
        }
    }
    
    // 每次有模块完成时，同步叶子节点到后端
    syncLeafNodesToBackend();
}

// ==================== 叶子节点收集与同步 ====================

// 收集当前框架树中所有叶子节点（按执行顺序）
function collectFrameworkLeafNodes() {
    const leafNodes = [];
    
    // 递归遍历卡片树，按顺序收集叶子节点
    function collectFromCard(cardId) {
        const card = FrameworkSystem.cards.find(c => c.id === cardId);
        if (!card) return;
        
        // 找到该卡片的所有子卡片
        const children = FrameworkSystem.cards.filter(c => c.parentId === cardId);
        
        if (children.length === 0) {
            // 这是叶子节点
            leafNodes.push({
                name: card.name,
                description: card.description || '',
                controlType: card.controlType || 'sequence',
                ipo: card.ipo || {},
                codeHint: card.codeHint || '',
                layer: card.layer
            });
        } else {
            // 有子节点，递归收集
            children.forEach(child => collectFromCard(child.id));
        }
    }
    
    // 从根节点开始收集
    const rootCards = FrameworkSystem.cards.filter(c => c.parentId === null);
    rootCards.forEach(root => {
        const children = FrameworkSystem.cards.filter(c => c.parentId === root.id);
        if (children.length === 0) {
            // 根节点本身就是叶子
            collectFromCard(root.id);
        } else {
            children.forEach(child => collectFromCard(child.id));
        }
    });
    
    return leafNodes;
}

// 同步叶子节点到后端
async function syncLeafNodesToBackend() {
    const leafNodes = collectFrameworkLeafNodes();
    if (leafNodes.length === 0) return;
    
    try {
        await fetch(`${API_PREFIX}/xiaohang/save_framework_leaf_nodes`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ leafNodes })
        });
        console.log(`[框架同步] 已同步 ${leafNodes.length} 个叶子节点到后端`);
    } catch (error) {
        console.error('[框架同步] 同步叶子节点失败:', error);
    }
}

// 基于最终叶子节点重新生成伪代码或代码补全
async function regenerateModuleWithLeafNodes(moduleType) {
    const typeToTitle = { '伪代码': '伪代码', '核心语句': '代码补全' };
    const title = typeToTitle[moduleType];
    if (!title) return;
    
    // 先同步叶子节点
    await syncLeafNodesToBackend();
    
    // 找到对应面板或创建新面板
    const existingPanelId = panelIdByType.get(title);
    if (existingPanelId) {
        // 彻底销毁旧面板（要重新生成内容），避免触发hideFloatingAvatar（马上会重新显示）
        destroyFloatingPanel(existingPanelId);
    }
    
    const config = { '伪代码': { icon: '📋', title: '伪代码' }, '核心语句': { icon: '🔑', title: '代码补全' } };
    const cfg = config[moduleType];
    openFloatingPanel(cfg.icon, cfg.title);
    panelIdByType.set(cfg.title, currentPanelId);
    
    // 立即显示追问小人（不等生成完成）
    currentGuidanceType = moduleType;
    if (AVATAR_FOLLOWUP_MODULES.includes(moduleType)) {
        showFloatingAvatar(moduleType);
    }
    
    const display = getFloatingPanelContent();
    if (!display) return;
    
    const targetPanelId = currentPanelId;
    panelStreamBuffers.set(targetPanelId, { fullText: '', type: moduleType, completed: false });
    
    display.innerHTML = '<p class="loading">正在基于最终分解结果重新生成...</p>';
    updateModuleButtonStatus(moduleType === '核心语句' ? '核心语句' : '伪代码', 'loading');

    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/regenerate_with_leaf_nodes`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ module: moduleType })
        });
        
        if (!response.ok) throw new Error('重新生成失败');
        
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullText = '';
        
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            fullText += decoder.decode(value);
            
            const panelEl = document.getElementById(`floating-panel-${targetPanelId}`);
            const contentEl = panelEl ? panelEl.querySelector('.floating-panel-content') : null;
            if (contentEl) {
                if (moduleType === '伪代码') {
                    contentEl.innerHTML = renderMarkdown(fullText);
                    highlightCode(contentEl);
                    renderPseudocodeBlocks(contentEl);
                } else {
                    contentEl.innerHTML = renderMarkdown(fullText);
                    highlightCode(contentEl);
                    highlightTodoMarkers(contentEl);
                }
            }
        }
        
        const buffer = panelStreamBuffers.get(targetPanelId);
        if (buffer) {
            buffer.fullText = fullText;
            buffer.completed = true;
        }
        
        // 最终渲染
        const panelEl = document.getElementById(`floating-panel-${targetPanelId}`);
        const contentEl = panelEl ? panelEl.querySelector('.floating-panel-content') : null;
        if (contentEl) {
            contentEl.innerHTML = renderMarkdown(fullText);
            highlightCode(contentEl);
            if (moduleType === '伪代码') renderPseudocodeBlocks(contentEl);
            if (moduleType === '核心语句') highlightTodoMarkers(contentEl);
            // 设置当前辅导类型并显示追问小人
            currentGuidanceType = moduleType;
            showFollowUpInput(contentEl);
            saveCurrentPanelState();
        }
        
        updateModuleButtonStatus(moduleType === '核心语句' ? '核心语句' : '伪代码', 'ready');

        // 伪代码生成完成后，后台自动开始生成代码补全
        if (moduleType === '伪代码') {
            bgGenerateCore();
        }
        
    } catch (error) {
        console.error('重新生成失败:', error);
        updateModuleButtonStatus(moduleType === '核心语句' ? '核心语句' : '伪代码', 'default');
        if (display) {
            display.innerHTML = '<p style="color: #e74c3c;">重新生成失败，请重试</p>';
        }
    }
}

// 同步分解结果并重新生成伪代码和代码补全
async function syncAndRegenerateModules() {
    const leafNodes = collectFrameworkLeafNodes();
    if (leafNodes.length === 0) {
        alert('⚠️ 暂无叶子节点，请先完成框架分解');
        return;
    }
    
    // 检查是否还有待分解的节点
    const pendingCards = FrameworkSystem.cards.filter(c => c.isLeaf && c.needsFurtherDecomposition && !c.completed);
    if (pendingCards.length > 0) {
        const proceed = confirm(`还有 ${pendingCards.length} 个模块尚未处理（可能需要继续分解或编写代码）。\n\n是否仍然基于当前分解结果重新生成伪代码和代码补全？`);
        if (!proceed) return;
    }
    
    // 先同步叶子节点
    await syncLeafNodesToBackend();
    
    // 依次重新生成伪代码和代码补全
    alert(`将基于 ${leafNodes.length} 个最终子模块重新生成伪代码和代码补全，确保一一对应。`);
    
    await regenerateModuleWithLeafNodes('伪代码');
    // 等待伪代码生成完成后再生成代码补全
    setTimeout(async () => {
        await regenerateModuleWithLeafNodes('核心语句');
    }, 1000);
}

// 分解完成后自动同步叶子节点到后端（静默执行，无弹窗）
async function autoSyncAfterDecompose() {
    const leafNodes = collectFrameworkLeafNodes();
    if (leafNodes.length === 0) return;
    
    // 同步叶子节点到后端，伪代码/代码补全将在用户点击时基于最新叶子节点生成
    await syncLeafNodesToBackend();
}

// ==================== 工具函数 ====================

function renderMarkdown(text) {
    if (typeof marked !== 'undefined') {
        // 配置marked以保留mermaid代码块的语言标识
        marked.setOptions({
            highlight: function(code, lang) {
                if (lang === 'mermaid') {
                    return code; // 不高亮mermaid代码，保留原样
                }
                if (typeof hljs !== 'undefined' && hljs.getLanguage(lang)) {
                    return hljs.highlight(code, { language: lang }).value;
                }
                return code;
            }
        });
        let html = marked.parse(text);
        // 高亮引导性问题
        html = highlightGuidingQuestions(html);
        return html;
    }
    return text.replace(/\n/g, '<br>');
}

// 高亮引导性问题
function highlightGuidingQuestions(html) {
    // 匹配以问号结尾的段落（引导性问题）
    // 匹配模式：包含"思考"、"想一想"、"试试"、"能否"、"如何"、"为什么"、"什么"等引导词的问句
    const guidingPatterns = [
        /(<p>)(.*?(?:思考|想一想|试试|能否|如何|为什么|什么|是否|怎样|怎么|哪些|哪个|请问|你认为|你觉得|能不能|可以|应该|理解|清晰|疑问|困难|还有).*?\?)<\/p>/gi,
        /(<p>)(.*?(?:思考|想一想|试试|能否|如何|为什么|什么|是否|怎样|怎么|哪些|哪个|请问|你认为|你觉得|能不能|可以|应该|理解|清晰|疑问|困难|还有).*?？)<\/p>/gi,
        // 匹配包含"你对"、"你能"、"这段"、"这个"开头的问句
        /(<p>)((?:你对|你能|这段|这个|哪个).*?[?？])<\/p>/gi
    ];
    
    guidingPatterns.forEach(pattern => {
        html = html.replace(pattern, '<div class="guiding-question">$2</div>');
    });
    
    // 匹配最后的总结性问题（通常在文末，包含"现在"、"接下来"、"最后"等词）
    const finalPatterns = [
        /(<p>)(.*?(?:现在|接下来|最后|综上|总结|那么).*?(?:你能|你可以|试着|开始).*?[?？])<\/p>/gi,
        /(<p>)(.*?(?:准备好|开始编写|动手|实现).*?[?？])<\/p>/gi,
        // 匹配包含"如果理解清楚了"、"完成后"等引导下一步的句子
        /(<p>)(.*?(?:如果理解清楚了|完成后可以|你可以点击).*?)<\/p>/gi
    ];
    
    finalPatterns.forEach(pattern => {
        html = html.replace(pattern, '<div class="final-question">$2</div>');
    });
    
    // 思考提示不再高亮显示，将在后处理中移除
    
    return html;
}

function highlightCode(container) {
    if (typeof hljs !== 'undefined') {
        container.querySelectorAll('pre code').forEach(block => {
            hljs.highlightElement(block);
        });
    }
    // 为代码块添加复制按钮和主题切换
    enhanceCodeBlocks(container);
}

// 高亮代码中的 TODO 补全标记
function highlightTodoMarkers(container) {
    container.querySelectorAll('pre code').forEach(block => {
        // 处理已经被hljs高亮后的HTML内容
        const html = block.innerHTML;
        // 匹配 // TODO: ... 或 # TODO: ... 的注释行（可能被hljs包裹在span中）
        const todoRegex = /((?:<span[^>]*>)*\s*(?:\/\/|#)\s*TODO:\s*.*?(?:<\/span>)*)/gi;
        const newHtml = html.replace(todoRegex, (match) => {
            return `<span class="todo-highlight">${match}</span>`;
        });
        if (newHtml !== html) {
            block.innerHTML = newHtml;
        }
        
        // 备用：直接按文本行匹配（处理hljs未包裹的情况）
        if (!html.includes('TODO:')) return;
        const lines = block.innerHTML.split('\n');
        let changed = false;
        const newLines = lines.map(line => {
            const plainText = line.replace(/<[^>]*>/g, '');
            if (plainText.includes('TODO:') && !line.includes('todo-highlight')) {
                changed = true;
                return `<span class="todo-highlight">${line}</span>`;
            }
            return line;
        });
        if (changed) {
            block.innerHTML = newLines.join('\n');
        }
    });
}

// ==================== 伪代码美化渲染 ====================

// 伪代码语法高亮关键词
const PSEUDO_KEYWORDS = [
    'if', 'then', 'else', 'end if', 'end for', 'end while', 'end function', 'end procedure',
    'for', 'to', 'do', 'while', 'repeat', 'until', 'return', 'break', 'continue',
    'function', 'procedure', 'call', 'Algorithm', 'Input', 'Output',
    'and', 'or', 'not', 'true', 'false', 'null', 'nil'
];

// 向 highlight.js 注册伪代码语言，消除 "could not find language" 警告
if (typeof hljs !== 'undefined') {
    const pseudocodeDef = function(hljs) {
        return {
            keywords: {
                keyword: PSEUDO_KEYWORDS.join(' ')
            },
            contains: [
                hljs.COMMENT('//', '$'),
                hljs.QUOTE_STRING_MODE,
                hljs.C_NUMBER_MODE
            ]
        };
    };
    hljs.registerLanguage('pseudocode', pseudocodeDef);
    hljs.registerLanguage('pse', pseudocodeDef);
    hljs.registerLanguage('pseud', pseudocodeDef);
    hljs.registerLanguage('mermaid', function(hljs) {
        return {
            keywords: {
                keyword: 'graph flowchart sequenceDiagram classDiagram stateDiagram erDiagram gantt pie gitGraph subgraph end style classDef if else loop alt opt par and note over'
            },
            contains: [
                hljs.COMMENT('%%', '$'),
                hljs.QUOTE_STRING_MODE
            ]
        };
    });
}

// 对伪代码文本进行语法高亮
function highlightPseudocodeSyntax(line) {
    // 先转义HTML
    let escaped = line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    // 拆分注释和代码部分，注释不再做其他高亮
    let commentPart = '';
    const commentMatch = escaped.match(/^(.*?)(\/\/.*)$/);
    if (commentMatch) {
        escaped = commentMatch[1];
        commentPart = '<span class="pseudo-comment">' + commentMatch[2] + '</span>';
    }

    // 1. 高亮字符串 "..."
    escaped = escaped.replace(/"([^"]*)"/g, '<span class="pseudo-string">"$1"</span>');

    // 2. 高亮赋值箭头 ←
    escaped = escaped.replace(/←/g, '<span class="pseudo-operator">←</span>');

    // 3. 高亮比较/算术运算符
    escaped = escaped.replace(/(≤|≥|≠|==|!=|&lt;=|&gt;=|&lt;|&gt;|\+|\*|\/|%)/g, '<span class="pseudo-operator">$1</span>');

    // 4. 高亮数字
    escaped = escaped.replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="pseudo-number">$1</span>');

    // 5. 高亮关键词（从长到短排序，避免部分匹配问题）
    const sortedKeywords = [...PSEUDO_KEYWORDS].sort((a, b) => b.length - a.length);
    sortedKeywords.forEach(kw => {
        const regex = new RegExp('(?<![\\w<\\/])\\b(' + kw.replace(/\s+/g, '\\s+') + ')\\b(?![\\w>])', 'gi');
        escaped = escaped.replace(regex, '<span class="pseudo-keyword">$1</span>');
    });

    return escaped + commentPart;
}

// 将伪代码代码块转换为美化的卡片式渲染
function renderPseudocodeBlocks(container) {
    const codeBlocks = container.querySelectorAll('pre code.language-pseudocode');

    codeBlocks.forEach((codeEl, idx) => {
        const pre = codeEl.parentElement;
        // 如果已经被 enhanceCodeBlocks 包裹了，取外层容器
        const wrapper = pre.parentElement && pre.parentElement.classList.contains('code-block-container')
            ? pre.parentElement : pre;

        const rawText = codeEl.textContent;
        const lines = rawText.split('\n');
        // 去掉首尾空行
        while (lines.length && lines[0].trim() === '') lines.shift();
        while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();

        // 查找前面最近的标题作为模块名
        let moduleTitle = '';
        let moduleIcon = '📋';
        let headerEl = null;
        let prev = wrapper.previousElementSibling;
        while (prev) {
            if (prev.tagName && /^H[1-6]$/i.test(prev.tagName)) {
                moduleTitle = prev.textContent.replace(/^[\s📋📝🔧⚙️🏗️💡🔑✅]+/, '').trim();
                headerEl = prev;
                break;
            }
            // 如果遇到另一个代码块就停止
            if (prev.querySelector && prev.querySelector('pre')) break;
            prev = prev.previousElementSibling;
        }

        // 根据标题内容选择图标
        const titleLower = moduleTitle.toLowerCase();
        if (titleLower.includes('全局') || titleLower.includes('定义') || titleLower.includes('声明')) moduleIcon = '📦';
        else if (titleLower.includes('输入') || titleLower.includes('读取')) moduleIcon = '📥';
        else if (titleLower.includes('输出') || titleLower.includes('结果') || titleLower.includes('判断')) moduleIcon = '📤';
        else if (titleLower.includes('统计') || titleLower.includes('计算') || titleLower.includes('频率')) moduleIcon = '📊';
        else if (titleLower.includes('检查') || titleLower.includes('验证') || titleLower.includes('遍历')) moduleIcon = '🔍';
        else if (titleLower.includes('排序') || titleLower.includes('查找')) moduleIcon = '🔄';
        else if (titleLower.includes('main') || titleLower.includes('主函数') || titleLower.includes('主程序')) moduleIcon = '🚀';
        else if (titleLower.includes('初始化')) moduleIcon = '⚙️';
        else if (titleLower.includes('递归') || titleLower.includes('回溯')) moduleIcon = '🔁';
        else if (titleLower.includes('栈') || titleLower.includes('队列')) moduleIcon = '📚';

        // 构建行号和高亮后的代码行
        let lineNumsHtml = '';
        let linesHtml = '';
        lines.forEach((line, i) => {
            lineNumsHtml += `<span class="line-num">${i + 1}</span>`;
            linesHtml += `<div class="pseudocode-line">${highlightPseudocodeSyntax(line)}</div>`;
        });

        // 构建卡片
        const card = document.createElement('div');
        card.className = 'pseudocode-module-card';
        card.innerHTML = `
            <div class="pseudocode-module-header">
                <span class="module-icon">${moduleIcon}</span>
                <span class="module-number">模块 ${idx + 1}</span>
                ${moduleTitle}
            </div>
            <div class="pseudocode-body">
                <table><tr>
                    <td class="pseudocode-line-numbers">${lineNumsHtml}</td>
                    <td class="pseudocode-lines">${linesHtml}</td>
                </tr></table>
            </div>
            <div class="pseudocode-footer">
                <button class="pseudocode-footer-btn" onclick="copyPseudocodeBlock(this)" title="复制伪代码">📋 复制</button>
            </div>
        `;
        // 存储原始文本用于复制
        card.dataset.rawText = rawText;

        // 替换原始元素
        if (headerEl) headerEl.remove();
        wrapper.parentNode.replaceChild(card, wrapper);
    });
}

// 复制伪代码块
function copyPseudocodeBlock(btn) {
    const card = btn.closest('.pseudocode-module-card');
    const text = card.dataset.rawText || '';
    copyToClipboard(text, btn, '📋 复制', '✅ 已复制');
}

// 增强代码块 - 添加复制按钮、主题切换、发送到编辑器功能
function enhanceCodeBlocks(container) {
    const codeBlocks = container.querySelectorAll('pre');
    
    codeBlocks.forEach((pre, index) => {
        // 跳过已经处理过的代码块
        if (pre.parentElement.classList.contains('code-block-container')) return;
        
        const code = pre.querySelector('code');
        if (!code) return;
        
        // 获取语言
        const langClass = Array.from(code.classList).find(c => c.startsWith('language-'));
        const lang = langClass ? langClass.replace('language-', '') : 'code';
        
        // 跳过mermaid代码块
        if (lang === 'mermaid') return;
        
        // 跳过pseudocode代码块（由renderPseudocodeBlocks单独处理）
        if (lang === 'pseudocode') return;
        
        // 创建容器
        const wrapper = document.createElement('div');
        wrapper.className = 'code-block-container';
        
        // 创建头部
        const header = document.createElement('div');
        header.className = 'code-block-header';
        header.innerHTML = `
            <span class="code-block-lang">${lang.toUpperCase()}</span>
            <div class="code-block-actions">
                <button class="code-action-btn theme-toggle-btn" onclick="toggleCodeBlockTheme(this)" title="切换主题">
                    🌓 主题
                </button>
                <button class="code-action-btn send-to-editor-btn" onclick="sendCodeToEditor(this)" title="发送到编辑器">
                    📝 编辑器
                </button>
                <button class="code-action-btn copy-code-btn" onclick="copyCodeBlock(this)" title="复制代码">
                    📋 复制
                </button>
            </div>
        `;
        
        // 包装代码块
        pre.parentNode.insertBefore(wrapper, pre);
        wrapper.appendChild(header);
        wrapper.appendChild(pre);
        
        // 默认深色主题
        pre.classList.add('code-block-dark');
    });
}

// 切换代码块主题
function toggleCodeBlockTheme(btn) {
    const container = btn.closest('.code-block-container');
    const pre = container.querySelector('pre');
    
    if (pre.classList.contains('code-block-dark')) {
        pre.classList.remove('code-block-dark');
        pre.classList.add('code-block-light');
        btn.textContent = '🌙 深色';
    } else {
        pre.classList.remove('code-block-light');
        pre.classList.add('code-block-dark');
        btn.textContent = '🌓 主题';
    }
}

// 复制代码块
function copyCodeBlock(btn) {
    const container = btn.closest('.code-block-container');
    const code = container.querySelector('code');
    const text = code.textContent;
    
    copyToClipboard(text, btn, '📋 复制', '✅ 已复制');
}

// 发送代码到编辑器
function sendCodeToEditor(btn) {
    const container = btn.closest('.code-block-container');
    const code = container.querySelector('code');
    const text = code.textContent;
    
    setEditorCode(text);
    
    // 触发 Monaco 编辑器中的 TODO 高亮
    if (typeof highlightTodoInEditor === 'function') {
        setTimeout(highlightTodoInEditor, 100);
    }
    
    // 显示成功提示
    const originalText = btn.innerHTML;
    btn.innerHTML = '✅ 已发送';
    btn.classList.add('copied');
    setTimeout(() => {
        btn.innerHTML = originalText;
        btn.classList.remove('copied');
    }, 2000);
}

// 通用复制到剪贴板函数
function copyToClipboard(text, btn, originalText, successText) {
    navigator.clipboard.writeText(text).then(() => {
        if (btn) {
            btn.innerHTML = successText;
            btn.classList.add('copied');
            setTimeout(() => {
                btn.innerHTML = originalText;
                btn.classList.remove('copied');
            }, 2000);
        }
    }).catch(err => {
        // 备用方案
        try {
            const textarea = document.createElement('textarea');
            textarea.value = text;
            textarea.style.position = 'fixed';
            textarea.style.opacity = '0';
            document.body.appendChild(textarea);
            textarea.select();
            document.execCommand('copy');
            document.body.removeChild(textarea);
            
            if (btn) {
                btn.innerHTML = successText;
                btn.classList.add('copied');
                setTimeout(() => {
                    btn.innerHTML = originalText;
                    btn.classList.remove('copied');
                }, 2000);
            }
        } catch (fallbackErr) {
            console.error('复制失败:', fallbackErr);
            alert('复制失败，请手动复制');
        }
    });
}

function renderMath(container) {
    if (typeof renderMathInElement !== 'undefined') {
        renderMathInElement(container, {
            delimiters: [
                { left: '$$', right: '$$', display: true },
                { left: '$', right: '$', display: false }
            ]
        });
    }
}


// ==================== 追问功能 ====================

// 当前辅导类型（用于追问）
let currentGuidanceType = null;

// 追问小窗当前模块
let followupChatCurrentModule = null;

// 显示追问输入框（仅对非悬浮小人模块显示内联追问按钮）
function showFollowUpInput(container) {
    // 如果当前模块属于悬浮小人追问模块，显示悬浮小人，不显示内联按钮
    if (AVATAR_FOLLOWUP_MODULES.includes(currentGuidanceType)) {
        showFloatingAvatar(currentGuidanceType);
        return;
    }

    // 检查是否已经有追问框
    if (container.querySelector('.follow-up-container')) {
        return;
    }
    
    // 创建追问按钮容器
    const followUpContainer = document.createElement('div');
    followUpContainer.className = 'follow-up-container';
    followUpContainer.style.cssText = 'margin-top: 20px; padding-top: 20px; border-top: 1px solid #eee; text-align: center;';
    
    followUpContainer.innerHTML = `
        <button class="follow-up-toggle-btn" onclick="toggleFollowUpInput(this)" style="padding: 10px 25px; background: #1e90ff; color: white; border: none; border-radius: 20px; cursor: pointer; font-weight: bold; font-size: 13px; transition: all 0.3s;">
            💬 继续追问
        </button>
        <div class="follow-up-input-area" style="display: none; margin-top: 15px; text-align: left;">
            <textarea class="follow-up-input" placeholder="对这部分内容有疑问？继续提问..." 
                      style="width: 100%; min-height: 80px; padding: 12px; border: 1px solid #ddd; border-radius: 8px; font-size: 14px; resize: vertical;"></textarea>
            <button onclick="submitFollowUp(this)" style="margin-top: 10px; padding: 10px 20px; background: #27ae60; color: white; border: none; border-radius: 8px; cursor: pointer; font-weight: bold; font-size: 13px;">
                提交追问
            </button>
        </div>
        <div class="follow-up-response" style="margin-top: 15px;"></div>
    `;
    
    container.appendChild(followUpContainer);
}

// 切换追问输入框显示
function toggleFollowUpInput(btn) {
    const container = btn.closest('.follow-up-container');
    const inputArea = container.querySelector('.follow-up-input-area');
    
    if (inputArea.style.display === 'none') {
        inputArea.style.display = 'block';
        btn.textContent = '✕ 收起';
        btn.style.background = '#95a5a6';
    } else {
        inputArea.style.display = 'none';
        btn.textContent = '💬 继续追问';
        btn.style.background = '#1e90ff';
    }
}

// 提交追问
async function submitFollowUp(btn) {
    const container = btn.closest('.follow-up-container');
    const input = container.querySelector('.follow-up-input');
    const question = input.value.trim();
    
    if (!question) {
        alert('请输入问题！');
        return;
    }
    
    if (!currentGuidanceType) {
        alert('请先选择一个辅导模块！');
        return;
    }
    
    const responseDiv = container.querySelector('.follow-up-response');
    responseDiv.innerHTML = '<p class="loading">AI正在思考...</p>';
    
    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/follow_up_question`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
                type: currentGuidanceType,
                question: question
            })
        });
        
        if (!response.ok) {
            throw new Error('追问失败');
        }
        
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullText = '';
        
        responseDiv.innerHTML = '<div style="background: #f8f9fa; padding: 15px; border-radius: 8px; margin-top: 10px;"></div>';
        const contentDiv = responseDiv.firstChild;
        
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            
            fullText += decoder.decode(value);
            contentDiv.innerHTML = renderMarkdown(fullText);
            highlightCode(contentDiv);
        }
        
        // 清空输入框
        input.value = '';
        
    } catch (error) {
        console.error('Error:', error);
        responseDiv.innerHTML = '<p style="color: #e74c3c;">追问失败，请重试</p>';
    }
}


// ==================== 分割线拖拽功能 ====================

function initResizers() {
    // 左右分割线
    const resizerH = document.getElementById('resizer-horizontal');
    const leftPanel = document.getElementById('left-panel');
    const rightPanel = document.getElementById('right-panel');
    const container = document.querySelector('.practice-container');
    
    if (resizerH && leftPanel && rightPanel) {
        let isResizingH = false;
        
        resizerH.addEventListener('mousedown', (e) => {
            isResizingH = true;
            document.body.style.cursor = 'col-resize';
            document.body.style.userSelect = 'none';
        });
        
        document.addEventListener('mousemove', (e) => {
            if (!isResizingH) return;
            
            const containerRect = container.getBoundingClientRect();
            const newLeftWidth = e.clientX - containerRect.left - 10; // 10 is padding
            const containerWidth = containerRect.width - 20 - 6; // padding and resizer width
            
            const minWidth = 300;
            const maxWidth = containerWidth - 400;
            
            if (newLeftWidth >= minWidth && newLeftWidth <= maxWidth) {
                leftPanel.style.width = newLeftWidth + 'px';
                leftPanel.style.flex = 'none';
            }
        });
        
        document.addEventListener('mouseup', () => {
            if (isResizingH) {
                isResizingH = false;
                document.body.style.cursor = '';
                document.body.style.userSelect = '';
            }
        });
    }
    
    // 上下分割线
    const resizerV = document.getElementById('resizer-vertical');
    const editorSection = document.getElementById('editor-section');
    const rightContent = document.getElementById('right-content');
    const rightPanelEl = document.getElementById('right-panel');
    
    if (resizerV && editorSection && rightContent) {
        let isResizingV = false;
        
        resizerV.addEventListener('mousedown', (e) => {
            isResizingV = true;
            document.body.style.cursor = 'row-resize';
            document.body.style.userSelect = 'none';
            e.preventDefault();
        });
        
        document.addEventListener('mousemove', (e) => {
            if (!isResizingV) return;
            
            e.preventDefault();
            
            const panelRect = rightPanelEl.getBoundingClientRect();
            // 获取工具栏和提交区域的实际高度
            const toolbar = rightPanelEl.querySelector('.right-toolbar');
            const submitSection = rightPanelEl.querySelector('.submit-section');
            const toolbarHeight = toolbar ? toolbar.offsetHeight : 50;
            const submitHeight = submitSection ? submitSection.offsetHeight : 60;
            const resizerHeight = 6;
            
            // 计算可用高度
            const availableHeight = panelRect.height - toolbarHeight - submitHeight - resizerHeight;
            
            // 计算编辑器新高度（相对于右侧面板顶部）
            const editorTop = editorSection.getBoundingClientRect().top;
            const newEditorHeight = e.clientY - editorTop;
            
            // 设置最小和最大高度限制
            const minEditorHeight = 150; // 编辑器最小高度
            const minContentHeight = 100; // 下方内容区最小高度
            const maxEditorHeight = availableHeight - minContentHeight;
            
            // 严格限制高度范围
            const clampedHeight = Math.max(minEditorHeight, Math.min(newEditorHeight, maxEditorHeight));
            
            // 计算下方内容区高度
            const contentHeight = availableHeight - clampedHeight;
            
            // 只有在有效范围内才更新
            if (contentHeight >= minContentHeight) {
                editorSection.style.flex = 'none';
                editorSection.style.height = clampedHeight + 'px';
                rightContent.style.flex = 'none';
                rightContent.style.height = contentHeight + 'px';
                rightContent.style.minHeight = minContentHeight + 'px';
            }
        });
        
        document.addEventListener('mouseup', () => {
            if (isResizingV) {
                isResizingV = false;
                document.body.style.cursor = '';
                document.body.style.userSelect = '';
                // 触发Monaco编辑器重新布局
                if (monacoEditorReady && typeof MonacoEditorManager !== 'undefined' && MonacoEditorManager.layout) {
                    MonacoEditorManager.layout();
                }
            }
        });
    }
}

// 修改enterPracticePage函数，添加背景切换
const originalEnterPracticePage = enterPracticePage;
enterPracticePage = function() {
    document.body.classList.add('practice-mode');
    document.getElementById('selection-page').classList.add('hidden');
    document.getElementById('practice-page').classList.add('active');
    
    // 恢复难度选择器为知识点模式
    restoreKnowledgeDifficultySelector();
    
    // 初始化分割线
    initResizers();
    
    // 初始化Monaco编辑器
    initMonacoEditor();
    
    // 生成第一道题目
    generateProblem();
};


// ==================== 浮动窗口功能 ====================

// 创建浮动窗口DOM元素
function createFloatingPanelElement(panelId) {
    const panel = document.createElement('div');
    panel.id = `floating-panel-${panelId}`;
    panel.className = 'floating-panel';
    panel.innerHTML = `
        <div class="floating-panel-header" data-panel-id="${panelId}">
            <div class="floating-panel-title">
                <span class="floating-panel-icon">💭</span>
                <span class="floating-panel-title-text">智能审题</span>
            </div>
            <div class="floating-panel-controls">
                <button class="floating-panel-btn minimize" onclick="minimizeFloatingPanel(${panelId})" title="最小化">−</button>
                <button class="floating-panel-btn maximize" onclick="maximizeFloatingPanel(${panelId})" title="最大化">□</button>
                <button class="floating-panel-btn close" onclick="closeFloatingPanel(${panelId})" title="关闭">×</button>
            </div>
        </div>
        <div class="floating-panel-content markdown-body">
            <p class="loading">正在加载...</p>
        </div>
        <div class="floating-panel-resize right"></div>
        <div class="floating-panel-resize left"></div>
        <div class="floating-panel-resize bottom"></div>
        <div class="floating-panel-resize top"></div>
        <div class="floating-panel-resize corner-br"></div>
        <div class="floating-panel-resize corner-bl"></div>
        <div class="floating-panel-resize corner-tr"></div>
        <div class="floating-panel-resize corner-tl"></div>
    `;
    
    // 点击窗口时将其置顶
    panel.addEventListener('mousedown', () => bringPanelToFront(panelId));
    
    return panel;
}

// 计算新窗口的位置（级联偏移）
function calculateNewPanelPosition() {
    const screenWidth = window.innerWidth;
    const screenHeight = window.innerHeight;
    
    // 基础尺寸：横向2/3，纵向5/6
    const width = Math.floor(screenWidth * 2 / 3);
    const height = Math.floor(screenHeight * 5 / 6);
    
    // 基础位置：居中
    let left = Math.floor((screenWidth - width) / 2);
    let top = Math.floor((screenHeight - height) / 2);
    
    // 根据已有窗口数量进行级联偏移
    const visiblePanels = Array.from(floatingPanels.values()).filter(p => !p.isMinimized);
    const offset = visiblePanels.length * 30;
    left += offset;
    top += offset;
    
    // 确保不超出屏幕
    left = Math.min(left, screenWidth - width - 20);
    top = Math.min(top, screenHeight - height - 20);
    left = Math.max(20, left);
    top = Math.max(20, top);
    
    return { left, top, width, height };
}

// 将窗口置顶
function bringPanelToFront(panelId) {
    const panelData = floatingPanels.get(panelId);
    if (!panelData || panelData.isMinimized) return;
    
    panelZIndexCounter++;
    panelData.zIndex = panelZIndexCounter;
    
    const panelEl = document.getElementById(`floating-panel-${panelId}`);
    if (panelEl) {
        panelEl.style.zIndex = panelZIndexCounter;
    }
    
    activePanelId = panelId;
    currentPanelId = panelId;
}

function openFloatingPanel(icon, title) {
    // 检查是否已有相同类型的面板
    const existingPanelId = panelIdByType.get(title);
    if (existingPanelId && floatingPanels.has(existingPanelId)) {
        const existingPanel = floatingPanels.get(existingPanelId);
        if (existingPanel.isClosed) {
            // 从关闭状态恢复
            restoreFromClosed(existingPanelId);
        } else if (existingPanel.isMinimized) {
            // 从最小化恢复
            restoreFromMinimized(existingPanelId);
        } else {
            // 已经显示，置顶
            bringPanelToFront(existingPanelId);
        }
        currentPanelId = existingPanelId;
        return;
    }
    
    // 检查是否已达到最大数量（已关闭的面板不计入）
    const activePanelCount = Array.from(floatingPanels.values()).filter(p => !p.isClosed).length;
    if (activePanelCount >= MAX_PANELS) {
        alert('最多只能同时打开5个窗口，请先关闭一些窗口');
        return;
    }
    
    // 创建新面板
    const panelId = Date.now();
    const position = calculateNewPanelPosition();
    panelZIndexCounter++;
    
    const panelData = {
        id: panelId,
        icon: icon,
        title: title,
        content: '<p class="loading">正在加载...</p>',
        position: position,
        isMinimized: false,
        isMaximized: false,
        preMaximizePosition: null,
        zIndex: panelZIndexCounter
    };
    
    floatingPanels.set(panelId, panelData);
    panelIdByType.set(title, panelId);
    
    // 创建DOM元素
    const container = document.getElementById('floating-panels-container');
    const panelEl = createFloatingPanelElement(panelId);
    container.appendChild(panelEl);
    
    // 设置内容
    const iconEl = panelEl.querySelector('.floating-panel-icon');
    const titleEl = panelEl.querySelector('.floating-panel-title-text');
    iconEl.textContent = icon;
    titleEl.textContent = title;

    // 注入「进入下一模块」快捷按钮
    const nextModuleMap = {
        '智能审题': { label: '代码框架 →', type: '框架' },
        '代码框架':  { label: '伪代码 →',   type: '伪代码' },
        '伪代码':    { label: '代码补全 →',  type: '核心语句' }
    };
    const nextInfo = nextModuleMap[title];
    if (nextInfo) {
        const controls = panelEl.querySelector('.floating-panel-controls');
        const nextBtn = document.createElement('button');
        nextBtn.className = 'floating-panel-btn next-module';
        nextBtn.textContent = nextInfo.label;
        nextBtn.title = `打开「${nextInfo.label.replace(' →', '')}」`;
        nextBtn.onclick = () => showContent(nextInfo.type);
        controls.insertBefore(nextBtn, controls.firstChild);
    }
    
    // 设置位置和大小
    panelEl.style.left = position.left + 'px';
    panelEl.style.top = position.top + 'px';
    panelEl.style.width = position.width + 'px';
    panelEl.style.height = position.height + 'px';
    panelEl.style.zIndex = panelZIndexCounter;
    
    // 显示面板
    panelEl.classList.add('active');
    
    // 初始化拖拽和调整大小
    initPanelDrag(panelId);
    initPanelResize(panelId);
    
    currentPanelId = panelId;
    activePanelId = panelId;
    floatingPanelVisible = true;
    
    // 更新最小化圆球
    renderBubbles();
}

function closeFloatingPanel(panelId) {
    if (!panelId && currentPanelId) panelId = currentPanelId;
    if (!panelId) return;
    
    const panelData = floatingPanels.get(panelId);
    if (!panelData) return;
    
    // 检查内容是否已生成完成
    const buffer = panelStreamBuffers.get(panelId);
    const isCompleted = buffer ? buffer.completed : false;
    
    if (isCompleted) {
        // 内容已生成完成：只隐藏DOM，保留数据，标记为已关闭
        // 这样再次点击按钮时可以直接恢复显示
        const panelEl = document.getElementById(`floating-panel-${panelId}`);
        if (panelEl) {
            panelEl.classList.remove('active');
            panelEl.style.display = 'none';
        }
        panelData.isClosed = true;
        
        // 更新当前面板ID
        if (currentPanelId === panelId) {
            currentPanelId = null;
            for (const [id, data] of floatingPanels) {
                if (!data.isMinimized && !data.isClosed) {
                    currentPanelId = id;
                    activePanelId = id;
                    break;
                }
            }
        }
    } else {
        // 内容未完成（正在生成或未开始）：彻底删除
        destroyFloatingPanel(panelId);
    }
    
    floatingPanelVisible = Array.from(floatingPanels.values()).some(d => !d.isMinimized && !d.isClosed);
    
    // 更新最小化圆球
    renderBubbles();
}

// 彻底销毁面板（删除DOM和所有数据），用于重新生成等场景
function destroyFloatingPanel(panelId) {
    if (!panelId) return;
    
    const panelData = floatingPanels.get(panelId);
    if (!panelData) return;
    
    // 清理类型映射和缓冲区
    panelIdByType.delete(panelData.title);
    panelStreamBuffers.delete(panelId);
    
    // 移除DOM元素
    const panelEl = document.getElementById(`floating-panel-${panelId}`);
    if (panelEl) {
        panelEl.remove();
    }
    
    // 从管理器中移除
    floatingPanels.delete(panelId);
    
    // 更新当前面板ID
    if (currentPanelId === panelId) {
        currentPanelId = null;
        for (const [id, data] of floatingPanels) {
            if (!data.isMinimized && !data.isClosed) {
                currentPanelId = id;
                activePanelId = id;
                break;
            }
        }
    }
}

function minimizeFloatingPanel(panelId) {
    if (!panelId && currentPanelId) panelId = currentPanelId;
    if (!panelId) return;
    
    const panelData = floatingPanels.get(panelId);
    if (!panelData) return;
    
    const panelEl = document.getElementById(`floating-panel-${panelId}`);
    if (!panelEl) return;
    
    // 如果处于最大化状态，先还原
    if (panelData.isMaximized) {
        panelEl.classList.remove('maximized');
        panelData.isMaximized = false;
        if (panelData.preMaximizePosition) {
            panelEl.style.left = panelData.preMaximizePosition.left;
            panelEl.style.top = panelData.preMaximizePosition.top;
            panelEl.style.width = panelData.preMaximizePosition.width;
            panelEl.style.height = panelData.preMaximizePosition.height;
        }
        panelData.preMaximizePosition = null;
    }
    
    // 保存当前内容
    const contentEl = panelEl.querySelector('.floating-panel-content');
    panelData.content = contentEl.innerHTML;
    panelData.position = {
        left: parseInt(panelEl.style.left),
        top: parseInt(panelEl.style.top),
        width: parseInt(panelEl.style.width),
        height: parseInt(panelEl.style.height)
    };
    panelData.isMinimized = true;
    
    // 隐藏面板
    panelEl.classList.remove('active');
    
    // 更新当前面板ID
    if (currentPanelId === panelId) {
        currentPanelId = null;
        for (const [id, data] of floatingPanels) {
            if (!data.isMinimized) {
                currentPanelId = id;
                activePanelId = id;
                break;
            }
        }
    }
    
    // 更新最小化圆球
    renderBubbles();
}

function maximizeFloatingPanel(panelId) {
    if (!panelId && currentPanelId) panelId = currentPanelId;
    if (!panelId) return;
    
    const panelData = floatingPanels.get(panelId);
    if (!panelData) return;
    
    const panelEl = document.getElementById(`floating-panel-${panelId}`);
    if (!panelEl) return;
    
    const maxBtn = panelEl.querySelector('.floating-panel-btn.maximize');
    
    if (panelData.isMaximized) {
        // 还原
        panelEl.classList.remove('maximized');
        panelData.isMaximized = false;
        
        if (panelData.preMaximizePosition) {
            panelEl.style.left = panelData.preMaximizePosition.left;
            panelEl.style.top = panelData.preMaximizePosition.top;
            panelEl.style.width = panelData.preMaximizePosition.width;
            panelEl.style.height = panelData.preMaximizePosition.height;
        }
        panelData.preMaximizePosition = null;
        
        if (maxBtn) {
            maxBtn.textContent = '□';
            maxBtn.title = '最大化';
        }
    } else {
        // 保存当前位置和尺寸
        panelData.preMaximizePosition = {
            left: panelEl.style.left,
            top: panelEl.style.top,
            width: panelEl.style.width,
            height: panelEl.style.height
        };
        
        // 最大化
        panelEl.classList.add('maximized');
        panelData.isMaximized = true;
        
        if (maxBtn) {
            maxBtn.textContent = '❐';
            maxBtn.title = '还原';
        }
    }
    
    // 置顶
    bringPanelToFront(panelId);
}

// 从关闭状态恢复面板（内容已生成完成，只是被隐藏了）
function restoreFromClosed(panelId) {
    const panelData = floatingPanels.get(panelId);
    if (!panelData) return;
    
    const panelEl = document.getElementById(`floating-panel-${panelId}`);
    if (!panelEl) return;
    
    // 恢复显示
    panelEl.style.display = '';
    panelEl.classList.add('active');
    panelData.isClosed = false;
    
    // 置顶
    bringPanelToFront(panelId);
    
    currentPanelId = panelId;
    activePanelId = panelId;
    floatingPanelVisible = true;
    
    // 更新最小化圆球
    renderBubbles();
    
    // 检查是否需要显示悬浮追问小人
    const titleToType = {
        '智能审题': '思路',
        '代码框架': '框架',
        '伪代码': '伪代码',
        '代码补全': '核心语句'
    };
    const moduleType = titleToType[panelData.title];
    if (moduleType && AVATAR_FOLLOWUP_MODULES.includes(moduleType)) {
        const buffer = panelStreamBuffers.get(panelId);
        if (buffer && buffer.completed) {
            showFloatingAvatar(moduleType);
        }
    }
}

// 从最小化恢复
function restoreFromMinimized(panelId) {
    const panelData = floatingPanels.get(panelId);
    if (!panelData) return;
    
    const panelEl = document.getElementById(`floating-panel-${panelId}`);
    if (!panelEl) return;
    
    // 恢复位置
    if (panelData.position) {
        panelEl.style.left = panelData.position.left + 'px';
        panelEl.style.top = panelData.position.top + 'px';
        panelEl.style.width = panelData.position.width + 'px';
        panelEl.style.height = panelData.position.height + 'px';
    }
    
    // 恢复内容
    const contentEl = panelEl.querySelector('.floating-panel-content');
    if (panelData.content) {
        contentEl.innerHTML = panelData.content;
    }
    
    panelData.isMinimized = false;
    panelEl.classList.add('active');
    
    // 置顶
    bringPanelToFront(panelId);
    
    currentPanelId = panelId;
    floatingPanelVisible = true;
    
    // 更新最小化圆球
    renderBubbles();
    
    // 检查是否需要显示悬浮追问小人
    const titleToType = {
        '智能审题': '思路',
        '代码框架': '框架',
        '伪代码': '伪代码',
        '代码补全': '核心语句'
    };
    const moduleType = titleToType[panelData.title];
    if (moduleType && AVATAR_FOLLOWUP_MODULES.includes(moduleType)) {
        followupChatCurrentModule = moduleType;
        currentGuidanceType = moduleType;
        const avatar = document.getElementById('floating-avatar');
        if (avatar) avatar.classList.add('visible');
        syncChatWindowPosition();
    } else {
        hideFloatingAvatar();
    }
}

function renderBubbles() {
    const container = document.getElementById('minimized-bubbles-container');
    if (!container) return;
    
    container.innerHTML = '';
    
    // 获取所有最小化的面板
    const minimizedList = Array.from(floatingPanels.values()).filter(p => p.isMinimized);
    
    if (minimizedList.length === 0) return;
    
    // 获取右侧编辑器区域位置
    const rightPanel = document.getElementById('right-panel');
    const rightPanelRect = rightPanel ? rightPanel.getBoundingClientRect() : null;
    
    minimizedList.forEach((panelData, index) => {
        const bubble = document.createElement('div');
        bubble.className = 'minimized-bubble';
        bubble.id = `bubble-${panelData.id}`;
        bubble.innerHTML = `
            <span class="bubble-icon">${panelData.icon}</span>
            <span class="bubble-close">×</span>
        `;
        bubble.title = panelData.title;
        
        // 设置圆球位置
        let bubbleLeft, bubbleTop;
        if (panelData.bubblePosition) {
            bubbleLeft = panelData.bubblePosition.left;
            bubbleTop = panelData.bubblePosition.top;
        } else {
            // 默认位置：右侧编辑器上方横向排列
            if (rightPanelRect) {
                bubbleLeft = rightPanelRect.left + 20 + index * 62;
                bubbleTop = rightPanelRect.top + 60;
            } else {
                bubbleLeft = window.innerWidth * 0.45 + index * 62;
                bubbleTop = 80;
            }
            panelData.bubblePosition = { left: bubbleLeft, top: bubbleTop };
        }
        
        bubble.style.left = bubbleLeft + 'px';
        bubble.style.top = bubbleTop + 'px';
        
        container.appendChild(bubble);
        
        // 添加事件监听
        initBubbleEvents(bubble, panelData.id);
    });
}

function initBubbleEvents(bubble, panelId) {
    let isDraggingBubble = false;
    let hasMoved = false;
    let startX, startY;
    let localDragOffset = { x: 0, y: 0 };
    
    const onMouseDown = (e) => {
        // 如果点击的是关闭按钮
        if (e.target.classList.contains('bubble-close')) {
            e.stopPropagation();
            e.preventDefault();
            closeFloatingPanel(panelId);
            return;
        }
        
        e.preventDefault();
        isDraggingBubble = true;
        hasMoved = false;
        
        const rect = bubble.getBoundingClientRect();
        startX = e.clientX;
        startY = e.clientY;
        localDragOffset.x = e.clientX - rect.left;
        localDragOffset.y = e.clientY - rect.top;
        
        bubble.style.cursor = 'grabbing';
        document.body.style.userSelect = 'none';
        
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
    };
    
    const onMouseMove = (e) => {
        if (!isDraggingBubble) return;
        
        const moveX = Math.abs(e.clientX - startX);
        const moveY = Math.abs(e.clientY - startY);
        
        if (moveX > 5 || moveY > 5) {
            hasMoved = true;
        }
        
        let newLeft = e.clientX - localDragOffset.x;
        let newTop = e.clientY - localDragOffset.y;
        
        newLeft = Math.max(0, Math.min(newLeft, window.innerWidth - 50));
        newTop = Math.max(0, Math.min(newTop, window.innerHeight - 50));
        
        bubble.style.left = newLeft + 'px';
        bubble.style.top = newTop + 'px';
        bubble.style.transform = 'none';
    };
    
    const onMouseUp = (e) => {
        if (!isDraggingBubble) return;
        
        isDraggingBubble = false;
        bubble.style.cursor = 'grab';
        document.body.style.userSelect = '';
        
        // 保存圆球位置
        const panelData = floatingPanels.get(panelId);
        if (panelData) {
            panelData.bubblePosition = {
                left: parseInt(bubble.style.left),
                top: parseInt(bubble.style.top)
            };
        }
        
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
        
        // 如果没有移动，才触发点击恢复面板
        if (!hasMoved) {
            restoreFromMinimized(panelId);
        }
    };
    
    bubble.addEventListener('mousedown', onMouseDown);
}

function initPanelDrag(panelId) {
    const panelEl = document.getElementById(`floating-panel-${panelId}`);
    if (!panelEl) return;
    
    const header = panelEl.querySelector('.floating-panel-header');
    
    header.onmousedown = function(e) {
        if (e.target.closest('.floating-panel-btn')) return;
        
        const panelData = floatingPanels.get(panelId);
        if (panelData && panelData.isMaximized) return;
        
        dragState.isDragging = true;
        dragState.panelId = panelId;
        dragState.offset.x = e.clientX - panelEl.offsetLeft;
        dragState.offset.y = e.clientY - panelEl.offsetTop;
        
        document.body.style.userSelect = 'none';
        bringPanelToFront(panelId);
    };
}

function initPanelResize(panelId) {
    const panelEl = document.getElementById(`floating-panel-${panelId}`);
    if (!panelEl) return;
    
    const resizers = panelEl.querySelectorAll('.floating-panel-resize');
    
    resizers.forEach(resizer => {
        resizer.onmousedown = function(e) {
            e.preventDefault();
            
            const panelData = floatingPanels.get(panelId);
            if (panelData && panelData.isMaximized) return;
            
            resizeState.isResizing = true;
            resizeState.panelId = panelId;
            
            if (resizer.classList.contains('corner-br')) {
                resizeState.direction = 'corner-br';
            } else if (resizer.classList.contains('corner-bl')) {
                resizeState.direction = 'corner-bl';
            } else if (resizer.classList.contains('corner-tr')) {
                resizeState.direction = 'corner-tr';
            } else if (resizer.classList.contains('corner-tl')) {
                resizeState.direction = 'corner-tl';
            } else if (resizer.classList.contains('right')) {
                resizeState.direction = 'right';
            } else if (resizer.classList.contains('left')) {
                resizeState.direction = 'left';
            } else if (resizer.classList.contains('bottom')) {
                resizeState.direction = 'bottom';
            } else if (resizer.classList.contains('top')) {
                resizeState.direction = 'top';
            }
            
            resizeState.initialSize.width = panelEl.offsetWidth;
            resizeState.initialSize.height = panelEl.offsetHeight;
            resizeState.initialPos.x = e.clientX;
            resizeState.initialPos.y = e.clientY;
            resizeState.initialPos.left = panelEl.offsetLeft;
            resizeState.initialPos.top = panelEl.offsetTop;
            
            document.body.style.userSelect = 'none';
            bringPanelToFront(panelId);
        };
    });
}

// 全局鼠标移动和释放事件处理
document.addEventListener('mousemove', function(e) {
    // 处理拖拽
    if (dragState.isDragging && dragState.panelId) {
        const panelEl = document.getElementById(`floating-panel-${dragState.panelId}`);
        if (!panelEl) return;
        
        let newLeft = e.clientX - dragState.offset.x;
        let newTop = e.clientY - dragState.offset.y;
        
        newLeft = Math.max(0, Math.min(newLeft, window.innerWidth - panelEl.offsetWidth));
        newTop = Math.max(0, Math.min(newTop, window.innerHeight - 50));
        
        panelEl.style.left = newLeft + 'px';
        panelEl.style.top = newTop + 'px';
    }
    
    // 处理调整大小
    if (resizeState.isResizing && resizeState.panelId) {
        const panelEl = document.getElementById(`floating-panel-${resizeState.panelId}`);
        if (!panelEl) return;
        
        const deltaX = e.clientX - resizeState.initialPos.x;
        const deltaY = e.clientY - resizeState.initialPos.y;
        
        const minWidth = 350;
        const minHeight = 250;
        
        if (resizeState.direction === 'right' || resizeState.direction === 'corner-br' || resizeState.direction === 'corner-tr') {
            const newWidth = Math.max(minWidth, resizeState.initialSize.width + deltaX);
            panelEl.style.width = newWidth + 'px';
        }
        
        if (resizeState.direction === 'left' || resizeState.direction === 'corner-bl' || resizeState.direction === 'corner-tl') {
            const newWidth = Math.max(minWidth, resizeState.initialSize.width - deltaX);
            if (newWidth >= minWidth) {
                panelEl.style.width = newWidth + 'px';
                panelEl.style.left = (resizeState.initialPos.left + deltaX) + 'px';
            }
        }
        
        if (resizeState.direction === 'bottom' || resizeState.direction === 'corner-br' || resizeState.direction === 'corner-bl') {
            const newHeight = Math.max(minHeight, resizeState.initialSize.height + deltaY);
            panelEl.style.height = newHeight + 'px';
        }
        
        if (resizeState.direction === 'top' || resizeState.direction === 'corner-tr' || resizeState.direction === 'corner-tl') {
            const newHeight = Math.max(minHeight, resizeState.initialSize.height - deltaY);
            if (newHeight >= minHeight) {
                panelEl.style.height = newHeight + 'px';
                panelEl.style.top = (resizeState.initialPos.top + deltaY) + 'px';
            }
        }
    }
});

document.addEventListener('mouseup', function() {
    if (dragState.isDragging) {
        dragState.isDragging = false;
        dragState.panelId = null;
        document.body.style.userSelect = '';
    }
    
    if (resizeState.isResizing) {
        resizeState.isResizing = false;
        resizeState.panelId = null;
        resizeState.direction = '';
        document.body.style.userSelect = '';
    }
});

// 获取当前面板的内容元素（兼容旧代码）
function getFloatingPanelContent() {
    if (currentPanelId) {
        const panelEl = document.getElementById(`floating-panel-${currentPanelId}`);
        if (panelEl) {
            return panelEl.querySelector('.floating-panel-content');
        }
    }
    return document.getElementById('floating-panel-content');
}

// 保存当前面板状态（兼容旧代码）
function saveCurrentPanelState() {
    if (!currentPanelId) return;
    
    const panelEl = document.getElementById(`floating-panel-${currentPanelId}`);
    if (!panelEl) return;
    
    const contentEl = panelEl.querySelector('.floating-panel-content');
    const iconEl = panelEl.querySelector('.floating-panel-icon');
    const titleEl = panelEl.querySelector('.floating-panel-title-text');
    
    if (!contentEl) return;
    
    // 更新 floatingPanels Map
    const panelData = floatingPanels.get(currentPanelId);
    if (panelData) {
        panelData.content = contentEl.innerHTML;
        panelData.position = {
            left: parseInt(panelEl.style.left) || 0,
            top: parseInt(panelEl.style.top) || 0,
            width: parseInt(panelEl.style.width) || 400,
            height: parseInt(panelEl.style.height) || 300
        };
        if (iconEl) panelData.icon = iconEl.textContent;
        if (titleEl) panelData.title = titleEl.textContent;
    }
}

// 兼容旧代码
function restoreFromBubble(panelId) {
    restoreFromMinimized(panelId);
}

function removeBubble(panelId) {
    closeFloatingPanel(panelId);
}

function removeBubbleAndRender(panelId) {
    closeFloatingPanel(panelId);
}

function startBubbleDrag(e, panelId) {}
function handleBubbleDrag(e) {}
function stopBubbleDrag(e) {}



// ==================== 悬浮追问小人 & 追问小窗功能 ====================

// 模块类型到显示名称的映射
const MODULE_DISPLAY_NAMES = {
    '思路': '智能审题',
    '框架': '代码框架',
    '伪代码': '伪代码',
    '核心语句': '代码补全'
};

// 每个模块的追问聊天记录 { moduleType: [{role:'user'|'ai', content:'...'}] }
let followupChatHistory = {};

// 显示悬浮追问小人
function showFloatingAvatar(moduleType) {
    const avatar = document.getElementById('floating-avatar');
    if (!avatar) return;
    followupChatCurrentModule = moduleType;
    avatar.classList.add('visible');

    // 同步小窗位置到浮动面板高度
    syncChatWindowPosition();
}

// 隐藏悬浮追问小人
function hideFloatingAvatar() {
    const avatar = document.getElementById('floating-avatar');
    if (avatar) avatar.classList.remove('visible');
    closeFollowupChat();
    followupChatCurrentModule = null;
}

// 同步追问小窗位置，使其与浮动面板纵向对齐
function syncChatWindowPosition() {
    const chatWindow = document.getElementById('followup-chat-window');
    if (!chatWindow) return;

    // 找到当前激活的浮动面板
    let activePanel = null;
    if (currentPanelId) {
        activePanel = document.getElementById(`floating-panel-${currentPanelId}`);
    }
    
    if (activePanel && activePanel.classList.contains('active')) {
        const rect = activePanel.getBoundingClientRect();
        chatWindow.style.top = rect.top + 'px';
        chatWindow.style.height = rect.height + 'px';
    } else {
        // 如果浮动面板不可见，使用屏幕中间区域
        const screenH = window.innerHeight;
        const chatH = Math.floor(screenH * 0.7);
        chatWindow.style.top = Math.floor((screenH - chatH) / 2) + 'px';
        chatWindow.style.height = chatH + 'px';
    }
}

// 打开追问小窗
function openFollowupChat() {
    if (!followupChatCurrentModule) return;

    const chatWindow = document.getElementById('followup-chat-window');
    const moduleNameEl = document.getElementById('followup-chat-module-name');
    const messagesEl = document.getElementById('followup-chat-messages');

    const displayName = MODULE_DISPLAY_NAMES[followupChatCurrentModule] || followupChatCurrentModule;
    moduleNameEl.textContent = displayName + ' · 追问';

    syncChatWindowPosition();

    // 渲染该模块的聊天历史
    renderFollowupChatHistory(followupChatCurrentModule);

    chatWindow.classList.add('active');

    // 聚焦输入框
    setTimeout(() => {
        const input = document.getElementById('followup-chat-input');
        if (input) input.focus();
    }, 100);
}

// 关闭追问小窗
function closeFollowupChat() {
    const chatWindow = document.getElementById('followup-chat-window');
    if (chatWindow) chatWindow.classList.remove('active');
}

// 最小化追问小窗（缩回小人）
function minimizeFollowupChat() {
    closeFollowupChat();
    // 小人保持显示，用户可以再次点击打开
}

// 追问小窗拖动相关变量
let isFollowupChatDragging = false;
let followupChatDragOffset = { x: 0, y: 0 };

// 初始化追问小窗拖动
function initFollowupChatDrag() {
    const chatWindow = document.getElementById('followup-chat-window');
    const header = document.getElementById('followup-chat-header');
    if (!chatWindow || !header) return;

    header.addEventListener('mousedown', function(e) {
        // 如果点击的是按钮，不触发拖动
        if (e.target.closest('.followup-chat-btn') || e.target.closest('.followup-chat-controls')) {
            return;
        }
        
        isFollowupChatDragging = true;
        const rect = chatWindow.getBoundingClientRect();
        followupChatDragOffset.x = e.clientX - rect.left;
        followupChatDragOffset.y = e.clientY - rect.top;
        
        document.body.style.userSelect = 'none';
        chatWindow.style.cursor = 'grabbing';
    });

    document.addEventListener('mousemove', function(e) {
        if (!isFollowupChatDragging) return;
        
        const chatWindow = document.getElementById('followup-chat-window');
        if (!chatWindow) return;
        
        let newLeft = e.clientX - followupChatDragOffset.x;
        let newTop = e.clientY - followupChatDragOffset.y;
        
        // 边界限制
        const windowWidth = window.innerWidth;
        const windowHeight = window.innerHeight;
        const chatWidth = chatWindow.offsetWidth;
        const chatHeight = chatWindow.offsetHeight;
        
        newLeft = Math.max(0, Math.min(newLeft, windowWidth - chatWidth));
        newTop = Math.max(0, Math.min(newTop, windowHeight - chatHeight));
        
        chatWindow.style.left = newLeft + 'px';
        chatWindow.style.top = newTop + 'px';
        chatWindow.style.right = 'auto'; // 取消right定位，使用left
    });

    document.addEventListener('mouseup', function() {
        if (isFollowupChatDragging) {
            isFollowupChatDragging = false;
            document.body.style.userSelect = '';
            const chatWindow = document.getElementById('followup-chat-window');
            if (chatWindow) chatWindow.style.cursor = '';
        }
    });
}

// 页面加载后初始化追问小窗拖动
document.addEventListener('DOMContentLoaded', function() {
    initFollowupChatDrag();
});

// 渲染追问聊天历史
function renderFollowupChatHistory(moduleType) {
    const messagesEl = document.getElementById('followup-chat-messages');
    if (!messagesEl) return;

    const history = followupChatHistory[moduleType] || [];

    if (history.length === 0) {
        const displayName = MODULE_DISPLAY_NAMES[moduleType] || moduleType;
        messagesEl.innerHTML = `
            <div class="followup-chat-empty">
                <span class="empty-icon">💬</span>
                对「${displayName}」有疑问？输入你的问题吧
            </div>
        `;
        return;
    }

    messagesEl.innerHTML = '';
    history.forEach(msg => {
        const msgDiv = document.createElement('div');
        msgDiv.className = 'followup-chat-msg ' + msg.role;
        if (msg.role === 'ai') {
            msgDiv.innerHTML = '<div class="markdown-body">' + renderMarkdown(msg.content) + '</div>';
        } else {
            msgDiv.textContent = msg.content;
        }
        messagesEl.appendChild(msgDiv);
    });

    // 滚动到底部
    messagesEl.scrollTop = messagesEl.scrollHeight;
}

// 发送追问消息
async function sendFollowupChat() {
    const input = document.getElementById('followup-chat-input');
    const sendBtn = document.getElementById('followup-chat-send-btn');
    const messagesEl = document.getElementById('followup-chat-messages');
    const question = input.value.trim();

    if (!question || !followupChatCurrentModule) return;

    // 初始化该模块的聊天记录
    if (!followupChatHistory[followupChatCurrentModule]) {
        followupChatHistory[followupChatCurrentModule] = [];
    }

    // 添加用户消息
    followupChatHistory[followupChatCurrentModule].push({ role: 'user', content: question });
    renderFollowupChatHistory(followupChatCurrentModule);

    // 清空输入框并禁用
    input.value = '';
    sendBtn.disabled = true;
    input.disabled = true;

    // 添加AI加载占位
    const aiMsgDiv = document.createElement('div');
    aiMsgDiv.className = 'followup-chat-msg ai';
    aiMsgDiv.innerHTML = '<div class="markdown-body"><p class="loading">AI正在思考...</p></div>';
    messagesEl.appendChild(aiMsgDiv);
    messagesEl.scrollTop = messagesEl.scrollHeight;

    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/follow_up_question`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
                type: followupChatCurrentModule,
                question: question
            })
        });

        if (!response.ok) throw new Error('追问失败');

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullText = '';

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            fullText += decoder.decode(value);
            aiMsgDiv.innerHTML = '<div class="markdown-body">' + renderMarkdown(fullText) + '</div>';
            highlightCode(aiMsgDiv);
            messagesEl.scrollTop = messagesEl.scrollHeight;
        }

        // 保存AI回复到历史
        followupChatHistory[followupChatCurrentModule].push({ role: 'ai', content: fullText });

    } catch (error) {
        console.error('追问失败:', error);
        aiMsgDiv.innerHTML = '<div class="markdown-body"><p style="color:#e74c3c;">追问失败，请重试</p></div>';
        // 移除失败的AI消息记录（用户消息保留）
    } finally {
        sendBtn.disabled = false;
        input.disabled = false;
        input.focus();
    }
}

// 当浮动面板关闭时隐藏悬浮小人
const _originalCloseFloatingPanel = closeFloatingPanel;
closeFloatingPanel = function(panelId) {
    _originalCloseFloatingPanel(panelId);
    hideFloatingAvatar();
};

// 当浮动面板最小化时隐藏悬浮小人
const _originalMinimizeFloatingPanel = minimizeFloatingPanel;
minimizeFloatingPanel = function(panelId) {
    _originalMinimizeFloatingPanel(panelId);
    hideFloatingAvatar();
};

// 当切换到题目时隐藏悬浮小人
const _originalShowContent = showContent;
// 注意：showContent已经在全局定义，我们通过在showContent内部处理

// 当生成新题目时，清空追问历史和所有面板
const _originalGenerateProblem = generateProblem;
generateProblem = async function() {
    followupChatHistory = {};
    hideFloatingAvatar();
    // 关闭所有浮动面板
    for (const panelId of floatingPanels.keys()) {
        const panelEl = document.getElementById(`floating-panel-${panelId}`);
        if (panelEl) panelEl.remove();
    }
    floatingPanels.clear();
    panelIdByType.clear();
    panelStreamBuffers.clear();
    renderBubbles();
    return _originalGenerateProblem();
};

// ==================== 自主出题功能 ====================

let isCustomProblemMode = false; // 是否处于自主出题模式

function startCustomProblem() {
    if (!confirm('现有所有已生成模块将全部清空，是否确认自主出题？')) return;

    isCustomProblemMode = true;

    // 清空所有浮动面板和状态（与切换难度时相同）
    for (const [panelId, controller] of activeAbortControllers) {
        try { controller.abort(); } catch(e) {}
    }
    activeAbortControllers.clear();

    const allPanelIds = Array.from(floatingPanels.keys());
    for (const panelId of allPanelIds) {
        const panelEl = document.getElementById(`floating-panel-${panelId}`);
        if (panelEl) panelEl.remove();
    }
    floatingPanels.clear();
    panelIdByType.clear();
    panelStreamBuffers.clear();
    panelContentReady.clear();
    currentPanelId = null;
    activePanelId = null;
    floatingPanelVisible = false;
    panelZIndexCounter = 1000;
    renderBubbles();

    closeFollowupChat();
    hideFloatingAvatar();
    followupChatHistory = {};
    currentGuidanceType = null;

    isModuleGenerating = false;
    currentGeneratingModule = null;
    isRightModuleGenerating = false;
    currentRightGeneratingType = null;
    unlockModuleButtons();

    pregenerateStarted = false;
    pregeneratedModules.clear();
    pregeneratingModule = null;
    analysisGenerated = false;
    frameworkGenerated = false;
    resetBackgroundCache();

    if (typeof cleanupMermaidErrors === 'function') cleanupMermaidErrors();

    const lang = document.getElementById('language-selector').value;
    setEditorCode(getDefaultCode(lang));
    if (typeof MonacoEditorManager !== 'undefined' && MonacoEditorManager.clearDiagnosisMarkers) {
        MonacoEditorManager.clearDiagnosisMarkers();
    }
    diagnosisHasErrors = true;
    codeIsCorrect = false;

    document.getElementById('right-content-display').innerHTML =
        '<p style="color: #888; text-align: center;">点击上方按钮获取提示或分析结果</p>';
    updateRightButtonsAfterSubmit();

    // 切换左侧到题目描述并显示编辑框
    setActiveLeftButton('题目');
    currentLeftType = '题目';
    problemContent = '';

    const display = document.getElementById('left-content-display');
    display.innerHTML = `
        <div style="padding: 10px;">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:14px;">
                <span style="font-size:20px;">✏️</span>
                <span style="font-size:16px;font-weight:600;color:#e65100;">自主出题</span>
                <span style="font-size:13px;color:#999;">粘贴或输入你的题目内容</span>
            </div>
            <textarea id="custom-problem-input" placeholder="在此粘贴或输入你的编程题目内容...&#10;&#10;建议包含：题目描述、输入格式、输出格式、样例输入输出等"
                style="width:100%;min-height:600px;padding:14px;border:2px solid #ff9800;border-radius:10px;font-size:14px;line-height:1.8;resize:vertical;font-family:inherit;"></textarea>
            <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:12px;">
                <button onclick="cancelCustomProblem()" style="padding:10px 22px;background:#f5f5f5;border:1px solid #ddd;border-radius:8px;font-size:14px;cursor:pointer;color:#666;">取消</button>
                <button onclick="confirmCustomProblem()" style="padding:10px 22px;background:linear-gradient(135deg,#ff9800,#f57c00);border:none;border-radius:8px;font-size:14px;font-weight:600;cursor:pointer;color:#fff;">确认出题</button>
            </div>
        </div>
    `;
}

function cancelCustomProblem() {
    isCustomProblemMode = false;
    const display = document.getElementById('left-content-display');
    if (problemContent) {
        display.innerHTML = renderMarkdown(problemContent);
        highlightCode(display);
    } else {
        generateProblem();
    }
}

async function confirmCustomProblem() {
    const input = document.getElementById('custom-problem-input');
    const text = input ? input.value.trim() : '';
    if (!text) {
        alert('请输入题目内容！');
        return;
    }

    const display = document.getElementById('left-content-display');
    display.innerHTML = '<p class="loading">正在设置自主题目...</p>';

    try {
        const response = await fetch(`${API_PREFIX}/xiaohang/set_custom_problem`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ problem_text: text })
        });

        const data = await response.json();
        if (!response.ok) {
            alert(data.error || '设置失败');
            display.innerHTML = '<p style="color:#e74c3c;">设置失败，请重试</p>';
            return;
        }

        // 设置成功
        problemContent = text;
        display.innerHTML = renderMarkdown(text);
        highlightCode(display);
        await refreshEvaluationModeFromSession();

        // 重置预生成状态和后台缓存，并启动后台自动预生成链
        pregenerateStarted = false;
        pregeneratedModules.clear();
        pregeneratingModule = null;
        analysisGenerated = false;
        frameworkGenerated = false;
        resetBackgroundCache();
        triggerBackgroundChain();

        alert('题目设置成功！你现在可以使用所有功能了。');
        isCustomProblemMode = false;

    } catch (error) {
        console.error('Error:', error);
        display.innerHTML = '<p style="color:#e74c3c;">网络错误，请重试</p>';
    }
}

// ==================== 练习历史（持久化） ====================

let practiceHistoryPage = 1;
let practiceHistoryTotalPages = 1;
let practiceHistoryTopicFilter = '';
let practiceHistoryStatusFilter = '';

function showPracticeHistory() {
    const existing = document.getElementById('practice-history-modal');
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id = 'practice-history-modal';
    modal.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.7);display:flex;justify-content:center;align-items:center;z-index:1000;';
    modal.innerHTML = `
        <div style="background:#fff;border-radius:12px;width:800px;max-width:92%;max-height:85vh;display:flex;flex-direction:column;box-shadow:0 20px 60px rgba(0,0,0,0.3);">
            <div style="padding:16px 20px;border-bottom:1px solid #eee;">
                <div style="display:flex;align-items:center;justify-content:space-between;">
                    <h3 style="margin:0;font-size:18px;color:#333;">📚 练习历史</h3>
                    <div style="display:flex;align-items:center;gap:8px;">
                        <select id="ph-topic-filter" onchange="filterPracticeHistory()" style="padding:4px 8px;border:1px solid #ddd;border-radius:4px;font-size:12px;">
                            <option value="">全部知识点</option>
                        </select>
                        <select id="ph-status-filter" onchange="filterPracticeHistory()" style="padding:4px 8px;border:1px solid #ddd;border-radius:4px;font-size:12px;">
                            <option value="">全部状态</option>
                            <option value="in_progress">进行中</option>
                            <option value="solved">已解决</option>
                            <option value="abandoned">已放弃</option>
                        </select>
                        <button onclick="showTopicStatsPanel()" style="padding:4px 12px;border:1px solid #4facfe;border-radius:4px;background:#f0f8ff;color:#2563EB;font-size:12px;cursor:pointer;">📊 统计</button>
                        <button onclick="closePracticeHistory()" style="background:none;border:none;color:#999;font-size:24px;cursor:pointer;line-height:1;">&times;</button>
                    </div>
                </div>
            </div>
            <div id="ph-content" style="flex:1;overflow-y:auto;padding:16px 20px;">
                <p style="text-align:center;color:#888;padding:40px;">加载中...</p>
            </div>
            <div id="ph-pagination" style="padding:12px 20px;border-top:1px solid #eee;display:flex;justify-content:center;align-items:center;gap:10px;"></div>
        </div>
    `;
    document.body.appendChild(modal);
    modal.addEventListener('click', function(e) { if (e.target === modal) closePracticeHistory(); });

    const topicSelect = document.getElementById('ph-topic-filter');
    KNOWLEDGE_POINTS.forEach(function(kp) {
        const opt = document.createElement('option');
        opt.value = kp; opt.textContent = kp;
        topicSelect.appendChild(opt);
    });

    practiceHistoryPage = 1;
    loadPracticeHistory();
}

function closePracticeHistory() {
    const modal = document.getElementById('practice-history-modal');
    if (modal) modal.remove();
}

function togglePracticeSubmission(elementId) {
    const el = document.getElementById(elementId);
    if (el) {
        el.style.display = el.style.display === 'none' ? 'block' : 'none';
        if (el.style.display === 'block') highlightCode(el);
    }
}

function filterPracticeHistory() {
    practiceHistoryTopicFilter = document.getElementById('ph-topic-filter').value;
    practiceHistoryStatusFilter = document.getElementById('ph-status-filter').value;
    practiceHistoryPage = 1;
    loadPracticeHistory();
}

async function loadPracticeHistory() {
    const content = document.getElementById('ph-content');
    if (!content) return;
    content.innerHTML = '<p style="text-align:center;color:#888;padding:40px;">加载中...</p>';

    try {
        let url = `${API_PREFIX}/xiaohang/practice_history?page=${practiceHistoryPage}&per_page=10`;
        if (practiceHistoryTopicFilter) url += '&topic=' + encodeURIComponent(practiceHistoryTopicFilter);
        if (practiceHistoryStatusFilter) url += '&status=' + encodeURIComponent(practiceHistoryStatusFilter);

        const resp = await fetch(url, { credentials: 'include' });
        const data = await resp.json();
        practiceHistoryTotalPages = data.pages || 1;

        if (!data.problems || data.problems.length === 0) {
            content.innerHTML = '<div style="text-align:center;padding:60px 20px;color:#999;"><div style="font-size:48px;margin-bottom:16px;">📝</div><p style="font-size:16px;margin-bottom:8px;">暂无练习记录</p><p style="font-size:13px;">选择知识点开始练习后，记录会自动保存在这里</p></div>';
            document.getElementById('ph-pagination').innerHTML = '';
            return;
        }

        let html = '';
        data.problems.forEach(function(p) {
            const statusMap = { 'in_progress': { icon: '🔄', text: '进行中', color: '#f39c12' }, 'solved': { icon: '✅', text: '已解决', color: '#27ae60' }, 'abandoned': { icon: '⏹', text: '已放弃', color: '#999' } };
            const st = statusMap[p.status] || statusMap['in_progress'];
            const diffColors = { '简单': '#27ae60', '中等': '#f39c12', '困难': '#e74c3c', '自主出题': '#9b59b6' };
            const diffColor = diffColors[p.difficulty] || '#888';
            const summary = escapeHtmlForHistory(p.problem_summary || '');
            const timeStr = p.updated_at ? new Date(p.updated_at).toLocaleString('zh-CN') : '';
            const accuracy = p.attempt_count > 0 ? (p.accuracy + '%') : '-';

            html += `<div style="border:1px solid #eee;border-radius:10px;margin-bottom:10px;overflow:hidden;transition:box-shadow 0.2s;" onmouseover="this.style.boxShadow='0 4px 12px rgba(0,0,0,0.08)'" onmouseout="this.style.boxShadow='none'">`;
            html += `<div style="padding:12px 16px;display:flex;align-items:center;justify-content:space-between;">`;
            html += `<div style="flex:1;min-width:0;">`;
            html += `<div style="display:flex;align-items:center;gap:6px;margin-bottom:4px;flex-wrap:wrap;">`;
            html += `<span style="font-size:14px;">${st.icon}</span>`;
            html += `<span style="color:${st.color};font-weight:600;font-size:12px;">${st.text}</span>`;
            html += `<span style="background:${diffColor};color:#fff;padding:1px 7px;border-radius:4px;font-size:11px;">${p.difficulty || ''}</span>`;
            html += `<span style="background:#f0f0f0;color:#666;padding:1px 7px;border-radius:4px;font-size:11px;">${p.topic || ''}</span>`;
            html += `<span style="background:#e8f4ff;color:#2563EB;padding:1px 7px;border-radius:4px;font-size:11px;">${p.language || 'C'}</span>`;
            html += `<span style="color:#aaa;font-size:11px;margin-left:4px;">提交${p.attempt_count}次 · 正确率${accuracy}</span>`;
            html += `</div>`;
            html += `<div style="color:#555;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${summary}</div>`;
            html += `</div>`;
            html += `<div style="display:flex;align-items:center;gap:8px;margin-left:12px;flex-shrink:0;">`;
            html += `<span style="color:#bbb;font-size:11px;white-space:nowrap;">${timeStr}</span>`;
            html += `<button onclick="viewProblemDetail(${p.id})" style="padding:4px 10px;border:1px solid #ddd;border-radius:4px;background:#fff;cursor:pointer;font-size:11px;white-space:nowrap;">详情</button>`;
            if (p.status === 'in_progress') {
                html += `<button onclick="resumePracticeProblem(${p.id})" style="padding:4px 10px;border:1px solid #4facfe;border-radius:4px;background:#f0f8ff;color:#2563EB;cursor:pointer;font-size:11px;font-weight:600;white-space:nowrap;">继续</button>`;
            } else if (p.status === 'solved') {
                html += `<button onclick="resumePracticeProblem(${p.id})" style="padding:4px 10px;border:1px solid #27ae60;border-radius:4px;background:#f0fff0;color:#27ae60;cursor:pointer;font-size:11px;white-space:nowrap;">再做</button>`;
            }
            html += `</div></div></div>`;
        });

        content.innerHTML = html;
        renderPracticePagination(data.page, data.pages, data.total);
    } catch (err) {
        console.error('加载练习历史失败:', err);
        content.innerHTML = '<p style="text-align:center;color:#e74c3c;padding:40px;">加载失败，请重试</p>';
    }
}

function renderPracticePagination(current, total, totalRecords) {
    const container = document.getElementById('ph-pagination');
    if (!container) return;
    if (total <= 1) {
        container.innerHTML = '<span style="color:#999;font-size:12px;">共 ' + totalRecords + ' 道题目</span>';
        return;
    }
    let html = '<span style="color:#999;font-size:12px;margin-right:10px;">共 ' + totalRecords + ' 道</span>';
    if (current > 1) html += '<button onclick="goPracticePage(' + (current - 1) + ')" style="padding:4px 10px;border:1px solid #ddd;border-radius:4px;background:#fff;cursor:pointer;font-size:12px;">上一页</button>';
    html += '<span style="font-size:13px;color:#555;margin:0 8px;">' + current + ' / ' + total + '</span>';
    if (current < total) html += '<button onclick="goPracticePage(' + (current + 1) + ')" style="padding:4px 10px;border:1px solid #ddd;border-radius:4px;background:#fff;cursor:pointer;font-size:12px;">下一页</button>';
    container.innerHTML = html;
}

function goPracticePage(page) {
    if (page < 1 || page > practiceHistoryTotalPages) return;
    practiceHistoryPage = page;
    loadPracticeHistory();
}

async function viewProblemDetail(problemId) {
    try {
        const resp = await fetch(`${API_PREFIX}/xiaohang/problem_detail/${problemId}`, { credentials: 'include' });
        if (!resp.ok) { alert('获取详情失败'); return; }
        const data = await resp.json();

        const content = document.getElementById('ph-content');
        if (!content) return;

        const statusMap = { 'in_progress': '🔄 进行中', 'solved': '✅ 已解决', 'abandoned': '⏹ 已放弃' };
        const problemHtml = renderMarkdown(data.problem_text || '');
        let subsHtml = '';
        if (data.submissions && data.submissions.length > 0) {
            data.submissions.forEach(function(s) {
                const icon = s.is_correct ? '✅' : '❌';
                const codeEscaped = escapeHtmlForHistory(s.submitted_code || '');
                const diagHtml = renderMarkdown(s.diagnosis_result || '');
                const t = s.created_at ? new Date(s.created_at).toLocaleString('zh-CN') : '';
                subsHtml += `<div style="border:1px solid #eee;border-radius:8px;margin-bottom:8px;overflow:hidden;">`;
                subsHtml += `<div style="padding:10px 14px;background:#fafafa;display:flex;align-items:center;justify-content:space-between;cursor:pointer;" onclick="togglePracticeSubmission('ph-sub-${s.id}')">`;
                subsHtml += `<span>${icon} 第${s.attempt_number}次提交</span><span style="color:#aaa;font-size:12px;">${t}</span>`;
                subsHtml += `</div>`;
                subsHtml += `<div id="ph-sub-${s.id}" style="display:none;padding:12px 14px;border-top:1px solid #f0f0f0;">`;
                subsHtml += `<div style="margin-bottom:8px;font-weight:600;font-size:12px;color:#555;">💻 提交代码</div>`;
                subsHtml += `<pre style="background:#1e1e1e;color:#d4d4d4;padding:10px;border-radius:6px;font-size:12px;overflow-x:auto;max-height:200px;overflow-y:auto;margin:0 0 8px;"><code>${codeEscaped}</code></pre>`;
                subsHtml += `<div style="font-weight:600;font-size:12px;color:#555;margin-bottom:4px;">📊 判定结果</div>`;
                subsHtml += `<div class="markdown-body" style="font-size:12px;">${diagHtml}</div>`;
                subsHtml += `</div></div>`;
            });
        } else {
            subsHtml = '<p style="color:#999;text-align:center;padding:20px;">暂无提交记录</p>';
        }

        content.innerHTML = `
            <div style="margin-bottom:12px;">
                <button onclick="loadPracticeHistory()" style="padding:4px 12px;border:1px solid #ddd;border-radius:4px;background:#fff;cursor:pointer;font-size:12px;">← 返回列表</button>
                <span style="margin-left:12px;font-size:13px;color:#555;">${statusMap[data.status] || data.status} · 提交${data.attempt_count}次 · 正确${data.correct_count}次</span>
            </div>
            <div style="margin-bottom:16px;">
                <div style="font-weight:600;margin-bottom:6px;font-size:14px;color:#333;">📄 题目内容</div>
                <div class="markdown-body" style="background:#fafafa;padding:12px;border-radius:8px;border:1px solid #eee;font-size:13px;max-height:250px;overflow-y:auto;">${problemHtml}</div>
            </div>
            <div>
                <div style="font-weight:600;margin-bottom:6px;font-size:14px;color:#333;">📝 提交记录 (${data.submissions ? data.submissions.length : 0}次)</div>
                ${subsHtml}
            </div>
        `;
        highlightCode(content);
    } catch (err) {
        console.error('查看详情失败:', err);
        alert('获取详情失败，请重试');
    }
}

async function resumePracticeProblem(problemId) {
    try {
        const resp = await fetch(`${API_PREFIX}/xiaohang/resume_problem/${problemId}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include'
        });
        if (!resp.ok) { alert('恢复题目失败'); return; }
        const data = await resp.json();

        // 关闭历史弹窗
        closePracticeHistory();

        // === 1. 退出作业模式，与 selectKnowledge 一致 ===
        homeworkMode = false;
        currentHomeworkId = '';
        currentHomeworkProblemIdx = 0;
        homeworkHasPregenModules = false;

        // === 2. 更新全局会话状态 ===
        sessionId = data.session_id;
        selectedTopic = data.topics[0] || '';
        currentDifficulty = data.difficulty;
        updateEvaluationModeControl({
            evaluation_mode: data.evaluation_mode || 'ai',
            has_test_cases: !!data.has_test_cases,
            test_case_count: data.test_case_count || 0
        });

        // === 3. 进入练习页面，与 enterPracticePage 一致 ===
        document.getElementById('selection-page').classList.add('hidden');
        document.getElementById('practice-page').classList.add('active');
        restoreKnowledgeDifficultySelector();
        initMonacoEditor();

        // === 4. 重置所有状态，与 generateProblem 开头一致 ===
        // 清除诊断标记
        if (typeof MonacoEditorManager !== 'undefined' && MonacoEditorManager.clearDiagnosisMarkers) {
            MonacoEditorManager.clearDiagnosisMarkers();
        }
        diagnosisHasErrors = true;
        codeIsCorrect = false;
        updateRightButtonsAfterSubmit();

        // 重置左侧按钮
        setActiveLeftButton('题目');
        currentLeftType = '题目';

        // 重置预生成状态
        pregenerateStarted = false;
        pregeneratedModules.clear();
        pregeneratingModule = null;
        analysisGenerated = false;
        frameworkGenerated = false;
        resetBackgroundCache();

        // 重置右侧模块锁定
        isRightModuleGenerating = false;
        currentRightGeneratingType = null;

        // === 5. 显示题目内容 ===
        const display = document.getElementById('left-content-display');
        problemContent = data.problem_text;
        display.innerHTML = renderMarkdown(data.problem_text);
        highlightCode(display);

        // === 6. 恢复上次代码到编辑器 ===
        if (data.last_code) {
            setTimeout(() => {
                if (typeof MonacoEditorManager !== 'undefined' && MonacoEditorManager.setCode) {
                    MonacoEditorManager.setCode(data.last_code);
                } else {
                    setEditorCode(data.last_code);
                }
            }, 500);
        }

        // === 7. 启动后台自动预生成链 / 直接标记已有模块就绪 ===
        if (data.has_modules && data.available_modules && data.available_modules.length > 0) {
            // 本地题库有预生成的四大模块，直接标记为已完成，不重新调用大模型
            console.log('[恢复题目] 检测到预生成模块:', data.available_modules);
            const mods = data.available_modules;
            if (mods.includes('思路')) {
                analysisGenerated = true;
                bgAnalysisStarted = true;
                bgAnalysisCompleted = true;
                bgAnalysisText = '[pregenerated]';
                updateModuleButtonStatus('思路', 'ready');
            }
            if (mods.includes('框架')) {
                frameworkGenerated = true;
                pregeneratedModules.add('框架');
                updateModuleButtonStatus('框架', 'ready');
            }
            if (mods.includes('伪代码')) {
                pregeneratedModules.add('伪代码');
                updateModuleButtonStatus('伪代码', 'ready');
            }
            if (mods.includes('核心语句')) {
                bgCoreStarted = true;
                bgCoreCompleted = true;
                bgCoreText = '[pregenerated]';
                pregeneratedModules.add('核心语句');
                updateModuleButtonStatus('核心语句', 'ready');
            }
            pregenerateStarted = true;
            // 标准答案已在Redis中，后台生成答案也标记完成
            bgAnswerStarted = true;
            bgAnswerCompleted = true;
            bgAnswerText = '[pregenerated]';
        } else {
            // 无预缓存模块，走正常后台自动预生成链
            triggerBackgroundChain();
        }

    } catch (err) {
        console.error('恢复题目失败:', err);
        alert('网络错误，请重试');
    }
}

async function showTopicStatsPanel() {
    const content = document.getElementById('ph-content');
    if (!content) return;
    content.innerHTML = '<p style="text-align:center;color:#888;padding:40px;">加载统计...</p>';

    try {
        const resp = await fetch(`${API_PREFIX}/xiaohang/topic_stats`, { credentials: 'include' });
        const data = await resp.json();
        const stats = data.stats || [];

        if (stats.length === 0) {
            content.innerHTML = '<div style="text-align:center;padding:60px;color:#999;"><div style="font-size:48px;margin-bottom:16px;">📊</div><p>暂无练习数据</p></div>';
            return;
        }

        let html = '<div style="margin-bottom:12px;"><button onclick="loadPracticeHistory()" style="padding:4px 12px;border:1px solid #ddd;border-radius:4px;background:#fff;cursor:pointer;font-size:12px;">← 返回列表</button></div>';
        html += '<table style="width:100%;border-collapse:collapse;font-size:13px;">';
        html += '<thead><tr style="background:#f8f9fa;"><th style="padding:10px 12px;text-align:left;border-bottom:2px solid #eee;">知识点</th><th style="padding:10px 8px;text-align:center;border-bottom:2px solid #eee;">题目数</th><th style="padding:10px 8px;text-align:center;border-bottom:2px solid #eee;">已解决</th><th style="padding:10px 8px;text-align:center;border-bottom:2px solid #eee;">提交次数</th><th style="padding:10px 8px;text-align:center;border-bottom:2px solid #eee;">正确率</th><th style="padding:10px 8px;text-align:center;border-bottom:2px solid #eee;">最近练习</th></tr></thead>';
        html += '<tbody>';
        stats.forEach(function(s) {
            const accColor = s.accuracy >= 80 ? '#27ae60' : s.accuracy >= 50 ? '#f39c12' : '#e74c3c';
            const lastTime = s.last_practice ? new Date(s.last_practice).toLocaleDateString('zh-CN') : '-';
            html += `<tr style="border-bottom:1px solid #f0f0f0;">`;
            html += `<td style="padding:10px 12px;font-weight:500;">${s.topic}</td>`;
            html += `<td style="padding:10px 8px;text-align:center;">${s.total_problems}</td>`;
            html += `<td style="padding:10px 8px;text-align:center;color:#27ae60;">${s.solved_count}</td>`;
            html += `<td style="padding:10px 8px;text-align:center;">${s.total_attempts}</td>`;
            html += `<td style="padding:10px 8px;text-align:center;color:${accColor};font-weight:600;">${s.accuracy}%</td>`;
            html += `<td style="padding:10px 8px;text-align:center;color:#999;">${lastTime}</td>`;
            html += `</tr>`;
        });
        html += '</tbody></table>';
        content.innerHTML = html;
    } catch (err) {
        console.error('加载统计失败:', err);
        content.innerHTML = '<p style="text-align:center;color:#e74c3c;padding:40px;">加载失败</p>';
    }
}

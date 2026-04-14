// 核心逻辑：拦截并注入搜索框
function injectSearchPanel() {
    if (document.getElementById('cc98-thread-search-panel')) return;

    const panel = document.createElement('div');
    panel.id = 'cc98-thread-search-panel';
    panel.innerHTML = `
        <div id="cc98-search-header">
            <span class="cc98-header-title">🔍 楼内搜索</span>
            <span id="cc98-minimize-btn" title="最小化/还原">—</span>
        </div>
        <div id="cc98-search-body">
            <input type="text" id="cc98-search-input" placeholder="输入你想搜索的内容..." />
            <div style="display: flex; gap: 8px;">
                <input type="number" id="cc98-search-start" min="1" placeholder="起(默认1楼)" />
                <span style="line-height: 28px; color: #666;">-</span>
                <input type="number" id="cc98-search-end" min="1" placeholder="止(默认1000楼)" />
            </div>
            <button id="cc98-search-btn">开始搜索</button>
            <div id="cc98-search-results"></div>
        </div>
    `;
    document.body.appendChild(panel);

    // ============= 新增优化：回车搜索与清空 =============
    const searchInput = document.getElementById('cc98-search-input');
    const searchBtn = document.getElementById('cc98-search-btn');

    searchBtn.addEventListener('click', performSearch);
    
    // 监听回车键
    searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            performSearch();
        }
    });

    // ============= 拖拽功能实现 =============
    const header = document.getElementById('cc98-search-header');
    const minimizeBtn = document.getElementById('cc98-minimize-btn');
    let isDragging = false;
    let dragStartX, dragStartY, initialLeft, initialTop;
    
    // 最小化/还原功能
    minimizeBtn.addEventListener('click', (e) => {
        panel.classList.toggle('cc98-minimized');
    });

    header.addEventListener('mousedown', (e) => {
        // 如果点的是最小化按钮，不触发拖拽
        if (e.target === minimizeBtn) return;
        
        isDragging = true;
        const rect = panel.getBoundingClientRect();
        
        // 当开始拖动时，为了防止定位跳动，把 flex 的 right/bottom 定位转成绝对的 left/top 像素
        panel.style.left = rect.left + 'px';
        panel.style.top = rect.top + 'px';
        panel.style.bottom = 'auto';
        panel.style.right = 'auto';

        dragStartX = e.clientX;
        dragStartY = e.clientY;
        initialLeft = rect.left;
        initialTop = rect.top;

        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
    });

    function onMouseMove(e) {
        if (!isDragging) return;
        // 计算偏移量并实时更新位置
        panel.style.left = (initialLeft + e.clientX - dragStartX) + 'px';
        panel.style.top = (initialTop + e.clientY - dragStartY) + 'px';
    }

    function onMouseUp() {
        isDragging = false;
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
    }
    // ========================================
}

// 检查当前是否在帖子页面（兼容普通路由和 Hash 路由，并处理 SPA 刷新时的节点丢失）
function checkAndInject() {
    const path = window.location.pathname + window.location.hash;
    const match = path.match(/\/topic\/(\d+)/);
    
    const panel = document.getElementById('cc98-thread-search-panel');

    if (match) {
        // 如果当前没有面板，则进行挂载注入
        if (!panel || !document.body.contains(panel)) {
            injectSearchPanel();
        }
    } else {
        // 不在帖子页面则移除
        if (panel) panel.remove();
    }
}

// === 终极方案：网络拦截器 ===
// 因为前端存储结构变幻莫测，我们通过引入外部脚本文件来注入页面，以绕过内联 CSP 限制
const injectScript = document.createElement('script');
injectScript.src = chrome.runtime.getURL('inject.js');
injectScript.onload = function() {
    this.remove();
};
(document.head || document.documentElement).appendChild(injectScript);

let activeToken = "";
window.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'CC98_HIJACKED_TOKEN') {
        activeToken = event.data.token;
        console.log("CC98楼内搜索 - 成功从网络请求中拦截到 Token!");
    }
});

// 获取 CC98 Token
function getAuthToken() {
    if (activeToken) {
        return activeToken;
    }
    
    // 如果还没拦截到，尝试一些常见的备用解析路线
    try {
        let token = localStorage.getItem('access_token') || localStorage.getItem('token');
        if (!token) {
            const userInfo = JSON.parse(localStorage.getItem('userInfo') || '{}');
            token = userInfo.token || userInfo.access_token;
        }
        if (!token) {
            // CC98 可能用了 redux-persist
            const persistRoot = JSON.parse(localStorage.getItem('persist:root') || '{}');
            if (persistRoot && persistRoot.userInfo) {
                const ui = JSON.parse(persistRoot.userInfo);
                token = ui.token || ui.access_token;
            }
        }
        if (token && typeof token === 'string') {
            return token.replace(/^"|"$/g, '').replace('Bearer ', '');
        }
    } catch (e) {}
    
    return '';
}

// 执行搜索核心逻辑
async function performSearch() {
    const keyword = document.getElementById('cc98-search-input').value.trim();
    const startInput = document.getElementById('cc98-search-start').value.trim();
    const endInput = document.getElementById('cc98-search-end').value.trim();
    const resultsDiv = document.getElementById('cc98-search-results');
    
    if (!keyword) return;

    let startFloor = startInput ? parseInt(startInput, 10) : 1;
    let endFloor = endInput ? parseInt(endInput, 10) : 1000;
    if (isNaN(startFloor) || startFloor < 1) startFloor = 1;
    if (isNaN(endFloor) || endFloor < startFloor) endFloor = Math.max(startFloor, 1000);

    const path = window.location.pathname + window.location.hash;
    const match = path.match(/\/topic\/(\d+)/);
    if (!match) return;
    const topicId = match[1];

    resultsDiv.innerHTML = '正在加载数据，请稍候...';

    try {
        const token = getAuthToken();
        const headers = { 
            'Accept': 'application/json',
            'Content-Type': 'application/json'
        };
        if (token) {
            headers['Authorization'] = 'Bearer ' + token;
        }

        let allPosts = [];
        let from = startFloor - 1; // 转换为 API 的 0-based 索引
        let fetchedCount = 0;
        let reachedEnd = false;

        // 分页循环拉取帖子，直到获取完毕或达到限制
        while (!reachedEnd) {
            let remain = endFloor - startFloor + 1 - fetchedCount;
            let currentSize = Math.min(20, remain); // 单次最多取 20 楼
            
            if (currentSize <= 0) break;

            resultsDiv.innerHTML = `正在抓取数据 (目标 ${startFloor}-${endFloor} 楼，已抓至 ${from} 楼)...`;
            
            // 加入 credentials: 'include' 确保有些基于 Cookie 或其它手段的鉴权也能带上
            const response = await fetch(`https://api.cc98.org/topic/${topicId}/post?from=${from}&size=${currentSize}`, { 
                method: 'GET',
                headers: headers,
                credentials: 'omit' // CC98 的 API 大多是纯 Token 跨域，不带 Cookie。也可以改 'include' 测试
            });
            
            if (!response.ok) {
                resultsDiv.innerHTML = `<div style="color:red">请求异常：HTTP ${response.status} (from=${from})。请检查网络或是否需要登录。</div>`;
                return;
            }
            
            const posts = await response.json();
            const postList = Array.isArray(posts) ? posts : (posts.data || posts.posts || []);
            
            allPosts = allPosts.concat(postList);
            fetchedCount += postList.length;
            
            // 如果获取到的数量小于请求的 size，说明已经到最后一页了
            if (postList.length < currentSize) {
                reachedEnd = true;
            } else {
                from += currentSize;
            }
            
            // 只要已经抓够我们指定的楼层跨度，或者防死循环触发（50000 即 2500 页），就结束
            if (fetchedCount >= (endFloor - startFloor + 1) || from >= 50000) {
                reachedEnd = true;
            }
            
            // [新增] 请求限流保护：每次请求后停顿 300 毫秒
            if (!reachedEnd) {
                await new Promise(resolve => setTimeout(resolve, 300));
            }
        }
        
        // 双重保险：不仅按关键字过滤，再用楼层严格过滤一下（因为 API 的 from 索引不能100%等同于楼层号码，比如中间有删帖的情况）
        const matches = allPosts.filter(post => 
            post && post.content && 
            post.floor >= startFloor && post.floor <= endFloor && 
            post.content.includes(keyword)
        );

        if (matches.length === 0) {
            resultsDiv.innerHTML = '<div style="color:#999">未找到匹配的内容</div>';
            return;
        }

        // 智能摘要与高亮辅助函数
        function getHighlightedSnippet(content, kwd) {
            // 1. 先安全剔除 HTML 标签和换行，提取纯文本
            let text = content.replace(/<[^>]+>/g, '').replace(/\n/g, ' ');
            // 2. 找到关键字的位置（忽略大小写）
            let idx = text.toLowerCase().indexOf(kwd.toLowerCase());
            if (idx === -1) return text.substring(0, 50) + '...'; // 保底截取
            
            // 3. 截取关键字前后各几十个字符作为摘要上下文
            let start = Math.max(0, idx - 15);
            let end = Math.min(text.length, idx + kwd.length + 35);
            let snippet = text.substring(start, end);
            
            // 4. 补充省略号
            if (start > 0) snippet = '...' + snippet;
            if (end < text.length) snippet = snippet + '...';
            
            // 5. 正则匹配并进行醒目高亮处理（防正则注入）
            let escapeKwd = kwd.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            return snippet.replace(new RegExp(`(${escapeKwd})`, 'gi'), '<span style="color:#ff4d4f; font-weight:bold; background:#fff3f3; padding:0 2px; border-radius:2px;">$1</span>');
        }

        resultsDiv.innerHTML = matches.map(post => `
            <div class="cc98-result-item">
                <a class="cc98-result-link" href="/topic/${topicId}/${Math.ceil(post.floor / 10)}#${(post.floor - 1) % 10 + 1}" target="_blank">
                    第 ${post.floor} 楼 (${post.userName || '匿名'})
                </a>
                <div class="cc98-result-content">${getHighlightedSnippet(post.content, keyword)}</div>
            </div>
        `).join('');

    } catch (error) {
        resultsDiv.innerHTML = `<div style="color:red">出错了：${error.message}，请尝试重新登录或者刷新页面</div>`;
        console.error("CC98 搜索插件报错:", error);
    }
}

// 因为 CC98 是 SPA（单页应用），URL 变化时不会全页刷新，所以需要监听路由变化
let lastUrl = location.href; 
new MutationObserver(() => {
    const url = location.href;
    if (url !== lastUrl) {
        lastUrl = url;
        checkAndInject();
    }
}).observe(document, { subtree: true, childList: true });

// 初始化
checkAndInject();
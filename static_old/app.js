/* ── DeepAgent 前端逻辑 ─────────────────────────────────── */
(() => {
    "use strict";

    // ── 配置 Mermaid ─────────────────────────────────
    if (typeof mermaid !== "undefined") {
        mermaid.initialize({ startOnLoad: false, theme: "dark", securityLevel: "loose" });
    }
    let mermaidCounter = 0;

    // ── 配置 marked ─────────────────────────────────────
    marked.setOptions({
        highlight: (code, lang) => {
            if (lang && hljs.getLanguage(lang)) {
                return hljs.highlight(code, { language: lang }).value;
            }
            return hljs.highlightAuto(code).value;
        },
        breaks: true,
    });

    // ── DOM ─────────────────────────────────────────────
    const $messages  = document.getElementById("messages");
    const $input     = document.getElementById("input");
    const $sendBtn   = document.getElementById("send-btn");
    const $clearBtn  = document.getElementById("clear-btn");
    const $modelSel  = document.getElementById("model-select");
    const $statusDot = document.getElementById("status-dot");
    const $chatBox   = document.getElementById("chat-container");

    let ws = null;
    let busy = false;

    // ── 工具函数 ────────────────────────────────────────
    function esc(s) {
        const d = document.createElement("div");
        d.textContent = s;
        return d.innerHTML;
    }

    function scrollBottom() {
        requestAnimationFrame(() => { $chatBox.scrollTop = $chatBox.scrollHeight; });
    }

    function setStatus(s) {
        $statusDot.className = `dot dot-${s}`;
        $statusDot.title = { idle: "空闲", busy: "处理中…", error: "连接断开" }[s] || "";
    }

    function setBusy(b) {
        busy = b;
        $sendBtn.disabled = b;
        $input.disabled = b;
        if (!b) $input.focus();
    }

    // ── DOM 创建辅助 ────────────────────────────────────

    function addMessageDOM(role, text) {
        const el = document.createElement("div");
        el.className = `msg msg-${role}`;
        if (role === "assistant") {
            el.innerHTML = `<div class="msg-flow"></div>`;
        } else {
            el.textContent = text;
        }
        $messages.appendChild(el);
        scrollBottom();
        return el;
    }

    function getFlow(el) { return el.querySelector(".msg-flow"); }

    function renderSegment(segEl, raw) {
        segEl.innerHTML = marked.parse(raw);
        segEl.querySelectorAll("pre code").forEach(block => hljs.highlightElement(block));
    }

    function ensureThinkingBlock(assistantEl) {
        let tb = assistantEl.querySelector(".thinking-block");
        if (!tb) {
            tb = document.createElement("div");
            tb.className = "thinking-block";
            tb.innerHTML =
                `<div class="thinking-header"><span class="arrow">&#9660;</span> 思考过程</div>` +
                `<div class="thinking-text"></div>`;
            tb.querySelector(".thinking-header").addEventListener("click", () => {
                tb.classList.toggle("collapsed");
            });
            assistantEl.insertBefore(tb, assistantEl.querySelector(".msg-flow"));
        }
        return tb;
    }

    function ensureMemoryBlock(assistantEl) {
        let mb = assistantEl.querySelector(".memory-block");
        if (!mb) {
            mb = document.createElement("div");
            mb.className = "memory-block";
            mb.innerHTML =
                `<div class="memory-header"><span class="arrow">&#9660;</span> 🧠 记忆查询</div>` +
                `<div class="memory-content"></div>`;
            mb.querySelector(".memory-header").addEventListener("click", () => {
                mb.classList.toggle("collapsed");
            });
            assistantEl.insertBefore(mb, assistantEl.querySelector(".msg-flow"));
        }
        return mb;
    }

    /** 从 tool record 创建内联工具块 */
    function createToolInline(tool, isDone) {
        const el = document.createElement("div");
        el.className = "tool-inline" + (isDone ? " done" : "");
        el.dataset.tool = tool.name || tool;
        const header = document.createElement("div");
        header.className = "tool-inline-header";
        const name = esc(tool.name || tool);
        if (isDone) {
            header.innerHTML = `<span>✓</span> <strong>${name}</strong> 完成 <span class="tool-inline-toggle">▸</span>`;
        } else {
            header.innerHTML = `<span class="tool-spinner"></span> <strong>${name}</strong> 执行中… <span class="tool-inline-toggle">▸</span>`;
        }
        const body = document.createElement("div");
        body.className = "tool-inline-body";
        if (tool.input) {
            const inp = document.createElement("div");
            inp.textContent = tool.input;
            body.appendChild(inp);
        }
        if (tool.output) {
            const out = document.createElement("div");
            out.className = "tool-inline-output";
            out.textContent = (typeof tool.output === "string" ? tool.output : String(tool.output)).slice(0, 500);
            body.appendChild(out);
        }
        header.onclick = () => el.classList.toggle("expanded");
        el.appendChild(header);
        el.appendChild(body);
        return el;
    }

    /** 创建记忆操作内联块 */
    function createMemoryInline(tool, isDone) {
        const el = document.createElement("div");
        el.className = "memory-inline" + (isDone ? " done" : "");
        el.dataset.tool = tool.name || tool;
        const header = document.createElement("div");
        header.className = "memory-inline-header";
        const name = tool.name || tool;
        const label = name === "search_memory" ? "🧠 回忆" :
                      name === "save_memory" ? "🧠 存储" :
                      name === "delete_memory" ? "🧠 删除" : `🧠 ${name}`;
        if (isDone) {
            header.innerHTML = `<span>✓</span> <strong>${esc(label)}</strong> <span class="memory-inline-toggle">▸</span>`;
        } else {
            header.innerHTML = `<span class="memory-spinner"></span> <strong>${esc(label)}</strong> 执行中… <span class="memory-inline-toggle">▸</span>`;
        }
        const body = document.createElement("div");
        body.className = "memory-inline-body";
        if (tool.input) {
            const inp = document.createElement("div");
            inp.textContent = tool.input;
            body.appendChild(inp);
        }
        if (tool.output) {
            const out = document.createElement("div");
            out.className = "memory-inline-output";
            out.textContent = (typeof tool.output === "string" ? tool.output : String(tool.output)).slice(0, 500);
            body.appendChild(out);
        }
        header.onclick = () => el.classList.toggle("expanded");
        el.appendChild(header);
        el.appendChild(body);
        return el;
    }

    /** 创建子代理调用内联块 */
    function createSubagentInline(tool, isDone) {
        const el = document.createElement("div");
        el.className = "subagent-inline" + (isDone ? " done" : "");
        el.dataset.tool = tool.name || "task";
        const header = document.createElement("div");
        header.className = "subagent-inline-header";
        // 从 input 中提取子代理类型和任务描述
        let agentType = "子代理";
        let taskDesc = "";
        if (tool.input) {
            try {
                const inp = typeof tool.input === "string" ? JSON.parse(tool.input) : tool.input;
                agentType = inp.subagent_type || inp.description || "子代理";
                taskDesc = inp.description || inp.prompt || "";
            } catch { taskDesc = String(tool.input).slice(0, 50); }
        }
        if (isDone) {
            header.innerHTML = `<span>✓</span> <strong>🤖 ${esc(agentType)}</strong> <span class="subagent-inline-toggle">▸</span>`;
        } else {
            header.innerHTML = `<span class="subagent-spinner"></span> <strong>🤖 ${esc(agentType)}</strong> 执行中… <span class="subagent-inline-toggle">▸</span>`;
        }
        const body = document.createElement("div");
        body.className = "subagent-inline-body";
        if (taskDesc) {
            const desc = document.createElement("div");
            desc.textContent = taskDesc;
            body.appendChild(desc);
        }
        if (tool.output) {
            const out = document.createElement("div");
            out.className = "subagent-inline-output";
            out.textContent = (typeof tool.output === "string" ? tool.output : String(tool.output)).slice(0, 500);
            body.appendChild(out);
        }
        header.onclick = () => el.classList.toggle("expanded");
        el.appendChild(header);
        el.appendChild(body);
        return el;
    }

    // ── 从服务端加载历史记录 ─────────────────────────────

    async function loadHistory() {
        try {
            const res = await fetch("/api/history");
            const data = await res.json();
            $messages.innerHTML = "";
            for (const entry of data.messages || []) {
                if (entry.role === "user") {
                    addMessageDOM("user", entry.text);
                } else if (entry.role === "assistant") {
                    const el = addMessageDOM("assistant", "");
                    // 恢复 thinking
                    if (entry.thinking) {
                        const tb = ensureThinkingBlock(el);
                        tb.querySelector(".thinking-text").textContent = entry.thinking;
                        tb.classList.add("collapsed");
                    }
                    // 恢复记忆查询
                    if (entry.tools && entry.tools.some(t => t.is_memory)) {
                        const mb = ensureMemoryBlock(el);
                        const mc = mb.querySelector(".memory-content");
                        for (const t of entry.tools.filter(t => t.is_memory)) {
                            const line = document.createElement("div");
                            line.className = "memory-badge done";
                            const label = t.name === "search_knowledge" ? "🔍 回忆" :
                                          t.name === "save_knowledge" ? "💾 存储" : t.name;
                            line.innerHTML = `<span>&#10003;</span> <strong>${label}</strong>`;
                            mc.appendChild(line);
                            if (t.input) {
                                const d = document.createElement("div");
                                d.style.cssText = "font-size:11px;color:var(--text-dim);padding:2px 10px;";
                                d.textContent = t.input;
                                mc.appendChild(d);
                            }
                            if (t.output) {
                                const d = document.createElement("div");
                                d.style.cssText = "font-size:11px;color:var(--text-dim);padding:2px 10px;border-left:2px solid var(--purple);margin:2px 0;max-height:80px;overflow-y:auto;white-space:pre-wrap;";
                                d.textContent = t.output;
                                mc.appendChild(d);
                            }
                        }
                        mb.classList.add("collapsed");
                    }
                    const flow = getFlow(el);
                    if (entry.segments && entry.segments.length > 0) {
                        // 新格式：使用 segments 图文混排
                        for (const seg of entry.segments) {
                            if (seg.t === "text" && seg.c) {
                                const segEl = document.createElement("div");
                                segEl.className = "content-segment";
                                renderSegment(segEl, seg.c);
                                flow.appendChild(segEl);
                            } else if (seg.t === "tool" && entry.tools && entry.tools[seg.i]) {
                                flow.appendChild(createToolInline(entry.tools[seg.i], true));
                            } else if (seg.t === "memory" && entry.tools && entry.tools[seg.i]) {
                                flow.appendChild(createMemoryInline(entry.tools[seg.i], true));
                            } else if (seg.t === "subagent" && entry.tools && entry.tools[seg.i]) {
                                flow.appendChild(createSubagentInline(entry.tools[seg.i], true));
                            } else if (seg.t === "a2ui" && entry.tools && entry.tools[seg.i]) {
                                const t = entry.tools[seg.i];
                                if (t.output) {
                                    try {
                                        const d = JSON.parse(t.output);
                                        if (d && d.__a2ui__) {
                                            const c = document.createElement("div");
                                            c.className = "a2ui-surface";
                                            flow.appendChild(c);
                                            renderA2UIComponents(c, d.components || []);
                                        }
                                    } catch { /* ignore */ }
                                }
                            }
                        }
                    } else {
                        // 旧格式兼容：工具 + A2UI + 文本
                        const regularTools = (entry.tools || []).filter(t => !t.is_memory && !t.is_a2ui);
                        for (const t of regularTools) {
                            flow.appendChild(createToolInline(t, true));
                        }
                        const a2uiTools = (entry.tools || []).filter(t => t.is_a2ui && t.output);
                        for (const t of a2uiTools) {
                            try {
                                const d = JSON.parse(t.output);
                                if (d && d.__a2ui__) {
                                    const c = document.createElement("div");
                                    c.className = "a2ui-surface";
                                    flow.appendChild(c);
                                    renderA2UIComponents(c, d.components || []);
                                }
                            } catch { /* ignore */ }
                        }
                        if (entry.text) {
                            const segEl = document.createElement("div");
                            segEl.className = "content-segment";
                            renderSegment(segEl, entry.text);
                            flow.appendChild(segEl);
                        }
                    }
                }
            }
            scrollBottom();
        } catch { /* first load, no history */ }
    }

    // ── 清空聊天 ────────────────────────────────────────

    if ($clearBtn) {
        $clearBtn.addEventListener("click", async () => {
            if (!confirm("确定清空所有聊天记录？")) return;
            try {
                await fetch("/api/history", { method: "DELETE" });
            } catch { /* ignore */ }
            $messages.innerHTML = "";
        });
    }

    // ── WebSocket ───────────────────────────────────────

    function connect() {
        const proto = location.protocol === "https:" ? "wss:" : "ws:";
        ws = new WebSocket(`${proto}//${location.host}/ws/chat`);
        ws.onopen = () => setStatus("idle");
        ws.onclose = () => { setStatus("error"); setTimeout(connect, 3000); };
        ws.onerror = () => setStatus("error");
        ws.onmessage = (e) => handleMessage(JSON.parse(e.data));
    }

    // ── 实时消息处理 ────────────────────────────────────

    let currentEl = null;       // 当前 assistant DOM
    let currentSegRaw = "";     // 当前文本段落的 markdown 原始文本
    let currentSegEl = null;    // 当前 .content-segment DOM
    let currentThinking = "";  // 当前回合 thinking

    function handleMessage(msg) {
        switch (msg.type) {
            case "start":
                setStatus("busy");
                currentSegRaw = "";
                currentThinking = "";
                currentEl = addMessageDOM("assistant", "");
                currentSegEl = null;
                break;

            case "thinking": {
                currentThinking += msg.content;
                const tb = ensureThinkingBlock(currentEl);
                tb.querySelector(".thinking-text").textContent = currentThinking;
                tb.classList.remove("collapsed");
                scrollBottom();
                break;
            }

            case "stream":
                if (!currentSegEl) {
                    currentSegEl = document.createElement("div");
                    currentSegEl.className = "content-segment";
                    getFlow(currentEl).appendChild(currentSegEl);
                    currentSegRaw = "";
                }
                currentSegRaw += msg.content;
                renderSegment(currentSegEl, currentSegRaw);
                scrollBottom();
                break;

            case "memory_start": {
                // 记忆操作现在作为内联块插入到 flow 中
                currentSegEl = null; // 截断当前文本段落
                const flow = getFlow(currentEl);
                const memEl = createMemoryInline({ name: msg.tool, input: msg.input }, false);
                flow.appendChild(memEl);
                scrollBottom();
                break;
            }

            case "memory_end": {
                const flow = getFlow(currentEl);
                const memEls = flow.querySelectorAll(`.memory-inline[data-tool="${msg.tool}"]`);
                const last = memEls[memEls.length - 1];
                if (last) {
                    last.classList.add("done");
                    const header = last.querySelector(".memory-inline-header");
                    const label = msg.tool === "search_memory" ? "🧠 回忆" :
                                  msg.tool === "save_memory" ? "🧠 存储" :
                                  msg.tool === "delete_memory" ? "🧠 删除" : `🧠 ${msg.tool}`;
                    header.innerHTML = `<span>✓</span> <strong>${esc(label)}</strong> <span class="memory-inline-toggle">▸</span>`;
                    header.onclick = () => last.classList.toggle("expanded");
                    if (msg.output) {
                        const body = last.querySelector(".memory-inline-body");
                        const out = document.createElement("div");
                        out.className = "memory-inline-output";
                        out.textContent = msg.output.slice(0, 500);
                        body.appendChild(out);
                    }
                }
                scrollBottom();
                break;
            }

            case "subagent_start": {
                // 子代理调用作为内联块插入到 flow 中
                currentSegEl = null;
                const flow = getFlow(currentEl);
                const subEl = createSubagentInline({ name: msg.tool, input: msg.input }, false);
                flow.appendChild(subEl);
                scrollBottom();
                break;
            }

            case "subagent_end": {
                const flow = getFlow(currentEl);
                const subEls = flow.querySelectorAll(`.subagent-inline[data-tool="${msg.tool}"]`);
                const last = subEls[subEls.length - 1];
                if (last) {
                    last.classList.add("done");
                    const header = last.querySelector(".subagent-inline-header");
                    // 从 input 中提取子代理类型
                    let agentType = "子代理";
                    if (msg.input) {
                        try {
                            const inp = typeof msg.input === "string" ? JSON.parse(msg.input) : msg.input;
                            agentType = inp.subagent_type || inp.description || "子代理";
                        } catch { /* ignore */ }
                    }
                    header.innerHTML = `<span>✓</span> <strong>🤖 ${esc(agentType)}</strong> <span class="subagent-inline-toggle">▸</span>`;
                    header.onclick = () => last.classList.toggle("expanded");
                    if (msg.output) {
                        const body = last.querySelector(".subagent-inline-body");
                        const out = document.createElement("div");
                        out.className = "subagent-inline-output";
                        out.textContent = msg.output.slice(0, 500);
                        body.appendChild(out);
                    }
                }
                scrollBottom();
                break;
            }

            case "a2ui_render": {
                if (currentEl) {
                    currentSegEl = null; // 强制下一段文字新建 segment
                    const container = document.createElement("div");
                    container.className = "a2ui-surface";
                    getFlow(currentEl).appendChild(container);
                    renderA2UIComponents(container, msg.components || []);
                }
                scrollBottom();
                break;
            }

            case "user_input_request": {
                // Human-in-the-loop 交互请求
                if (currentEl) {
                    currentSegEl = null;
                    const flow = getFlow(currentEl);
                    const uiEl = createUserInputUI(msg);
                    flow.appendChild(uiEl);
                }
                scrollBottom();
                break;
            }

            case "login_prompt": {
                // 显示醒目的登录提示
                if (currentEl) {
                    currentSegEl = null;
                    const flow = getFlow(currentEl);
                    const prompt = document.createElement("div");
                    prompt.className = "login-prompt";
                    prompt.innerHTML =
                        `<span class="login-prompt-icon">🔑</span>` +
                        `<span>${esc(msg.message || "请在弹出的浏览器窗口中完成登录…")}</span>`;
                    flow.appendChild(prompt);
                }
                scrollBottom();
                break;
            }

            case "tool_start": {
                currentSegEl = null; // 截断当前文本段落
                const flow = getFlow(currentEl);
                const toolEl = createToolInline({ name: msg.tool, input: msg.input }, false);
                flow.appendChild(toolEl);
                scrollBottom();
                break;
            }

            case "tool_end": {
                const flow = getFlow(currentEl);
                const toolEls = flow.querySelectorAll(`.tool-inline[data-tool="${msg.tool}"]`);
                const last = toolEls[toolEls.length - 1];
                if (last) {
                    last.classList.add("done");
                    const header = last.querySelector(".tool-inline-header");
                    header.innerHTML = `<span>✓</span> <strong>${esc(msg.tool)}</strong> 完成 <span class="tool-inline-toggle">▸</span>`;
                    header.onclick = () => last.classList.toggle("expanded");
                    if (msg.output) {
                        const body = last.querySelector(".tool-inline-body");
                        const out = document.createElement("div");
                        out.className = "tool-inline-output";
                        out.textContent = msg.output.slice(0, 500);
                        body.appendChild(out);
                    }
                }
                // browser_login 完成后，更新 login_prompt 提示状态
                if (msg.tool === "browser_login" && currentEl) {
                    const lp = flow.querySelector(".login-prompt");
                    if (lp) {
                        lp.classList.add("login-done");
                        const isSuccess = msg.output && msg.output.includes("✅");
                        lp.innerHTML = isSuccess
                            ? `<span class="login-prompt-icon">✅</span><span>登录完成，会话已保存</span>`
                            : `<span class="login-prompt-icon">⚠️</span><span>登录流程已结束</span>`;
                    }
                }
                scrollBottom();
                break;
            }

            case "done":
                if (currentSegEl && currentSegRaw) {
                    renderSegment(currentSegEl, currentSegRaw);
                }
                if (currentEl) {
                    const tb = currentEl.querySelector(".thinking-block");
                    if (tb) tb.classList.add("collapsed");
                    const mb = currentEl.querySelector(".memory-block");
                    if (mb) mb.classList.add("collapsed");
                }
                setStatus("idle");
                setBusy(false);
                scrollBottom();
                break;

            case "error":
                if (currentEl) {
                    const err = document.createElement("div");
                    err.style.color = "var(--red)";
                    err.textContent = msg.content;
                    getFlow(currentEl).appendChild(err);
                }
                setStatus("idle");
                setBusy(false);
                break;
        }
    }

    // ── A2UI 轻量渲染器 ───────────────────────────

    function renderA2UIComponents(container, components) {
        // 建立 id -> component 索引
        const compMap = {};
        for (const c of components) {
            if (c.id && c.component) compMap[c.id] = c.component;
        }
        // 找 root（第一个组件）
        if (components.length > 0) {
            const rootId = components[0].id;
            const el = renderA2UINode(rootId, compMap);
            if (el) container.appendChild(el);
        }
    }

    function renderA2UINode(id, compMap) {
        const compDef = compMap[id];
        if (!compDef) return null;
        const type = Object.keys(compDef)[0];
        const props = compDef[type] || {};
        switch (type) {
            case "Text": return renderA2UIText(props);
            case "Row": return renderA2UILayout(props, "row", compMap);
            case "Column": return renderA2UILayout(props, "column", compMap);
            case "Card": return renderA2UICard(props, compMap);
            case "Button": return renderA2UIButton(props);
            case "Image": return renderA2UIImage(props);
            case "Divider": return renderA2UIDivider();
            case "Tabs": return renderA2UITabs(props, compMap);
            case "Mermaid": return renderA2UIMermaid(props);
            case "Chart": return renderA2UIMermaid(props); // Chart 复用 Mermaid
            case "Markdown": return renderA2UIMarkdown(props);
            case "CodeBlock": return renderA2UICodeBlock(props);
            case "PlantUML": return renderA2UIPlantUML(props);
            default: {
                const el = document.createElement("div");
                el.className = "a2ui-unknown";
                el.textContent = `[未知组件: ${type}]`;
                return el;
            }
        }
    }

    function val(v) {
        // 支持 A2UI 的 literalString 和纯字符串
        if (typeof v === "string") return v;
        if (v && typeof v === "object" && v.literalString) return v.literalString;
        return String(v || "");
    }

    function renderA2UIText(props) {
        const hint = props.usageHint || "body";
        const text = val(props.text);
        // 检测是否包含 Markdown 标记
        const hasMd = /(\*\*|^#{1,6}\s|```|^\|.+\|$|^\s*[-*]\s|\[.+\]\()/m.test(text);
        if (hasMd) {
            const el = document.createElement("div");
            el.className = "a2ui-text a2ui-text-md";
            el.innerHTML = marked.parse(text);
            el.querySelectorAll("pre code").forEach(block => hljs.highlightElement(block));
            return el;
        }
        const tagMap = { h1: "h1", h2: "h2", h3: "h3", h4: "h4", h5: "h5", caption: "small", body: "p" };
        const tag = tagMap[hint] || "p";
        const el = document.createElement(tag);
        el.className = "a2ui-text";
        el.textContent = text;
        return el;
    }

    function renderA2UILayout(props, dir, compMap) {
        const el = document.createElement("div");
        el.className = `a2ui-${dir}`;
        const children = props.children;
        if (Array.isArray(children)) {
            for (const cid of children) {
                const child = renderA2UINode(cid, compMap);
                if (child) el.appendChild(child);
            }
        } else if (children && children.explicitList) {
            for (const cid of children.explicitList) {
                const child = renderA2UINode(cid, compMap);
                if (child) el.appendChild(child);
            }
        }
        return el;
    }

    function renderA2UICard(props, compMap) {
        const el = document.createElement("div");
        el.className = "a2ui-card";
        if (props.title) {
            const h = document.createElement("div");
            h.className = "a2ui-card-title";
            h.textContent = val(props.title);
            el.appendChild(h);
        }
        if (props.child) {
            const child = renderA2UINode(props.child, compMap);
            if (child) el.appendChild(child);
        }
        return el;
    }

    function renderA2UIButton(props) {
        const el = document.createElement("button");
        el.className = "a2ui-button" + (props.primary ? " primary" : "");
        el.textContent = val(props.label || props.text || "Button");
        return el;
    }

    function renderA2UIImage(props) {
        const el = document.createElement("img");
        el.className = "a2ui-image";
        el.src = val(props.url);
        el.alt = val(props.alt || "");
        el.loading = "lazy";
        return el;
    }

    function renderA2UIDivider() {
        const el = document.createElement("hr");
        el.className = "a2ui-divider";
        return el;
    }

    function renderA2UITabs(props, compMap) {
        const el = document.createElement("div");
        el.className = "a2ui-tabs";
        const tabBar = document.createElement("div");
        tabBar.className = "a2ui-tab-bar";
        const tabContent = document.createElement("div");
        tabContent.className = "a2ui-tab-content";
        const tabs = props.tabs || props.tabItems || [];
        tabs.forEach((tab, i) => {
            const btn = document.createElement("button");
            btn.className = "a2ui-tab-btn" + (i === 0 ? " active" : "");
            btn.textContent = val(tab.title);
            btn.addEventListener("click", () => {
                tabBar.querySelectorAll(".a2ui-tab-btn").forEach(b => b.classList.remove("active"));
                btn.classList.add("active");
                tabContent.querySelectorAll(".a2ui-tab-pane").forEach(p => p.style.display = "none");
                tabContent.children[i].style.display = "block";
            });
            tabBar.appendChild(btn);
            const pane = document.createElement("div");
            pane.className = "a2ui-tab-pane";
            pane.style.display = i === 0 ? "block" : "none";
            if (tab.child) {
                const child = renderA2UINode(tab.child, compMap);
                if (child) pane.appendChild(child);
            }
            tabContent.appendChild(pane);
        });
        el.appendChild(tabBar);
        el.appendChild(tabContent);
        return el;
    }

    /** 清理 Mermaid 代码中的 emoji 和特殊字符，防止解析失败 */
    function sanitizeMermaidCode(code) {
        // 1. 移除 emoji 字符
        let clean = code.replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}\u{200D}\u{FE0F}]/gu, '');
        // 2. 清理多余空格（emoji 移除后可能留下连续空格）
        clean = clean.replace(/  +/g, ' ');
        // 3. 修复 participant 别名中的空行首
        clean = clean.replace(/as\s+$/gm, (m) => m.trim());
        return clean;
    }

    function renderA2UIMermaid(props) {
        const rawCode = val(props.code);
        const code = sanitizeMermaidCode(rawCode);
        const el = document.createElement("div");
        el.className = "a2ui-mermaid";
        const mermaidDiv = document.createElement("div");
        const mermaidId = `mermaid-${++mermaidCounter}`;
        mermaidDiv.id = mermaidId;
        mermaidDiv.className = "mermaid";
        mermaidDiv.textContent = code;
        el.appendChild(mermaidDiv);
        // 延迟渲染
        setTimeout(async () => {
            try {
                if (typeof mermaid !== "undefined") {
                    const { svg } = await mermaid.render(mermaidId + "-svg", code);
                    mermaidDiv.innerHTML = svg;
                }
            } catch (e) {
                mermaidDiv.innerHTML = `<pre style="color:var(--red)">图表渲染失败: ${e.message}\n\n${esc(code)}</pre>`;
            }
        }, 50);
        return el;
    }

    function renderA2UIMarkdown(props) {
        const el = document.createElement("div");
        el.className = "a2ui-markdown";
        el.innerHTML = marked.parse(val(props.content));
        el.querySelectorAll("pre code").forEach(block => hljs.highlightElement(block));
        return el;
    }

    function renderA2UICodeBlock(props) {
        const el = document.createElement("pre");
        el.className = "a2ui-codeblock";
        const code = document.createElement("code");
        const lang = props.language || "";
        if (lang) code.className = `language-${lang}`;
        code.textContent = val(props.code);
        el.appendChild(code);
        hljs.highlightElement(code);
        return el;
    }

    /** PlantUML 渲染 - 使用 PlantUML 在线服务 */
    function renderA2UIPlantUML(props) {
        const code = val(props.code);
        const el = document.createElement("div");
        el.className = "a2ui-plantuml";
        // 使用 PlantUML 在线编码服务
        const encoded = plantumlEncode(code);
        const img = document.createElement("img");
        img.src = `https://www.plantuml.com/plantuml/svg/${encoded}`;
        img.alt = "PlantUML Diagram";
        img.loading = "lazy";
        img.onerror = () => {
            el.innerHTML = `<pre style="color:var(--red)">PlantUML 渲染失败\n\n${esc(code)}</pre>`;
        };
        el.appendChild(img);
        return el;
    }

    /** PlantUML 文本编码（deflate + base64 变体） */
    function plantumlEncode(text) {
        // 简化版编码：使用 URL 安全的 base64
        // PlantUML 服务器支持 ~h 前缀的十六进制编码
        const hex = Array.from(new TextEncoder().encode(text))
            .map(b => b.toString(16).padStart(2, '0')).join('');
        return '~h' + hex;
    }

    // ── Human-in-the-loop 交互 UI ─────────────────────────

    /** 创建用户输入交互界面 */
    function createUserInputUI(data) {
        const el = document.createElement("div");
        el.className = "user-input-ui";
        el.dataset.requestId = data.request_id || "";

        // 问题标题
        const question = document.createElement("div");
        question.className = "user-input-question";
        question.innerHTML = `<span class="user-input-icon">❓</span> ${esc(data.question || "请选择:")}`;
        el.appendChild(question);

        // 背景信息
        if (data.context) {
            const ctx = document.createElement("div");
            ctx.className = "user-input-context";
            ctx.textContent = data.context;
            el.appendChild(ctx);
        }

        const options = data.options || [];
        const multiSelect = data.multi_select || false;
        const allowCustom = data.allow_custom !== false;

        // 选项列表
        if (options.length > 0) {
            const optContainer = document.createElement("div");
            optContainer.className = "user-input-options";

            options.forEach((opt, i) => {
                const optEl = document.createElement("label");
                optEl.className = "user-input-option" + (opt.recommended ? " recommended" : "");
                
                const input = document.createElement("input");
                input.type = multiSelect ? "checkbox" : "radio";
                input.name = `user-input-${data.request_id}`;
                input.value = opt.label || opt;
                
                const labelText = document.createElement("span");
                labelText.className = "user-input-option-label";
                const label = typeof opt === "string" ? opt : opt.label;
                labelText.innerHTML = esc(label) + (opt.recommended ? " <span class=\"recommended-tag\">(推荐)</span>" : "");
                
                optEl.appendChild(input);
                optEl.appendChild(labelText);
                
                if (opt.description) {
                    const desc = document.createElement("span");
                    desc.className = "user-input-option-desc";
                    desc.textContent = opt.description;
                    optEl.appendChild(desc);
                }
                
                optContainer.appendChild(optEl);
            });

            el.appendChild(optContainer);
        }

        // 自定义输入框
        if (allowCustom || options.length === 0) {
            const customContainer = document.createElement("div");
            customContainer.className = "user-input-custom";
            
            if (options.length > 0) {
                const customLabel = document.createElement("label");
                customLabel.className = "user-input-option";
                const customRadio = document.createElement("input");
                customRadio.type = multiSelect ? "checkbox" : "radio";
                customRadio.name = `user-input-${data.request_id}`;
                customRadio.value = "__custom__";
                customLabel.appendChild(customRadio);
                const labelSpan = document.createElement("span");
                labelSpan.className = "user-input-option-label";
                labelSpan.textContent = "其他 (自定义)";
                customLabel.appendChild(labelSpan);
                customContainer.appendChild(customLabel);
            }

            const textarea = document.createElement("textarea");
            textarea.className = "user-input-textarea";
            textarea.placeholder = options.length > 0 ? "输入自定义内容..." : "请输入您的回答...";
            textarea.rows = 2;
            customContainer.appendChild(textarea);
            el.appendChild(customContainer);
        }

        // 提交按钮
        const btnContainer = document.createElement("div");
        btnContainer.className = "user-input-actions";
        
        const submitBtn = document.createElement("button");
        submitBtn.className = "user-input-submit";
        submitBtn.textContent = "确认";
        submitBtn.onclick = () => submitUserInput(el, data);
        btnContainer.appendChild(submitBtn);
        
        el.appendChild(btnContainer);

        return el;
    }

    /** 提交用户输入 */
    function submitUserInput(el, data) {
        const requestId = data.request_id || "";
        const multiSelect = data.multi_select || false;
        const options = data.options || [];
        
        let answer = "";
        
        if (options.length > 0) {
            const selected = el.querySelectorAll(`input[name="user-input-${requestId}"]:checked`);
            const values = Array.from(selected).map(inp => inp.value);
            
            if (values.includes("__custom__") || values.length === 0) {
                const textarea = el.querySelector(".user-input-textarea");
                if (textarea && textarea.value.trim()) {
                    answer = textarea.value.trim();
                } else if (values.length > 0) {
                    // 选了其他但没输入，过滤掉 __custom__
                    const filtered = values.filter(v => v !== "__custom__");
                    answer = multiSelect ? JSON.stringify(filtered) : (filtered[0] || "");
                }
            } else {
                answer = multiSelect ? JSON.stringify(values) : values[0];
            }
        } else {
            const textarea = el.querySelector(".user-input-textarea");
            answer = textarea ? textarea.value.trim() : "";
        }

        if (!answer) {
            alert("请选择或输入您的回答");
            return;
        }

        // 发送回答到服务器
        if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({
                type: "user_input_response",
                request_id: requestId,
                answer: answer
            }));
        }

        // 更新 UI 状态
        el.classList.add("submitted");
        const question = el.querySelector(".user-input-question");
        if (question) {
            question.innerHTML = `<span class="user-input-icon">✅</span> ${esc(data.question || "已回答")}` +
                `<span class="user-input-answer-preview"> → ${esc(answer.slice(0, 50))}${answer.length > 50 ? "..." : ""}</span>`;
        }
        // 隐藏选项和按钮
        el.querySelectorAll(".user-input-options, .user-input-custom, .user-input-actions").forEach(e => e.style.display = "none");
        
        // 将回答作为新的用户消息继续对话
        // 等待一小段时间让 server 接收 user_input_response
        setTimeout(() => {
            if (ws && ws.readyState === WebSocket.OPEN) {
                // 发送一个隐含的继续消息，携带用户的选择
                ws.send(JSON.stringify({
                    message: `[用户选择] ${answer}`,
                    model: $modelSel.value
                }));
            }
        }, 200);
    }

    // ── 发送 ────────────────────────────────────────────

    function send() {
        const text = $input.value.trim();
        if (!text || busy) return;
        if (!ws || ws.readyState !== WebSocket.OPEN) {
            alert("连接断开，正在重连…");
            connect();
            return;
        }
        addMessageDOM("user", text);
        ws.send(JSON.stringify({ message: text, model: $modelSel.value }));
        $input.value = "";
        autoResize();
        setBusy(true);
    }

    // ── 输入框自动增高 ──────────────────────────────────

    function autoResize() {
        $input.style.height = "auto";
        $input.style.height = Math.min($input.scrollHeight, 200) + "px";
    }

    $input.addEventListener("input", autoResize);
    $input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
    });
    $sendBtn.addEventListener("click", send);

    // ── 模型列表 ────────────────────────────────────────

    /** 获取用户上次选择的模型 */
    function getLastModel() {
        return localStorage.getItem("lastModel") || "";
    }

    /** 保存用户选择的模型 */
    function setLastModel(modelName) {
        localStorage.setItem("lastModel", modelName);
    }

    async function loadModels() {
        $modelSel.innerHTML = "";
        
        // 尝试从动态 API 获取
        let useDynamic = false;
        let groups = null;
        let currentModel = "";
        
        try {
            const res = await fetch("/api/models/dynamic");
            const data = await res.json();
            if (data.groups && data.groups.length > 0) {
                groups = data.groups;
                currentModel = data.current || "";
                useDynamic = true;
            }
        } catch (e) {
            console.warn("动态模型获取失败，使用静态配置:", e);
        }
        
        if (useDynamic && groups) {
            // 动态模式：按前缀分组显示
            const lastModel = getLastModel();
            
            for (const group of groups) {
                const optgroup = document.createElement("optgroup");
                optgroup.label = group.prefix;
                
                for (const modelId of group.models) {
                    const opt = document.createElement("option");
                    opt.value = modelId;
                    opt.textContent = modelId; // 显示完整模型名
                    
                    // 优先选择上次使用的模型
                    if (modelId === lastModel) {
                        opt.selected = true;
                    } else if (!lastModel && modelId === currentModel) {
                        opt.selected = true;
                    }
                    
                    optgroup.appendChild(opt);
                }
                $modelSel.appendChild(optgroup);
            }
            
            // 如果没有选中任何模型，默认选第一个
            if (!$modelSel.value && $modelSel.options.length > 0) {
                $modelSel.selectedIndex = 0;
            }
        } else {
            // 静态模式：使用预配置模型
            try {
                const res = await fetch("/api/models");
                const data = await res.json();
                const lastModel = getLastModel();
                
                for (const m of data.models) {
                    const opt = document.createElement("option");
                    opt.value = m.name;
                    opt.textContent = m.display_name;
                    
                    // 优先选择上次使用的模型
                    if (m.name === lastModel) {
                        opt.selected = true;
                    } else if (!lastModel && m.name === data.current) {
                        opt.selected = true;
                    }
                    
                    $modelSel.appendChild(opt);
                }
            } catch {
                const opt = document.createElement("option");
                opt.textContent = "加载失败";
                $modelSel.appendChild(opt);
            }
        }
    }

    $modelSel.addEventListener("change", async () => {
        const selectedModel = $modelSel.value;
        if (!selectedModel) return;
        
        // 记住用户的选择
        setLastModel(selectedModel);
        
        try {
            await fetch("/api/models/switch", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ model: selectedModel }),
            });
        } catch { /* ignore */ }
    });

    // ── 初始化 ──────────────────────────────────────────
    loadModels();
    loadHistory();
    connect();
})();

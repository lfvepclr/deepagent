/**
 * A2UI Block 组件
 * 支持后端新格式: {id: "...", component: {Text: {...}}}
 * 支持 Mermaid、Markdown、交互组件等
 */
import { LitElement, html, css } from 'https://esm.sh/lit@3.2.1';
import { unsafeHTML } from 'https://esm.sh/lit@3.2.1/directives/unsafe-html.js';
import './code-block.js';

export class A2UIRenderer extends LitElement {
    static styles = css`
        :host {
            display: block;
        }
        
        .a2ui-surface {
            background: var(--bg-elevated, #1c1c1f);
            border: 1px solid var(--border-subtle, rgba(255,255,255,0.06));
            border-radius: var(--radius-lg, 16px);
            padding: 16px;
            margin: 8px 0;
        }
        
        /* ==================== Text ==================== */
        .a2ui-text { line-height: 1.6; margin: 8px 0; }
        .a2ui-text h1 { font-size: 1.5em; margin: 16px 0 8px; }
        .a2ui-text h2 { font-size: 1.25em; margin: 14px 0 6px; color: var(--primary-300, #93c5fd); }
        .a2ui-text h3 { font-size: 1.125em; margin: 12px 0 4px; }
        .a2ui-text h4 { font-size: 1em; margin: 10px 0 4px; }
        
        .a2ui-text-md p { margin: 8px 0; }
        .a2ui-text-md ul, .a2ui-text-md ol { margin: 8px 0; padding-left: 24px; }
        .a2ui-text-md li { margin: 4px 0; }
        .a2ui-text-md code { 
            background: rgba(255,255,255,0.08); 
            padding: 2px 6px; 
            border-radius: 4px;
            font-size: 0.875em;
        }
        .a2ui-text-md pre { 
            background: #0d1117; 
            padding: 12px; 
            border-radius: 8px; 
            overflow-x: auto;
        }
        .a2ui-text-md pre code { background: transparent; padding: 0; }
        
        /* ==================== Layout ==================== */
        .a2ui-row { display: flex; gap: 12px; flex-wrap: wrap; }
        .a2ui-column { display: flex; flex-direction: column; gap: 8px; }
        
        /* ==================== Card ==================== */
        .a2ui-card {
            background: rgba(255, 255, 255, 0.03);
            border: 1px solid var(--border-subtle, rgba(255,255,255,0.06));
            border-radius: var(--radius-md, 10px);
            padding: 14px;
            margin: 8px 0;
        }
        
        .a2ui-card-title {
            font-weight: 600;
            color: var(--primary-300, #93c5fd);
            margin-bottom: 10px;
            padding-bottom: 8px;
            border-bottom: 1px solid var(--border-subtle, rgba(255,255,255,0.06));
        }
        
        /* ==================== Button ==================== */
        .a2ui-button {
            background: var(--primary-600, #2563eb);
            color: white;
            border: none;
            padding: 8px 16px;
            border-radius: var(--radius-md, 10px);
            cursor: pointer;
            font-size: 0.875rem;
            transition: background 0.15s;
        }
        
        .a2ui-button:hover { background: var(--primary-500, #3b82f6); }
        .a2ui-button.primary { background: var(--primary-500, #3b82f6); }
        
        /* ==================== Image ==================== */
        .a2ui-image {
            max-width: 100%;
            border-radius: var(--radius-md, 10px);
        }
        
        /* ==================== Divider ==================== */
        .a2ui-divider {
            border: none;
            border-top: 1px solid var(--border-subtle, rgba(255,255,255,0.06));
            margin: 12px 0;
        }
        
        /* ==================== Tabs ==================== */
        .a2ui-tabs { margin: 8px 0; }
        
        .a2ui-tab-bar {
            display: flex;
            gap: 4px;
            border-bottom: 1px solid var(--border-subtle, rgba(255,255,255,0.06));
            margin-bottom: 12px;
        }
        
        .a2ui-tab-btn {
            background: transparent;
            border: none;
            padding: 8px 16px;
            color: var(--text-secondary, #a1a1aa);
            cursor: pointer;
            border-bottom: 2px solid transparent;
            transition: all 0.15s;
        }
        
        .a2ui-tab-btn:hover { color: var(--text-primary, #f4f4f5); }
        .a2ui-tab-btn.active {
            color: var(--primary-400, #60a5fa);
            border-bottom-color: var(--primary-400, #60a5fa);
        }
        
        /* ==================== Mermaid ==================== */
        .a2ui-mermaid {
            background: white;
            padding: 16px;
            border-radius: var(--radius-md, 10px);
            text-align: center;
            color: #333;
        }
        
        .a2ui-mermaid pre {
            background: #f5f5f5;
            color: #333;
            padding: 12px;
            border-radius: 6px;
            text-align: left;
            overflow-x: auto;
        }
        
        /* ==================== Code ==================== */
        .a2ui-markdown { line-height: 1.6; }
        
        .a2ui-codeblock {
            background: #0d1117;
            padding: 12px;
            border-radius: var(--radius-md, 10px);
            overflow-x: auto;
            font-family: var(--sl-font-mono, monospace);
            font-size: 0.8125rem;
        }
        
        .a2ui-unknown {
            color: var(--text-tertiary, #71717a);
            font-style: italic;
        }
    `;

    static properties = {
        // 新格式: [{id: "...", component: {Text: {...}}}]
        components: { type: Array },
        // 直接传入解析好的 A2UI 数据对象 {__a2ui__: true, components: [...]}
        data: { type: Object }
    };

    constructor() {
        super();
        this.components = [];
        this.data = null;
        this._compMap = {};
    }

    updated(changedProperties) {
        super.updated(changedProperties);
        
        // 渲染 Mermaid 图表
        this._renderMermaidDiagrams();
        // 代码高亮
        this._highlightCodeBlocks();
    }

    _renderMermaidDiagrams() {
        if (typeof mermaid === 'undefined') return;
        
        this.renderRoot.querySelectorAll('.a2ui-mermaid pre').forEach(el => {
            if (el.dataset.rendered) return;
            el.dataset.rendered = 'true';
            
            const code = el.textContent.trim();
            if (!code) return;
            
            const container = el.parentElement;
            const id = 'mermaid-' + Math.random().toString(36).substr(2, 9);
            
            mermaid.render(id, code).then(({ svg }) => {
                container.innerHTML = svg;
            }).catch(err => {
                console.warn('[A2UI] Mermaid render error:', err);
            });
        });
    }

    _highlightCodeBlocks() {
        // 将 pre > code 替换为 code-block 组件
        this.renderRoot.querySelectorAll('pre > code:not([data-processed])').forEach(codeEl => {
            codeEl.dataset.processed = 'true';
            const pre = codeEl.parentElement;
            const lang = this._detectCodeLanguage(codeEl);
            const code = codeEl.textContent;

            const codeBlock = document.createElement('code-block');
            codeBlock.code = code;
            codeBlock.language = lang;
            pre.replaceWith(codeBlock);
        });
    }

    _detectCodeLanguage(codeEl) {
        const classList = codeEl.className.split(' ');
        for (const cls of classList) {
            if (cls.startsWith('language-')) {
                return cls.replace('language-', '');
            }
        }
        return '';
    }

    render() {
        // 优先使用 data（完整 A2UI 对象）
        let comps = this.components || [];
        
        if (this.data && this.data.__a2ui__ && this.data.components) {
            comps = this.data.components;
        }
        
        if (!comps || comps.length === 0) {
            return html``;
        }
        
        // 建立 id -> component 索引
        this._compMap = {};
        for (const c of comps) {
            if (c.id && c.component) {
                this._compMap[c.id] = c.component;
            }
        }
        
        // 从第一个组件开始渲染（root）
        const rootId = comps[0].id;
        
        return html`
            <div class="a2ui-surface" part="surface">
                ${this._renderNode(rootId)}
            </div>
        `;
    }

    /**
     * 递归渲染组件节点
     */
    _renderNode(id) {
        const compDef = this._compMap[id];
        if (!compDef) return '';
        
        // 获取组件类型和属性
        const type = Object.keys(compDef)[0];
        const props = compDef[type] || {};
        
        switch (type) {
            case 'Text': return this._renderText(props);
            case 'Row': return this._renderLayout(props, 'row');
            case 'Column': return this._renderLayout(props, 'column');
            case 'Card': return this._renderCard(props);
            case 'Button': return this._renderButton(props);
            case 'Image': return this._renderImage(props);
            case 'Divider': return html`<hr class="a2ui-divider">`;
            case 'Tabs': return this._renderTabs(props);
            case 'Mermaid': return this._renderMermaid(props);
            case 'Chart': return this._renderMermaid(props);
            case 'Markdown': return this._renderMarkdownBlock(props);
            case 'CodeBlock': return this._renderCodeBlock(props);
            default:
                return html`<div class="a2ui-unknown">[未知组件: ${type}]</div>`;
        }
    }

    /**
     * 提取值（处理 literalString 等特殊格式）
     */
    _val(v) {
        if (typeof v === 'string') return v;
        if (v && typeof v === 'object' && v.literalString) return v.literalString;
        return String(v || '');
    }

    /**
     * 渲染 Markdown
     */
    _renderMarkdown(content) {
        if (!content) return '';
        if (typeof marked !== 'undefined') {
            try {
                return unsafeHTML(marked.parse(content));
            } catch (e) {
                return content;
            }
        }
        return content;
    }

    /**
     * Text 组件
     */
    _renderText(props) {
        const hint = props.usageHint || 'body';
        const text = this._val(props.text);
        
        // 检测是否包含 Markdown 标记
        const hasMd = /(\*\*|^#{1,6}\s|```|^\|.+\|$|^\s*[-*]\s|\[.+\]\()/m.test(text);
        if (hasMd) {
            return html`<div class="a2ui-text a2ui-text-md">${this._renderMarkdown(text)}</div>`;
        }
        
        const tagMap = { h1: 'h1', h2: 'h2', h3: 'h3', h4: 'h4', h5: 'h5', caption: 'small', body: 'p' };
        const tag = tagMap[hint] || 'p';
        
        if (tag === 'h1') return html`<h1 class="a2ui-text">${text}</h1>`;
        if (tag === 'h2') return html`<h2 class="a2ui-text">${text}</h2>`;
        if (tag === 'h3') return html`<h3 class="a2ui-text">${text}</h3>`;
        if (tag === 'h4') return html`<h4 class="a2ui-text">${text}</h4>`;
        if (tag === 'small') return html`<small class="a2ui-text">${text}</small>`;
        return html`<p class="a2ui-text">${text}</p>`;
    }

    /**
     * Row/Column 布局
     */
    _renderLayout(props, dir) {
        const children = props.children;
        let childIds = [];
        
        if (Array.isArray(children)) {
            childIds = children;
        } else if (children && children.explicitList) {
            childIds = children.explicitList;
        }
        
        return html`
            <div class="a2ui-${dir}">
                ${childIds.map(cid => this._renderNode(cid))}
            </div>
        `;
    }

    /**
     * Card 组件
     */
    _renderCard(props) {
        const title = this._val(props.title);
        return html`
            <div class="a2ui-card">
                ${title ? html`<div class="a2ui-card-title">${title}</div>` : ''}
                ${props.child ? this._renderNode(props.child) : ''}
            </div>
        `;
    }

    /**
     * Button 组件
     */
    _renderButton(props) {
        const label = this._val(props.label || props.text || 'Button');
        const action = props.action || '';
        return html`
            <button 
                class="a2ui-button ${props.primary ? 'primary' : ''}"
                @click=${() => this._handleButtonClick(action, props)}
            >${label}</button>
        `;
    }

    /**
     * Image 组件
     */
    _renderImage(props) {
        const url = this._val(props.url || props.src);
        const alt = this._val(props.alt || '');
        return html`<img class="a2ui-image" src="${url}" alt="${alt}" loading="lazy">`;
    }

    /**
     * Tabs 组件
     */
    _renderTabs(props) {
        const tabs = props.tabs || props.tabItems || [];
        if (tabs.length === 0) return '';
        
        return html`
            <div class="a2ui-tabs">
                <div class="a2ui-tab-bar">
                    ${tabs.map((tab, i) => html`
                        <button class="a2ui-tab-btn ${i === 0 ? 'active' : ''}">${this._val(tab.title)}</button>
                    `)}
                </div>
                <div class="a2ui-tab-content">
                    ${tabs[0].child ? this._renderNode(tabs[0].child) : ''}
                </div>
            </div>
        `;
    }

    /**
     * Mermaid 图表
     */
    _renderMermaid(props) {
        const code = this._val(props.code);
        return html`
            <div class="a2ui-mermaid">
                <pre>${code}</pre>
            </div>
        `;
    }

    /**
     * Markdown 块
     */
    _renderMarkdownBlock(props) {
        const content = this._val(props.content);
        return html`<div class="a2ui-markdown">${this._renderMarkdown(content)}</div>`;
    }

    /**
     * 代码块 - 使用 code-block 组件
     */
    _renderCodeBlock(props) {
        const code = this._val(props.code);
        const lang = props.language || '';
        return html`<code-block .code=${code} .language=${lang}></code-block>`;
    }

    /**
     * 按钮点击处理
     */
    _handleButtonClick(action, props) {
        console.log('[A2UI] Button clicked:', action, props);
        
        // 发送自定义事件
        this.dispatchEvent(new CustomEvent('a2ui-action', {
            detail: { action, props },
            bubbles: true,
            composed: true
        }));
    }
}

customElements.define('a2ui-block', A2UIRenderer);

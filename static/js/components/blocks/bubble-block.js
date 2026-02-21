/**
 * BubbleBlock 组件 - 消息气泡
 * 支持用户消息、AI 消息、错误消息
 */
import { LitElement, html, css } from 'https://esm.sh/lit@3.2.1';
import { unsafeHTML } from 'https://esm.sh/lit@3.2.1/directives/unsafe-html.js';
import './code-block.js';

export class BubbleBlock extends LitElement {
    static styles = css`
        :host {
            display: block;
        }

        .bubble {
            padding: 12px 16px;
            border-radius: var(--radius-lg, 16px);
            line-height: 1.7;
            word-break: break-word;
            font-size: 0.9375rem;
            background: var(--bg-elevated, #1c1c1f);
            color: var(--text-primary, #f4f4f5);
            border: 1px solid var(--border-subtle, rgba(255, 255, 255, 0.06));
        }

        :host([type="user"]) .bubble {
            background: linear-gradient(135deg, #3b82f6 0%, #2563eb 50%, #1d4ed8 100%);
            color: white;
            border-radius: var(--radius-lg, 16px) var(--radius-lg, 16px) 4px var(--radius-lg, 16px);
            box-shadow: 0 2px 8px rgba(59, 130, 246, 0.25);
            border: none;
        }

        :host([type="assistant"]) .bubble {
            border-radius: var(--radius-lg, 16px) var(--radius-lg, 16px) var(--radius-lg, 16px) 4px;
        }

        :host([error]) .bubble {
            background: linear-gradient(135deg, #7f1d1d 0%, #991b1b 100%);
            color: #fecaca;
            border: 1px solid #dc2626;
            border-radius: var(--radius-lg, 16px);
        }

        /* Markdown 内容样式 */
        .bubble :first-child {
            margin-top: 0;
        }

        .bubble :last-child {
            margin-bottom: 0;
        }

        .bubble p {
            margin: 8px 0;
        }

        .bubble p:first-child {
            margin-top: 0;
        }

        .bubble p:last-child {
            margin-bottom: 0;
        }

        .bubble code {
            background: rgba(0, 0, 0, 0.25);
            padding: 3px 6px;
            border-radius: var(--radius-sm, 6px);
            font-family: var(--sl-font-mono, 'JetBrains Mono', monospace);
            font-size: 0.85em;
        }

        :host([type="user"]) .bubble code {
            background: rgba(255, 255, 255, 0.15);
        }

        .bubble a {
            color: #60a5fa;
            text-decoration: none;
            transition: color 150ms ease;
        }

        .bubble a:hover {
            color: #93c5fd;
            text-decoration: underline;
        }

        :host([type="user"]) .bubble a {
            color: #bfdbfe;
        }

        .bubble ul, .bubble ol {
            margin: 8px 0;
            padding-left: 20px;
        }

        .bubble li {
            margin: 4px 0;
        }

        .bubble h1, .bubble h2, .bubble h3,
        .bubble h4, .bubble h5, .bubble h6 {
            margin: 16px 0 8px 0;
            font-weight: 600;
            line-height: 1.3;
        }

        .bubble h1 { font-size: 1.5em; }
        .bubble h2 { font-size: 1.25em; color: var(--primary-300, #93c5fd); }
        .bubble h3 { font-size: 1.125em; }

        .bubble hr {
            border: none;
            border-top: 1px solid var(--border-default, rgba(255, 255, 255, 0.1));
            margin: 16px 0;
        }

        .bubble blockquote {
            border-left: 3px solid var(--primary-500, #3b82f6);
            margin: 12px 0;
            padding: 8px 0 8px 16px;
            color: var(--text-secondary, #a1a1aa);
            background: rgba(59, 130, 246, 0.05);
            border-radius: 0 var(--radius-sm, 6px) var(--radius-sm, 6px) 0;
        }

        /* 表格样式 */
        .bubble table {
            width: 100%;
            border-collapse: collapse;
            margin: 12px 0;
            font-size: 0.875rem;
            overflow: hidden;
            border-radius: var(--radius-md, 10px);
            border: 1px solid var(--border-default, rgba(255, 255, 255, 0.1));
        }

        .bubble thead {
            background: rgba(59, 130, 246, 0.1);
        }

        .bubble th {
            padding: 10px 14px;
            text-align: left;
            font-weight: 600;
            color: var(--primary-300, #93c5fd);
            border-bottom: 1px solid var(--border-default, rgba(255, 255, 255, 0.1));
        }

        .bubble td {
            padding: 10px 14px;
            border-bottom: 1px solid var(--border-subtle, rgba(255, 255, 255, 0.05));
        }

        .bubble tr:last-child td {
            border-bottom: none;
        }

        .bubble tr:nth-child(even) {
            background: rgba(255, 255, 255, 0.02);
        }

        .bubble tr:hover {
            background: rgba(255, 255, 255, 0.04);
        }

        /* 错误消息样式 */
        :host([error]) .bubble h2 {
            color: #fecaca;
            border-bottom: 1px solid rgba(254, 202, 202, 0.2);
            padding-bottom: 8px;
            margin-top: 0;
        }

        :host([error]) .bubble details {
            margin-top: 12px;
            padding: 10px;
            background: rgba(0, 0, 0, 0.2);
            border-radius: var(--radius-sm, 6px);
            border: 1px solid rgba(254, 202, 202, 0.1);
        }

        :host([error]) .bubble summary {
            cursor: pointer;
            color: #fca5a5;
            font-size: 0.85em;
            user-select: none;
        }
    `;

    static properties = {
        type: { type: String, reflect: true },
        error: { type: Boolean, reflect: true },
        content: { type: String }
    };

    constructor() {
        super();
        this.type = 'assistant';
        this.error = false;
        this.content = '';
    }

    _renderMarkdown(content) {
        if (!content) return '';
        if (typeof marked !== 'undefined') {
            try {
                return marked.parse(content);
            } catch {
                return content;
            }
        }
        return content;
    }

    firstUpdated() {
        this._processCodeBlocks();
    }

    updated(changedProperties) {
        if (changedProperties.has('content')) {
            this._processCodeBlocks();
        }
    }

    _processCodeBlocks() {
        const container = this.renderRoot.querySelector('.bubble');
        if (!container) return;

        container.querySelectorAll('pre > code').forEach(codeEl => {
            const pre = codeEl.parentElement;
            const lang = this._detectLanguage(codeEl);
            const code = codeEl.textContent;

            const codeBlock = document.createElement('code-block');
            codeBlock.code = code;
            codeBlock.language = lang;
            pre.replaceWith(codeBlock);
        });
    }

    _detectLanguage(codeEl) {
        const classList = codeEl.className.split(' ');
        for (const cls of classList) {
            if (cls.startsWith('language-')) {
                return cls.replace('language-', '');
            }
        }
        return '';
    }

    render() {
        return html`
            <div class="bubble">
                ${unsafeHTML(this._renderMarkdown(this.content))}
                <slot></slot>
            </div>
        `;
    }
}

customElements.define('bubble-block', BubbleBlock);

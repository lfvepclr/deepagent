/**
 * MarkdownBlock 组件 - Markdown 内容渲染
 * 支持完整的 Markdown 语法，自动检测并渲染代码块、Mermaid、PlantUML
 */
import { LitElement, html, css } from 'https://esm.sh/lit@3.2.1';
import { unsafeHTML } from 'https://esm.sh/lit@3.2.1/directives/unsafe-html.js';

import './code-block.js';
import './mermaid-block.js';
import './plantuml-block.js';

export class MarkdownBlock extends LitElement {
    static styles = css`
        :host {
            display: block;
        }

        .markdown-content {
            line-height: 1.7;
            word-break: break-word;
            font-size: 0.9375rem;
            color: var(--text-primary, #f4f4f5);
        }

        .markdown-content :first-child {
            margin-top: 0;
        }

        .markdown-content :last-child {
            margin-bottom: 0;
        }

        .markdown-content p {
            margin: 8px 0;
        }

        .markdown-content p:first-child {
            margin-top: 0;
        }

        .markdown-content p:last-child {
            margin-bottom: 0;
        }

        .markdown-content code {
            background: rgba(0, 0, 0, 0.25);
            padding: 3px 6px;
            border-radius: var(--radius-sm, 6px);
            font-family: var(--sl-font-mono, 'JetBrains Mono', monospace);
            font-size: 0.85em;
        }

        .markdown-content pre {
            margin: 12px 0;
        }

        .markdown-content pre code {
            background: none;
            padding: 0;
        }

        .markdown-content a {
            color: #60a5fa;
            text-decoration: none;
            transition: color 150ms ease;
        }

        .markdown-content a:hover {
            color: #93c5fd;
            text-decoration: underline;
        }

        .markdown-content ul, .markdown-content ol {
            margin: 8px 0;
            padding-left: 20px;
        }

        .markdown-content li {
            margin: 4px 0;
        }

        .markdown-content h1, .markdown-content h2, .markdown-content h3,
        .markdown-content h4, .markdown-content h5, .markdown-content h6 {
            margin: 16px 0 8px 0;
            font-weight: 600;
            line-height: 1.3;
        }

        .markdown-content h1 { font-size: 1.5em; }
        .markdown-content h2 { font-size: 1.25em; color: var(--primary-300, #93c5fd); }
        .markdown-content h3 { font-size: 1.125em; }

        .markdown-content hr {
            border: none;
            border-top: 1px solid var(--border-default, rgba(255, 255, 255, 0.1));
            margin: 16px 0;
        }

        .markdown-content blockquote {
            border-left: 3px solid var(--primary-500, #3b82f6);
            margin: 12px 0;
            padding: 8px 0 8px 16px;
            color: var(--text-secondary, #a1a1aa);
            background: rgba(59, 130, 246, 0.05);
            border-radius: 0 var(--radius-sm, 6px) var(--radius-sm, 6px) 0;
        }

        /* 表格样式 */
        .markdown-content table {
            width: 100%;
            border-collapse: collapse;
            margin: 12px 0;
            font-size: 0.875rem;
            overflow: hidden;
            border-radius: var(--radius-md, 10px);
            border: 1px solid var(--border-default, rgba(255, 255, 255, 0.1));
        }

        .markdown-content thead {
            background: rgba(59, 130, 246, 0.1);
        }

        .markdown-content th {
            padding: 10px 14px;
            text-align: left;
            font-weight: 600;
            color: var(--primary-300, #93c5fd);
            border-bottom: 1px solid var(--border-default, rgba(255, 255, 255, 0.1));
        }

        .markdown-content td {
            padding: 10px 14px;
            border-bottom: 1px solid var(--border-subtle, rgba(255, 255, 255, 0.05));
        }

        .markdown-content tr:last-child td {
            border-bottom: none;
        }

        .markdown-content tr:nth-child(even) {
            background: rgba(255, 255, 255, 0.02);
        }

        .markdown-content tr:hover {
            background: rgba(255, 255, 255, 0.04);
        }
    `;

    static properties = {
        content: { type: String }
    };

    constructor() {
        super();
        this.content = '';
    }

    _parseMarkdown(content) {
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
        const container = this.renderRoot.querySelector('.markdown-content');
        if (!container) return;

        container.querySelectorAll('pre > code').forEach(codeEl => {
            const pre = codeEl.parentElement;
            const lang = this._detectLanguage(codeEl);
            const code = codeEl.textContent;

            if (lang === 'mermaid') {
                const mermaidBlock = document.createElement('mermaid-block');
                mermaidBlock.code = code;
                pre.replaceWith(mermaidBlock);
            } else if (lang === 'plantuml' || lang === 'puml') {
                const plantumlBlock = document.createElement('plantuml-block');
                plantumlBlock.code = code;
                pre.replaceWith(plantumlBlock);
            } else if (lang) {
                const codeBlock = document.createElement('code-block');
                codeBlock.code = code;
                codeBlock.language = lang;
                if (this._isAsciiTable(code)) {
                    codeBlock.ascii = true;
                }
                pre.replaceWith(codeBlock);
            }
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

    _isAsciiTable(code) {
        const lines = code.split('\n').filter(l => l.trim());
        if (lines.length < 2) return false;
        const tableChars = /[┌┐└┘├┤┬┴┼─│╔╗╚╝╠╣╦╩╬═║\+\-\|]/;
        const matchingLines = lines.filter(l => tableChars.test(l));
        return matchingLines.length >= lines.length * 0.3;
    }

    render() {
        const parsed = this._parseMarkdown(this.content);
        return html`
            <div class="markdown-content">
                ${unsafeHTML(parsed)}
            </div>
        `;
    }
}

customElements.define('markdown-block', MarkdownBlock);

/**
 * CodeBlock 组件 - 代码块渲染
 * 支持语法高亮、语言标签、复制功能
 */
import { LitElement, html, css } from 'https://esm.sh/lit@3.2.1';
import { unsafeHTML } from 'https://esm.sh/lit@3.2.1/directives/unsafe-html.js';

export class CodeBlock extends LitElement {
    static styles = css`
        :host {
            display: block;
        }

        .code-container {
            position: relative;
            background: #0d1117;
            border-radius: var(--radius-md, 10px);
            border: 1px solid rgba(255, 255, 255, 0.08);
            overflow: hidden;
            margin: 12px 0;
        }

        .code-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 8px 12px;
            background: rgba(255, 255, 255, 0.03);
            border-bottom: 1px solid rgba(255, 255, 255, 0.06);
        }

        .code-lang {
            font-size: 0.6875rem;
            color: var(--text-tertiary, #71717a);
            text-transform: uppercase;
            font-weight: 500;
            letter-spacing: 0.05em;
        }

        .copy-btn {
            padding: 4px 8px;
            font-size: 0.6875rem;
            color: var(--text-secondary, #a1a1aa);
            background: rgba(255, 255, 255, 0.05);
            border: 1px solid rgba(255, 255, 255, 0.1);
            border-radius: var(--radius-sm, 6px);
            cursor: pointer;
            transition: all 150ms ease;
        }

        .copy-btn:hover {
            background: rgba(255, 255, 255, 0.1);
            color: var(--text-primary, #f4f4f5);
        }

        .copy-btn.copied {
            color: #22c55e;
            border-color: #22c55e;
        }

        pre {
            margin: 0;
            padding: 16px;
            overflow-x: auto;
        }

        code {
            font-family: var(--sl-font-mono, 'JetBrains Mono', monospace);
            font-size: 0.8125rem;
            line-height: 1.6;
            color: #c9d1d9;
            display: block;
        }

        /* highlight.js 代码高亮样式 (GitHub Dark 主题增强) */
        .hljs-comment,
        .hljs-quote {
            color: #8b949e;
            font-style: italic;
        }

        .hljs-keyword,
        .hljs-selector-tag,
        .hljs-meta .hljs-keyword {
            color: #ff7b72;
        }

        .hljs-string,
        .hljs-attribute,
        .hljs-meta .hljs-string {
            color: #a5d6ff;
        }

        .hljs-number,
        .hljs-literal,
        .hljs-symbol,
        .hljs-bullet {
            color: #79c0ff;
        }

        .hljs-title,
        .hljs-section,
        .hljs-selector-id {
            color: #d2a8ff;
        }

        .hljs-variable,
        .hljs-template-variable,
        .hljs-params {
            color: #ffa657;
        }

        .hljs-type,
        .hljs-class .hljs-title,
        .hljs-built_in {
            color: #7ee787;
        }

        .hljs-function {
            color: #d2a8ff;
        }

        .hljs-name,
        .hljs-tag {
            color: #7ee787;
        }

        .hljs-attr {
            color: #79c0ff;
        }

        .hljs-link,
        .hljs-meta {
            color: #79c0ff;
        }

        .hljs-regexp {
            color: #7ee787;
        }

        .hljs-deletion {
            color: #ffa198;
            background: rgba(255, 161, 152, 0.15);
        }

        .hljs-addition {
            color: #7ee787;
            background: rgba(126, 231, 135, 0.15);
        }

        .hljs-emphasis {
            font-style: italic;
        }

        .hljs-strong {
            font-weight: bold;
        }

        /* Bash/Shell 特定样式 */
        .hljs-subst {
            color: #c9d1d9;
        }

        .hljs-doctag {
            color: #7ee787;
        }

        .hljs-selector-class {
            color: #7ee787;
        }

        /* ASCII 表格样式 */
        :host([ascii]) code {
            white-space: pre;
            font-size: 0.75rem;
            line-height: 1.4;
            letter-spacing: 0;
        }

        :host([ascii]) .code-container {
            background: linear-gradient(145deg, #1a1f2e 0%, #0f1219 100%);
            border: 1px solid rgba(99, 179, 237, 0.2);
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.03);
        }

        :host([ascii]) .code-container::before {
            content: '';
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            height: 3px;
            background: linear-gradient(90deg, #3b82f6, #8b5cf6, #ec4899);
            opacity: 0.6;
        }
    `;

    static properties = {
        code: { type: String },
        language: { type: String },
        ascii: { type: Boolean, reflect: true }
    };

    constructor() {
        super();
        this.code = '';
        this.language = '';
        this.ascii = false;
        this._copied = false;
    }

    _escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    /**
     * 语言别名映射表
     * 将常见的语言别名映射到 highlight.js 支持的语言名称
     */
    static LANG_ALIASES = {
        'html': 'xml',
        'htm': 'xml',
        'vue': 'xml',
        'svg': 'xml',
        'sh': 'bash',
        'shell': 'bash',
        'zsh': 'bash',
        'console': 'bash',
        'terminal': 'bash',
        'js': 'javascript',
        'ts': 'typescript',
        'py': 'python',
        'rb': 'ruby',
        'yml': 'yaml',
        'md': 'markdown',
        'docker': 'dockerfile',
        'objc': 'objectivec',
        'objective-c': 'objectivec'
    };

    _normalizeLanguage(lang) {
        if (!lang) return null;
        const lower = lang.toLowerCase().trim();
        return CodeBlock.LANG_ALIASES[lower] || lower;
    }

    /**
     * 根据代码内容猜测语言
     */
    _guessLanguage(code) {
        if (!code) return null;
        
        const patterns = [
            { lang: 'bash', regex: /^(#!\/bin\/(ba)?sh|export\s+\w+=|pip\s+install|npm\s+|yarn\s+|brew\s+|apt\s+|curl\s+|wget\s+|chmod\s+|sudo\s+|cd\s+|ls\s+|echo\s+|cat\s+)/m },
            { lang: 'python', regex: /^(import\s+\w+|from\s+\w+\s+import|def\s+\w+\s*\(|class\s+\w+|if\s+__name__\s*==)/m },
            { lang: 'javascript', regex: /^(const\s+\w+\s*=|let\s+\w+\s*=|var\s+\w+\s*=|function\s+\w+|import\s+.*from\s+['"]|export\s+(default\s+)?)/m },
            { lang: 'typescript', regex: /^(interface\s+\w+|type\s+\w+\s*=|:\s*(string|number|boolean|any)\b)/m },
            { lang: 'markup', regex: /^(<\?xml|<!DOCTYPE|<html|<head|<body|<div|<span|<script|<style|<link|<meta)/mi },
            { lang: 'css', regex: /^(\.|#|@media|@import|@keyframes)\s*[\w-]+\s*\{/m },
            { lang: 'json', regex: /^\s*[\[{]\s*"/ },
            { lang: 'yaml', regex: /^(\w+:\s*$|\w+:\s+[\w"'\[\{])/m },
            { lang: 'sql', regex: /^(SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|FROM|WHERE|JOIN)\s+/mi },
            { lang: 'java', regex: /^(public\s+class|private\s+|protected\s+|package\s+\w+;|import\s+java\.)/m },
            { lang: 'docker', regex: /^(FROM\s+\w+|RUN\s+|COPY\s+|WORKDIR\s+|EXPOSE\s+|CMD\s+|ENTRYPOINT\s+)/m },
        ];
        
        for (const { lang, regex } of patterns) {
            if (regex.test(code)) {
                return lang;
            }
        }
        
        return null;
    }

    _highlightCode() {
        if (!this.code) return this._escapeHtml(this.code);
        
        // ASCII 表格不需要语法高亮
        if (this.ascii) {
            return this._escapeHtml(this.code);
        }
        
        // 使用 highlight.js 进行语法高亮
        if (typeof hljs === 'undefined') {
            console.warn('[CodeBlock] highlight.js not available');
            return this._escapeHtml(this.code);
        }
        
        try {
            const normalizedLang = this._normalizeLanguage(this.language);
            
            // 1. 如果指定了语言且 hljs 支持，使用指定语言
            if (normalizedLang) {
                const lang = hljs.getLanguage(normalizedLang);
                if (lang) {
                    const result = hljs.highlight(this.code, { language: normalizedLang, ignoreIllegals: true });
                    console.debug(`[CodeBlock] Highlighted with specified language: ${normalizedLang}`);
                    return result.value;
                }
                console.warn(`[CodeBlock] Language '${normalizedLang}' not supported by hljs`);
            }
            
            // 2. 使用 highlight.js 的自动语言检测
            const autoResult = hljs.highlightAuto(this.code);
            if (autoResult.language && autoResult.relevance > 0) {
                console.debug(`[CodeBlock] Auto-detected language: ${autoResult.language}, relevance: ${autoResult.relevance}`);
                return autoResult.value;
            }
            
            // 3. 自动检测失败，使用我们自己的猜测逻辑
            const guessedLang = this._guessLanguage(this.code);
            if (guessedLang) {
                const lang = hljs.getLanguage(guessedLang);
                if (lang) {
                    const result = hljs.highlight(this.code, { language: guessedLang, ignoreIllegals: true });
                    console.debug(`[CodeBlock] Highlighted with guessed language: ${guessedLang}`);
                    return result.value;
                }
            }
            
            console.debug('[CodeBlock] No language detected, returning plain text');
            return this._escapeHtml(this.code);
        } catch (err) {
            console.error('[CodeBlock] highlight.js error:', err);
            return this._escapeHtml(this.code);
        }
    }

    async _copyCode() {
        try {
            await navigator.clipboard.writeText(this.code);
            this._copied = true;
            this.requestUpdate();
            setTimeout(() => {
                this._copied = false;
                this.requestUpdate();
            }, 2000);
        } catch (err) {
            console.warn('Copy failed:', err);
        }
    }

    render() {
        const highlighted = this._highlightCode();

        return html`
            <div class="code-container">
                ${this.language ? html`
                    <div class="code-header">
                        <span class="code-lang">${this.language}</span>
                        <button class="copy-btn ${this._copied ? 'copied' : ''}" @click=${this._copyCode}>
                            ${this._copied ? '✓ 已复制' : '📋 复制'}
                        </button>
                    </div>
                ` : ''}
                <pre><code>${unsafeHTML(highlighted)}</code></pre>
            </div>
        `;
    }
}

customElements.define('code-block', CodeBlock);

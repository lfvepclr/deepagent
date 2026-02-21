/**
 * ToolBlock 组件 - 工具调用内联块
 * 独立的 Web Component，自带样式
 * 可复用于主消息和 subagent 内部
 */
import { LitElement, html, css } from 'https://esm.sh/lit@3.2.1';

export class ToolBlock extends LitElement {
    static styles = css`
        :host {
            display: block;
        }

        .tool-inline {
            border-radius: 0;
            overflow: hidden;
            font-size: 0.75rem;
            margin: 0;
            border-left: 3px solid rgba(59, 130, 246, 0.5);
            border-top: none;
            border-right: none;
            border-bottom: 1px solid var(--border-subtle, rgba(255, 255, 255, 0.04));
            background: rgba(59, 130, 246, 0.05);
        }

        :host(:last-child) .tool-inline {
            border-bottom: none;
        }

        :host([compact]) .tool-inline {
            border-left-width: 2px;
            font-size: 0.65rem;
        }

        .tool-inline-header {
            display: flex;
            align-items: center;
            gap: 6px;
            padding: 5px 10px;
            cursor: pointer;
            user-select: none;
            font-weight: 500;
            font-size: 0.75rem;
            color: #60a5fa;
            background: rgba(59, 130, 246, 0.1);
        }

        :host([compact]) .tool-inline-header {
            padding: 3px 8px;
            font-size: 0.65rem;
            gap: 4px;
        }

        .tool-inline-header:hover {
            background: rgba(59, 130, 246, 0.15);
        }

        .tool-inline.done .tool-inline-header {
            color: #22c55e;
        }

        .tool-inline-toggle {
            margin-left: auto;
            transition: transform 0.2s;
            font-size: 0.65rem;
            opacity: 0.6;
        }

        :host([compact]) .tool-inline-toggle {
            font-size: 0.55rem;
        }

        .tool-inline.expanded .tool-inline-toggle {
            transform: rotate(90deg);
        }

        .tool-inline-body {
            display: none;
            padding: 6px 10px;
            font-family: var(--sl-font-mono, monospace);
            font-size: 0.65rem;
            line-height: 1.4;
            color: var(--text-secondary, #a1a1aa);
            max-height: 120px;
            overflow-y: auto;
        }

        :host([compact]) .tool-inline-body {
            font-size: 0.6rem;
            padding: 2px 6px;
            max-height: 60px;
        }

        .tool-inline.expanded .tool-inline-body {
            display: block;
        }

        .tool-inline-label {
            font-size: 0.6rem;
            font-weight: 500;
            color: var(--text-tertiary, #71717a);
            margin-right: 2px;
        }

        :host([compact]) .tool-inline-label {
            font-size: 0.55rem;
        }

        .tool-inline-row {
            display: flex;
            flex-direction: column;
            gap: 4px;
        }

        .tool-inline-item {
            display: flex;
            flex-direction: column;
            gap: 2px;
        }

        .tool-inline-input, .tool-inline-output {
            font-size: 0.65rem;
            line-height: 1.4;
            word-break: break-all;
            white-space: pre-wrap;
        }

        :host([compact]) .tool-inline-input,
        :host([compact]) .tool-inline-output {
            font-size: 0.55rem;
            margin-right: 4px;
        }

        .tool-inline-output {
            color: #22c55e;
        }

        .tool-spinner {
            width: 10px;
            height: 10px;
            border: 1.5px solid currentColor;
            border-top-color: transparent;
            border-radius: 50%;
            animation: spin 0.8s linear infinite;
        }

        :host([compact]) .tool-spinner {
            width: 8px;
            height: 8px;
            border-width: 1px;
        }

        @keyframes spin {
            to {
                transform: rotate(360deg);
            }
        }

        .tool-screenshot-container {
            padding: 4px 8px;
            display: none;
        }

        .tool-inline.expanded .tool-screenshot-container {
            display: block;
        }

        .tool-screenshot {
            max-width: 100%;
            max-height: 200px;
            border-radius: var(--radius-sm, 6px);
            border: 1px solid var(--border-default, rgba(255, 255, 255, 0.1));
            object-fit: contain;
            background: #0d1117;
        }

        :host([compact]) .tool-screenshot {
            max-height: 120px;
        }

        .tool-screenshot:hover {
            border-color: var(--primary-500, #3b82f6);
            cursor: zoom-in;
        }
    `;

    static properties = {
        tool: { type: Object },
        done: { type: Boolean },
        compact: { type: Boolean, reflect: true }
    };

    constructor() {
        super();
        this.tool = null;
        this.done = true;
        this.compact = false;
    }

    _escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    _extractScreenshot(output) {
        if (!output) return null;
        const dataUrlMatch = output.match(/data:image\/(png|jpeg|jpg|gif|webp);base64,[A-Za-z0-9+/=]+/);
        if (dataUrlMatch) return dataUrlMatch[0];
        const pureBase64Match = output.match(/^[A-Za-z0-9+/=]{100,}$/);
        if (pureBase64Match) return `data:image/png;base64,${pureBase64Match[0]}`;
        return null;
    }

    _toggleExpand() {
        const block = this.renderRoot.querySelector('.tool-inline');
        if (block) {
            block.classList.toggle('expanded');
        }
    }

    render() {
        if (!this.tool) return html``;

        const name = this.tool.name || 'tool';
        const input = typeof this.tool.input === 'string' 
            ? this.tool.input 
            : JSON.stringify(this.tool.input || {});
        const output = typeof this.tool.output === 'string' 
            ? this.tool.output 
            : JSON.stringify(this.tool.output || '');
        const screenshot = this._extractScreenshot(output);
        const maxInputLen = this.compact ? 80 : 150;
        const maxOutputLen = this.compact ? 100 : 200;

        return html`
            <div class="tool-inline ${this.done ? 'done' : ''}">
                <div class="tool-inline-header" @click=${this._toggleExpand}>
                    ${this.done 
                        ? html`<span>✓</span>` 
                        : html`<span class="tool-spinner"></span>`}
                    <strong>🔧 ${this._escapeHtml(name)}</strong>
                    ${this.done 
                        ? html`<span>完成</span>` 
                        : html`<span>执行中…</span>`}
                    <span class="tool-inline-toggle">▸</span>
                </div>
                <div class="tool-inline-body">
                    <div class="tool-inline-row">
                        <div class="tool-inline-item">
                            <span class="tool-inline-label">入参:</span>
                            <span class="tool-inline-input">${input.slice(0, maxInputLen)}${input.length > maxInputLen ? '...' : ''}</span>
                        </div>
                        ${output ? html`
                            <div class="tool-inline-item">
                                <span class="tool-inline-label">输出:</span>
                                <span class="tool-inline-output">${output.slice(0, maxOutputLen)}${output.length > maxOutputLen ? '...' : ''}</span>
                            </div>
                        ` : ''}
                    </div>
                </div>
                ${screenshot ? html`
                    <div class="tool-screenshot-container">
                        <img src="${screenshot}" alt="截图" class="tool-screenshot" loading="lazy" />
                    </div>
                ` : ''}
            </div>
        `;
    }
}

customElements.define('tool-block', ToolBlock);

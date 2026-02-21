/**
 * MemoryBlock 组件 - 记忆内联块
 * 独立的 Web Component，自带样式
 * 展示记忆存储/检索操作
 */
import { LitElement, html, css } from 'https://esm.sh/lit@3.2.1';

export class MemoryBlock extends LitElement {
    static styles = css`
        :host {
            display: block;
        }

        .memory-inline {
            border-radius: 0;
            overflow: hidden;
            font-size: 0.75rem;
            margin: 0;
            border-left: 3px solid rgba(168, 85, 247, 0.5);
            border-top: none;
            border-right: none;
            border-bottom: 1px solid var(--border-subtle, rgba(255, 255, 255, 0.04));
            background: rgba(168, 85, 247, 0.05);
        }

        :host(:last-child) .memory-inline {
            border-bottom: none;
        }

        .memory-inline-header {
            display: flex;
            align-items: center;
            gap: 6px;
            padding: 5px 10px;
            cursor: pointer;
            user-select: none;
            font-weight: 500;
            font-size: 0.75rem;
            color: #c084fc;
            background: rgba(168, 85, 247, 0.1);
        }

        .memory-inline-header:hover {
            background: rgba(168, 85, 247, 0.15);
        }

        .memory-inline.done .memory-inline-header {
            color: #22c55e;
        }

        .memory-inline-toggle {
            margin-left: auto;
            transition: transform 0.2s;
            font-size: 0.65rem;
            opacity: 0.6;
        }

        .memory-inline.expanded .memory-inline-toggle {
            transform: rotate(90deg);
        }

        .memory-inline-body {
            display: none;
            padding: 2px 8px;
            font-family: var(--sl-font-mono, monospace);
            font-size: 0.65rem;
            line-height: 1.15;
            color: var(--text-secondary, #a1a1aa);
            max-height: 80px;
            overflow-y: auto;
            white-space: nowrap;
            word-break: break-all;
        }

        .memory-inline.expanded .memory-inline-body {
            display: block;
        }

        .memory-inline-label {
            font-size: 0.6rem;
            font-weight: 500;
            color: var(--text-tertiary, #71717a);
            margin-right: 2px;
        }

        .memory-inline-input, .memory-inline-output {
            font-size: 0.6rem;
            line-height: 1.15;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            margin-right: 8px;
        }

        .memory-inline-output {
            color: #22c55e;
        }

        .memory-spinner {
            width: 10px;
            height: 10px;
            border: 1.5px solid currentColor;
            border-top-color: transparent;
            border-radius: 50%;
            animation: spin 0.8s linear infinite;
        }

        @keyframes spin {
            to {
                transform: rotate(360deg);
            }
        }
    `;

    static properties = {
        tool: { type: Object },
        done: { type: Boolean }
    };

    constructor() {
        super();
        this.tool = null;
        this.done = true;
    }

    _escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    _toggleExpand() {
        const block = this.renderRoot.querySelector('.memory-inline');
        if (block) {
            block.classList.toggle('expanded');
        }
    }

    _getMemoryAction() {
        const name = this.tool?.name || '';
        if (name.includes('store') || name.includes('save') || name.includes('add')) {
            return { icon: '💾', label: '存储记忆' };
        } else if (name.includes('search') || name.includes('query') || name.includes('retrieve')) {
            return { icon: '🔍', label: '检索记忆' };
        } else if (name.includes('delete') || name.includes('remove')) {
            return { icon: '🗑️', label: '删除记忆' };
        }
        return { icon: '🧠', label: '记忆操作' };
    }

    render() {
        if (!this.tool) return html``;

        const { icon, label } = this._getMemoryAction();
        const input = typeof this.tool.input === 'string' 
            ? this.tool.input 
            : JSON.stringify(this.tool.input || {});
        const output = typeof this.tool.output === 'string' 
            ? this.tool.output 
            : JSON.stringify(this.tool.output || '');

        return html`
            <div class="memory-inline ${this.done ? 'done' : ''}">
                <div class="memory-inline-header" @click=${this._toggleExpand}>
                    ${this.done 
                        ? html`<span>✓</span>` 
                        : html`<span class="memory-spinner"></span>`}
                    <strong>${icon} ${label}</strong>
                    ${this.done 
                        ? html`<span>完成</span>` 
                        : html`<span>执行中…</span>`}
                    <span class="memory-inline-toggle">▸</span>
                </div>
                <div class="memory-inline-body">
                    <span class="memory-inline-label">内容:</span>
                    <span class="memory-inline-input">${input.slice(0, 150)}</span>
                    ${output ? html`
                        <span class="memory-inline-label">结果:</span>
                        <span class="memory-inline-output">${output.slice(0, 200)}</span>
                    ` : ''}
                </div>
            </div>
        `;
    }
}

customElements.define('memory-block', MemoryBlock);

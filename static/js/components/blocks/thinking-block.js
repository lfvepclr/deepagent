/**
 * 思考过程块组件 - ThinkingBlock
 * 可折叠的思考过程展示
 */
import { LitElement, html, css } from 'https://esm.sh/lit@3.2.1';

export class ThinkingBlock extends LitElement {
    static styles = css`
        :host {
            display: block;
        }

        .thinking-block {
            background: rgba(245, 158, 11, 0.1);
            border: 1px solid rgba(245, 158, 11, 0.3);
            border-radius: var(--radius-md, 10px);
            overflow: hidden;
        }

        .thinking-header {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 10px 14px;
            background: rgba(245, 158, 11, 0.15);
            color: #f59e0b;
            cursor: pointer;
            user-select: none;
            font-weight: 500;
            font-size: 0.875rem;
        }

        .thinking-header:hover {
            background: rgba(245, 158, 11, 0.2);
        }

        .thinking-header .arrow {
            transition: transform 0.2s;
        }

        .thinking-block.collapsed .thinking-header .arrow {
            transform: rotate(-90deg);
        }

        .thinking-text {
            padding: 12px 14px;
            font-size: 0.8125rem;
            line-height: 1.6;
            color: var(--text-secondary, #a1a1aa);
            white-space: pre-wrap;
            max-height: 300px;
            overflow-y: auto;
        }

        .thinking-block.collapsed .thinking-text {
            display: none;
        }
    `;

    static properties = {
        thinking: { type: String },
        collapsed: { type: Boolean }
    };

    constructor() {
        super();
        this.thinking = '';
        this.collapsed = true;
    }

    _toggle() {
        this.collapsed = !this.collapsed;
    }

    render() {
        if (!this.thinking) return '';
        
        return html`
            <div class="thinking-block ${this.collapsed ? 'collapsed' : ''}">
                <div class="thinking-header" @click=${this._toggle}>
                    <span class="arrow">▾</span>
                    <span>💭 思考过程</span>
                </div>
                <div class="thinking-text">${this.thinking}</div>
            </div>
        `;
    }
}

customElements.define('thinking-block', ThinkingBlock);

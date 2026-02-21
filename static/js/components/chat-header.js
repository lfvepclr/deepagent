/**
 * ChatHeader 组件 - 聊天头部
 * 
 * 组件层次（CSS 已下沉到子组件）：
 * - logo-block: 应用 Logo
 * - status-indicator: 连接状态指示器
 * - model-selector: 模型选择器
 * - 清空按钮（使用 Shoelace）
 */
import { LitElement, html, css } from 'https://esm.sh/lit@3.2.1';

import 'https://esm.sh/@shoelace-style/shoelace@2.20.1/dist/components/button/button.js';
import 'https://esm.sh/@shoelace-style/shoelace@2.20.1/dist/components/tooltip/tooltip.js';
import 'https://esm.sh/@shoelace-style/shoelace@2.20.1/dist/components/icon/icon.js';

// 子组件
import './blocks/logo-block.js';
import './blocks/status-indicator.js';
import './blocks/model-selector.js';

export class ChatHeader extends LitElement {
    /**
     * 精简后的样式 - 仅保留布局
     * 子组件样式已下沉到各自组件中
     */
    static styles = css`
        :host {
            display: block;
        }

        .header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 12px 20px;
            background: var(--bg-surface, #141416);
            border-bottom: 1px solid var(--border-subtle, rgba(255,255,255,0.06));
            backdrop-filter: blur(12px);
            position: relative;
        }

        .header::after {
            content: '';
            position: absolute;
            bottom: 0;
            left: 0;
            right: 0;
            height: 1px;
            background: linear-gradient(90deg, 
                transparent, 
                var(--border-emphasis, rgba(255,255,255,0.15)) 20%, 
                var(--border-emphasis, rgba(255,255,255,0.15)) 80%, 
                transparent
            );
        }

        .header-left {
            display: flex;
            align-items: center;
            gap: 16px;
        }

        .header-right {
            display: flex;
            align-items: center;
            gap: 12px;
        }

        /* 清空按钮样式 */
        sl-button::part(base) {
            font-weight: 500;
            transition: all 150ms ease;
            border-radius: var(--radius-full, 9999px) !important;
            padding: 6px 14px !important;
        }

        sl-button[variant="neutral"]::part(base) {
            background: var(--bg-overlay, #242428);
            border: 1px solid var(--border-subtle, rgba(255,255,255,0.06));
            color: var(--text-secondary, #a1a1aa);
        }

        sl-button[variant="neutral"]::part(base):hover {
            background: rgba(239, 68, 68, 0.12);
            border-color: rgba(239, 68, 68, 0.25);
            color: var(--danger, #ef4444);
            transform: translateY(-1px);
        }

        sl-button[variant="neutral"]::part(base):active {
            transform: scale(0.98) translateY(0);
        }

        sl-tooltip::part(base) {
            --sl-tooltip-background-color: var(--bg-surface, #141416);
            --sl-tooltip-color: var(--text-primary, #f4f4f5);
            font-size: 0.75rem;
        }

        @media (max-width: 768px) {
            .header {
                padding: 10px 16px;
            }
        }
    `;

    static properties = {
        connected: { type: Boolean },
        loading: { type: Boolean },
        currentModel: { type: String, attribute: 'current-model' },
        modelGroups: { type: Array, attribute: false }
    };

    constructor() {
        super();
        this.connected = false;
        this.loading = false;
        this.currentModel = '';
        this.modelGroups = [];
    }

    _handleClear() {
        this.dispatchEvent(new CustomEvent('clear', { bubbles: true, composed: true }));
    }

    _handleModelChange(e) {
        // model-selector 组件已经发出了带有 detail.model 的事件，直接转发
        this.dispatchEvent(new CustomEvent('model-change', { 
            detail: e.detail,
            bubbles: true, 
            composed: true 
        }));
    }

    render() {
        const status = this.connected ? 'connected' : 'error';

        return html`
            <header class="header">
                <div class="header-left">
                    <logo-block title="DeepAgent"></logo-block>
                </div>
                <div class="header-right">
                    <status-indicator 
                        status=${status}
                        ?loading=${this.loading}
                    ></status-indicator>
                    <sl-tooltip content="清空对话" placement="bottom">
                        <sl-button 
                            size="small" 
                            variant="neutral"
                            @click=${this._handleClear}
                        >
                            <sl-icon slot="prefix" name="trash3"></sl-icon>
                            清空
                        </sl-button>
                    </sl-tooltip>
                    <model-selector
                        .value=${this.currentModel}
                        .modelGroups=${this.modelGroups}
                        @model-change=${this._handleModelChange}
                    ></model-selector>
                </div>
            </header>
        `;
    }
}

customElements.define('chat-header', ChatHeader);

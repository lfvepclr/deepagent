/**
 * StatusIndicator 组件 - 连接状态指示器
 * 显示连接状态：idle、connecting、connected、busy、error
 */
import { LitElement, html, css } from 'https://esm.sh/lit@3.2.1';

export class StatusIndicator extends LitElement {
    static styles = css`
        :host {
            display: inline-flex;
        }

        .status-indicator {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 6px 14px;
            background: var(--bg-overlay, #242428);
            border-radius: var(--radius-full, 9999px);
            font-size: 0.75rem;
            color: var(--text-secondary, #a1a1aa);
            border: 1px solid var(--border-subtle, rgba(255,255,255,0.06));
            font-weight: 500;
            transition: all 150ms ease;
            cursor: default;
        }

        .status-indicator:hover {
            border-color: var(--border-default, rgba(255,255,255,0.1));
            background: var(--gray-800, #27272a);
        }

        .status-dot {
            width: 8px;
            height: 8px;
            border-radius: 50%;
            transition: all 250ms ease;
            flex-shrink: 0;
        }

        .status-dot.idle { 
            background: var(--gray-500, #71717a);
        }

        .status-dot.connecting,
        .status-dot.busy {
            background: var(--warning, #f59e0b);
            animation: pulse 1.5s ease-in-out infinite;
            box-shadow: 0 0 8px var(--warning, #f59e0b);
        }

        .status-dot.connected { 
            background: var(--success, #10b981);
            box-shadow: 0 0 8px var(--success, #10b981);
        }

        .status-dot.error { 
            background: var(--danger, #ef4444);
            box-shadow: 0 0 8px var(--danger, #ef4444);
        }

        @keyframes pulse {
            0%, 100% { opacity: 1; transform: scale(1); }
            50% { opacity: 0.6; transform: scale(0.95); }
        }

        @media (max-width: 768px) {
            :host {
                display: none;
            }
        }
    `;

    static properties = {
        status: { type: String },
        loading: { type: Boolean }
    };

    constructor() {
        super();
        this.status = 'idle';
        this.loading = false;
    }

    render() {
        const statusClass = this.loading ? 'busy' : this.status;
        const statusText = this._getStatusText();

        return html`
            <div class="status-indicator">
                <span class="status-dot ${statusClass}"></span>
                <span>${statusText}</span>
            </div>
        `;
    }

    _getStatusText() {
        if (this.loading) return '处理中';
        switch (this.status) {
            case 'connected': return '已连接';
            case 'connecting': return '连接中';
            case 'error': return '未连接';
            default: return '空闲';
        }
    }
}

customElements.define('status-indicator', StatusIndicator);

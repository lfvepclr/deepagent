/**
 * AvatarBlock 组件 - 头像
 * 支持用户和 AI 两种类型
 */
import { LitElement, html, css } from 'https://esm.sh/lit@3.2.1';

export class AvatarBlock extends LitElement {
    static styles = css`
        :host {
            display: block;
        }

        .avatar {
            flex-shrink: 0;
            width: 32px;
            height: 32px;
            border-radius: var(--radius-md, 10px);
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 0.875rem;
            font-weight: 600;
        }

        :host([type="user"]) .avatar {
            background: linear-gradient(135deg, #3b82f6, #1d4ed8);
            color: white;
        }

        :host([type="assistant"]) .avatar {
            background: linear-gradient(135deg, #10b981, #059669);
            color: white;
        }

        :host([size="small"]) .avatar {
            width: 28px;
            height: 28px;
            font-size: 0.75rem;
        }

        :host([size="large"]) .avatar {
            width: 40px;
            height: 40px;
            font-size: 1rem;
        }
    `;

    static properties = {
        type: { type: String, reflect: true },
        size: { type: String, reflect: true },
        label: { type: String }
    };

    constructor() {
        super();
        this.type = 'assistant';
        this.size = 'medium';
        this.label = '';
    }

    render() {
        const displayLabel = this.label || (this.type === 'user' ? 'U' : 'AI');
        return html`<div class="avatar">${displayLabel}</div>`;
    }
}

customElements.define('avatar-block', AvatarBlock);

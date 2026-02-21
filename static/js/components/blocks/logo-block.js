/**
 * LogoBlock 组件 - 应用 Logo
 * 显示应用图标和标题
 */
import { LitElement, html, css } from 'https://esm.sh/lit@3.2.1';

export class LogoBlock extends LitElement {
    static styles = css`
        :host {
            display: inline-flex;
        }

        .logo {
            display: flex;
            align-items: center;
            gap: 10px;
        }

        .logo-icon {
            width: 32px;
            height: 32px;
            background: linear-gradient(135deg, var(--primary-500, #3b82f6), var(--primary-700, #1d4ed8));
            border-radius: var(--radius-md, 10px);
            display: flex;
            align-items: center;
            justify-content: center;
            box-shadow: var(--shadow-glow, 0 0 20px rgba(59,130,246,0.3));
        }

        .logo-icon svg {
            width: 18px;
            height: 18px;
            color: white;
        }

        .title {
            margin: 0;
            font-size: 1.125rem;
            font-weight: 600;
            color: var(--text-primary, #f4f4f5);
            letter-spacing: -0.01em;
        }
    `;

    static properties = {
        title: { type: String }
    };

    constructor() {
        super();
        this.title = 'DeepAgent';
    }

    render() {
        return html`
            <div class="logo">
                <div class="logo-icon">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M12 2L2 7l10 5 10-5-10-5z"/>
                        <path d="M2 17l10 5 10-5"/>
                        <path d="M2 12l10 5 10-5"/>
                    </svg>
                </div>
                <h1 class="title">${this.title}</h1>
            </div>
        `;
    }
}

customElements.define('logo-block', LogoBlock);

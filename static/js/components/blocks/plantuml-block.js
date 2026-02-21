/**
 * PlantUML 图表组件
 * 支持 PlantUML 代码渲染为 SVG 图表
 * 使用 PlantUML 在线服务进行渲染
 */
import { LitElement, html, css } from 'https://esm.sh/lit@3.2.1';

export class PlantumlBlock extends LitElement {
    static styles = css`
        :host {
            display: block;
        }

        .plantuml-container {
            position: relative;
            margin: 12px 0;
            border-radius: var(--radius-md, 10px);
            border: 1px solid var(--border-default, rgba(255, 255, 255, 0.1));
            background: #0d1117;
            overflow: hidden;
        }

        .plantuml-toggle {
            position: absolute;
            top: 8px;
            right: 8px;
            z-index: 10;
            padding: 4px 10px;
            font-size: 0.75rem;
            font-weight: 500;
            color: var(--text-secondary, #a1a1aa);
            background: rgba(255, 255, 255, 0.1);
            border: 1px solid var(--border-default, rgba(255, 255, 255, 0.1));
            border-radius: var(--radius-sm, 6px);
            cursor: pointer;
            transition: all 150ms ease;
        }

        .plantuml-toggle:hover {
            background: rgba(255, 255, 255, 0.15);
            color: var(--text-primary, #f4f4f5);
        }

        .plantuml-diagram {
            padding: 16px;
            display: flex;
            justify-content: center;
            align-items: center;
            min-height: 100px;
            overflow-x: auto;
        }

        .plantuml-diagram img {
            max-width: 100%;
            height: auto;
        }

        .plantuml-code {
            padding: 0;
        }

        .plantuml-code pre {
            margin: 0;
            border: none;
            border-radius: 0;
            background: #0d1117;
            padding: 16px;
            overflow-x: auto;
        }

        .plantuml-code code {
            font-family: var(--sl-font-mono, 'JetBrains Mono', monospace);
            font-size: 0.8125rem;
            line-height: 1.6;
            color: #c9d1d9;
        }

        .hidden {
            display: none;
        }

        .plantuml-loading {
            padding: 16px;
            color: var(--text-secondary, #a1a1aa);
            font-size: 0.875rem;
            text-align: center;
        }

        .plantuml-loading::after {
            content: '';
            display: inline-block;
            width: 12px;
            height: 12px;
            margin-left: 8px;
            border: 2px solid currentColor;
            border-top-color: transparent;
            border-radius: 50%;
            animation: spin 0.8s linear infinite;
        }

        @keyframes spin {
            to {
                transform: rotate(360deg);
            }
        }

        .plantuml-error {
            padding: 16px;
            color: #fca5a5;
            font-size: 0.875rem;
            text-align: center;
        }
    `;

    static properties = {
        code: { type: String },
        showDiagram: { type: Boolean }
    };

    constructor() {
        super();
        this.code = '';
        this.showDiagram = true;
        this._svgUrl = null;
        this._loading = false;
        this._error = null;
    }

    updated(changedProperties) {
        if (changedProperties.has('code') && this.code) {
            this._renderDiagram();
        }
    }

    _toggle() {
        this.showDiagram = !this.showDiagram;
    }

    _encodePlantUML(code) {
        const deflate = (data) => {
            const encoded = [];
            for (let i = 0; i < data.length; i++) {
                encoded.push(data.charCodeAt(i));
            }
            return encoded;
        };

        const encode64 = (data) => {
            const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
            let result = '';
            for (let i = 0; i < data.length; i += 3) {
                const b1 = data[i] || 0;
                const b2 = data[i + 1] || 0;
                const b3 = data[i + 2] || 0;
                result += chars.charAt(b1 >> 2);
                result += chars.charAt(((b1 & 0x3) << 4) | (b2 >> 4));
                result += chars.charAt(((b2 & 0xF) << 2) | (b3 >> 6));
                result += chars.charAt(b3 & 0x3F);
            }
            return result;
        };

        const utf8Encode = (str) => {
            return unescape(encodeURIComponent(str));
        };

        const deflated = deflate(utf8Encode(code));
        return encode64(deflated);
    }

    async _renderDiagram() {
        if (!this.code) return;

        this._loading = true;
        this._error = null;
        this.requestUpdate();

        try {
            const encoded = this._encodePlantUML(this.code);
            this._svgUrl = `https://www.plantuml.com/plantuml/svg/${encoded}`;
            this._loading = false;
        } catch (err) {
            console.warn('PlantUML encode error:', err);
            this._error = err.message || 'PlantUML 编码失败';
            this._loading = false;
        }
        this.requestUpdate();
    }

    render() {
        return html`
            <div class="plantuml-container">
                <button class="plantuml-toggle" @click=${this._toggle}>
                    ${this.showDiagram ? '📝 代码' : '📊 图表'}
                </button>
                
                <div class="plantuml-diagram ${this.showDiagram ? '' : 'hidden'}">
                    ${this._loading ? html`
                        <div class="plantuml-loading">渲染中</div>
                    ` : this._error ? html`
                        <div class="plantuml-error">⚠️ ${this._error}</div>
                    ` : this._svgUrl ? html`
                        <img src="${this._svgUrl}" alt="PlantUML Diagram" @error=${this._onImageError} />
                    ` : ''}
                </div>
                
                <div class="plantuml-code ${this.showDiagram ? 'hidden' : ''}">
                    <pre><code>${this.code}</code></pre>
                </div>
            </div>
        `;
    }

    _onImageError() {
        this._error = 'PlantUML 图表加载失败';
        this.requestUpdate();
    }
}

customElements.define('plantuml-block', PlantumlBlock);

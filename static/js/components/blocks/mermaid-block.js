/**
 * Mermaid 图表组件
 * 支持 Mermaid 代码渲染为 SVG 图表
 */
import { LitElement, html, css } from 'https://esm.sh/lit@3.2.1';

export class MermaidBlock extends LitElement {
    static styles = css`
        :host {
            display: block;
        }

        .mermaid-container {
            position: relative;
            margin: 12px 0;
            border-radius: var(--radius-md, 10px);
            border: 1px solid var(--border-default, rgba(255, 255, 255, 0.1));
            background: #0d1117;
            overflow: hidden;
        }

        .mermaid-toggle {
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

        .mermaid-toggle:hover {
            background: rgba(255, 255, 255, 0.15);
            color: var(--text-primary, #f4f4f5);
        }

        .mermaid-diagram {
            padding: 16px;
            display: flex;
            justify-content: center;
            align-items: center;
            min-height: 100px;
            overflow-x: auto;
        }

        .mermaid-diagram svg {
            max-width: 100%;
            height: auto;
        }

        .mermaid-code {
            padding: 0;
        }

        .mermaid-code pre {
            margin: 0;
            border: none;
            border-radius: 0;
            background: #0d1117;
            padding: 16px;
            overflow-x: auto;
        }

        .mermaid-code code {
            font-family: var(--sl-font-mono, 'JetBrains Mono', monospace);
            font-size: 0.8125rem;
            line-height: 1.6;
            color: #c9d1d9;
        }

        .hidden {
            display: none;
        }

        .mermaid-error {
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
        this._rendered = false;
        this._error = null;
    }

    firstUpdated() {
        this._renderDiagram();
    }

    updated(changedProperties) {
        if (changedProperties.has('code') && this.code && !this._rendered) {
            this._renderDiagram();
        }
    }

    _toggle() {
        this.showDiagram = !this.showDiagram;
    }

    async _renderDiagram() {
        if (!this.code || this._rendered) return;

        const container = this.renderRoot.querySelector('.mermaid-diagram');
        if (!container) return;

        if (typeof mermaid !== 'undefined') {
            const id = `mermaid-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
            try {
                const { svg } = await mermaid.render(id, this.code);
                container.innerHTML = svg;
                this._rendered = true;
            } catch (err) {
                console.warn('Mermaid render error:', err);
                this._error = err.message || 'Mermaid 渲染失败';
                this.requestUpdate();
            }
        } else {
            this._error = 'Mermaid 库未加载';
            this.requestUpdate();
        }
    }

    render() {
        return html`
            <div class="mermaid-container">
                <button class="mermaid-toggle" @click=${this._toggle}>
                    ${this.showDiagram ? '📝 代码' : '📊 图表'}
                </button>
                
                <div class="mermaid-diagram ${this.showDiagram ? '' : 'hidden'}">
                    ${this._error ? html`
                        <div class="mermaid-error">⚠️ ${this._error}</div>
                    ` : ''}
                </div>
                
                <div class="mermaid-code ${this.showDiagram ? 'hidden' : ''}">
                    <pre><code>${this.code}</code></pre>
                </div>
            </div>
        `;
    }
}

customElements.define('mermaid-block', MermaidBlock);

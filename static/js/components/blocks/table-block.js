/**
 * TableBlock 组件 - 表格渲染
 * 支持标准表格和 ASCII 表格
 */
import { LitElement, html, css } from 'https://esm.sh/lit@3.2.1';
import { unsafeHTML } from 'https://esm.sh/lit@3.2.1/directives/unsafe-html.js';

export class TableBlock extends LitElement {
    static styles = css`
        :host {
            display: block;
        }

        table {
            width: 100%;
            border-collapse: collapse;
            margin: 12px 0;
            font-size: 0.875rem;
            overflow: hidden;
            border-radius: var(--radius-md, 10px);
            border: 1px solid var(--border-default, rgba(255, 255, 255, 0.1));
        }

        thead {
            background: rgba(59, 130, 246, 0.1);
        }

        th {
            padding: 10px 14px;
            text-align: left;
            font-weight: 600;
            color: var(--primary-300, #93c5fd);
            border-bottom: 1px solid var(--border-default, rgba(255, 255, 255, 0.1));
        }

        td {
            padding: 10px 14px;
            border-bottom: 1px solid var(--border-subtle, rgba(255, 255, 255, 0.05));
        }

        tr:last-child td {
            border-bottom: none;
        }

        tr:nth-child(even) {
            background: rgba(255, 255, 255, 0.02);
        }

        tr:hover {
            background: rgba(255, 255, 255, 0.04);
        }

        /* ASCII 表格样式 */
        :host([ascii]) .ascii-table {
            white-space: pre;
            font-family: 'SF Mono', 'JetBrains Mono', Monaco, Consolas, monospace;
            font-size: 0.75rem;
            line-height: 1.4;
            letter-spacing: 0;
            color: #c9d1d9;
            background: linear-gradient(145deg, #1a1f2e 0%, #0f1219 100%);
            border: 1px solid rgba(99, 179, 237, 0.2);
            border-radius: var(--radius-md, 10px);
            padding: 14px 18px;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.03);
            position: relative;
            overflow: auto;
        }

        :host([ascii]) .ascii-table::before {
            content: '';
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            height: 3px;
            background: linear-gradient(90deg, #3b82f6, #8b5cf6, #ec4899);
            opacity: 0.6;
        }

        @media (max-width: 640px) {
            table {
                font-size: 0.8125rem;
            }

            th, td {
                padding: 8px 10px;
            }
        }
    `;

    static properties = {
        data: { type: Array },
        headers: { type: Array },
        ascii: { type: Boolean, reflect: true },
        asciiContent: { type: String }
    };

    constructor() {
        super();
        this.data = [];
        this.headers = [];
        this.ascii = false;
        this.asciiContent = '';
    }

    render() {
        if (this.ascii && this.asciiContent) {
            return html`<pre class="ascii-table">${this.asciiContent}</pre>`;
        }

        if (!this.data || this.data.length === 0) {
            return html`<slot></slot>`;
        }

        return html`
            <table>
                ${this.headers && this.headers.length > 0 ? html`
                    <thead>
                        <tr>
                            ${this.headers.map(h => html`<th>${h}</th>`)}
                        </tr>
                    </thead>
                ` : ''}
                <tbody>
                    ${this.data.map(row => html`
                        <tr>
                            ${(Array.isArray(row) ? row : Object.values(row)).map(cell => html`<td>${cell}</td>`)}
                        </tr>
                    `)}
                </tbody>
            </table>
        `;
    }
}

customElements.define('table-block', TableBlock);

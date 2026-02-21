/**
 * ModelSelector 组件 - 模型选择器
 * 支持分组显示模型列表
 */
import { LitElement, html, css } from 'https://esm.sh/lit@3.2.1';

import 'https://esm.sh/@shoelace-style/shoelace@2.20.1/dist/components/select/select.js';
import 'https://esm.sh/@shoelace-style/shoelace@2.20.1/dist/components/option/option.js';
import 'https://esm.sh/@shoelace-style/shoelace@2.20.1/dist/components/divider/divider.js';

function formatModelName(model) {
    if (!model) return '';
    if (model.includes('/')) {
        return model.split('/').pop();
    }
    return model;
}

export class ModelSelector extends LitElement {
    static styles = css`
        :host {
            display: inline-block;
        }

        sl-select {
            --sl-input-background-color: var(--bg-overlay, #242428);
            --sl-input-border-color: var(--border-default, rgba(255,255,255,0.1));
            min-width: 180px;
        }

        sl-select::part(combobox) {
            border-radius: var(--radius-md, 10px);
        }

        sl-select::part(combobox):hover {
            border-color: var(--border-emphasis, rgba(255,255,255,0.15));
        }

        sl-select::part(listbox) {
            z-index: 1000;
            min-width: max-content;
            background: var(--bg-surface, #141416);
            border: 1px solid var(--border-default, rgba(255,255,255,0.1));
            box-shadow: var(--shadow-lg, 0 10px 40px rgba(0,0,0,0.5));
        }

        sl-select small {
            display: block;
            padding: 8px 12px 4px;
            font-size: 0.7rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            color: var(--text-tertiary, #71717a);
            pointer-events: none;
        }

        sl-select sl-divider {
            --spacing: 4px;
            --color: var(--border-subtle, rgba(255,255,255,0.06));
        }

        sl-select sl-option {
            white-space: nowrap;
        }

        sl-select sl-option::part(label) {
            white-space: nowrap;
            overflow: visible;
        }

        @media (max-width: 768px) {
            sl-select {
                min-width: 140px;
            }
        }
    `;

    static properties = {
        value: { type: String },
        modelGroups: { type: Array, attribute: false }
    };

    constructor() {
        super();
        this.value = '';
        this.modelGroups = [];
    }

    _handleChange(e) {
        const model = e.target.value;
        if (!model) return;
        
        this.dispatchEvent(new CustomEvent('model-change', { 
            detail: { model },
            bubbles: true, 
            composed: true 
        }));
    }

    render() {
        return html`
            <sl-select 
                placeholder="选择模型" 
                size="small"
                @sl-change=${this._handleChange}
                .value=${this.value}
                hoist
                placement="bottom-end"
            >
                ${(this.modelGroups || []).map((group, groupIndex) => html`
                    ${groupIndex > 0 ? html`<sl-divider></sl-divider>` : ''}
                    <small>${group.prefix}</small>
                    ${(group.models || []).map(model => html`
                        <sl-option value=${model}>${formatModelName(model)}</sl-option>
                    `)}
                `)}
            </sl-select>
        `;
    }
}

customElements.define('model-selector', ModelSelector);

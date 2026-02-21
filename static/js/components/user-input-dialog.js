/**
 * 用户输入对话框 - UserInputDialog
 * 参考 web.txt 最佳实践
 * 支持单选、多选、文本输入
 */
import { LitElement, html, css } from 'https://esm.sh/lit@3.2.1';

export class UserInputDialog extends LitElement {
    static styles = css`
        :host {
            position: fixed;
            inset: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            background: rgba(0,0,0,0.5);
            z-index: 1000;
        }
        
        .dialog {
            background: var(--sl-color-gray-800, #252525);
            border-radius: 12px;
            padding: 24px;
            max-width: 500px;
            width: 90%;
            box-shadow: 0 20px 25px -5px rgba(0,0,0,0.3);
        }
        
        .question {
            font-size: 18px;
            font-weight: 600;
            margin-bottom: 16px;
            color: var(--sl-color-gray-100, #e5e5e5);
        }
        
        .options {
            display: flex;
            flex-direction: column;
            gap: 8px;
            margin-bottom: 16px;
        }
        
        .option {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 12px;
            background: var(--sl-color-gray-700, #333);
            border-radius: 8px;
            cursor: pointer;
            transition: background 0.2s;
        }
        
        .option:hover {
            background: var(--sl-color-gray-600, #444);
        }
        
        .text-input {
            width: 100%;
            padding: 12px;
            background: var(--sl-color-gray-900, #1a1a1a);
            border: 1px solid var(--sl-color-gray-600, #444);
            border-radius: 8px;
            color: var(--sl-color-gray-100, #e5e5e5);
            font-size: 14px;
            margin-bottom: 16px;
        }
        
        .text-input:focus {
            outline: none;
            border-color: var(--sl-color-primary-600, #2563eb);
        }
        
        .actions {
            display: flex;
            justify-content: flex-end;
            gap: 8px;
        }
    `;

    static properties = {
        request: { type: Object }
    };

    constructor() {
        super();
        this.request = null;
    }

    _handleSubmit() {
        const inputType = this.request?.inputType;
        
        if (inputType === 'radio' || inputType === 'checkbox') {
            const selected = [];
            this.renderRoot.querySelectorAll('sl-checkbox, sl-radio').forEach(el => {
                if (el.checked) {
                    selected.push(el.value);
                }
            });
            
            this.dispatchEvent(new CustomEvent('submit', {
                detail: {
                    requestId: this.request?.requestId,
                    value: inputType === 'radio' ? selected[0] : selected
                }
            }));
        } else {
            const input = this.renderRoot.querySelector('.text-input');
            this.dispatchEvent(new CustomEvent('submit', {
                detail: {
                    requestId: this.request?.requestId,
                    value: input?.value || ''
                }
            }));
        }
    }

    render() {
        if (!this.request) return html``;
        
        const { question, inputType, options } = this.request;
        
        return html`
            <div class="dialog" part="dialog">
                <div class="question" part="question">${question}</div>
                
                ${inputType === 'radio' ? html`
                    <div class="options" part="options">
                        ${(options || []).map(opt => html`
                            <label class="option">
                                <sl-radio name="option" value=${opt} part="radio">${opt}</sl-radio>
                            </label>
                        `)}
                    </div>
                ` : ''}
                
                ${inputType === 'checkbox' ? html`
                    <div class="options" part="options">
                        ${(options || []).map(opt => html`
                            <label class="option">
                                <sl-checkbox value=${opt} part="checkbox">${opt}</sl-checkbox>
                            </label>
                        `)}
                    </div>
                ` : ''}
                
                ${inputType === 'text' ? html`
                    <input 
                        type="text" 
                        class="text-input" 
                        placeholder="请输入..."
                        part="input"
                    >
                ` : ''}
                
                <div class="actions" part="actions">
                    <sl-button variant="primary" @click=${this._handleSubmit}>
                        确认
                    </sl-button>
                </div>
            </div>
        `;
    }
}

customElements.define('user-input-dialog', UserInputDialog);

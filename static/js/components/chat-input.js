/**
 * 输入组件 - ChatInput
 * 使用 Shoelace + Lit
 */
import { LitElement, html, css } from 'https://esm.sh/lit@3.2.1';
import { currentModel } from '../store/chat-store.js';

// 手动导入 Shoelace 组件
import 'https://esm.sh/@shoelace-style/shoelace@2.20.1/dist/components/textarea/textarea.js';
import 'https://esm.sh/@shoelace-style/shoelace@2.20.1/dist/components/button/button.js';
import 'https://esm.sh/@shoelace-style/shoelace@2.20.1/dist/components/icon/icon.js';
import 'https://esm.sh/@shoelace-style/shoelace@2.20.1/dist/components/spinner/spinner.js';

export class ChatInput extends LitElement {
    static styles = css`
        :host {
            display: block;
            padding: 16px 24px 20px;
            background: linear-gradient(to top, var(--bg-surface, #141416) 0%, transparent 100%);
            position: relative;
        }
        
        :host::before {
            content: '';
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            height: 1px;
            background: linear-gradient(90deg, 
                transparent, 
                var(--border-default, rgba(255,255,255,0.1)) 20%, 
                var(--border-default, rgba(255,255,255,0.1)) 80%, 
                transparent
            );
        }
        
        .input-container {
            max-width: 900px;
            margin: 0 auto;
        }
        
        .input-wrapper {
            display: flex;
            gap: 12px;
            align-items: flex-end;
            background: var(--bg-elevated, #1c1c1f);
            border-radius: var(--radius-xl, 24px);
            padding: 8px 8px 8px 20px;
            border: 1px solid var(--border-subtle, rgba(255,255,255,0.06));
            transition: all var(--transition-normal, 250ms ease);
            box-shadow: var(--shadow-md, 0 4px 12px rgba(0,0,0,0.3));
        }
        
        .input-wrapper:focus-within {
            border-color: var(--primary-500, #3b82f6);
            box-shadow: var(--shadow-lg, 0 8px 24px rgba(0,0,0,0.4)), 
                        0 0 0 3px rgba(59, 130, 246, 0.1);
        }
        
        .input-wrapper:has(:disabled) {
            opacity: 0.7;
        }
        
        .textarea-wrapper {
            flex: 1;
            display: flex;
            align-items: center;
        }
        
        sl-textarea {
            --sl-input-background-color: transparent;
            --sl-input-border-color: transparent;
            --sl-input-border-radius: 0;
            --sl-input-color: var(--text-primary, #f4f4f5);
            --sl-input-font-size: 0.9375rem;
            --sl-input-line-height: 1.6;
            --sl-input-padding-small: 8px 0;
            --sl-input-padding-medium: 10px 0;
            --sl-input-padding-large: 12px 0;
            width: 100%;
        }
        
        sl-textarea::part(textarea) {
            background: transparent !important;
            border: none !important;
            box-shadow: none !important;
            resize: none;
            min-height: 24px;
            max-height: 200px;
            padding: 8px 0;
        }
        
        sl-textarea::part(textarea)::placeholder {
            color: var(--text-tertiary, #71717a);
        }
        
        sl-textarea::part(textarea):focus {
            outline: none;
        }
        
        .send-button {
            flex-shrink: 0;
            width: 44px;
            height: 44px;
            border-radius: var(--radius-lg, 16px);
            border: none;
            background: linear-gradient(135deg, var(--primary-500, #3b82f6), var(--primary-700, #1d4ed8));
            color: white;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: all var(--transition-fast, 150ms ease);
            box-shadow: 0 2px 8px rgba(59, 130, 246, 0.3);
        }
        
        .send-button:hover:not(:disabled) {
            transform: scale(1.05);
            box-shadow: 0 4px 16px rgba(59, 130, 246, 0.4);
        }
        
        .send-button:active:not(:disabled) {
            transform: scale(0.98);
        }
        
        .send-button:disabled {
            background: var(--gray-700, #3f3f46);
            cursor: not-allowed;
            box-shadow: none;
        }
        
        .send-button sl-icon {
            font-size: 1.25rem;
            transition: transform var(--transition-fast, 150ms ease);
        }
        
        .send-button:hover:not(:disabled) sl-icon {
            transform: translateX(2px);
        }
        
        .hint {
            text-align: center;
            font-size: 0.75rem;
            color: var(--text-tertiary, #71717a);
            margin-top: 10px;
            opacity: 0.7;
        }
        
        .hint kbd {
            background: var(--bg-overlay, #242428);
            padding: 2px 6px;
            border-radius: var(--radius-sm, 6px);
            font-family: inherit;
            font-size: 0.6875rem;
            border: 1px solid var(--border-subtle, rgba(255,255,255,0.06));
        }
        
        /* ==================== 响应式 ==================== */
        @media (max-width: 768px) {
            :host {
                padding: 12px 16px 16px;
            }
            
            .input-wrapper {
                padding: 6px 6px 6px 16px;
            }
            
            .send-button {
                width: 40px;
                height: 40px;
            }
            
            .hint {
                display: none;
            }
        }
    `;

    static properties = {
        disabled: { type: Boolean, reflect: true }
    };

    constructor() {
        super();
        this.disabled = false;
    }

    _handleSend() {
        const textarea = this.renderRoot.querySelector('sl-textarea');
        if (!textarea) return;
        
        const text = textarea.value.trim();
        if (!text || this.disabled) return;
        
        this.dispatchEvent(new CustomEvent('send', {
            detail: { 
                text: text,
                model: currentModel.value
            },
            bubbles: true,
            composed: true
        }));
        
        textarea.value = '';
    }

    _handleKeydown(e) {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            this._handleSend();
        }
    }

    render() {
        return html`
            <div class="input-container">
                <div class="input-wrapper">
                    <div class="textarea-wrapper">
                        <sl-textarea 
                            placeholder="输入消息..."
                            resize="auto"
                            rows="1"
                            ?disabled=${this.disabled}
                            @keydown=${this._handleKeydown}
                            part="input"
                        ></sl-textarea>
                    </div>
                    <button 
                        class="send-button"
                        ?disabled=${this.disabled}
                        @click=${this._handleSend}
                        part="send-btn"
                        aria-label="发送消息"
                    >
                        <sl-icon name=${this.disabled ? "spinner" : "send"}></sl-icon>
                    </button>
                </div>
               
            </div>
        `;
    }
}

customElements.define('chat-input', ChatInput);

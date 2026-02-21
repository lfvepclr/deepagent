/**
 * ChatBody 组件 - 消息区域
 * 负责渲染消息列表，每条消息委托给 chat-message 组件
 */
import { LitElement, html, css } from 'https://esm.sh/lit@3.2.1';

import 'https://esm.sh/@shoelace-style/shoelace@2.20.1/dist/components/icon/icon.js';

import './chat-message.js';
import './blocks/thinking-block.js';
import './blocks/tool-block.js';
import './blocks/memory-block.js';
import './blocks/subagent-block.js';
import './blocks/a2ui-block.js';

export class ChatBody extends LitElement {
    static styles = css`
        :host {
            display: block;
            overflow-y: auto;
            padding: 24px 32px;
            scroll-behavior: smooth;
        }

        .messages-container {
            display: flex;
            flex-direction: column;
            gap: 20px;
        }

        .empty-state {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            height: 100%;
            min-height: 400px;
            color: var(--text-tertiary, #71717a);
            gap: 16px;
            padding: 40px;
            text-align: center;
        }

        .empty-state sl-icon {
            font-size: 4rem;
            opacity: 0.5;
            color: var(--primary-500, #3b82f6);
        }

        .empty-state p {
            font-size: 1rem;
            color: var(--text-secondary, #a1a1aa);
            margin: 0;
        }

        .empty-state .hint {
            font-size: 0.875rem;
            color: var(--text-tertiary, #71717a);
            max-width: 300px;
        }

        .streaming-blocks {
            display: flex;
            flex-direction: column;
            gap: 12px;
            margin-top: 8px;
        }

        @media (max-width: 768px) {
            :host {
                padding: 16px;
            }

            .messages-container {
                gap: 16px;
            }
        }
    `;

    static properties = {
        messages: { type: Array },
        thinking: { type: String },
        toolBlocks: { type: Array, attribute: false },
        memoryBlocks: { type: Array, attribute: false },
        subagentBlocks: { type: Array, attribute: false },
        a2uiComponents: { type: Array, attribute: false }
    };

    constructor() {
        super();
        this.messages = [];
        this.thinking = null;
        this.toolBlocks = [];
        this.memoryBlocks = [];
        this.subagentBlocks = [];
        this.a2uiComponents = [];
    }

    updated(changedProperties) {
        if (changedProperties.has('messages') || 
            changedProperties.has('toolBlocks') ||
            changedProperties.has('thinking')) {
            this.scrollToBottom();
        }
    }

    scrollToBottom() {
        this.updateComplete.then(() => {
            this.scrollTop = this.scrollHeight;
        });
    }

    _hasContent() {
        return (this.messages && this.messages.length > 0) ||
               (this.toolBlocks && this.toolBlocks.length > 0) ||
               (this.memoryBlocks && this.memoryBlocks.length > 0) ||
               (this.subagentBlocks && this.subagentBlocks.length > 0) ||
               this.thinking;
    }

    render() {
        if (!this._hasContent()) {
            return html`
                <div class="empty-state">
                    <sl-icon name="chat-dots"></sl-icon>
                    <p>开始与 DeepAgent 对话</p>
                    <p class="hint">输入问题，让 AI 助手帮助您解决问题</p>
                </div>
            `;
        }

        return html`
            <div class="messages-container">
                ${(this.messages || []).map(msg => html`
                    <chat-message .message=${msg}></chat-message>
                `)}
                
                ${this._renderStreamingBlocks()}
                
                ${this.a2uiComponents && this.a2uiComponents.length > 0 ? html`
                    <a2ui-block .components=${this.a2uiComponents}></a2ui-block>
                ` : ''}
            </div>
        `;
    }

    _renderStreamingBlocks() {
        const hasStreamingContent = this.thinking || 
            (this.toolBlocks && this.toolBlocks.length > 0) ||
            (this.memoryBlocks && this.memoryBlocks.length > 0) ||
            (this.subagentBlocks && this.subagentBlocks.length > 0);

        if (!hasStreamingContent) return '';

        return html`
            <div class="streaming-blocks">
                ${this.thinking ? html`
                    <thinking-block .thinking=${this.thinking}></thinking-block>
                ` : ''}
                
                ${(this.toolBlocks || []).map(block => html`
                    <tool-block .tool=${block}></tool-block>
                `)}
                
                ${(this.memoryBlocks || []).map(block => html`
                    <memory-block .tool=${block}></memory-block>
                `)}
                
                ${(this.subagentBlocks || []).map(block => html`
                    <subagent-block .tool=${block}></subagent-block>
                `)}
            </div>
        `;
    }
}

customElements.define('chat-body', ChatBody);

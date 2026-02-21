/**
 * 消息组件 - ChatMessage
 * 使用 Lit 渲染消息气泡，支持：
 * - Markdown 和代码高亮
 * - thinking 思考过程（可折叠）
 * - segments 图文混排
 * - 工具调用/记忆/子代理内联块
 * - A2UI 组件
 * 
 * 重构版本：使用独立的 Web Components
 */
import { LitElement, html, css } from 'https://esm.sh/lit@3.2.1';

// 导入独立组件（统一放在 blocks 文件夹）
import './blocks/tool-block.js';
import './blocks/subagent-block.js';
import './blocks/thinking-block.js';
import './blocks/memory-block.js';
import './blocks/avatar-block.js';
import './blocks/bubble-block.js';
import './blocks/markdown-block.js';
import './blocks/code-block.js';
import './blocks/mermaid-block.js';
import './blocks/plantuml-block.js';
import './blocks/table-block.js';
import './blocks/a2ui-block.js';

export class ChatMessage extends LitElement {
    static styles = css`
        :host {
            display: block;
            animation: fadeInUp 0.3s ease-out;
        }

        @keyframes fadeInUp {
            from {
                opacity: 0;
                transform: translateY(12px);
            }
            to {
                opacity: 1;
                transform: translateY(0);
            }
        }

        .message {
            display: flex;
            gap: 12px;
            max-width: 100%;
        }

        .message.user {
            justify-content: flex-end;
        }

        .message.assistant {
            justify-content: flex-start;
        }

        .message-content {
            display: flex;
            flex-direction: column;
            gap: 8px;
            max-width: 75%;
            min-width: 200px;
        }

        .user .message-content {
            align-items: flex-end;
        }

        .msg-flow {
            display: flex;
            flex-direction: column;
            gap: 0;
            background: var(--bg-elevated, #1c1c1f);
            border-radius: var(--radius-lg, 16px);
            border: 1px solid var(--border-subtle, rgba(255, 255, 255, 0.06));
            overflow: hidden;
        }

        .timestamp {
            font-size: 0.6875rem;
            color: var(--text-tertiary, #71717a);
            padding: 0 4px;
        }

        .user avatar-block {
            order: 2;
        }

        @media (max-width: 640px) {
            .message-content {
                max-width: 90%;
                min-width: 150px;
            }
        }
    `;

    static properties = {
        message: { type: Object }
    };

    constructor() {
        super();
        this.message = null;
    }

    firstUpdated() {
        this._postRenderSetup();
    }

    updated(changedProperties) {
        if (changedProperties.has('message')) {
            this._postRenderSetup();
        }
    }

    _postRenderSetup() {
        // 组件已自带渲染逻辑，无需额外处理
    }

    _formatTime(date) {
        if (!date) return '';
        const d = new Date(date);
        return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    }

    render() {
        const msg = this.message || {};
        const isUser = msg.role === 'user';
        const isError = msg.isError || (msg.content && msg.content.startsWith('Agent 执行出错'));

        const content = msg.content || msg.text || '';
        const hasTools = (msg.tools && msg.tools.length > 0);
        const hasThinking = !!msg.thinking;
        const hasSegments = (msg.segments && msg.segments.length > 0);

        if (!isUser && !content.trim() && !hasTools && !hasThinking && !hasSegments) {
            return html``;
        }

        if (isUser) {
            return this._renderUserMessage(msg, content);
        }

        return this._renderAssistantMessage(msg, content, isError);
    }

    _renderUserMessage(msg, content) {
        return html`
            <div class="message user">
                <avatar-block type="user"></avatar-block>
                <div class="message-content">
                    <bubble-block type="user" .content=${content}></bubble-block>
                    ${msg.createdAt ? html`<span class="timestamp">${this._formatTime(msg.createdAt)}</span>` : ''}
                </div>
            </div>
        `;
    }

    _renderAssistantMessage(msg, content, isError) {
        return html`
            <div class="message assistant">
                <avatar-block type="assistant"></avatar-block>
                <div class="message-content">
                    ${this._renderThinkingBlock(msg.thinking)}
                    <div class="msg-flow">
                        ${this._renderAssistantContent(msg, content, isError)}
                    </div>
                    ${msg.createdAt ? html`<span class="timestamp">${this._formatTime(msg.createdAt)}</span>` : ''}
                </div>
            </div>
        `;
    }

    _renderThinkingBlock(thinking) {
        if (!thinking) return '';
        return html`<thinking-block .thinking=${thinking} collapsed></thinking-block>`;
    }

    _renderAssistantContent(msg, content, isError) {
        const segments = msg.segments || [];
        const tools = msg.tools || [];

        if (segments.length > 0) {
            return this._renderSegments(segments, tools);
        }

        return this._renderLegacyContent(tools, content, isError);
    }

    _renderSegments(segments, tools) {
        return segments.map(seg => {
            switch (seg.t) {
                case 'text':
                    return seg.c ? html`<markdown-block .content=${seg.c}></markdown-block>` : '';
                case 'tool':
                    return tools[seg.i] ? html`<tool-block .tool=${tools[seg.i]} done></tool-block>` : '';
                case 'memory':
                    return tools[seg.i] ? html`<memory-block .tool=${tools[seg.i]} done></memory-block>` : '';
                case 'subagent':
                    return tools[seg.i] ? html`<subagent-block .tool=${tools[seg.i]} done></subagent-block>` : '';
                case 'a2ui':
                    return tools[seg.i] ? this._renderA2UIFromTool(tools[seg.i]) : '';
                default:
                    return '';
            }
        });
    }

    _renderLegacyContent(tools, content, isError) {
        const regularTools = tools.filter(t => !t.is_memory && !t.is_a2ui && !t.is_subagent);
        const memoryTools = tools.filter(t => t.is_memory);
        const subagentTools = tools.filter(t => t.is_subagent);
        const a2uiTools = tools.filter(t => t.is_a2ui && t.output);

        return html`
            ${regularTools.map(t => html`<tool-block .tool=${t} done></tool-block>`)}
            ${memoryTools.map(t => html`<memory-block .tool=${t} done></memory-block>`)}
            ${subagentTools.map(t => html`<subagent-block .tool=${t} done></subagent-block>`)}
            ${a2uiTools.map(t => this._renderA2UIFromTool(t))}
            ${content ? html`
                <bubble-block type="assistant" ?error=${isError} .content=${content}></bubble-block>
            ` : ''}
        `;
    }

    _renderA2UIFromTool(tool) {
        if (!tool || !tool.output) return '';

        try {
            const data = typeof tool.output === 'string' ? JSON.parse(tool.output) : tool.output;
            if (!data || !data.__a2ui__) return '';

            return html`<a2ui-block .data=${data}></a2ui-block>`;
        } catch (e) {
            console.warn('[A2UI] Parse error:', e);
            return '';
        }
    }
}

customElements.define('chat-message', ChatMessage);

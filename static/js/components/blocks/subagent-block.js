/**
 * SubagentBlock 组件 - 子代理内联块
 * 独立的 Web Component，自带样式
 * 支持白盒化展示：思考过程、工具调用、截图
 */
import { LitElement, html, css } from 'https://esm.sh/lit@3.2.1';
import './tool-block.js';

export class SubagentBlock extends LitElement {
    static styles = css`
        :host {
            display: block;
        }

        .subagent-inline {
            border-radius: 0;
            overflow: hidden;
            font-size: 0.75rem;
            margin: 0;
            border-left: 3px solid rgba(236, 72, 153, 0.5);
            border-top: none;
            border-right: none;
            border-bottom: 1px solid var(--border-subtle, rgba(255, 255, 255, 0.04));
            background: rgba(236, 72, 153, 0.05);
        }

        :host(:last-child) .subagent-inline {
            border-bottom: none;
        }

        .subagent-inline.has-details {
            border-left-width: 4px;
        }

        .subagent-inline-header {
            display: flex;
            align-items: center;
            gap: 6px;
            padding: 5px 10px;
            cursor: pointer;
            user-select: none;
            font-weight: 500;
            font-size: 0.75rem;
            color: #f472b6;
            background: rgba(236, 72, 153, 0.1);
        }

        .subagent-inline-header:hover {
            background: rgba(236, 72, 153, 0.15);
        }

        .subagent-inline.done .subagent-inline-header {
            color: #22c55e;
        }

        .subagent-status-icon {
            color: #22c55e;
        }

        .subagent-tool-count {
            font-size: 0.6rem;
            padding: 1px 6px;
            background: rgba(236, 72, 153, 0.2);
            border-radius: 10px;
            color: #f472b6;
            margin-left: 4px;
        }

        .subagent-inline-toggle {
            margin-left: auto;
            transition: transform 0.2s;
            font-size: 0.65rem;
            opacity: 0.6;
        }

        .subagent-inline.expanded .subagent-inline-toggle {
            transform: rotate(90deg);
        }

        .subagent-inline-body {
            display: none;
            padding: 2px 8px;
            font-family: var(--sl-font-mono, monospace);
            font-size: 0.65rem;
            line-height: 1.15;
            color: var(--text-secondary, #a1a1aa);
            max-height: 80px;
            overflow-y: auto;
            white-space: nowrap;
            word-break: break-all;
        }

        .subagent-inline.expanded .subagent-inline-body {
            display: block;
        }

        .subagent-inline-label {
            font-size: 0.6rem;
            font-weight: 500;
            color: var(--text-tertiary, #71717a);
            margin-right: 2px;
        }

        .subagent-inline-input, .subagent-inline-output {
            font-size: 0.6rem;
            line-height: 1.15;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            margin-right: 8px;
        }

        .subagent-inline-output {
            color: #22c55e;
        }

        .subagent-spinner {
            width: 10px;
            height: 10px;
            border: 1.5px solid currentColor;
            border-top-color: transparent;
            border-radius: 50%;
            animation: spin 0.8s linear infinite;
        }

        @keyframes spin {
            to {
                transform: rotate(360deg);
            }
        }

        /* Subagent 详情容器 */
        .subagent-details {
            display: none;
            padding: 8px 10px;
            border-top: 1px solid var(--border-subtle, rgba(255, 255, 255, 0.04));
            font-size: 0.7rem;
            background: rgba(236, 72, 153, 0.02);
        }

        .subagent-inline.expanded .subagent-details {
            display: block;
        }

        /* Subagent 思考过程块 */
        .subagent-thinking-block {
            margin-bottom: 8px;
            padding: 6px 8px;
            background: rgba(245, 158, 11, 0.08);
            border-radius: var(--radius-sm, 6px);
            border-left: 2px solid rgba(245, 158, 11, 0.4);
        }

        .subagent-detail-header {
            font-weight: 600;
            font-size: 0.7rem;
            color: var(--text-secondary, #a1a1aa);
            margin-bottom: 4px;
        }

        .subagent-thinking-content {
            font-size: 0.65rem;
            line-height: 1.5;
            color: var(--text-tertiary, #71717a);
            white-space: pre-wrap;
            word-break: break-word;
            max-height: 150px;
            overflow-y: auto;
        }

        /* Subagent 工具调用块 */
        .subagent-tools-block {
            padding: 6px 8px;
            background: rgba(59, 130, 246, 0.05);
            border-radius: var(--radius-sm, 6px);
            border-left: 2px solid rgba(59, 130, 246, 0.4);
        }

        .subagent-tools-list {
            display: flex;
            flex-direction: column;
            gap: 4px;
            max-height: 200px;
            overflow-y: auto;
        }

        /* 截图容器 */
        .subagent-screenshots {
            margin-top: 8px;
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
        }

        .subagent-screenshot {
            max-width: 100%;
            max-height: 150px;
            border-radius: var(--radius-sm, 6px);
            border: 1px solid var(--border-default, rgba(255, 255, 255, 0.1));
            object-fit: contain;
            background: #0d1117;
        }

        .subagent-screenshot:hover {
            border-color: var(--primary-500, #3b82f6);
            cursor: zoom-in;
        }
    `;

    static properties = {
        tool: { type: Object },
        done: { type: Boolean }
    };

    constructor() {
        super();
        this.tool = null;
        this.done = true;
    }

    _escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    _toggleExpand() {
        const block = this.renderRoot.querySelector('.subagent-inline');
        if (block) {
            block.classList.toggle('expanded');
        }
    }

    _parseInput() {
        const input = this.tool?.input;
        let agentType = '子代理';
        let taskDesc = '';

        if (input) {
            try {
                const inp = typeof input === 'string' ? JSON.parse(input) : input;
                agentType = inp.subagent_type || inp.name || '子代理';
                taskDesc = inp.description || inp.prompt || '';
            } catch {
                taskDesc = String(input).slice(0, 50);
            }
        }

        return { agentType, taskDesc };
    }

    render() {
        if (!this.tool) return html``;

        const { agentType, taskDesc } = this._parseInput();
        const output = typeof this.tool.output === 'string' 
            ? this.tool.output 
            : JSON.stringify(this.tool.output || '');
        
        const subagentThinking = this.tool.subagent_thinking || '';
        const subagentTools = this.tool.subagent_tools || [];
        const hasDetails = subagentThinking || subagentTools.length > 0;
        const toolCount = subagentTools.length;

        return html`
            <div class="subagent-inline ${this.done ? 'done' : ''} ${hasDetails ? 'has-details' : ''}">
                <div class="subagent-inline-header" @click=${this._toggleExpand}>
                    ${this.done 
                        ? html`<span class="subagent-status-icon">✓</span>` 
                        : html`<span class="subagent-spinner"></span>`}
                    <strong>🤖 ${this._escapeHtml(agentType)}</strong>
                    ${toolCount > 0 ? html`<span class="subagent-tool-count">${toolCount} 个工具调用</span>` : ''}
                    ${hasDetails ? html`<span class="subagent-inline-toggle">▸</span>` : ''}
                </div>
                <div class="subagent-inline-body">
                    <span class="subagent-inline-label">任务:</span>
                    <span class="subagent-inline-input">${taskDesc.slice(0, 150)}</span>
                    ${output && this.done ? html`
                        <span class="subagent-inline-label">结果:</span>
                        <span class="subagent-inline-output">${output.slice(0, 200)}</span>
                    ` : ''}
                </div>
                ${hasDetails ? this._renderDetails(subagentThinking, subagentTools) : ''}
            </div>
        `;
    }

    _renderDetails(thinking, tools) {
        return html`
            <div class="subagent-details">
                ${thinking ? html`
                    <div class="subagent-thinking-block">
                        <div class="subagent-detail-header">💭 思考过程</div>
                        <div class="subagent-thinking-content">${thinking.slice(0, 800)}${thinking.length > 800 ? '...' : ''}</div>
                    </div>
                ` : ''}
                ${tools && tools.length > 0 ? html`
                    <div class="subagent-tools-block">
                        <div class="subagent-detail-header">🔧 工具调用 (${tools.length})</div>
                        <div class="subagent-tools-list">
                            ${tools.map(t => html`
                                <tool-block .tool=${t} .done=${true} compact></tool-block>
                            `)}
                        </div>
                    </div>
                ` : ''}
            </div>
        `;
    }
}

customElements.define('subagent-block', SubagentBlock);

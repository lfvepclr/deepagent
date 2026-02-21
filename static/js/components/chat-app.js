/**
 * 主应用组件 - ChatApp
 * 
 * 组件层次结构（CSS 已下沉到子组件）：
 * - chat-header: 头部（Logo、连接状态、模型选择、清空按钮）
 * - chat-body: 消息区域（消息列表，支持流式渲染）
 * - chat-input: 输入框和发送按钮
 * 
 * 本组件仅负责：
 * - 整体布局（grid 容器）
 * - 状态管理和数据流
 * - 子组件间的事件协调
 */
import { LitElement, html, css } from 'https://esm.sh/lit@3.2.1';

import { 
    sortedMessages,
    messages,
    connectionStatus, 
    isLoading,
    currentModel,
    modelGroups,
    thinking,
    toolBlocks,
    memoryBlocks,
    subagentBlocks,
    a2uiComponents,
    userInputRequest,
    clearMessages
} from '../store/chat-store.js';
import { wsService } from '../services/websocket.js';
import { fetchModels, switchModel, fetchHistory, clearHistory } from '../services/api.js';

// 子组件（样式已下沉到各自组件）
import './chat-header.js';
import './chat-body.js';
import './chat-input.js';
import './user-input-dialog.js';

export class ChatApp extends LitElement {
    /** 
     * 精简后的样式 - 仅保留容器布局
     * 所有子组件样式已下沉到各自组件中
     */
    static styles = css`
        :host {
            display: grid;
            grid-template-rows: auto 1fr auto;
            height: 100vh;
            background: var(--bg-base, #0a0a0b);
            font-family: var(--sl-font-sans);
            overflow: hidden;
        }

        chat-header {
            z-index: 100;
        }

        chat-body {
            overflow-y: auto;
        }
    `;

    // 使用 Shadow Parts 暴露给外部样式化
    static shadowRootOptions = {
        ...LitElement.shadowRootOptions,
        delegatesFocus: true
    };

    static properties = {
        _messages: { state: true },
        _connected: { state: true },
        _isLoading: { state: true },
        _currentModel: { state: true },
        _modelGroups: { state: true },
        _thinking: { state: true },
        _toolBlocks: { state: true },
        _memoryBlocks: { state: true },
        _subagentBlocks: { state: true },
        _a2uiComponents: { state: true },
        _userInput: { state: true }
    };

    constructor() {
        super();
        this._messages = [];
        this._connected = false;
        this._isLoading = false;
        this._currentModel = '';
        this._modelGroups = [];
        this._thinking = null;
        this._toolBlocks = [];
        this._memoryBlocks = [];
        this._subagentBlocks = [];
        this._a2uiComponents = [];
        this._userInput = null;
        this._unsubscribers = [];
    }

    connectedCallback() {
        super.connectedCallback();
        
        // 订阅状态变化
        this._unsubscribers.push(
            sortedMessages.subscribe(msgs => {
                this._messages = msgs;
                this.requestUpdate();
                this.updateComplete.then(() => this.scrollToBottom());
            })
        );
        
        this._unsubscribers.push(
            connectionStatus.subscribe(status => {
                this._connected = status === 'connected';
                this.requestUpdate();
            })
        );
        
        this._unsubscribers.push(
            isLoading.subscribe(loading => {
                this._isLoading = loading;
                this.requestUpdate();
            })
        );
        
        this._unsubscribers.push(
            currentModel.subscribe(model => {
                this._currentModel = model;
                this.requestUpdate();
            })
        );
        
        this._unsubscribers.push(
            modelGroups.subscribe(groups => {
                this._modelGroups = groups || [];
                this.requestUpdate();
            })
        );
        
        this._unsubscribers.push(
            thinking.subscribe(content => {
                this._thinking = content;
                this.requestUpdate();
            })
        );
        
        this._unsubscribers.push(
            toolBlocks.subscribe(blocks => {
                this._toolBlocks = blocks;
                this.requestUpdate();
            })
        );
        
        this._unsubscribers.push(
            memoryBlocks.subscribe(blocks => {
                this._memoryBlocks = blocks;
                this.requestUpdate();
            })
        );
        
        this._unsubscribers.push(
            subagentBlocks.subscribe(blocks => {
                this._subagentBlocks = blocks;
                this.requestUpdate();
            })
        );
        
        this._unsubscribers.push(
            a2uiComponents.subscribe(components => {
                this._a2uiComponents = components;
                this.requestUpdate();
            })
        );
        
        this._unsubscribers.push(
            userInputRequest.subscribe(request => {
                this._userInput = request;
                this.requestUpdate();
            })
        );
        
        this.init();
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        this._unsubscribers.forEach(unsub => unsub && unsub());
        wsService.disconnect();
    }

    // 辅助方法：更新模型分组
    _updateModelGroups(groups) {
        this._modelGroups = groups || [];
    }

    async init() {
        // 立即应用当前值（处理订阅前已有值的情况）
        this._modelGroups = modelGroups.value || [];
        this._currentModel = currentModel.value || '';

        try {
            const data = await fetchHistory();
            console.log('[App] History loaded:', data.messages?.length || 0, 'messages');
            if (data.messages && data.messages.length > 0) {
                // 批量添加消息
                const newMessages = data.messages.map(m => ({
                    id: m.id || crypto.randomUUID(),
                    role: m.role,
                    content: m.text || m.content || '',
                    thinking: m.thinking || '',
                    tools: m.tools || [],
                    segments: m.segments || [],
                    createdAt: m.createdAt || new Date().toISOString()
                }));
                // 一次性设置所有消息
                const existingIds = new Set(messages.value.map(m => m.id));
                const toAdd = newMessages.filter(m => !existingIds.has(m.id));
                if (toAdd.length > 0) {
                    messages.value = [...messages.value, ...toAdd];
                }
                console.log('[App] Messages added, total:', sortedMessages.value.length);
            }
        } catch (e) {
            console.error('[App] Failed to load history:', e);
        }

        try {
            await fetchModels();
            // fetchModels 后再次更新，确保数据同步
            this._modelGroups = modelGroups.value || [];
            this._currentModel = currentModel.value || '';
            this.requestUpdate();
        } catch (e) {
            console.error('[App] Failed to load models:', e);
        }

        wsService.connect();
    }

    scrollToBottom() {
        const chatBody = this.renderRoot.querySelector('chat-body');
        if (chatBody) {
            chatBody.scrollToBottom();
        }
    }

    _handleClear() {
        if (confirm('确定要清空聊天记录吗？')) {
            clearMessages();
            clearHistory();
        }
    }

    _handleModelChange(e) {
        const model = e.detail?.model || e.target?.value;
        if (!model) return;
        
        switchModel(model);
    }

    _formatTime(date) {
        if (!date) return '';
        const d = new Date(date);
        return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    }

    render() {
        return html`
            <!-- 头部组件：Logo、连接状态、模型选择、清空按钮 -->
            <chat-header
                ?connected=${this._connected}
                ?loading=${this._isLoading}
                current-model=${this._currentModel}
                .modelGroups=${this._modelGroups}
                @clear=${this._handleClear}
                @model-change=${this._handleModelChange}
            ></chat-header>
            
            <!-- 消息区域：消息列表 + 流式块 -->
            <chat-body
                .messages=${this._messages}
                .thinking=${this._thinking}
                .toolBlocks=${this._toolBlocks}
                .memoryBlocks=${this._memoryBlocks}
                .subagentBlocks=${this._subagentBlocks}
                .a2uiComponents=${this._a2uiComponents}
            ></chat-body>
            
            <!-- 输入框 -->
            <chat-input 
                ?disabled=${this._isLoading}
                @send=${this._handleSend}
            ></chat-input>
            
            <!-- 用户输入对话框 -->
            ${this._userInput ? html`
                <user-input-dialog
                    .request=${this._userInput}
                    @submit=${this._handleUserInputSubmit}
                ></user-input-dialog>
            ` : ''}
        `;
    }

    _handleSend(e) {
        const { text, model } = e.detail;
        wsService.sendMessage(text, model || this._currentModel);
    }

    _handleUserInputSubmit(e) {
        const { requestId, value } = e.detail;
        wsService.sendUserInput(requestId, value);
    }
}

customElements.define('chat-app', ChatApp);

/**
 * WebSocket 服务 - 参考 static_old/app.js 实现
 * 与后端兼容的消息格式
 */
import { 
    connectionStatus, 
    addMessage, 
    setLoading,
    updateMessage,
    messages,
    setThinking,
    setMemoryBlocks,
    setToolBlocks,
    setSubagentBlocks,
    setA2UIComponents,
    showUserInput,
    hideUserInput
} from '../store/chat-store.js';

class WebSocketService extends EventTarget {
    constructor() {
        super();
        this.ws = null;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 5;
        this.reconnectDelay = 3000;
        this._currentMessageId = null;
    }

    /**
     * 连接 WebSocket
     */
    connect() {
        const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
        const url = protocol + '//' + location.host + '/ws/chat';
        
        connectionStatus.value = 'connecting';
        
        try {
            this.ws = new WebSocket(url);
            
            this.ws.onopen = () => {
                console.log('[WS] Connected');
                connectionStatus.value = 'connected';
                this.reconnectAttempts = 0;
            };
            
            this.ws.onmessage = (event) => {
                try {
                    const data = JSON.parse(event.data);
                    this.handleMessage(data);
                } catch (e) {
                    console.error('[WS] Parse error:', e);
                }
            };
            
            this.ws.onclose = () => {
                console.log('[WS] Closed');
                connectionStatus.value = 'disconnected';
                // 自动重连
                setTimeout(() => this.connect(), this.reconnectDelay);
            };
            
            this.ws.onerror = (error) => {
                console.error('[WS] Error:', error);
                connectionStatus.value = 'disconnected';
            };
            
        } catch (error) {
            console.error('[WS] Connect failed:', error);
            connectionStatus.value = 'disconnected';
        }
    }

    /**
     * 处理收到的消息 - 与后端消息类型完全匹配
     */
    handleMessage(msg) {
        const type = msg.type;
        
        switch (type) {
            case 'start':
                // 开始新的助手回复
                setLoading(true);
                this._currentMessageId = crypto.randomUUID();
                addMessage({
                    id: this._currentMessageId,
                    role: 'assistant',
                    content: '',
                    createdAt: new Date().toISOString()
                }, true);
                break;

            case 'stream':
                // 流式文本内容
                if (this._currentMessageId) {
                    const existing = messages.value.find(m => m.id === this._currentMessageId);
                    if (existing) {
                        updateMessage(this._currentMessageId, {
                            content: existing.content + (msg.content || '')
                        });
                    }
                }
                break;

            case 'thinking':
                setThinking(msg.content || '');
                break;

            case 'tool_start':
                setToolBlocks(msg.tool, {
                    id: msg.tool,
                    name: msg.tool,
                    input: msg.input,
                    status: 'running'
                });
                break;

            case 'tool_end':
                setToolBlocks(msg.tool, {
                    status: 'done',
                    output: msg.output
                });
                break;

            case 'memory_start':
                setMemoryBlocks(msg.tool, {
                    id: msg.tool,
                    name: msg.tool,
                    input: msg.input,
                    status: 'running'
                });
                break;

            case 'memory_end':
                setMemoryBlocks(msg.tool, {
                    status: 'done',
                    output: msg.output
                });
                break;

            case 'subagent_start':
                setSubagentBlocks(msg.tool, {
                    id: msg.tool,
                    name: msg.tool,
                    input: msg.input,
                    status: 'running'
                });
                break;

            case 'subagent_end':
                setSubagentBlocks(msg.tool, {
                    status: 'done',
                    output: msg.output
                });
                break;

            case 'a2ui_render':
                setA2UIComponents(msg.components || []);
                break;

            case 'user_input_request':
                showUserInput({
                    requestId: msg.request_id,
                    question: msg.question,
                    options: msg.options
                });
                break;

            case 'login_prompt':
                // 登录提示
                console.log('[WS] Login prompt:', msg.message);
                break;

            case 'done':
                // 回复完成 - 清理实时块，将工具信息合并到消息
                setLoading(false);
                setThinking(null);
                // 清空实时工具块（历史消息通过 message.tools 渲染）
                setToolBlocks(null, null, true);  // clear all
                setMemoryBlocks(null, null, true);
                setSubagentBlocks(null, null, true);
                setA2UIComponents([]);
                this._currentMessageId = null;
                break;

            case 'error':
                // 错误消息 - 兼容 content 和 message 字段
                const rawError = msg.content || msg.message || '未知错误';
                console.error('[WS] Server error:', rawError);
                setLoading(false);
                setThinking(null);
                
                // 解析错误类型，提供友好提示
                const friendlyError = this._formatFriendlyError(rawError);
                
                if (this._currentMessageId) {
                    // 更新当前助手消息
                    const existing = messages.value.find(m => m.id === this._currentMessageId);
                    if (existing) {
                        updateMessage(this._currentMessageId, {
                            content: existing.content + (existing.content ? '\n\n' : '') + friendlyError,
                            isError: true
                        });
                    }
                } else {
                    // 没有当前消息，创建一个新的错误消息
                    addMessage({
                        id: crypto.randomUUID(),
                        role: 'assistant',
                        content: friendlyError,
                        isError: true,
                        createdAt: new Date().toISOString()
                    }, true);
                }
                this._currentMessageId = null;
                break;

            default:
                console.log('[WS] Unknown message type:', type, msg);
        }
    }

    /**
     * 发送消息 - 与旧界面格式完全一致
     */
    sendMessage(text, model) {
        if (!text || !text.trim()) return;
        
        // 添加用户消息到界面
        addMessage({
            id: crypto.randomUUID(),
            role: 'user',
            content: text,
            createdAt: new Date().toISOString()
        }, false);
        
        // 预先创建助手消息占位
        this._currentMessageId = crypto.randomUUID();
        addMessage({
            id: this._currentMessageId,
            role: 'assistant',
            content: '',
            createdAt: new Date().toISOString()
        }, true);
        
        setLoading(true);
        
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            // 与旧界面发送格式完全一致：只有 message 和 model
            this.ws.send(JSON.stringify({ 
                message: text, 
                model: model 
            }));
        } else {
            console.error('[WS] Not connected');
            setLoading(false);
            // 显示连接错误
            updateMessage(this._currentMessageId, {
                content: '⚠️ WebSocket 未连接，正在尝试重新连接…',
                isError: true
            });
            this._currentMessageId = null;
        }
    }

    /**
     * 格式化友好的错误提示
     */
    _formatFriendlyError(rawError) {
        // 检测 403 Access Denied 错误
        if (rawError.includes('403') || rawError.includes('Access denied') || rawError.includes('Access Denied')) {
            return `## ⚠️ API 访问被拒绝

**可能原因：**
- 🔑 **API 密钥无效或已过期** - 请检查您的 API 密钥配置
- 💰 **账户配额不足** - 请检查账户余额或充值
- 🚫 **模型访问权限问题** - 您可能没有该模型的访问权限

**建议操作：**
1. 检查 \`.env\` 文件中的 API 密钥配置
2. 登录服务商控制台确认账户状态
3. 尝试切换到其他模型

---
<details>
<summary>查看原始错误</summary>

\`\`\`
${rawError}
\`\`\`
</details>`;
        }
        
        // 检测 401 认证错误
        if (rawError.includes('401') || rawError.includes('Unauthorized') || rawError.includes('invalid') && rawError.includes('key')) {
            return `## 🔑 API 密钥无效

请检查您的 API 密钥是否正确配置。

---
<details>
<summary>查看原始错误</summary>

\`\`\`
${rawError}
\`\`\`
</details>`;
        }
        
        // 检测 429 限流错误
        if (rawError.includes('429') || rawError.includes('rate limit') || rawError.includes('quota')) {
            return `## ⏱️ 请求过于频繁

您已达到 API 调用限制，请稍后重试。

---
<details>
<summary>查看原始错误</summary>

\`\`\`
${rawError}
\`\`\`
</details>`;
        }
        
        // 检测网络错误
        if (rawError.includes('network') || rawError.includes('timeout') || rawError.includes('ECONNREFUSED')) {
            return `## 🌐 网络连接错误

无法连接到 API 服务，请检查网络连接。

---
<details>
<summary>查看原始错误</summary>

\`\`\`
${rawError}
\`\`\`
</details>`;
        }
        
        // 默认错误格式
        return `## ❌ 发生错误

\`\`\`
${rawError}
\`\`\``;
    }

    /**
     * 发送用户输入响应
     */
    sendUserInput(requestId, answer) {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({
                type: 'user_input_response',
                request_id: requestId,
                answer: answer
            }));
            hideUserInput();
        }
    }

    /**
     * 断开连接
     */
    disconnect() {
        if (this.ws) {
            this.ws.close();
        }
        this.ws = null;
    }
}

export const wsService = new WebSocketService();

/**
 * 中央状态管理 - 使用 createState + @lit/context
 * 与 Lit 和 Shoelace 完美兼容
 */
import { createState, computed, createContext } from './signals.js';

// ==================== Context 定义 ====================
// 用于 Lit 组件的上下文注入
export const ChatContext = createContext('chat-context');

// ==================== State ====================

// 消息列表
export const messages = createState([]);

// 连接状态
export const connectionStatus = createState('disconnected');

// 当前模型
export const currentModel = createState('');

// 模型列表
export const modelGroups = createState([]);

// 加载状态
export const isLoading = createState(false);

// 思考过程
export const thinking = createState(null);

// 工具调用块
export const toolBlocks = createState([]);

// 记忆调用块
export const memoryBlocks = createState([]);

// 子代理调用块
export const subagentBlocks = createState([]);

// A2UI 组件
export const a2uiComponents = createState([]);

// 用户输入请求
export const userInputRequest = createState(null);

// 正在输入状态
export const typingUsers = createState(new Map());

// ==================== Computed ====================

// 按时间排序的消息
export const sortedMessages = computed(
    () => [...messages.value].sort((a, b) => 
        new Date(a.createdAt || 0) - new Date(b.createdAt || 0)
    ),
    [messages]
);

// 消息数量
export const messageCount = computed(
    () => messages.value.length,
    [messages]
);

// ==================== Actions ====================

/**
 * 添加消息
 */
export function addMessage(message, fromRemote = false) {
    const existing = messages.value.find(m => m.id === message.id);
    if (existing) return;
    
    messages.value = [...messages.value, {
        ...message,
        createdAt: message.createdAt || new Date().toISOString(),
        status: fromRemote ? 'received' : 'sending'
    }];
}

/**
 * 更新消息
 */
export function updateMessage(messageId, updates) {
    messages.value = messages.value.map(m => 
        m.id === messageId ? { ...m, ...updates } : m
    );
}

/**
 * 删除消息
 */
export function deleteMessage(messageId) {
    messages.value = messages.value.filter(m => m.id !== messageId);
}

/**
 * 清空消息
 */
export function clearMessages() {
    messages.value = [];
}

/**
 * 设置连接状态
 */
export function setConnectionStatus(status) {
    connectionStatus.value = status;
}

/**
 * 设置当前模型
 */
export function setCurrentModel(model) {
    currentModel.value = model;
}

/**
 * 设置模型列表
 */
export function setModelGroups(groups) {
    modelGroups.value = groups;
}

/**
 * 设置加载状态
 */
export function setLoading(loading) {
    isLoading.value = loading;
}

/**
 * 设置思考过程
 */
export function setThinking(content) {
    thinking.value = content;
}

/**
 * 设置工具调用块
 */
export function setToolBlocks(toolId, data, clear = false) {
    if (clear) {
        toolBlocks.value = [];
        return;
    }
    
    const blocks = [...toolBlocks.value];
    const idx = blocks.findIndex(b => b.id === toolId);
    
    if (idx >= 0) {
        blocks[idx] = { ...blocks[idx], ...data };
    } else {
        blocks.push({ id: toolId, ...data });
    }
    
    toolBlocks.value = blocks;
}

/**
 * 设置记忆调用块
 */
export function setMemoryBlocks(toolId, data, clear = false) {
    if (clear) {
        memoryBlocks.value = [];
        return;
    }
    
    const blocks = [...memoryBlocks.value];
    const idx = blocks.findIndex(b => b.id === toolId);
    
    if (idx >= 0) {
        blocks[idx] = { ...blocks[idx], ...data };
    } else {
        blocks.push({ id: toolId, ...data });
    }
    
    memoryBlocks.value = blocks;
}

/**
 * 设置子代理调用块
 */
export function setSubagentBlocks(toolId, data, clear = false) {
    if (clear) {
        subagentBlocks.value = [];
        return;
    }
    
    const blocks = [...subagentBlocks.value];
    const idx = blocks.findIndex(b => b.id === toolId);
    
    if (idx >= 0) {
        blocks[idx] = { ...blocks[idx], ...data };
    } else {
        blocks.push({ id: toolId, ...data });
    }
    
    subagentBlocks.value = blocks;
}

/**
 * 设置 A2UI 组件
 */
export function setA2UIComponents(components) {
    a2uiComponents.value = components || [];
}

/**
 * 显示用户输入请求
 */
export function showUserInput(data) {
    userInputRequest.value = data;
}

/**
 * 隐藏用户输入请求
 */
export function hideUserInput() {
    userInputRequest.value = null;
}

/**
 * 设置正在输入状态
 */
export function setTyping(userId, isTyping) {
    const current = new Map(typingUsers.value);
    if (isTyping) {
        current.set(userId, { timestamp: Date.now() });
    } else {
        current.delete(userId);
    }
    typingUsers.value = current;
}

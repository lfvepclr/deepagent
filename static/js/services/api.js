/**
 * API 服务 - HTTP 请求
 * 参考 web.txt 最佳实践
 */
import { setModelGroups, setCurrentModel } from '../store/chat-store.js';

const API_BASE = '/api';
const STORAGE_KEY_MODEL = 'lastModel';

/**
 * 获取用户上次选择的模型
 */
export function getLastModel() {
    try {
        return localStorage.getItem(STORAGE_KEY_MODEL) || '';
    } catch {
        return '';
    }
}

/**
 * 保存用户选择的模型
 */
export function setLastModel(modelName) {
    try {
        localStorage.setItem(STORAGE_KEY_MODEL, modelName);
    } catch {
        // localStorage 不可用时忽略
    }
}

/**
 * 获取模型列表
 */
export async function fetchModels() {
    const response = await fetch(API_BASE + '/models/dynamic');
    if (!response.ok) {
        throw new Error('Failed to fetch models: ' + response.status);
    }
    const data = await response.json();
    
    if (data.groups) {
        setModelGroups(data.groups);
        
        // 优先使用上次选择的模型
        const lastModel = getLastModel();
        const allModels = data.groups.flatMap(g => g.models || []);
        
        if (lastModel && allModels.includes(lastModel)) {
            setCurrentModel(lastModel);
        } else if (data.current) {
            setCurrentModel(data.current);
        } else if (allModels.length > 0) {
            setCurrentModel(allModels[0]);
        }
    }
    
    return data;
}

/**
 * 切换模型
 */
export async function switchModel(model) {
    const response = await fetch(API_BASE + '/models/switch', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({ model: model })
    });
    
    if (!response.ok) {
        const error = await response.json().catch(function() { return { detail: 'Unknown error' }; });
        throw new Error(error.detail || 'Failed to switch model: ' + response.status);
    }
    
    const data = await response.json();
    setCurrentModel(model);
    
    // 保存到 localStorage
    setLastModel(model);
    
    return data;
}

/**
 * 获取历史消息
 */
export async function fetchHistory() {
    const response = await fetch(API_BASE + '/history');
    if (!response.ok) {
        throw new Error('Failed to fetch history: ' + response.status);
    }
    return response.json();
}

/**
 * 清空历史消息
 */
export async function clearHistory() {
    const response = await fetch(API_BASE + '/history', {
        method: 'DELETE'
    });
    
    if (!response.ok) {
        throw new Error('Failed to clear history: ' + response.status);
    }
    
    return response.json();
}

/**
 * 提交用户输入（交互式问答）
 */
export async function submitUserInput(requestId, value) {
    const response = await fetch(API_BASE + '/user-input', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({ request_id: requestId, value: value })
    });
    
    if (!response.ok) {
        throw new Error('Failed to submit input: ' + response.status);
    }
    
    return response.json();
}

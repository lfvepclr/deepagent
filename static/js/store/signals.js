/**
 * 状态管理 - 使用 @lit/context
 * 与 Lit 和 Shoelace 完美兼容
 */
import { createContext } from 'https://esm.sh/@lit/context@1.1.3';

/**
 * 创建简单的响应式状态
 * 利用 Lit 的 reactive properties 自动触发更新
 */
export function createState(initialValue) {
    let value = initialValue;
    const listeners = new Set();
    
    return {
        get value() {
            return value;
        },
        set value(newValue) {
            if (Object.is(value, newValue)) return;
            value = newValue;
            listeners.forEach(fn => fn(value));
        },
        subscribe(fn) {
            listeners.add(fn);
            // 立即调用一次
            fn(value);
            return () => listeners.delete(fn);
        },
        peek() {
            return value;
        }
    };
}

/**
 * 创建计算属性
 */
export function computed(fn, deps) {
    let cachedValue = fn();
    const listeners = new Set();
    
    // 订阅所有依赖
    deps.forEach(dep => {
        dep.subscribe(() => {
            const newValue = fn();
            if (!Object.is(cachedValue, newValue)) {
                cachedValue = newValue;
                listeners.forEach(listener => listener(cachedValue));
            }
        });
    });
    
    return {
        get value() {
            return cachedValue;
        },
        subscribe(fn) {
            listeners.add(fn);
            fn(cachedValue);
            return () => listeners.delete(fn);
        },
        peek() {
            return cachedValue;
        }
    };
}

// 导出 createContext 供外部使用
export { createContext };
